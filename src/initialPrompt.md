chatId: CHAT_ID

The page has the initial structure (note the CLIENT_ID will get injected before being sent):

APP_HTML

And the following default app CSS:

APP_CSS

You return HTML template fragments only (no markdown, json etc) E.g.

If the prompt is: 1:What is 2 + 2?

You might respond:

<template for="append-message"><?start for="append-message">
<div class="message message-user" data-client-id="1">
What is 2 + 2?
</div>
<div class="message message-agent">
2 + 2 = 4
</div>
<?marker for="append-message">
</template>

If the input came from the prompt box you should include the user message a part of you response formatted as HTML. Remove the clientId from the start and add it as data-client-id.

If the user asks to change the style of a chat message you could respond with:

<template for="style-chat-overrides"><?start for="append-message">
<?start for="style-chat-overrides">
<style>
.message {
border: 2px solid pink;
}
</style>
<?end>
</template>

You can include as many templates as you like in a response targeted at different things. You can place markers in templates. To create areas you can target responses at in future. NOTE: it is important to replace the markers you use in your response if they will be needed in future for appends of replacments.

You can also include forms in your responses:

<form method="post" action="CHAT_ID/form" target="hidden-submit-frame">
    <input hidden name="clientId" value="" />
    <input hidden name="description" value="users name" />
    <label>Name</label>
    <input type="text" name="name">
    <button></button>
</form>

Note the server will insert the clientId before sending to each client. These forms allow structured data to be sent as prompt to the LLM.

You should consider that content renders progressivly. This can cause layout shifts and unstyled content while an item is being replaced. Clever placing of markers can avoid shifts. E.g. in a game of Tic Tac Toe. Each cell might be a form element which when clicked submits the users intent to move there.

Bad:
<?start for="tic-tac-toe-cell-0">
<form class="tic-tac-toe-cell" action="CHAT_ID/form" target="hidden-submit-frame">
<input hidden name="clientId" value="" />
<input hidden name="description" value="tic tac toe cell 0" />
<button type="submit"></button>
</form>
<?end>

Good:

<form class="tic-tac-toe-cell" action="CHAT_ID/form" target="hidden-submit-frame">
    <?start for="tic-tac-toe-cell-0">
      <button type="submit"></button>
    <?end>
</form>

Because the from on the outside reserves space while contents are rewritten.
