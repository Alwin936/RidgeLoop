import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool, transaction } from './db.js';
import { cleanName } from './names.js';
import cars from './cars.json' with { type: 'json' };
import tracks from './tracks.json' with { type: 'json' };
import rules from './economy.json' with { type: 'json' };

// All rules about coins and cars live here. The browser only asks; this decides.
export const bank = { on: !!pool };
export class Refused extends Error { constructor(status, text) { super(text); this.status = status; } }
const hash = promisify(scrypt), MILE = 1609.344, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = token => createHash('sha256').update(token).digest();
const known = id => typeof id === 'string' && Object.hasOwn(cars, id);
const int = (v, a, b) => { if (!Number.isInteger(v) || v < a || v > b) throw new Refused(400, 'That request is not valid.'); return v; };

// the prize for finishing a race; the same sum as in web/bank.js
export function prize({ tier, metres, level, place, field, people = 1 }) {
  const v = rules.race[tier] * (metres / MILE / 10) * rules.level[level] * (rules.place[place - 1] ?? .1) * Math.min(1.3, .4 + .6 * (field - 1) / 7) * (people > 1 ? rules.online : 1);
  return Math.round(v / 10) * 10;
}

async function profile(id, c = pool) {
  const [p, own] = [(await c.query('SELECT id, name, login, coins, pay_seconds, pay_bonus, pay_count, pay_last FROM players WHERE id = $1', [id])).rows[0], (await c.query('SELECT car, metres FROM owned_cars WHERE player_id = $1 ORDER BY bought_at', [id])).rows];
  if (!p) throw new Refused(401, 'Sign in again.');
  return { name: p.name, login: p.login, coins: Number(p.coins), pay: { seconds: p.pay_seconds, bonus: p.pay_bonus, count: p.pay_count, last: p.pay_last }, cars: Object.fromEntries(own.filter(o => known(o.car)).map(o => [o.car, Math.round(o.metres)])) };
}
bank.profile = profile;
async function session(id, c) { const token = randomBytes(32).toString('base64url'); await c.query('INSERT INTO sessions (token_hash, player_id) VALUES ($1, $2)', [digest(token), id]); return token; }
const log = (c, id, amount, reason, detail) => c.query('INSERT INTO coin_log (player_id, amount, reason, detail) VALUES ($1, $2, $3, $4)', [id, amount, reason, detail]);

/* ---------- who is playing ---------- */
// `any` also lets in accounts from before usernames were required; they may only add a username and password
bank.who = async (token, any = false) => {
  if (typeof token !== 'string' || token.length < 40 || token.length > 60) return null;
  const r = await pool.query("UPDATE sessions s SET used_at = now() FROM players p WHERE s.token_hash = $1 AND s.used_at > now() - interval '180 days' AND p.id = s.player_id AND ($2 OR p.login IS NOT NULL) RETURNING s.player_id", [digest(token), any]);
  return r.rows[0]?.player_id ?? null;
};
const login = v => { if (typeof v !== 'string' || !/^[a-z0-9_.-]{3,20}$/i.test(v)) throw new Refused(400, 'A username has 3 to 20 letters, digits, dots, dashes or underscores.'); return v.toLowerCase(); };
const password = v => { if (typeof v !== 'string' || v.length < 8 || v.length > 100) throw new Refused(400, 'A password needs at least 8 characters.'); return v; };
// a new player: nobody plays without an account
bank.register = async b => {
  const user = login(b.login), salt = randomBytes(16), h = await hash(password(b.password), salt, 64);
  try {
    return await transaction(async c => {
      const id = (await c.query('INSERT INTO players (name, login, pass_hash) VALUES ($1, $2, $3) RETURNING id', [cleanName(b.login) || 'Driver', user, salt.toString('hex') + ':' + h.toString('hex')])).rows[0].id;
      return { token: await session(id, c), player: await profile(id, c) };
    });
  } catch (e) { if (e.code === '23505') throw new Refused(409, 'That username is taken.'); throw e; }
};
bank.save = async (id, b) => {
  const user = login(b.login), salt = randomBytes(16), h = await hash(password(b.password), salt, 64);
  try { const r = await pool.query('UPDATE players SET login = $2, pass_hash = $3 WHERE id = $1 AND login IS NULL', [id, user, salt.toString('hex') + ':' + h.toString('hex')]); if (!r.rowCount) throw new Refused(409, 'This account already has a username.'); }
  catch (e) { if (e.code === '23505') throw new Refused(409, 'That username is taken.'); throw e; }
  return profile(id);
};
const DUMMY = '00'.repeat(16) + ':' + '00'.repeat(64);
bank.login = async b => {
  const user = login(b.login), pass = String(b.password ?? '').slice(0, 100), p = (await pool.query('SELECT id, pass_hash FROM players WHERE login = $1', [user])).rows[0];
  const [salt, want] = (p?.pass_hash ?? DUMMY).split(':'), got = await hash(pass, Buffer.from(salt, 'hex'), 64);       // the same work whether or not the name exists
  if (!timingSafeEqual(got, Buffer.from(want, 'hex')) || !p) throw new Refused(401, 'Wrong username or password.');
  return { token: await session(p.id, pool), player: await profile(p.id) };
};
bank.logout = token => pool.query('DELETE FROM sessions WHERE token_hash = $1', [digest(token)]);
bank.rename = async (id, b) => { const n = cleanName(b.name); if (n) await pool.query('UPDATE players SET name = $2, seen_at = now() WHERE id = $1', [id, n]); return profile(id); };

