import { DurableObject } from 'cloudflare:workers';
import appStyles from './app.css';
import appHtml from './app.html';
import { getPrompt } from './getPrompt';
import pageStyles from './page.css';

type AppEnv = Env & {
	AI?: Ai;
	CLOUDFLARE_ACCOUNT_ID?: string;
	CLOUDFLARE_API_TOKEN?: string;
	CLOUDFLARE_AI_GATEWAY_ID?: string;
	CLOUDFLARE_AI_GATEWAY_MODEL?: string;
	GEMINI_API_KEY?: string;
	GEMINI_MODEL?: string;
	MODEL_PROVIDER?: 'cloudflare-gateway' | 'workers-ai' | 'gemini-direct';
	WORKERS_AI_MODEL?: string;
};

type ChatRole = 'user' | 'assistant' | 'form';

type ChatMessage = {
	id: number;
	role: ChatRole;
	clientId: string;
	content: string;
	createdAt: number;
};

type LlmRole = 'system' | 'user' | 'assistant';

type LlmMessage = {
	role: LlmRole;
	content: string;
};

type DebugState = {
	messages: LlmMessage[];
	objectId: string;
	updatedAt: string;
};

type ReplayBlock = {
	clientId: string;
	html: string;
};

type ReplayConnection = {
	blocks: ReplayBlock[];
	nextIndex: number;
	writer: WritableStreamDefaultWriter<Uint8Array>;
};

type ClientConnection = {
	clientId: string;
	outputBuffer: string;
	writer: WritableStreamDefaultWriter<Uint8Array>;
};

const encoder = new TextEncoder();
const outputBufferSize = 64;
const streamHeaders = {
	'Cache-Control': 'no-cache, no-transform',
	'Content-Encoding': 'Identity',
	'Content-Type': 'text/html; charset=utf-8',
};

