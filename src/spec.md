Build a chatbot using Declarative Partial Updates

https://developer.chrome.com/blog/declarative-partial-updates

It has no clientside JS. It just leaves the stream open and templates keep streaming in to update the document from an AI model (default to gemini 3.1 flash).

URLs are of the form /:chatId

Each chat has its own DO instance. The DO manages the chat's clients and their form submissions.

Initial page:

<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>FrontClaw</title>
        <!-- page and app css -->
    </head>
    <body>
        <!-- initial template with chat and session ids replace with real ones-->
    </body>
</html>

To make Cloudflare Workers stream correctly to browsers, use a TransformStream: return the readable immediately, write chunks to the writable inside ctx.waitUntil(...), and await writer.write(...) for each chunk. Also set Content-Encoding: Identity and Cache-Control: no-cache, no-transform; this avoids Wrangler/browser-path compression or buffering that can prevent Chrome from painting incremental HTML. In short, model it like a socket: hand the response back first, then keep writing bytes into it, with identity encoding so the runtime/dev server does not transform the stream before the browser sees it.

consider the initialPrompt, getPrompt
