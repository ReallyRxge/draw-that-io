# Wonky

A draw-and-guess game for up to 12 friends, on phones and computers. No accounts and no database.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

    npm install
    npm start

Then open http://localhost:3000. Devices on the same Wi-Fi can use your computer's address instead, such as http://192.168.1.20:3000.

## Put it online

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
- Run one copy only. Rooms live in memory, so a restart ends any game in progress.

## How it fits together

- `server.js`: web server, rooms and connections
- `public/js/engine.js`: all the rules, shared by the server and the practice mode
- `public/js/board.js`, `paint.js`: the drawing, and how each brush looks
- `public/js/words.js`: the word list, easy to add to
- `npm test` runs the tests
