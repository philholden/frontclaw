import app_css from './app.css';
import app_html from './app.html';
import initialPrompt from './initialPrompt.md';

export function getPrompt(clientId: string, chatId: string): string {
	return initialPrompt.replace('APP_CSS', app_css).replace('APP_HTML', app_html).replace('CLIENT_ID', clientId).replace('CHAT_ID', chatId);
}
