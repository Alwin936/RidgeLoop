# Ridge Loop

## What is where
- `web/`: the game. Static files, made for Vercel.
- `server/`: multiplayer, accounts and coins (Colyseus and PostgreSQL, Node 22.9 or newer). It needs a host that keeps WebSockets open.
- `DATABASE.md`: **how to connect your PostgreSQL database**, step by step.

## Run both on your computer
1. In `server/`: `npm install`, then `npm start` (port 2567).
2. In `web/`: `python3 -m http.server 8000`, then open http://localhost:8000 in two browser windows.
3. Press N in both. Choose Quick join, or make a private room and type its code in the other window.

Keep both windows visible: browsers pause hidden tabs, and a hidden player's car stops.

## Put it online
1. **Server first.** Push this project to GitHub. On Render, Railway, Fly.io or any Node host, make a service with root folder `server`, build command `npm ci` and start command `npm start` (there is also a Dockerfile). Add `DATABASE_URL` (see `DATABASE.md`). Check that `https://YOUR-SERVER/health` shows `{"ok":true,"saves":true}`.
2. **Game.** Import the same repository in Vercel with root directory `web`. Add the environment variable `MULTIPLAYER_URL` = `wss://YOUR-SERVER`, then deploy. Redeploy after changing it.
3. **Lock it down.** On the server set `ALLOWED_ORIGINS` to your Vercel address, for example `https://my-game.vercel.app`.

Run one copy of the server. Several copies would need Redis so they can find each other's rooms. Free plans often sleep, so the first join can take a minute.
Restarting the server closes every room.

