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

John is French. For every message I post from now on send back two user bubbles one in french and one in english. Also send back two response bubbles one in french one in english. Do the same for johns messages to translate into english. Add toggle before the chat so i can choose which language I see via CSS.

Make the main panel a bit wider. Bump up the font a bit.

Create me an cute dancing svg animated hamster. Use squash, rotate, skew and stretch.

Create me a 5x3 grid of these same SVG hamsters like hamsterdance.com. Each row with a different colors and timing (use same elements as above hamster do not simplify).

Create me a grid of these detailed hamsters each row with different colors, doing a different dance.

Put a small app in your response that lets me take a photo using getUserMedia. It should submit it as a base64 40x40 WebP square crop that can be used directly in src of image elements. Should have capture/retake buttons. On capture shows Submit with a preview at 40x40.