/* ---------- cars ---------- */
bank.starter = (id, car) => transaction(async c => {
  await c.query('SELECT 1 FROM players WHERE id = $1 FOR UPDATE', [id]);
  if (!known(car) || cars[car].tier !== 'D') throw new Refused(400, 'The first car is a Starter car.');
  if ((await c.query('SELECT 1 FROM owned_cars WHERE player_id = $1 LIMIT 1', [id])).rowCount) throw new Refused(409, 'You already chose your first car.');
  await c.query('INSERT INTO owned_cars (player_id, car, price) VALUES ($1, $2, 0)', [id, car]); return profile(id, c);
});
bank.buy = (id, car) => transaction(async c => {
  if (!known(car)) throw new Refused(400, 'There is no such car.');
  // the row lock and the balance test together make it impossible to spend the same coins twice
  const price = cars[car].price; await c.query('SELECT 1 FROM players WHERE id = $1 FOR UPDATE', [id]);
  const own = (await c.query('SELECT car FROM owned_cars WHERE player_id = $1', [id])).rows;
  if (!own.length) throw new Refused(409, 'Choose your free Starter car first.');
  if (own.some(o => o.car === car)) throw new Refused(409, 'You already own this car.');
  if (!(await c.query('UPDATE players SET coins = coins - $2 WHERE id = $1 AND coins >= $2', [id, price])).rowCount) throw new Refused(402, 'Not enough coins.');
  await c.query('INSERT INTO owned_cars (player_id, car, price) VALUES ($1, $2, $3)', [id, car, price]); await log(c, id, -price, 'car', { car }); return profile(id, c);
});
bank.owned = async id => new Set((await pool.query('SELECT car FROM owned_cars WHERE player_id = $1', [id])).rows.map(r => r.car));

