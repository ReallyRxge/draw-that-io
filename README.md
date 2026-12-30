# Wonky

A draw-and-guess game for up to 12 friends, on phones and computers. No accounts and no database.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

    npm install
    npm start

Then open http://localhost:3000. Devices on the same Wi-Fi can use your computer's address instead, such as http://192.168.1.20:3000.

## Put it online

### Cloudflare Workers (free)

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), go to **Workers & Pages** and create an application from a GitHub repository.
2. Choose this repo. Keep the name `draw-that-io`, which has to match `wrangler.jsonc`.
3. Leave the build command empty and the deploy command as `npx wrangler deploy`, then deploy.

Each push to `main` then updates the game, which starts a new game server. Finish your game first: nobody can join or get back into a room from before the update. To try it on Cloudflare's engine locally, run `npx wrangler dev`. It may ask you to log in, because the AI help always runs on Cloudflare.

The AI help uses Cloudflare's free daily allowance and keeps every answer, so each word is only asked about once, plus up to two more guidelines if someone asks for another. On the free plan it stops for the day when the allowance runs out and is never charged.

### Render

[Deploy to Render](https://render.com/deploy?repo=https://github.com/ReallyRxge/draw-that-io) for free. The settings are in `render.yaml`.

### Wispbyte (free, no card)

1. Create a free **Node.js** server at https://wispbyte.com/client.
2. Import this repo from GitHub, or upload its files so that `index.js` is at the top level.
3. Leave the startup file as `index.js` and start the server. It installs what it needs.
4. The game is at `http://` followed by the server's **Address**, shown in Console under Server info.
5. Log in to Wispbyte at least every 14 days, or the free server may be stopped.

### Anywhere else

It runs anywhere that runs Node.js **and gives you a public web address or an open port**. It must support WebSockets.

- Build command: `npm install`. Start command: `npm start`.
- Port: it uses the `PORT` (or `SERVER_PORT`) the host sets, otherwise 3000.
- Health check: `/health`.
- On Node.js hosts, run one copy only. Rooms live in memory, so a restart ends any game in progress.

## How it fits together

- `rooms.js`: rooms and who is in them
- `server.js` runs it on Node.js, `worker.js` runs it on Cloudflare
- `public/js/engine.js`: all the rules, shared by the server and the practice mode
- `public/js/board.js`, `paint.js`: the drawing, and how each brush looks
- `public/js/pieces.js`: works out the separate pieces of a drawing for the Select tool
- `public/js/shapes.js`: the line, rectangle, circle and triangle tools
- `public/js/menu.js`: the menu that opens when the Brush or Shape button is held
- `public/js/music.js`: the background music, played by the page itself
- `public/js/gallery.js`: the drawings shown at the end of a game
- `public/js/words.js`: the word list, easy to add to
- `help.js`: the artist's AI help (Cloudflare only). `public/js/guide.js` turns its picture into a dotted guideline
- `npm test` runs the tests
