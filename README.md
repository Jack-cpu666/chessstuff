# Chess Academy
A responsive, independent chess practice studio for learners. Play against a weakened Stockfish bot, inspect legal moves and engine candidates, then get immediate feedback on your own moves. No accounts, API keys or external chess website integration.

## Deploy to Render
This standalone app is on the `chess-academy` branch of `Jack-cpu666/chessstuff`; the existing main branch is unchanged.

**Option A — Docker web service**
1. Open https://dashboard.render.com/ and choose **New > Web Service**.
2. Connect GitHub and select `Jack-cpu666/chessstuff`.
3. Set branch to **chess-academy**, language/runtime to **Docker**, leave root directory blank, Dockerfile path `./Dockerfile`, choose an available instance plan (free if offered).
4. Set health check path to `/health` in Advanced and click Deploy Web Service. Leave Docker Command blank.
5. Render installs Stockfish and Python dependencies, runs the integration tests during the image build, then starts Gunicorn. Open the assigned URL.

**Option B — Blueprint**
Create a Blueprint in Render and choose this repository and the chess-academy branch. Use the included root `render.yaml`; review the service settings and apply. Render free services may sleep and have a cold start.

## Local development
With Docker: `docker build -t chess-academy . && docker run --rm -p 10000:10000 chess-academy`, then open http://localhost:10000.
Without Docker: install Stockfish from your OS package manager, run `pip install -r requirements.txt`, set STOCKFISH_PATH to the executable if necessary, and run `python app.py`.

## Features
- Four bot settings, White or Black, tap/click and desktop drag-and-drop, promotion, castling, en passant, game result detection.
- Three engine candidates, selectable arrows, all legal moves, opening guide, principal variations and estimated evaluation bar.
- Post-move grading, alternative suggestions, heuristic coaching notes and estimated centipawn loss.
- Undo, board flip, browser-local resume, PGN export, session statistics.
- Stateless validated game history, bounded engine concurrency, no API credentials.
- Stockfish plays weaker on purpose; the coach uses full skill with a short search budget. Grading is approximate, not an official rating or a claim of optimal play. The opening guide is deliberately small. Starter also sometimes chooses a random legal move.

## Credits
Stockfish (GPL-3.0): https://stockfishchess.org/ and https://github.com/official-stockfish/Stockfish
python-chess (GPL-3.0+): https://github.com/niklasf/python-chess
Flask and Gunicorn are installed from PyPI. Chess pieces are system Unicode glyphs.
The Debian package supplies the Stockfish binary and its license notices; no third-party chess artwork is copied.

Training board: select Training board in the header to enter a focused full-width lesson layout. The coach bubble shows hints and move feedback; Back/Forward inspect game history without changing the live game. Exit training restores the full dashboard.

Performance: legal player moves are displayed optimistically on the client (including castling, promotion and en passant). The fast-turn endpoint returns the opponent reply without coaching calculations. Coaching and next hints load independently; stale hints are ignored. Stockfish analysis is cached for recently visited histories.

Live coach: turn on/off instructional explanations, select a suggested move or explore any legal move from a selected piece, step through up to six actual Stockfish PV plies, and return to the unchanged game. Browser-generated sound effects and optional device speech synthesis require user interaction and browser support. Explanations are generated from concrete board geometry and engine lines, not an LLM; tactical lines and evaluations are approximate.
