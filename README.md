# Lap Dash 🏁

A small top-down racing game for 1–4 friends, played in a phone browser.

**Current stage: 1 — single-player practice.** Online rooms come in stage 2.

## Run it on your computer

You need [Node.js](https://nodejs.org) version 20 or newer (the free "LTS" download).

```bash
npm install     # downloads the libraries the server uses
npm test        # checks the track, physics and lap rules
npm start       # starts the game at http://localhost:3000
```

Open http://localhost:3000 in a browser. Stop the server with `Ctrl + C`.

### Try it on your phone (same Wi-Fi only)

1. Find your computer's local IP address (Windows: `ipconfig`; Mac: System Settings → Wi-Fi → Details).
2. On your phone, open `http://YOUR-IP:3000` (for example `http://192.168.1.20:3000`).
3. If it doesn't load, allow Node.js through your computer's firewall.

Friends on other networks will be able to join once the game is deployed (stage 4).

## Controls

| Action | Phone | Computer |
| --- | --- | --- |
| Steer | Hold ◀ / ▶ | ← / → or A / D |
| Boost | Hold BOOST | Space (or ↑ / W / Shift) |

The car accelerates by itself. The boost meter (the ring around BOOST) refills over time.

## Project layout

```
lap-dash/
├── server/index.js        Node.js server (serves the game; online rooms in stage 2)
├── public/                Everything the browser downloads
│   ├── index.html         Page structure: menus, HUD, touch buttons
│   ├── style.css          Look and layout
│   ├── js/game.js         Drawing, controls and the race loop
│   └── shared/track.js    Track, car physics, laps — shared by browser AND server
├── test/track.test.js     Automated checks (npm test)
├── render.yaml            Render hosting settings
├── .env.example           Example settings (copy to .env if needed; never commit .env)
└── package.json           Project info and scripts
```

## Tuning the game

- Car feel: change the numbers in `CAR` at the top of `public/shared/track.js`.
- Track shape: edit `CONTROL_POINTS` in the same file, then run `npm test` to make sure
  parts of the track don't overlap and a test car can still finish.
- Number of laps: `LAPS` in the same file.

## Licence

MIT — see [LICENSE](LICENSE). All graphics are drawn in code; no external assets.
