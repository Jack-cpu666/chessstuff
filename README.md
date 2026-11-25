# Knightshift

A local chess opponent and screen-board reader. All capture, piece matching and engine search run in your browser on your PC. The Node server only serves local files and binds to `127.0.0.1`.

## Start on Windows

Double-click **start.bat**, or run:

```powershell
npm start
```

Open **http://127.0.0.1:3210**. Node.js 20+ is required. No package installation, API key, account, Python, or internet connection is required. Leave the server terminal open; Ctrl+C stops it.

If the port is occupied:

```powershell
$env:PORT = '3211'
npm start
```

## Play the bot

Click a piece and a destination square. Legal destinations are marked. Choose your side, the thinking time, and one of four strength presets. The bot automatically replies. Both sides mode allows manual exploration. Promotion opens a choice of all four pieces.

Inaccuracy adds a chance of choosing a weaker root candidate within a bounded score-loss budget; each strength preset also has its own variation. Full strength with 0% inaccuracies always selects the highest-scoring move found. The percentage is an added variation probability, not an Elo rating or a guaranteed blunder rate. Obvious forced mate losses are excluded from varied choices.

The engine panel distinguishes the **top engine move** from the **bot choice**. The arrow shows the bot choice. Evaluations are from White's perspective. Undo cancels a pending search and reverses a complete player/bot exchange when possible. Export PGN saves a game; FEN imports/exports a single position.

## Share an external board

1. Open **Shared board** and click **Share screen** in Chrome or Edge on this localhost URL.
2. In the browser picker, choose the window or tab containing the board. The browser requires you to grant permission every time; it cannot be silently selected by the app.
3. Drag from one board corner to the opposite corner. Select the 8 × 8 playing area, excluding surrounding coordinates and borders. The crop is constrained to a square.
4. Set which color is at the bottom and whose turn it is. Use **Use detected position** after checking the crop and recognition confidence.
5. The app displays the confirmed position and searches for candidate moves. Once confirmed, a stable frame matching exactly one legal move updates automatically.

Move the pieces in the original board yourself. This app does not click other applications. Opponents can also play the bot directly inside the app. Internet multiplayer, remote video broadcast, and automatic external moves are not implemented.

**Upload image** provides the same crop-and-read flow for screenshots without screen sharing. Images are processed locally and never uploaded to the server. Stop releases all capture tracks. Changing modes also stops screen sharing.

## Recognition limits

- Templates use the twelve existing **Neo** PNGs in `peases/`. Other piece themes are not supported. Recognition is approximate; highlights, animation, arrows, low resolution and an inaccurate crop can reduce confidence.
- Frames are checked about once every 900 ms. Automatic updates wait for two matching frames and zero uncertain squares. A manually requested read can skip the frame-settling wait, but still respects uncertainty.
- A first capture needs confirmation. Unrecognized jumps need another confirmation. If the shared surface changes resolution, select the area again. If the board moves inside a same-size window, reselect it manually.
- Screenshots cannot reveal castling rights, en passant, move counters, or reliably infer whose turn it is. New imported positions default to no castling or en passant, except the exact starting layout. Use the FEN editor to restore that information. Legal move tracking preserves it afterward.
- Captured repetition history is only known from the moment the position is confirmed.

## Engine and verification

This project includes its own JavaScript alpha-beta engine, iterative deepening, quiescence, transposition caching, move ordering and position evaluation. It is **not Stockfish** and does not claim master strength or guaranteed best play. Thinking time and hardware determine search depth. Search runs in a separate worker and is cancelled when the position or controls change.

```powershell
npm test
```

Tests cover standard perft positions, special moves, checkmate/stalemate, draws, FEN validation, engine mate finding, time budget, self-play, bounded bot variation, and all twelve existing images on both board colors.

Reference: [MDN Screen Capture API](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia).

Piece assets were already present in this project. The existing `download.py` identifies their origin as Chess.com's Neo theme. Check the asset owner's terms before redistributing those images.
