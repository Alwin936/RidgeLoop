// Coins, cars and accounts against a real PostgreSQL. Needs an empty scratch database, which it wipes:
//   TEST_DATABASE_URL=postgres://user:password@localhost:5432/ridge_test npm test
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Client } from '@colyseus/sdk';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL, PORT = 2611, skip = !url && 'TEST_DATABASE_URL is not set';
let server, db;
const wait = ms => new Promise(r => setTimeout(r, ms));
const call = async (path, body, token) => { const r = await fetch(`http://localhost:${PORT}/api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const start = async () => { server = spawn('node', ['src/index.js'], { env: { ...process.env, PORT, DATABASE_URL: url, ALLOWED_ORIGINS: '' }, stdio: 'inherit' }); for (let i = 0; i < 50; i++) { try { if ((await (await fetch(`http://localhost:${PORT}/health`)).json()).saves) return; } catch {} await wait(100); } throw Error('no server'); };
let count = 0;
const guest = async (login = 'ann_' + ++count) => { const g = await call('/register', { login, password: 'correct horse' }); const id = (await db.query('SELECT id FROM players WHERE login = $1', [login.toLowerCase()])).rows[0]?.id; return { ...g, id }; };
before(async () => { if (skip) return; db = new pg.Pool({ connectionString: url }); await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); await start(); });
after(async () => { server?.kill(); await db?.end(); });

test('first car, driving, buying', { skip }, async () => {
  const { token, player, id } = await guest('Ann'); assert.deepEqual(player, { name: 'Ann', login: 'ann', coins: 0, cars: {}, pay: { seconds: 0, bonus: 0, count: 0, last: 0 } });
  assert.equal((await call('/me')).status, 401); assert.equal((await call('/me', undefined, 'x'.repeat(43))).status, 401);
  assert.equal((await call('/buy', { car: 'corolla' }, token)).status, 409); assert.equal((await call('/starter', { car: 'chiron' }, token)).status, 400);
  assert.deepEqual((await call('/starter', { car: 'volvo' }, token)).cars, { volvo: 0 }); assert.equal((await call('/starter', { car: 'csl' }, token)).status, 409);
  // a report is believed only as far as the time since the last one allows, and only once
  const since = s => db.query("UPDATE players SET drive_at = now() - make_interval(secs => $2) WHERE id = $1", [id, s]);
  await since(200); const r = { id: randomUUID(), car: 'volvo', metres: 4000, seconds: 200, skill: 150 }, a = await call('/drive', r, token);
  assert.equal(a.coins, 0); assert.equal(a.pay.seconds, 200); assert.equal(a.pay.bonus, 150); assert.equal(a.cars.volvo, 4000); assert.equal((await call('/drive', r, token)).pay.seconds, 200);
  await since(150); const b = await call('/drive', { id: randomUUID(), car: 'volvo', metres: 3000, seconds: 150, skill: 900 }, token);
  assert.equal(b.coins, 400, 'wage plus the capped bonus'); assert.deepEqual(b.pay, { seconds: 50, bonus: 0, count: 1, last: 400 });
  // claiming hours at the wheel right away, or time spent standing still, earns nothing
  const c = await call('/drive', { id: randomUUID(), car: 'volvo', metres: 1e9, seconds: 1e9, skill: 0 }, token); assert.equal(c.coins, 400); assert.ok(c.pay.seconds < 60);
  await since(600); const d = await call('/drive', { id: randomUUID(), car: 'volvo', metres: 0, seconds: 600, skill: 50 }, token); assert.equal(d.coins, 400); assert.equal(d.pay.bonus, 0);
  assert.equal((await call('/drive', { id: randomUUID(), car: 'chiron', metres: 5, seconds: 1, skill: 0 }, token)).status, 403); assert.equal((await call('/drive', { id: 'x', car: 'volvo', metres: -5, seconds: 1, skill: 0 }, token)).status, 400);
  // ten purchases at once with money for one car
  assert.equal((await call('/buy', { car: 'corolla' }, token)).status, 402); await db.query('UPDATE players SET coins = 30000 WHERE id = $1', [id]);
  const all = await Promise.all(['corolla', 'rav4', 'camry', 'crv', 'corolla', 'rav4', 'camry', 'crv', 'corolla', 'rav4'].map(car => call('/buy', { car }, token)));
  assert.equal(all.filter(x => x.status === 200).length, 1); const me = await call('/me', undefined, token); assert.equal(Object.keys(me.cars).length, 2); assert.ok(me.coins >= 0 && me.coins < 9000);
});

test('races against the computer are paid once, and not when impossible', { skip }, async () => {
  const { token, id } = await guest(); await call('/starter', { car: 'gto' }, token);
  const race = { tier: 'D', track: 'heritage', car: 'gto', laps: 2, level: 1, rivals: 7 };
  assert.equal((await call('/race/start', { ...race, tier: 'S' }, token)).status, 400); assert.equal((await call('/race/start', { ...race, car: 'csl' }, token)).status, 403);
  const { id: r } = await call('/race/start', race, token);
  assert.equal((await call('/race/end', { id: r, place: 1, seconds: 400 }, token)).status, 422);                                  // it only just began
  await db.query("UPDATE races SET started_at = now() - interval '500 seconds' WHERE id = $1", [r]);
  assert.equal((await call('/race/end', { id: r, place: 1, seconds: 200 }, token)).status, 422);                                  // faster than the car can go
  assert.equal((await call('/race/end', { id: r, place: 9, seconds: 400 }, token)).status, 400);
  const other = await guest(); assert.equal((await call('/race/end', { id: r, place: 1, seconds: 400 }, other.token)).status, 404);
  const [a, b] = await Promise.all([1, 2].map(() => call('/race/end', { id: r, place: 1, seconds: 400 }, token)));
  assert.equal(a.coins, 3030); assert.equal(b.coins, 3030); assert.equal((await call('/me', undefined, token)).coins, 3030);
  assert.equal(Number((await db.query('SELECT sum(amount) FROM coin_log WHERE player_id = $1', [id])).rows[0].sum), 3030);
});

test('accounts: creating one, signing in elsewhere, signing out', { skip }, async () => {
  assert.equal((await call('/register', { login: 'a', password: 'longenough' })).status, 400); assert.equal((await call('/register', { login: 'Bea_1', password: 'short' })).status, 400); assert.equal((await call('/guest', {})).status, 404);
  const { token, player, id } = await guest('Bea_1'); assert.equal(player.login, 'bea_1'); assert.deepEqual(player.cars, {});
  assert.equal((await call('/register', { login: 'BEA_1', password: 'correct horse' })).status, 409); await call('/starter', { car: 'csl' }, token);
  assert.equal((await call('/login', { login: 'bea_1', password: 'wrong horse' })).status, 401); assert.equal((await call('/login', { login: 'nobody', password: 'wrong horse' })).status, 401);
  const b = await call('/login', { login: 'BEA_1', password: 'correct horse' }); assert.deepEqual(b.player.cars, { csl: 0 }); assert.notEqual(b.token, token);
  await call('/logout', {}, b.token); assert.equal((await call('/me', undefined, b.token)).status, 401); assert.equal((await call('/me', undefined, token)).status, 200);
  const row = (await db.query('SELECT pass_hash FROM players WHERE id = $1', [id])).rows[0]; assert.ok(!row.pass_hash.includes('horse'));
});

test('a browser from before accounts were required keeps its cars, but must add a username', { skip }, async () => {
  const { token, id } = await guest(); await call('/starter', { car: 'gto' }, token); await db.query('UPDATE players SET login = NULL, pass_hash = NULL, coins = 777 WHERE id = $1', [id]);
  assert.equal((await call('/me', undefined, token)).login, null); assert.equal((await call('/buy', { car: 'crv01' }, token)).status, 401);
  await assert.rejects(new Client(`ws://localhost:${PORT}`).create('city', { token }));
  const p = await call('/save', { login: 'Old_one', password: 'correct horse' }, token); assert.equal(p.login, 'old_one'); assert.equal(p.coins, 777); assert.deepEqual(p.cars, { gto: 0 });
});

test('trucks, vans and SUVs may not race', { skip }, async () => {
  const { token } = await guest(); await call('/starter', { car: 'tacoma' }, token);
  assert.equal((await call('/race/start', { tier: 'D', track: 'heritage', car: 'tacoma', laps: 2, level: 1, rivals: 7 }, token)).status, 400);
  await assert.rejects(new Client(`ws://localhost:${PORT}`).create('race', { token, tier: 'D', track: 'heritage', car: 'tacoma' }), /tier D/);
});

test('online, only owned cars can be driven and raced', { skip }, async () => {
  const join = (how, what, o) => new Client(`ws://localhost:${PORT}`)[how](what, o).then(r => { for (const t of ['race', 'share', 'paid', 'bots']) r.onMessage(t, () => {}); return r; });
  const { token } = await guest(); await assert.rejects(join('create', 'city', {})); await assert.rejects(join('create', 'city', { token }), /first car/);
  await call('/starter', { car: 'volvo' }, token); const r = await join('create', 'city', { token, car: 'chiron' }), me = () => r.state.players?.get(r.sessionId);
  for (let i = 0; i < 30 && !me(); i++) await wait(50); assert.equal(me().car, 'volvo'); r.send('car', 'chiron'); await wait(200); assert.equal(me().car, 'volvo');
  await assert.rejects(join('create', 'race', { token, tier: 'S', track: 'basin' }), /tier S/);
  const d = await join('create', 'race', { token, tier: 'D', track: 'heritage', car: 'gto' }); for (let i = 0; i < 30 && !d.state.players?.size; i++) await wait(50); assert.equal(d.state.players.get(d.sessionId).car, 'volvo');
  await assert.rejects(join('joinById', d.roomId, { token }), /already/); await d.leave(); await r.leave();
});

test('everything is still there after a restart', { skip }, async () => {
  const { token } = await guest(); await call('/starter', { car: 'tacoma' }, token); server.kill(); await wait(400); await start();
  assert.deepEqual((await call('/me', undefined, token)).cars, { tacoma: 0 });
});
