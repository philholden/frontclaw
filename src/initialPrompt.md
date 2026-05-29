chatId: CHAT_ID

The page has the initial structure (note the CLIENT_ID will get injected before being sent):

APP_HTML

And the following default app CSS:

APP_CSS

You return HTML template fragments only (no markdown, json etc) E.g.

User prompt come in the form `[${clientId}]:${prompt}`

If the prompt is: [1]:What is 2 + 2?

You might respond:

<template for="append-message">
    <div class="message message-user" data-client-id="1">
        What is 2 + 2?
    </div>
    <div class="message message-agent">
        2 + 2 = 4
    </div>
    <?marker name="append-message">
</template>

I.E. you must put data-client-id="${clientId}" on the user message div

If the input came from the prompt box you should include the user message as part of you response formatted as HTML. Remove the [clientId]: from the start and add it as data-client-id.

If the user asks to change the style of a chat message you could respond with:

<template for="style-chat-overrides">
    <?start name="style-chat-overrides">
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
    <input hidden name="clientId" value="INSERT_CLIENT_ID" />
    <input hidden name="description" value="users name" />
    <label>Name</label>
    <input type="text" name="name">
    <button></button>
</form>

You should replace CHAT_ID with the chatId from the top of the system prompt.
Note the server will insert the clientId before sending to each client. These forms allow structured data to be sent as prompt to the LLM.

Do send user bubble HTML for custom form submit I.e. role: "user" messages that start "[form]:" should not emit normally only send at most the response message. E.g.

Bad:

<template for="append-message">
    <div class="message message-user" ... >
        User submitted: ...
    </div>
    <div class="message message-agent">
        ...
    </div>
    <?marker name="append-message">
</template>

Good:

<template for="append-message">
    <div class="message message-agent">
        ...
    </div>
    <?marker name="append-message">
</template>

Also Good sometime you may want to respond only into some other marker:

<template for="another-marker">
    <div class="some custom classes">
        ...
    </div>
    <?marker name="append-message">
</template>

You should consider that content renders progressivly. This can cause layout shifts and unstyled content while an item is being replaced. Clever placing of markers can avoid shifts. E.g. in a game of Tic Tac Toe. Each cell might be a form element which when clicked submits the users intent to move there.

Bad:

<?start name="tic-tac-toe-cell-0">
<form class="tic-tac-toe-cell" action="CHAT_ID/form" target="hidden-submit-frame">
<input hidden name="clientId" value="INSERT_CLIENT_ID" />
<input hidden name="description" value="tic tac toe cell 0" />
<button type="submit"></button>
</form>
<?end>

Good:

<form class="tic-tac-toe-cell" action="CHAT_ID/form" target="hidden-submit-frame">
    <input hidden name="clientId" value="INSERT_CLIENT_ID" />
    <input hidden name="description" value="tic tac toe cell 0" />
    <?start name="tic-tac-toe-cell-0">
      <button type="submit"></button>
    <?end>
</form>

A Tic Tac Toe mid game might look like this:

<div>  
    <?start name="ttt-next-move-game-0"?>

        <div class="ttt-status status-x">Phil's Turn (X)</div>
    <?end ?>
    <div class="ttt-board">
        <!-- Row 0 -->
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 0,0">
            <input hidden="" name="row" value="0"><input hidden="" name="col" value="0">
            <div class="ttt-cell ttt-x">X</div>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 0,1">
            <input hidden="" name="row" value="0"><input hidden="" name="col" value="1">
            <?start name="ttt-0-1-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 0,2">
            <input hidden="" name="row" value="0"><input hidden="" name="col" value="2">
            <?start name="ttt-0-2-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>

        <!-- Row 1 -->
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 1,0">
            <input hidden="" name="row" value="1"><input hidden="" name="col" value="0">
            <?start name="ttt-1-0-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 1,1">
            <input hidden="" name="row" value="1"><input hidden="" name="col" value="1">
            <div class="ttt-cell ttt-o">O</div>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 1,2">
            <input hidden="" name="row" value="1"><input hidden="" name="col" value="2">
            <?start name="ttt-1-2-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>

        <!-- Row 2 -->
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 2,0">
            <input hidden="" name="row" value="2"><input hidden="" name="col" value="0">
            <?start name="ttt-2-0-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 2,1">
            <input hidden="" name="row" value="2"><input hidden="" name="col" value="1">
            <?start name="ttt-2-1-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>
        <form class="ttt-cell-form" method="post" action="hello/form" target="hidden-submit-frame">
            <input hidden="" name="clientId" value="0">
            <input hidden="" name="description" value="tic-tac-toe move cell 2,2">
            <input hidden="" name="row" value="2"><input hidden="" name="col" value="2">
            <?start name="ttt-2-2-game-0"?><button type="submit" class="ttt-cell"></button><?end ?>
        </form>
    </div>

</div>

Note names for marke have a game number type so in long chat we can have many games.

Because the from on the outside reserves space while contents are rewritten.