export class FrontClaw extends DurableObject<AppEnv> {
	private clients = new Map<string, ClientConnection>();
	private replays = new Map<string, ReplayConnection>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.ensureSchema();
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);

		if (request.method !== 'GET') {
			return new Response('Not found', { status: 404 });
		}

		if (url.pathname === '/connect') {
			const chatId = url.searchParams.get('chatId');
			const clientId = url.searchParams.get('clientId');

			if (!chatId || !clientId) {
				return new Response('Missing chatId or clientId', { status: 400 });
			}

			const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
			const writer = writable.getWriter();
			this.clients.set(clientId, { clientId, outputBuffer: '', writer });

			void this.writeInitialPage(writer, chatId, clientId).catch(() => {
				this.clients.delete(clientId);
			});

			request.signal.addEventListener('abort', () => {
				this.clients.delete(clientId);
				void writer.close().catch(() => undefined);
			});

			return new Response(readable, { headers: streamHeaders });
		}

		if (url.pathname === '/replay') {
			const chatId = url.searchParams.get('chatId');
			const replayId = url.searchParams.get('replayId');

			if (!chatId || !replayId) {
				return new Response('Missing chatId or replayId', { status: 400 });
			}

			return this.startReplay(chatId, {
				delayMs: parseReplayDelay(url.searchParams.get('delay')),
				key: parseReplayKey(url.searchParams.get('key')),
				replayId,
				signal: request.signal,
			});
		}

		if (url.pathname === '/replay/next') {
			const advanced = await this.advanceReplay(url.searchParams.get('replayId') || '');
			return new Response(null, {
				headers: {
					'Cache-Control': 'no-store',
				},
				status: advanced ? 204 : 410,
			});
		}

		return new Response('Not found', { status: 404 });
	}

	async clearHistory(): Promise<void> {
		await this.ctx.storage.deleteAll();
		this.ensureSchema();
		this.setNextClientId(0);
		await this.broadcast(`<template for="append-message">
	<?start name="append-message">
	<?marker name="append-message">
</template>`);
		await this.flushClientOutputs();
	}

	async nextClientId(): Promise<string> {
		const clientId = this.getNextClientId();
		this.setNextClientId(clientId + 1);
		return String(clientId);
	}

	async getDebugState(chatId: string): Promise<DebugState> {
		return {
			messages: this.readLlmMessages(),
			objectId: chatId,
			updatedAt: this.getLlmUpdatedAt(),
		};
	}

	async submitPrompt(clientId: string, prompt: string, chatId = 'chat'): Promise<void> {
		const normalizedPrompt = prompt.trim();

		if (!normalizedPrompt) {
			return;
		}

		await this.addMessage('user', clientId, normalizedPrompt);
		await this.runModel(clientId, chatId, normalizedPrompt);
	}

	async submitForm(clientId: string, fields: Record<string, string>, chatId = 'chat'): Promise<void> {
		const description = fields.description?.trim() || 'form submission';
		const fieldText = Object.entries(fields)
			.filter(([key]) => key !== 'clientId')
			.map(([key, value]) => `${key}: ${value}`)
			.join('\n');
		const prompt = `${clientId}: ${description}\n${fieldText}`.trim();

		await this.addMessage('form', clientId, prompt);
		await this.runModel(clientId, chatId, formatFormPrompt(fields));
	}

	async getHistory(limit = 100): Promise<ChatMessage[]> {
		return this.readMessages(limit);
	}

	async startReplay(chatId: string, options: { delayMs: number; key: string | null; replayId: string; signal?: AbortSignal }): Promise<Response> {
		const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
		const writer = writable.getWriter();
		const blocks = replayBlocks(await this.readMessages(1000));

		void (async () => {
			try {
				await writer.write(encoder.encode(renderReplayShellStart(chatId, options.key, options.replayId)));

				if (options.key) {
					if (blocks[0]) {
						await writer.write(encoder.encode(injectReplayClientId(blocks[0].html, blocks[0].clientId)));
					}

					this.replays.set(options.replayId, {
						blocks,
						nextIndex: 1,
						writer,
					});

					options.signal?.addEventListener('abort', () => {
						this.replays.delete(options.replayId);
						void writer.close().catch(() => undefined);
					}, { once: true });
					return;
				}

				for (let index = 0; index < blocks.length; index++) {
					await writer.write(encoder.encode(injectReplayClientId(blocks[index].html, blocks[index].clientId)));

					if (index < blocks.length - 1 && options.delayMs > 0) {
						await sleep(options.delayMs);
					}
				}

				await writer.write(encoder.encode('\n\t</body>\n</html>'));
			} catch {
				this.replays.delete(options.replayId);
			} finally {
				if (!options.key) {
					await writer.close().catch(() => undefined);
				}
			}
		})();

		return new Response(readable, { headers: streamHeaders });
	}

	async advanceReplay(replayId: string): Promise<boolean> {
		const replay = this.replays.get(replayId);

		if (!replay) {
			return false;
		}

		const block = replay.blocks[replay.nextIndex];

		if (!block) {
			this.replays.delete(replayId);
			await replay.writer.write(encoder.encode('\n\t</body>\n</html>')).catch(() => undefined);
			await replay.writer.close().catch(() => undefined);
			return false;
		}

		try {
			await replay.writer.write(encoder.encode(injectReplayClientId(block.html, block.clientId)));
			replay.nextIndex += 1;
			return true;
		} catch {
			this.replays.delete(replayId);
			await replay.writer.close().catch(() => undefined);
			return false;
		}
	}

	private ensureSchema(): void {
		this.ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS messages (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				role TEXT NOT NULL,
				client_id TEXT NOT NULL,
				content TEXT NOT NULL,
				created_at INTEGER NOT NULL
			);

			CREATE TABLE IF NOT EXISTS metadata (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS llm_messages (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				role TEXT NOT NULL,
				content TEXT NOT NULL,
				created_at INTEGER NOT NULL
			)
		`);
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
`),
		);
	}

	private async runModel(clientId: string, chatId: string, prompt: string): Promise<void> {
		this.ensureSystemMessage(clientId, chatId);
		this.addLlmMessage('user', prompt.startsWith('[form]:') ? prompt : formatClientPrompt(clientId, prompt));
		const llmMessages = this.readLlmMessages();
		let response = '';

		for await (const chunk of streamModelResponse(this.env, llmMessages)) {
			const safeChunk = normalizeModelOutput(sanitizeModelOutput(chunk), clientId);

			if (!safeChunk) {
				continue;
			}

			response += safeChunk;
			await this.broadcast(safeChunk);
		}
		await this.flushClientOutputs();

		if (response) {
			await this.addMessage('assistant', clientId, response);
			this.addLlmMessage('assistant', response);
		}
	}

	private async broadcast(chunk: string): Promise<void> {
		const staleClientIds: string[] = [];

		await Promise.all(
			[...this.clients.values()].map(async (client) => {
				try {
					const html = this.prepareClientOutput(client, chunk);

					if (html) {
						await client.writer.write(encoder.encode(html));
					}
				} catch {
					staleClientIds.push(client.clientId);
				}
			}),
		);

		for (const clientId of staleClientIds) {
			this.clients.delete(clientId);
		}
	}

	private async flushClientOutputs(): Promise<void> {
		const staleClientIds: string[] = [];

		await Promise.all(
			[...this.clients.values()].map(async (client) => {
				if (!client.outputBuffer) {
					return;
				}

				try {
					await client.writer.write(encoder.encode(this.injectClientId(client.outputBuffer, client.clientId)));
					client.outputBuffer = '';
				} catch {
					staleClientIds.push(client.clientId);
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

	private prepareClientOutput(client: ClientConnection, chunk: string): string {
		const output = this.injectClientId(client.outputBuffer + chunk, client.clientId);

		if (output.length <= outputBufferSize) {
			client.outputBuffer = output;
			return '';
		}

		const readyLength = output.length - outputBufferSize;
		client.outputBuffer = output.slice(readyLength);
		return output.slice(0, readyLength);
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

	private ensureSystemMessage(clientId: string, chatId: string): void {
		const row = this.ctx.storage.sql.exec('SELECT COUNT(*) AS count FROM llm_messages').one() as { count: number };

		if (row.count > 0) {
			return;
		}

		this.addLlmMessage('system', getPrompt(clientId, chatId));
	}

	private addLlmMessage(role: LlmRole, content: string): void {
		const createdAt = Date.now();

		this.ctx.storage.sql.exec('INSERT INTO llm_messages (role, content, created_at) VALUES (?, ?, ?)', role, content, createdAt);
		this.setMetadata('llmUpdatedAt', new Date(createdAt).toISOString());
	}

	private readLlmMessages(): LlmMessage[] {
		return this.ctx.storage.sql
			.exec(
				`SELECT role, content
				FROM llm_messages
				ORDER BY id ASC`,
			)
			.toArray() as unknown as LlmMessage[];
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

	private countMessages(): number {
		const row = this.ctx.storage.sql.exec('SELECT COUNT(*) AS count FROM messages').one() as { count: number };
		return row.count;
	}

	private getNextClientId(): number {
		const rows = this.ctx.storage.sql.exec("SELECT value FROM metadata WHERE key = 'nextClientId'").toArray() as Array<{ value: string }>;
		const parsed = Number.parseInt(rows[0]?.value ?? '0', 10);

		return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
	}

	private setNextClientId(value: number): void {
		this.setMetadata('nextClientId', String(value));
	}

	private getLlmUpdatedAt(): string {
		return this.getMetadata('llmUpdatedAt') ?? '1970-01-01T00:00:00.000Z';
	}

	private getMetadata(key: string): string | undefined {
		const rows = this.ctx.storage.sql.exec('SELECT value FROM metadata WHERE key = ?', key).toArray() as Array<{ value: string }>;
		return rows[0]?.value;
	}

	private setMetadata(key: string, value: string): void {
		this.ctx.storage.sql.exec(
			`INSERT INTO metadata (key, value)
			VALUES (?, ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
			key,
			value,
		);
	}

	private injectIds(html: string, chatId: string, clientId: string): string {
		return html.replaceAll('CHAT_ID', escapeAttribute(chatId)).replaceAll('CLIENT_ID', escapeAttribute(clientId));
	}

	private injectClientId(html: string, clientId: string): string {
		return html.replaceAll('INSERT_CLIENT_ID', escapeAttribute(clientId));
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
			const stub = env.FRONT_CLAW.getByName(route.chatId);
			const clientId = await stub.nextClientId();
			const connectUrl = new URL('https://frontclaw.internal/connect');
			connectUrl.searchParams.set('chatId', route.chatId);
			connectUrl.searchParams.set('clientId', clientId);

			return stub.fetch(new Request(connectUrl.toString(), { signal: request.signal }));
		}

		if (request.method === 'GET' && route.kind === 'debug') {
			const debugState = await env.FRONT_CLAW.getByName(route.chatId).getDebugState(route.chatId);
			return renderDebugPage(url, debugState);
		}

		if (request.method === 'GET' && route.kind === 'replay') {
			const replayUrl = new URL('https://frontclaw.internal/replay');
			replayUrl.searchParams.set('chatId', route.chatId);
			replayUrl.searchParams.set('delay', String(parseReplayDelay(url.searchParams.get('delay'))));
			replayUrl.searchParams.set('replayId', newReplayId());

			const key = parseReplayKey(url.searchParams.get('key'));
			if (key) {
				replayUrl.searchParams.set('key', key);
			}

			return env.FRONT_CLAW.getByName(route.chatId).fetch(new Request(replayUrl.toString(), {
				signal: request.signal,
			}));
		}

		if (request.method === 'GET' && route.kind === 'replayNext') {
			const replayUrl = new URL('https://frontclaw.internal/replay/next');
			replayUrl.searchParams.set('replayId', url.searchParams.get('replayId') || '');

			return env.FRONT_CLAW.getByName(route.chatId).fetch(new Request(replayUrl.toString(), {
				signal: request.signal,
			}));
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
			const clientId = fields.clientId || 'unknown';

			await env.FRONT_CLAW.getByName(route.chatId).submitForm(clientId, fields, route.chatId);
			return new Response(null, { status: 204 });
		}

		if (request.method === 'POST' && route.kind === 'debugClear') {
			await env.FRONT_CLAW.getByName(route.chatId).clearHistory();
			return Response.redirect(new URL(`/${route.chatId}/debug`, url.origin).toString(), 303);
		}

		return new Response('Not found', { status: 404 });
	},
} satisfies ExportedHandler<AppEnv>;

function parseRoute(
	pathname: string,
):
	| { kind: 'home' }
	| { kind: 'chat'; chatId: string }
	| { kind: 'debug'; chatId: string }
	| { kind: 'debugClear'; chatId: string }
	| { kind: 'replay'; chatId: string }
	| { kind: 'replayNext'; chatId: string }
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

	if (parts.length === 2 && isSafeId(parts[0]) && parts[1] === 'debug') {
		return { kind: 'debug', chatId: parts[0] };
	}

	if (parts.length === 2 && isSafeId(parts[0]) && parts[1] === 'replay') {
		return { kind: 'replay', chatId: parts[0] };
	}

	if (parts.length === 3 && isSafeId(parts[0]) && parts[1] === 'replay' && parts[2] === 'next') {
		return { kind: 'replayNext', chatId: parts[0] };
	}

	if (parts.length === 3 && isSafeId(parts[0]) && parts[1] === 'debug' && parts[2] === 'clear') {
		return { kind: 'debugClear', chatId: parts[0] };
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

function newReplayId(): string {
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

function renderReplayShellStart(chatId: string, key: string | null, replayId: string): string {
	const body = injectReplayPageIds(appHtml, chatId, 'replay');

	return `<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>FrontClaw Replay ${escapeHtml(chatId)}</title>
		<script src="https://unpkg.com/template-for-polyfill"></script>
		<style>${pageStyles}</style>
		<style>${appStyles}</style>
	</head>
	<body>
		${body}
		<script>
			const scrollToReplayBottom = () => requestAnimationFrame(() => {
				document.documentElement.scrollTo({
					top: document.documentElement.scrollHeight,
					behavior: 'smooth'
				});
			});

			new MutationObserver(scrollToReplayBottom).observe(document.body, {
				childList: true,
				subtree: true
			});

			scrollToReplayBottom();
		</script>
		${key ? renderReplayKeyScript(chatId, key, replayId) : ''}
`;
}

function renderReplayKeyScript(chatId: string, key: string, replayId: string): string {
	const nextUrl = `/${chatId}/replay/next`;

	return `<script>
			(() => {
				const forwardKey = ${JSON.stringify(key)};
				const nextUrl = ${JSON.stringify(nextUrl)};
				const replayId = ${JSON.stringify(replayId)};
				let loading = false;
				let finished = false;

				const loadNext = async () => {
					if (loading || finished) {
						return;
					}

					loading = true;

					try {
						const response = await fetch(nextUrl + '?replayId=' + encodeURIComponent(replayId), {
							cache: 'no-store'
						});

						if (response.status === 410) {
							finished = true;
						}
					} finally {
						loading = false;
					}
				};

				document.addEventListener('keydown', (event) => {
					if (event.key === forwardKey) {
						event.preventDefault();
						void loadNext();
					}
				});
			})();
		</script>`;
}

function replayBlocks(messages: ChatMessage[]): ReplayBlock[] {
	return messages
		.filter((message) => message.role === 'assistant')
		.flatMap((message) => {
			return splitReplayMessage(message.content).map((html) => ({
				clientId: message.clientId,
				html,
			}));
		});
}

function splitReplayMessage(html: string): string[] {
	const agentStart = indexOfClassedElement(html, 'message-agent');

	if (agentStart <= 0 || indexOfClassedElement(html.slice(0, agentStart), 'message-user') === -1) {
		return [html];
	}

	return [
		`${html.slice(0, agentStart)}\n\t<?marker name="append-message">\n</template>`,
		`<template for="append-message">\n${html.slice(agentStart)}`,
	];
}

function indexOfClassedElement(html: string, className: string): number {
	const pattern = new RegExp(`<[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${escapeRegExp(className)}\\b`, 'i');
	const match = pattern.exec(html);
	return match?.index ?? -1;
}

function parseReplayDelay(value: string | null): number {
	if (!value) {
		return 1000;
	}

	const parsed = Number.parseInt(value, 10);

	if (!Number.isFinite(parsed)) {
		return 1000;
	}

	return Math.min(Math.max(parsed, 0), 60000);
}

function parseReplayKey(value: string | null): string | null {
	const key = value?.trim();

	if (!key) {
		return null;
	}

	return key.slice(0, 32);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

function injectReplayPageIds(html: string, chatId: string, clientId: string): string {
	return html.replaceAll('CHAT_ID', escapeAttribute(chatId)).replaceAll('CLIENT_ID', escapeAttribute(clientId));
}

function injectReplayClientId(html: string, clientId: string): string {
	return html.replaceAll('INSERT_CLIENT_ID', escapeAttribute(clientId));
}

function renderDebugPage(url: URL, state: DebugState): Response {
	const json = JSON.stringify(state, null, 2);
	const chatHref = new URL(`/${state.objectId}`, url.origin).toString();
	const replayHref = new URL(`/${state.objectId}/replay`, url.origin).toString();
	const clearAction = `/${state.objectId}/debug/clear`;

	return new Response(
		`<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>FrontClaw Debug ${escapeHtml(state.objectId)}</title>
		<style>
			:root {
				color-scheme: light dark;
				font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
			}

			body {
				margin: 0;
				padding: 24px;
				background: light-dark(#f8fafc, #0f172a);
				color: light-dark(#0f172a, #e2e8f0);
			}

			header {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 16px;
				margin-bottom: 20px;
			}

			h1 {
				font-size: 20px;
				margin: 0;
			}

			.actions {
				display: flex;
				gap: 8px;
				align-items: center;
			}

			a,
			button {
				border: 1px solid light-dark(#cbd5e1, #475569);
				border-radius: 6px;
				background: light-dark(#ffffff, #1e293b);
				color: inherit;
				cursor: pointer;
				font: inherit;
				padding: 8px 10px;
				text-decoration: none;
			}

			button {
				background: light-dark(#fee2e2, #7f1d1d);
				border-color: light-dark(#fecaca, #991b1b);
			}

			pre {
				white-space: pre-wrap;
				word-break: break-word;
				background: light-dark(#ffffff, #020617);
				border: 1px solid light-dark(#e2e8f0, #334155);
				border-radius: 8px;
				margin: 0;
				padding: 16px;
			}
		</style>
	</head>
	<body>
		<header>
			<h1>Debug: ${escapeHtml(state.objectId)}</h1>
			<div class="actions">
				<a href="${escapeAttribute(chatHref)}">Open chat</a>
				<a href="${escapeAttribute(replayHref)}">Replay</a>
				<form method="post" action="${escapeAttribute(clearAction)}">
					<button type="submit">Clear chat</button>
				</form>
			</div>
		</header>
		<pre>${escapeHtml(json)}</pre>
	</body>
</html>`,
		{
			headers: {
				'Cache-Control': 'no-store',
				'Content-Type': 'text/html; charset=utf-8',
			},
		},
	);
}

async function* streamModelResponse(env: AppEnv, messages: LlmMessage[]): AsyncIterable<string> {
	const provider = env.MODEL_PROVIDER || 'cloudflare-gateway';
	const fallbackPrompt = lastUserMessage(messages);

	if (provider === 'gemini-direct' && env.GEMINI_API_KEY) {
		yield* streamGeminiResponse(env, messages);
		return;
	}

	if (provider === 'workers-ai' && env.AI) {
		yield* streamWorkersAiResponse(env, messages);
		return;
	}

	if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
		yield* streamCloudflareGatewayResponse(env, messages);
		return;
	}

	if (env.GEMINI_API_KEY) {
		yield* streamGeminiResponse(env, messages);
		return;
	}

	yield fallbackTemplate(fallbackPrompt);
}

async function* streamCloudflareGatewayResponse(env: AppEnv, messages: LlmMessage[]): AsyncIterable<string> {
	const gatewayId = env.CLOUDFLARE_AI_GATEWAY_ID || 'default';
	const model = env.CLOUDFLARE_AI_GATEWAY_MODEL || 'google/gemini-3-flash';
	const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID || '')}/ai/run`;
	const response = await fetch(url, {
		body: JSON.stringify({
			input: cloudflareRunInputFromMessages(messages),
			model,
		}),
		headers: {
			Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN || ''}`,
			'Content-Type': 'application/json',
			'cf-aig-gateway-id': gatewayId,
		},
		method: 'POST',
	});

	if (!response.ok || !response.body) {
		console.warn('Cloudflare Gateway did not return a stream', {
			model,
			status: response.status,
			statusText: response.statusText,
			body: await response.text().catch(() => ''),
		});
		yield fallbackTemplate(lastUserMessage(messages));
		return;
	}

	const contentType = response.headers.get('Content-Type') || '';

	if (contentType.includes('text/event-stream')) {
		yield* parseSseTextStream(response.body);
		return;
	}

	yield extractTextFromPayload(await response.json().catch(() => undefined)) || fallbackTemplate(lastUserMessage(messages));
}

async function* streamWorkersAiResponse(env: AppEnv, messages: LlmMessage[]): AsyncIterable<string> {
	if (!env.AI) {
		yield fallbackTemplate(lastUserMessage(messages));
		return;
	}

	let stream: unknown;

	try {
		const model = env.WORKERS_AI_MODEL || '@cf/zai-org/glm-4.7-flash';
		stream = await env.AI.run(
			model,
			{
				messages,
				stream: true,
			},
			env.CLOUDFLARE_AI_GATEWAY_ID
				? {
						gateway: {
							id: env.CLOUDFLARE_AI_GATEWAY_ID,
						},
					}
				: undefined,
		);
	} catch {
		yield fallbackTemplate(lastUserMessage(messages));
		return;
	}

	if (stream instanceof ReadableStream) {
		yield* parseSseTextStream(stream);
		return;
	}

	yield extractTextFromPayload(stream) || fallbackTemplate(lastUserMessage(messages));
}

async function* streamGeminiResponse(env: AppEnv, messages: LlmMessage[]): AsyncIterable<string> {
	const model = env.GEMINI_MODEL || 'gemini-3-flash-preview';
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
								text: messages.map((message) => `${message.role}: ${message.content}`).join('\n\n'),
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
		console.warn('Gemini direct did not return a stream', {
			model,
			status: response.status,
			statusText: response.statusText,
			body: await response.text().catch(() => ''),
		});
		yield fallbackTemplate(lastUserMessage(messages));
		return;
	}

	yield* parseSseTextStream(response.body);
}

function lastUserMessage(messages: LlmMessage[]): string {
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i].role === 'user') {
			return messages[i].content;
		}
	}

	return '';
}

function formatClientPrompt(clientId: string, prompt: string): string {
	return `[${clientId}]:${prompt}`;
}

function formatFormPrompt(fields: Record<string, string>): string {
	return `[form]:${new URLSearchParams(fields).toString()}`;
}

function cloudflareRunInputFromMessages(messages: LlmMessage[]): {
	contents: Array<{ parts: Array<{ text: string }>; role: 'model' | 'user' }>;
} {
	return {
		contents: messages.map((message) => ({
			parts: [
				{
					text: message.role === 'system' ? `system: ${message.content}` : message.content,
				},
			],
			role: message.role === 'assistant' ? 'model' : 'user',
		})),
	};
}

async function* parseSseTextStream(stream: ReadableStream): AsyncIterable<string> {
	const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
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
				const text = extractTextFromPayload(JSON.parse(data));

				if (text) {
					yield text;
				}
			} catch {
				continue;
			}
		}
	}
}

function extractTextFromPayload(payload: unknown): string {
	if (!payload || typeof payload !== 'object') {
		return '';
	}

	const data = payload as {
		candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
		choices?: Array<{ delta?: { content?: string }; message?: { content?: string }; text?: string }>;
		response?: string;
		result?: unknown;
	};

	return (
		data.choices?.map((choice) => choice.delta?.content || choice.message?.content || choice.text || '').join('') ||
		data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') ||
		data.response ||
		extractTextFromPayload(data.result) ||
		''
	);
}

function fallbackTemplate(prompt: string): string {
	const { clientId, text } = splitPrompt(prompt);

	return `<template for="append-message">
	<?start name="append-message">
		<div class="message message-user" data-client-id="${escapeAttribute(clientId)}">${escapeHtml(text)}</div>
		<div class="message message-agent">I received your message, but the configured model provider did not return a stream. Check the Cloudflare Gateway, Workers AI, or Gemini direct settings.</div>
	<?marker name="append-message">
</template>`;
}

function splitPrompt(prompt: string): { clientId: string; text: string } {
	const match = prompt.match(/^\[([^\]]+)\]:\s*([\s\S]*)$/) ?? prompt.match(/^([^:]+):\s*([\s\S]*)$/);

	if (!match) {
		return { clientId: '', text: prompt };
	}

	return { clientId: match[1], text: match[2] };
}

function sanitizeModelOutput(output: string): string {
	// Do not sanitize content within <template> elements, as it may contain HTML that needs to be rendered as-is.
	return output;
}

function normalizeModelOutput(output: string, clientId: string): string {
	const escapedClientId = escapeRegExp(clientId);
	const userMessagePattern = new RegExp(
		`(<div\\b[^>]*class=["'][^"']*\\bmessage-user\\b[^"']*["'][^>]*data-client-id=["']${escapedClientId}["'][^>]*>\\s*)${escapedClientId}:\\s*`,
		'gi',
	);

	return output.replace(userMessagePattern, '$1');
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function escapeAttribute(value: string): string {
	return escapeHtml(value);
}
