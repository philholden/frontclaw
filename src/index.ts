import { DurableObject } from 'cloudflare:workers';
import appStyles from './app.css';
import appHtml from './app.html';
import { getPrompt } from './getPrompt';
import pageStyles from './page.css';

type AppEnv = Env & {
	GEMINI_API_KEY?: string;
	GEMINI_MODEL?: string;
};

type ChatRole = 'user' | 'assistant' | 'form';

type ChatMessage = {
	id: number;
	role: ChatRole;
	clientId: string;
	content: string;
	createdAt: number;
};

type ClientConnection = {
	clientId: string;
	writer: WritableStreamDefaultWriter<Uint8Array>;
};

const encoder = new TextEncoder();
const streamHeaders = {
	'Cache-Control': 'no-cache, no-transform',
	'Content-Encoding': 'Identity',
	'Content-Type': 'text/html; charset=utf-8',
};

export class FrontClaw extends DurableObject<AppEnv> {
	private clients = new Map<string, ClientConnection>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS messages (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				role TEXT NOT NULL,
				client_id TEXT NOT NULL,
				content TEXT NOT NULL,
				created_at INTEGER NOT NULL
			)
		`);
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);

		if (request.method !== 'GET' || url.pathname !== '/connect') {
			return new Response('Not found', { status: 404 });
		}

		const chatId = url.searchParams.get('chatId');
		const clientId = url.searchParams.get('clientId');

		if (!chatId || !clientId) {
			return new Response('Missing chatId or clientId', { status: 400 });
		}

		const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
		const writer = writable.getWriter();
		this.clients.set(clientId, { clientId, writer });

		void this.writeInitialPage(writer, chatId, clientId).catch(() => {
			this.clients.delete(clientId);
		});

		request.signal.addEventListener('abort', () => {
			this.clients.delete(clientId);
			void writer.close().catch(() => undefined);
		});

		return new Response(readable, { headers: streamHeaders });
	}

	async submitPrompt(clientId: string, prompt: string, chatId = 'chat'): Promise<void> {
		const normalizedPrompt = prompt.trim();

		if (!normalizedPrompt) {
			return;
		}

		await this.addMessage('user', clientId, normalizedPrompt);
		await this.runModel(clientId, chatId, `${clientId}:${normalizedPrompt}`);
	}

	async submitForm(clientId: string, fields: Record<string, string>, chatId = 'chat'): Promise<void> {
		const description = fields.description?.trim() || 'form submission';
		const fieldText = Object.entries(fields)
			.filter(([key]) => key !== 'clientId')
			.map(([key, value]) => `${key}: ${value}`)
			.join('\n');
		const prompt = `${clientId}: ${description}\n${fieldText}`.trim();

		await this.addMessage('form', clientId, prompt);
		await this.runModel(clientId, chatId, prompt);
	}

	async getHistory(limit = 100): Promise<ChatMessage[]> {
		return this.readMessages(limit);
	}

	private async writeInitialPage(writer: WritableStreamDefaultWriter<Uint8Array>, chatId: string, clientId: string): Promise<void> {
		const body = this.injectIds(appHtml, chatId, clientId);
		const history = this.renderHistoryTemplate(await this.readMessages());

		await writer.write(
			encoder.encode(`<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>FrontClaw</title>
		<style>${pageStyles}</style>
		<style>${appStyles}</style>
	</head>
	<body>
		${body}
		${history}
	</body>
</html>
`),
		);
	}

	private async runModel(clientId: string, chatId: string, prompt: string): Promise<void> {
		const messages = await this.readMessages();
		let response = '';

		for await (const chunk of streamModelResponse(this.env, getPrompt(clientId, chatId), messages, prompt)) {
			const safeChunk = sanitizeModelOutput(chunk);

			if (!safeChunk) {
				continue;
			}

			response += safeChunk;
			await this.broadcast(this.injectClientId(safeChunk, clientId));
		}

		if (response) {
			await this.addMessage('assistant', clientId, response);
		}
	}

	private async broadcast(chunk: string): Promise<void> {
		const bytes = encoder.encode(chunk);
		const staleClientIds: string[] = [];

		await Promise.all(
			[...this.clients.values()].map(async ({ clientId, writer }) => {
				try {
					await writer.write(bytes);
				} catch {
					staleClientIds.push(clientId);
				}
			}),
		);

		for (const clientId of staleClientIds) {
			this.clients.delete(clientId);
		}
	}

	private renderHistoryTemplate(messages: ChatMessage[]): string {
		if (messages.length === 0) {
			return '';
		}

		return messages
			.filter((message) => message.role === 'assistant')
			.map((message) => {
				return this.injectClientId(message.content, message.clientId);
			})
			.join('\n');
	}

	private async addMessage(role: ChatRole, clientId: string, content: string): Promise<void> {
		this.ctx.storage.sql.exec(
			'INSERT INTO messages (role, client_id, content, created_at) VALUES (?, ?, ?, ?)',
			role,
			clientId,
			content,
			Date.now(),
		);
	}

	private async readMessages(limit = 100): Promise<ChatMessage[]> {
		return this.ctx.storage.sql
			.exec(
				`SELECT id, role, client_id AS clientId, content, created_at AS createdAt
				FROM messages
				ORDER BY id ASC
				LIMIT ?`,
				limit,
			)
			.toArray() as unknown as ChatMessage[];
	}

	private injectIds(html: string, chatId: string, clientId: string): string {
		return html.replaceAll('CHAT_ID', escapeAttribute(chatId)).replaceAll('CLIENT_ID', escapeAttribute(clientId));
	}

	private injectClientId(html: string, clientId: string): string {
		return html.replace(/(<input\b[^>]*\bname=["']clientId["'][^>]*\bvalue=["'])[^"']*(["'][^>]*>)/g, `$1${escapeAttribute(clientId)}$2`);
	}
}

export default {
	async fetch(request, env): Promise<Response> {
		const url = new URL(request.url);
		const route = parseRoute(url.pathname);

		if (request.method === 'GET' && route.kind === 'home') {
			return Response.redirect(new URL(`/${newChatId()}`, url.origin).toString(), 302);
		}

		if (request.method === 'GET' && route.kind === 'chat') {
			const clientId = newClientId();
			const stub = env.FRONT_CLAW.getByName(route.chatId);
			const connectUrl = new URL('https://frontclaw.internal/connect');
			connectUrl.searchParams.set('chatId', route.chatId);
			connectUrl.searchParams.set('clientId', clientId);

			return stub.fetch(new Request(connectUrl.toString(), { signal: request.signal }));
		}

		if (request.method === 'POST' && route.kind === 'prompt') {
			const form = await request.formData();
			const clientId = getFormString(form, 'clientId');
			const prompt = getFormString(form, 'prompt');

			if (!clientId || !prompt) {
				return new Response(null, { status: 400 });
			}

			await env.FRONT_CLAW.getByName(route.chatId).submitPrompt(clientId, prompt, route.chatId);
			return new Response(null, { status: 204 });
		}

		if (request.method === 'POST' && route.kind === 'form') {
			const form = await request.formData();
			const fields = formDataToRecord(form);
			const clientId = fields.clientId;

			if (!clientId) {
				return new Response(null, { status: 400 });
			}

			await env.FRONT_CLAW.getByName(route.chatId).submitForm(clientId, fields, route.chatId);
			return new Response(null, { status: 204 });
		}

		return new Response('Not found', { status: 404 });
	},
} satisfies ExportedHandler<AppEnv>;

function parseRoute(pathname: string):
	| { kind: 'home' }
	| { kind: 'chat'; chatId: string }
	| { kind: 'prompt'; chatId: string }
	| { kind: 'form'; chatId: string }
	| { kind: 'unknown' } {
	const parts = pathname.split('/').filter(Boolean);

	if (parts.length === 0) {
		return { kind: 'home' };
	}

	if (parts.length === 1 && isSafeId(parts[0])) {
		return { kind: 'chat', chatId: parts[0] };
	}

	if (parts.length === 2 && isSafeId(parts[0]) && parts[1] === 'prompt') {
		return { kind: 'prompt', chatId: parts[0] };
	}

	if (parts.length === 2 && isSafeId(parts[0]) && parts[1] === 'form') {
		return { kind: 'form', chatId: parts[0] };
	}

	return { kind: 'unknown' };
}

function isSafeId(value: string): boolean {
	return /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

function newChatId(): string {
	return crypto.randomUUID().slice(0, 8);
}

function newClientId(): string {
	return crypto.randomUUID();
}

function getFormString(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

function formDataToRecord(form: FormData): Record<string, string> {
	const record: Record<string, string> = {};

	for (const [key, value] of form.entries()) {
		record[key] = typeof value === 'string' ? value : value.name;
	}

	return record;
}

async function* streamModelResponse(
	env: AppEnv,
	systemPrompt: string,
	messages: ChatMessage[],
	prompt: string,
): AsyncIterable<string> {
	if (env.GEMINI_API_KEY) {
		yield* streamGeminiResponse(env, systemPrompt, messages, prompt);
		return;
	}

	yield fallbackTemplate(prompt);
}

async function* streamGeminiResponse(
	env: AppEnv,
	systemPrompt: string,
	messages: ChatMessage[],
	prompt: string,
): AsyncIterable<string> {
	const model = env.GEMINI_MODEL || 'gemini-3.1-flash';
	const response = await fetch(
		`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(
			env.GEMINI_API_KEY || '',
		)}`,
		{
			body: JSON.stringify({
				contents: [
					{
						role: 'user',
						parts: [
							{
								text: [
									systemPrompt,
									...messages.map((message) => `${message.clientId}:${message.content}`),
									prompt,
								].join('\n\n'),
							},
						],
					},
				],
			}),
			headers: { 'Content-Type': 'application/json' },
			method: 'POST',
		},
	);

	if (!response.ok || !response.body) {
		yield fallbackTemplate(prompt);
		return;
	}

	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	let buffer = '';

	while (true) {
		const { done, value } = await reader.read();

		if (done) {
			break;
		}

		buffer += value;
		const lines = buffer.split('\n');
		buffer = lines.pop() || '';

		for (const line of lines) {
			if (!line.startsWith('data: ')) {
				continue;
			}

			const data = line.slice(6).trim();

			if (!data || data === '[DONE]') {
				continue;
			}

			try {
				const parsed = JSON.parse(data) as {
					candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
				};
				const text = parsed.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');

				if (text) {
					yield text;
				}
			} catch {
				continue;
			}
		}
	}
}

function fallbackTemplate(prompt: string): string {
	const { clientId, text } = splitPrompt(prompt);

	return `<template for="append-message">
<?start for="append-message">
<div class="message message-user" data-client-id="${escapeAttribute(clientId)}">${escapeHtml(text)}</div>
<div class="message message-agent">I received your message. Configure GEMINI_API_KEY to stream model responses.</div>
<?marker for="append-message">
</template>`;
}

function splitPrompt(prompt: string): { clientId: string; text: string } {
	const match = prompt.match(/^([^:]+):\s*([\s\S]*)$/);

	if (!match) {
		return { clientId: '', text: prompt };
	}

	return { clientId: match[1], text: match[2] };
}

function sanitizeModelOutput(output: string): string {
	return output
		.replace(/<script\b[\s\S]*?<\/script>/gi, '')
		.replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, '')
		.replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, '')
		.replace(/\s+on[a-z]+\s*=\s*[^\s>]+/gi, '')
		.replace(/\s+(src|href)\s*=\s*["']https?:\/\/[^"']*["']/gi, '');
}

function escapeHtml(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function escapeAttribute(value: string): string {
	return escapeHtml(value);
}
