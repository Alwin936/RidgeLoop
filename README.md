# Ridge Loop

## What is where
- `web/`: the game. Static files, made for Vercel.
- `server/`: the multiplayer server (Colyseus, Node 22.9 or newer). It needs a host that keeps WebSockets open.

## Run both on your computer
1. In `server/`: `npm install`, then `npm start` (port 2567).
2. In `web/`: `python3 -m http.server 8000`, then open http://localhost:8000 in two browser windows.
3. Press N in both. Choose Quick join, or make a private room and type its code in the other window.

Keep both windows visible: browsers pause hidden tabs, and a hidden player's car stops.

## Put it online
1. **Server first.** Push this project to GitHub. On Render, Railway, Fly.io or any Node host, make a service with root folder `server`, build command `npm ci` and start command `npm start` (there is also a Dockerfile). Check that `https://YOUR-SERVER/health` shows `{"ok":true}`.
2. **Game.** Import the same repository in Vercel with root directory `web`. Add the environment variable `MULTIPLAYER_URL` = `wss://YOUR-SERVER`, then deploy. Redeploy after changing it.
3. **Lock it down.** On the server set `ALLOWED_ORIGINS` to your Vercel address, for example `https://my-game.vercel.app`.

Run one copy of the server. Several copies would need Redis so they can find each other's rooms. Free plans often sleep, so the first join can take a minute.
Restarting the server closes every room.

## How multiplayer works
- Your own car reacts at once (prediction) and its state goes to the server 25 times a second, in 29 bytes. A parked car sends once a second.
- The server checks speed, position and jumps, then shares only what changed: name, car, position, rotation, velocity, driving state. No models or map data.
- A refused move is corrected on your screen (reconciliation). Other cars are drawn a fraction of a second in the past, between received positions (interpolation).
- The server does not run the driving physics. It stops speeding and teleporting, not driving through walls by a modified game.
- A lost connection keeps your place for 30 seconds and reconnects by itself. An empty room keeps its code for 5 minutes.
- Traffic cars are not shared: each player has their own, though the lights match. Each game's traffic brakes for every player. Traffic can be switched off in the lobby.

Server settings are listed in `server/.env.example`. Tests: `npm test` in `server/`.

## Controls
| | Keyboard | Xbox controller |
|---|---|---|
| Drive | WASD or arrows, Space handbrake | RT, LT, left stick, A |
| Change car | G, then arrows and Enter | D-pad left/right, then D-pad and A |
| Full map | M, or click the minimap | View |
| Multiplayer | N | |
| Camera, reset, menu | C, R, Esc | Y, B, Menu |

## Files in web/
| File | What it does |
|---|---|
| `index.html` | World, driving physics, menus |
| `cars.js`, `cars/` | 24 cars; `cars/cars.json` holds names, top speeds and 0-60 times |
| `world.js` | Shape of the land and the main mountain road |
| `sky.js` | Clock, weather, sky, rain and snow, wet roads, all lamps |
| `traffic.js` | Mountain, country and city traffic, traffic lights |
| `map.js` | Minimap and full map |
| `hud.js` | Rev counter, session/player panel, callouts |
| `net.js` | All multiplayer code: connection, other cars, name tags, lobby |
| `config.js`, `build-config.mjs`, `vercel.json` | Server address, filled in from `MULTIPLAYER_URL` when Vercel builds |
| `vendor/colyseus.js` | Colyseus browser library, loaded only when someone goes online |
| `city/city.js` | City loading and unloading, drawing, collisions |
| `city/map.json`, `city/registry.json`, `city/chunks.json` | City, road and house layout (written by the two scripts below) |
| `gen.py`, `roads.mjs`, `far.json` | Rebuild the layout; they overwrite hand edits to those JSON files |

## Tuning
- A car's top speed: change `mph` in `cars/cars.json` (folder version only).
- Traffic amount: `BUSY` and `BASE` (city), `RURAL` and `ALPINE` (open roads) in `traffic.js`.
- Length of a day: `DAY`, `RISE` and `SET` in `sky.js`. Rain chance: `type` in `sky.js`.
- Detail of nearby buildings: `BUDGET` in `city/city.js`.
- Airtime: the `9.81*1.25` in `step()` in `index.html`.

## Add buildings
1. Put the `.glb` in `city/assets`. Keep it low-poly: far away it is drawn in full.
2. Add a line to `EXTRA` in `gen.py`.
3. Run `python3 gen.py && node roads.mjs` in `web/`.

## Not done or not tested
- Hyundai Kona Limited is not in the game: its file was not attached.
- Frame rate on real hardware and a physical controller are untested (tests used headless software rendering).
- 0-60 times are estimates. Where the speed chart gave a range, the stock figure is used (Cybertruck 112, Model S Plaid 163).
- Traffic does not change lanes, so it queues behind a car stopped in its lane.
- Keep it non-commercial: several cars are CC NC. Some models are under Sketchfab Standard or "Free Standard" licences, and their files can be extracted from a web game. Check those licences before publishing.
