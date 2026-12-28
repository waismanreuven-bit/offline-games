# Offline Games with online play

One small Node server (no dependencies) that serves the game and runs matchmaking.
Anyone who opens your public link can play Tic Tac Toe, Four in a Row or Chess online.
The server checks every move, so players can't cheat.

## Run it on your computer
    node server.js        # then open http://localhost:3000 in two windows

## Put it online (pick one)
1. **Render (free):** push this folder to a GitHub repo, then in Render choose New > Blueprint and select the repo. It reads `render.yaml`. Your link is `https://<name>.onrender.com`.
2. **Railway / Fly.io / any Docker host:** deploy this folder; the `Dockerfile` is ready. Set nothing else.
3. **Any VPS:** `PORT=80 node server.js` (Node 18+).

## Notes
- Matches live in memory, so a restart ends live games. Keep to a single instance.
- Free hosts sleep when idle; the first visit after a pause takes about 30 seconds.
- Accounts on the sign-up screen are still a local demo; online play works for guests and "accounts" alike.
- Limits: 60 requests per 10 seconds per IP; matches expire after 30 minutes idle.

## Start automatically on Windows
Install Node.js, keep this folder somewhere permanent, then double-click `install-autostart.bat`.
It runs the server hidden at every login. Open http://localhost:3000. Run `remove-autostart.bat` to undo.