/* ---------- earning ---------- */
// Distance, time at the wheel and skills are measured in the browser, so they are only believed up to what is possible
// in the time since the last report. Driving pays in paydays: a fixed wage for every so many seconds on the move, plus a capped skill bonus.
bank.drive = (id, b) => transaction(async c => {
  if (!known(b.car) || !(b.metres >= 0) || !(b.skill >= 0) || !(b.seconds >= 0) || !UUID.test(b.id)) throw new Refused(400, 'That request is not valid.');
  const p = (await c.query('SELECT last_report, pay_seconds, pay_bonus, EXTRACT(EPOCH FROM now() - drive_at)::float8 AS secs FROM players WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!p) throw new Refused(401, 'Sign in again.');
  if (p.last_report === b.id.toLowerCase()) return profile(id, c);
  const clock = Math.min(600, Math.max(0, p.secs)) + 3, metres = Math.min(b.metres, clock * cars[b.car].mph * .44704 * 1.1), pay = rules.pay;
  // time only counts while the car was really moving
  const moving = Math.min(b.seconds, clock, metres / (pay.mph * .44704 * .9));
  if (!(await c.query('UPDATE owned_cars SET metres = metres + $3 WHERE player_id = $1 AND car = $2', [id, b.car, metres])).rowCount) throw new Refused(403, 'You do not own this car.');
  let seconds = p.pay_seconds + moving, bonus = Math.min(pay.bonus, p.pay_bonus + (moving > 0 ? Math.floor(b.skill) : 0)), coins = 0;
  if (seconds >= pay.seconds) { coins = pay.drive + bonus; seconds = Math.min(seconds - pay.seconds, pay.seconds - 1); bonus = 0; }
  await c.query('UPDATE players SET coins = coins + $2, drive_at = now(), seen_at = now(), last_report = $3, pay_seconds = $4, pay_bonus = $5, pay_count = pay_count + $6, pay_last = CASE WHEN $2 > 0 THEN $2 ELSE pay_last END WHERE id = $1', [id, coins, b.id, seconds, bonus, coins ? 1 : 0]);
  if (coins) await log(c, id, coins, 'payday', { car: b.car });
  return profile(id, c);
});
bank.raceStart = async (id, b) => {
  const t = tracks.find(t => t.id === b.track); if (!t || !known(b.car) || !Object.hasOwn(rules.race, b.tier) || cars[b.car].tier !== b.tier) throw new Refused(400, 'That car may not enter this race.');
  if (!cars[b.car].race) throw new Refused(400, 'Only sedans, coupes and sports cars may race.');
  if (!(await bank.owned(id)).has(b.car)) throw new Refused(403, 'You do not own this car.');
  const r = await pool.query('INSERT INTO races (player_id, car, tier, track, laps, level, rivals) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id', [id, b.car, b.tier, t.id, int(b.laps, 2, 10), int(b.level, 0, 3), int(b.rivals, 1, 11)]);
  return { id: r.rows[0].id };
};
bank.raceEnd = (id, b) => transaction(async c => {
  if (!UUID.test(b.id) || !(b.seconds > 0)) throw new Refused(400, 'That request is not valid.');
  const r = (await c.query('SELECT *, EXTRACT(EPOCH FROM now() - started_at)::float8 AS real FROM races WHERE id = $1 AND player_id = $2 FOR UPDATE', [b.id, id])).rows[0];
  if (!r) throw new Refused(404, 'That race is not known.');
  if (r.finished_at) return { coins: r.coins, player: await profile(id, c) };
  const place = int(b.place, 1, r.rivals + 1), metres = tracks.find(t => t.id === r.track).len * r.laps;
  // nobody finishes faster than flat out all the way, or before the race can have been driven
  if (b.seconds < metres / (cars[r.car].mph * .44704 * 1.05) || b.seconds > r.real + 5) throw new Refused(422, 'That time is not possible.');
  const coins = prize({ tier: r.tier, metres, level: r.level, place, field: r.rivals + 1 });
  await c.query('UPDATE races SET finished_at = now(), seconds = $2, place = $3, coins = $4 WHERE id = $1', [b.id, b.seconds, place, coins]);
  await c.query('UPDATE players SET coins = coins + $2 WHERE id = $1', [id, coins]); await log(c, id, coins, 'race', { race: b.id, place }); return { coins, player: await profile(id, c) };
});
// races between players are timed by the server itself, see RaceRoom.js
bank.earn = (id, coins, reason, detail) => transaction(async c => { await c.query('UPDATE players SET coins = coins + $2 WHERE id = $1', [id, coins]); await log(c, id, coins, reason, detail); return profile(id, c); });