## Coins and cars
- Everybody signs in first. A new player creates an account (username and password), then picks one free Starter (tier D) car. Every other car costs coins: 12,000 to 1,600,000 (`price` in `cars/cars.json`).
- Coins come mainly from races. Driving pays a payday of 200 coins for every 5 minutes spent above 20 mph, plus up to 200 for skills (near misses, drifts, jumps, high speed; lost in a crash). The figures are in `economy.json`.
- A race is open only to those who own a car of its tier, and only owned cars can be driven or raced. Sedans, coupes, hatchbacks and sports cars may race; SUVs, trucks and vans may not (`body` in `cars/cars.json`, `Cars.races`, and `race` in the server's `cars.json`).
- Distance is counted for each car separately.
- `window.GAME_CONFIG.admin=true` in `config.js` makes the test copy: all cars open and an Admin page. It only affects that browser copy. Never set it for the public site; the server ignores it anyway.

## How multiplayer works
- Your own car reacts at once (prediction) and its state goes to the server 25 times a second, in 29 bytes. A parked car sends once a second.
- The server checks speed, position and jumps, then shares only what changed: name, car, position, rotation, velocity, driving state. No models or map data.
- A refused move is corrected on your screen (reconciliation). Other cars are drawn a fraction of a second in the past, between received positions (interpolation).
- The server does not run the driving physics. It stops speeding and teleporting, not driving through walls by a modified game.
- A lost connection keeps your place for 30 seconds and reconnects by itself. An empty room keeps its code for 5 minutes.
- Traffic is shared while two or more players are in the same chunk, a square of 512 m (4 by 4 city blocks). The server picks one of them to simulate it; that computer streams the cars (about 3 kB/s) and the others show exactly those. In different chunks nothing is streamed and each player has their own traffic. Traffic can be switched off in the lobby.
- An online race runs in a room of its own (`server/src/RaceRoom.js`). The request is announced in every room. Players keep their seat in their own room and return to it, in the same place and car, when they leave the race. Computer cars fill the empty places; the host's computer drives them, and if the host leaves, another player's takes over. The server checks the car's tier and that every checkpoint is passed, and keeps the time.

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
| `cars.js`, `cars/` | 60 cars; `cars/cars.json` holds names, prices, tiers, power, weight, top speed, 0-60 time, braking distance and grip. The physics is worked out from these |
| `bank.js`, `economy.json` | Coins, owned cars, distance per car, skills, sign-in |
| `race.js` | Races: computer drivers, laps, results, online races, the Race page of the menu |
| `tracks.js`, `race/tracks.json` | The five circuits: land, track, fences, grandstands, lights |
| `relief.js` | Rock ledges, boulders and grass blades near the car |
| `pines.js` | Grows the pine trees |
| `world.js` | Shape of the land and the main mountain road |
| `warp.js` | Bends the city's square plan into curved streets with hills, and back |
| `sky.js` | Clock, weather, sky, rain and snow, road surface |
| `lights.js` | Where each car's lamps are and how they glow, light beams, street lamps |
| `spray.js` | Tyre spray, snow powder, raindrops on the ground |
| `tex.js`, `tex/` | Grass, soil, rock, snow, asphalt and mulch pictures |
| `solid.js` | Collision shapes: wraps models in outlines, resolves crashes, lets the car land on things |
| `leaves.js` | Bushes that burst into leaves and grow back |
| `menu.js`, `menu/` | Pause menu, car picker and their pictures |
| `traffic.js` | Mountain, country and city traffic, traffic lights |
| `map.js` | Minimap and full map |
| `hud.js` | Rev counter, session/player panel, callouts |
| `net.js` | All multiplayer code: connection, other cars, name tags, lobby |
| `config.js`, `build-config.mjs`, `vercel.json` | Server address, filled in from `MULTIPLAYER_URL` when Vercel builds |
| `vendor/colyseus.js` | Colyseus browser library, loaded only when someone goes online |
| `city/city.js` | City loading and unloading, drawing, collisions |
| `city/map.json`, `city/registry.json`, `city/chunks.json` | City, road and house layout (written by the scripts below) |
| `gen.py`, `tracks.mjs`, `roads.mjs`, `warp.mjs`, `far.json` | Rebuild the layout; they overwrite hand edits to those JSON files |
| `textures.py` | Remakes the pictures in `tex/` (needs numpy, scipy, Pillow) |

## Tuning
- A car's top speed: change `mph` in `cars/cars.json` (folder version only).
- How good the computer drivers are: `LEVEL` in `race.js` (share of grip, brakes and power used).
- Shape of a circuit: its corner points in `tracks.mjs`; run `node tracks.mjs && node roads.mjs && node warp.mjs`, then copy the new checkpoints to `server/src/tracks.json`.
- Size of the shared traffic squares: `chunk` in `server/src/config.js`. How long an online race waits for players: `RACE_WAIT_SECONDS`.
- Traffic amount: `BUSY` and `BASE` (city), `RURAL` and `ALPINE` (open roads) in `traffic.js`.
- How rare cars are: `odds` in `traffic.js`; which car is in which tier: `tier` in `cars/cars.json`.
- Bends and hills of the city: the `field(...)` and `pull(...)` numbers in `warp.mjs`, then run it as below.
- Length of a day: `DAY`, `RISE` and `SET` in `sky.js`. Rain chance: `type` in `sky.js`.
- Detail of nearby buildings: `BUDGET` in `city/city.js`.
- Airtime: the `9.81*1.25` in `step()` in `index.html`.

## Add buildings
1. Put the `.glb` in `city/assets`. Keep it low-poly: far away it is drawn in full.
2. Add a line to `EXTRA` in `gen.py`.
3. Run `python3 gen.py && node tracks.mjs && node roads.mjs && node warp.mjs` in `web/`.

## Not done or not tested
- Hyundai Kona Limited is not in the game: its file never arrived.
- Frame rate on real hardware and a physical controller are untested (tests used headless software rendering).
- Power, weight, braking and grip figures of the cars are typical published values or estimates. 0-60 times are estimates. Where the speed chart gave a range, the stock figure is used (Cybertruck 112, Model S Plaid 163).
- Traffic does not change lanes, so it queues behind a car stopped in its lane.
- Keep it non-commercial: several cars are CC NC. Some models are under Sketchfab Standard or "Free Standard" licences, and their files can be extracted from a web game. Check those licences before publishing.

## Collision shapes

`city/hits.json` (buildings) and the `hit` lists in `cars/cars.json` (cars) hold shapes measured from the models. Street furniture is measured in the browser. A new building without an entry in `hits.json` is measured the first time you get close. In the test copy (`admin` in `config.js`), Admin, Hitboxes or the B key shows all shapes; players do not have this.
