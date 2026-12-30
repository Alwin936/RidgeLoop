# Connecting PostgreSQL

The game server (`server/`) talks to the database. The website on Vercel never does, so the database address goes **only** on the server host.

## Steps
1. **Create a database** (PostgreSQL 13 or newer) in the same region as your game server.
   - Neon's free plan keeps the data (1 GB) and sleeps when idle.
   - Render's free database is deleted after 30 days plus 14 days' grace, so use it only for a trial, or take a paid one.
2. **Copy the connection string.** It looks like `postgresql://user:password@host/database?sslmode=require`. On Neon take the direct one (without `-pooler`): this is one long-running server with its own small pool. On Render take the *internal* URL if the game server runs there too.
3. **Put it on the server host** as the environment variable `DATABASE_URL`. On Render: your server, Environment, Add.
4. **Deploy the server.** It makes the tables itself on the first start. The log says `database: ran 001_start.sql`.
5. **Check** `https://YOUR-SERVER/health`: it must show `{"ok":true,"saves":true}`. `false` means `DATABASE_URL` is missing.
6. **Set `ALLOWED_ORIGINS`** on the server to your site's address, e.g. `https://my-game.vercel.app`.
7. **Deploy the site** on Vercel with `MULTIPLAYER_URL` = `wss://YOUR-SERVER`, as before. A visitor now has to create an account or sign in, and then picks a free Starter car. Without a server and database nobody can sign in, and the site says so.

If the server log complains about a certificate, add `DATABASE_SSL=no-verify`; the connection stays encrypted.

On your own computer: put `DATABASE_URL=...` in `server/.env`. Without it, and only on `localhost`, the game runs without accounts and keeps coins in the browser.

## What is saved
| Table | Holds |
|---|---|
| `players` | username, hashed password, name shown to others, **coins**, progress to the next payday |
| `owned_cars` | **one row per car a player owns, with `metres` driven in that car** |
| `coin_log` | every change of a balance and why |
| `races` | races against the computer: car, circuit, time, place, prize |
| `sessions` | signed-in browsers (only a hash of the token) |

## Things to know
- **Accounts.** Nobody plays without one: username and password, and everything is saved to it, so it works on any device. There is no password reset, because no e-mail address is asked. Browsers that played before accounts were required are asked to add a username and password, and keep their coins and cars.
- **What the server checks.** Purchases, prices, the starter car, ownership, and online races are decided on the server. Driving, skills and races against the computer happen in the browser, so the server can only limit them to what is possible: top speed, time passed, one payday per report, timed by its own clock, with a capped skill bonus, one prize per race. A determined cheat can still claim a win against the computer.
- **Server down.** People can go on driving. The latest distance and skills are sent when it is back; a prize won meanwhile is not added.
- **Changing prices** needs both `web/cars/cars.json` and `server/src/cars.json`; prizes need both `economy.json` files. The server's copy decides.
- **Changing tables later:** add `server/migrations/002_name.sql`; it runs once at the next start. Never edit a file that has already run.
- **Backups.** Check what your plan includes. By hand: `pg_dump "$DATABASE_URL" > backup.sql`.
- **Secrets.** Never put `DATABASE_URL` in `web/`, on Vercel or in GitHub. If it leaks, change the database password.
- **Privacy.** You store usernames, password hashes and play history. If the game goes public, add a short privacy note and delete accounts on request.

Delete a player and everything of theirs: `DELETE FROM players WHERE login = 'name';`
Give coins: `UPDATE players SET coins = coins + 5000 WHERE login = 'name';`
Richest players: `SELECT name, coins FROM players ORDER BY coins DESC LIMIT 20;`

## Tests
`TEST_DATABASE_URL=postgres://... npm test` in `server/` also tests coins and accounts. It **wipes** that database, so use an empty one.
