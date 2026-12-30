import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';

const PORT = 25670, URL = `ws://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
let proc;
before(async () => {
  proc = spawn('node', ['src/index.js'], { env: { ...process.env, PORT, EMPTY_ROOM_SECONDS: '2', RECONNECT_SECONDS: '3', RACE_WAIT_SECONDS: '6', ALLOWED_ORIGINS: '' }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) return; } catch {} await wait(100); }
  throw Error('server did not start');
});
after(() => proc.kill());

const move = (o = {}) => {
  const b = new Uint8Array(29), v = new DataView(b.buffer);
  v.setUint32(0, o.t ?? 1); v.setFloat32(4, o.x ?? 0); v.setFloat32(8, o.y ?? 188); v.setFloat32(12, o.z ?? 0);
  v.setInt16(16, o.yaw ?? 0); v.setInt16(22, o.vx ?? 0); v.setUint8(27, o.flags ?? 0); v.setUint8(28, o.fix ?? 0); return b;
};
const join = async (how, arg, opts) => { const r = await new Client(URL)[how](arg, opts); r.onMessage('pong', m => r.pong = m); r.reconnection.minUptime = 0;
  for (let i = 0; i < 50 && !r.state?.players?.size; i++) await wait(20); return r; };
const until = async (f, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await wait(20); } return false; };
const rooms = async () => (await fetch(`http://localhost:${PORT}/rooms`)).json();
const me = r => r.state.players.get(r.sessionId);

test('two players share a room, names, cars and movement', async () => {
  const a = await join('joinOrCreate', 'city', { name: ' Ann\u0007 ', car: 'raptor' }), b = await join('joinOrCreate', 'city', { name: 'Ann', car: 'nope' });
  assert.equal(a.roomId, b.roomId); assert.match(a.roomId, /^[A-Z2-9]{6}$/);
  assert.ok(await until(() => a.state.players.size === 2));
  assert.equal(me(a).name, 'Ann'); assert.equal(me(b).name, 'Ann 2'); assert.equal(me(a).car, 'raptor'); assert.equal(me(b).car, 'cayman');
  assert.notEqual(me(a).slot, me(b).slot);
  a.sendBytes('m', move({ x: 100, t: 5 }));
  assert.ok(await until(() => b.state.players.get(a.sessionId).x === 100));
  a.send('car', 'p1'); assert.ok(await until(() => b.state.players.get(a.sessionId).car === 'p1'));
  a.send('car', 'constructor'); a.send('car', { x: 1 }); a.sendBytes('m', new Uint8Array(3)); a.sendBytes('m', move({ x: NaN })); await wait(150);
  assert.equal(me(a).car, 'p1'); assert.equal(me(a).x, 100);
  a.send('ping', 7); assert.ok(await until(() => a.pong)); assert.equal(a.pong[0], 7);
  await a.leave(); assert.ok(await until(() => b.state.players.size === 1)); await b.leave();
});

test('impossible moves are refused, stale ones ignored, teleports limited', async () => {
  const a = await join('create', 'city', { car: 'camry' });
  a.sendBytes('m', move({ x: 0 })); a.sendBytes('m', move({ x: 900, t: 2 }));
  assert.ok(await until(() => me(a).fix === 1)); assert.equal(me(a).x, 0); assert.equal(me(a).t, 2);
  a.sendBytes('m', move({ x: 5, t: 3, fix: 0 })); await wait(120); assert.equal(me(a).x, 0);
  a.sendBytes('m', move({ x: 5, t: 4, fix: 1 })); assert.ok(await until(() => me(a).x === 5));
  a.sendBytes('m', move({ x: 3000, t: 5, fix: 1, flags: 16 })); assert.ok(await until(() => me(a).x === 3000));
  for (let i = 0; i < 9; i++) a.sendBytes('m', move({ x: i % 2 ? 0 : 3000, t: 6 + i, fix: 1, flags: 16 }));
  assert.ok(await until(() => me(a).fix === 2)); await a.leave();
});

test('legal driving at top speed is never refused, even in bursts', async () => {
  const a = await join('create', 'city', { car: 'huayra' }), t0 = Date.now(); a.sendBytes('m', move({ x: 0 }));
  for (let k = 0; k < 20; k++) { await wait(k % 5 === 4 ? 400 : 40); a.sendBytes('m', move({ x: (Date.now() - t0) / 1000 * 230 * .447, t: k + 2 })); }
  await wait(150); assert.equal(me(a).fix, 0); assert.ok(me(a).x > 200); await a.leave();
});

test('private rooms are hidden but open with the code; rooms are separate', async () => {
  const a = await join('create', 'city', { name: 'Host', private: true }), c = await join('joinOrCreate', 'city', { name: 'Public' });
  assert.notEqual(a.roomId, c.roomId);
  const list = await rooms(); assert.ok(list.some(r => r.code === c.roomId)); assert.ok(!list.some(r => r.code === a.roomId));
  const b = await join('joinById', a.roomId, { name: 'Guest' }); assert.equal(b.state.players.size, 2); assert.equal(c.state.players.size, 1);
  await assert.rejects(new Client(URL).joinById('ZZZZZZ')); await a.leave(); await b.leave(); await c.leave();
});

test('a dropped player keeps the seat and comes back; an absent one is removed', async () => {
  const a = await join('create', 'city', { name: 'A' }), b = await join('joinById', a.roomId, { name: 'B' }), id = b.sessionId;
  b.sendBytes('m', move({ x: 50 })); await until(() => a.state.players.get(id)?.x === 50);
  b.connection.close(4010);
  assert.ok(await until(() => a.state.players.get(id).on === false)); assert.ok(await until(() => a.state.players.get(id).on === true, 6000));
  assert.equal(b.sessionId, id); assert.equal(a.state.players.get(id).x, 50);
  b.reconnection.enabled = false; b.connection.close(4010);
  assert.ok(await until(() => !a.state.players.has(id), 6000)); await a.leave();
});

test('an empty room can be rejoined for a while, then closes', async () => {
  const a = await join('create', 'city', { private: true }), id = a.roomId; await a.leave(); await wait(500);
  const b = await join('joinById', id, {}); assert.equal(b.roomId, id); await b.leave(); await wait(2800);
  await assert.rejects(new Client(URL).joinById(id));
});

test('traffic is streamed only between players in the same chunk, by one owner', async () => {
  const [a, b, c] = await Promise.all(['A', 'B', 'C'].map(async (name, i) => { if (i) await wait(i * 120); return name; })).then(async n => { const a = await join('create', 'city', { name: n[0] }); return [a, await join('joinById', a.roomId, { name: n[1] }), await join('joinById', a.roomId, { name: n[2] })]; });
  const got = { a: 0, b: 0, c: 0 }, share = {};
  for (const [k, r] of Object.entries({ a, b, c })) { r.onMessage('c', u => { got[k] += u.length; }); r.onMessage('share', g => { share[k] = g; }); }
  a.sendBytes('m', move({ x: 5200, z: 100, t: 1 })); await wait(600);
  a.sendBytes('c', new Uint8Array(50)); await wait(200); assert.deepEqual(got, { a: 0, b: 0, c: 0 }); assert.equal(share.a, undefined);
  b.sendBytes('m', move({ x: 5300, z: 200, t: 1 })); c.sendBytes('m', move({ x: 8000, z: 200, t: 1 }));
  assert.ok(await until(() => share.a && share.b)); assert.equal(share.a.owner, a.sessionId); assert.equal(share.b.owner, a.sessionId); assert.equal(share.c, undefined);
  a.sendBytes('c', new Uint8Array(3000)); b.sendBytes('c', new Uint8Array(70)); await wait(200); assert.deepEqual(got, { a: 0, b: 3000, c: 0 });
  // the owner drives away: nobody shares, nothing is passed on
  a.sendBytes('m', move({ x: 7000, z: 200, t: 2, flags: 16 })); assert.ok(await until(() => share.a === null && share.b === null));
  a.sendBytes('c', new Uint8Array(40)); await wait(150); assert.equal(got.b, 3000);
  await Promise.all([a, b, c].map(r => r.leave()));
});

test('a race takes players from different rooms, counts checkpoints and sends everyone back', { timeout: 200000 }, async () => {
  const tracks = JSON.parse(await (await import('node:fs/promises')).readFile('src/tracks.json')), T = tracks.find(t => t.id === 'heritage');
  const a = await join('create', 'city', { name: 'Ann', car: 'camry' }), b = await join('create', 'city', { name: 'Bo', car: 'p1' }), asked = [];
  b.onMessage('race', o => asked.push(o)); a.onMessage('race', () => {});
  a.sendBytes('m', move({ x: 100, t: 1 })); a.send('away', true);
  const ra = await join('create', 'race', { name: 'Ann', car: 'camry', tier: 'S', track: 'heritage', laps: 1, field: 4, level: 9 });
  assert.ok(await until(() => asked.length)); assert.equal(asked[0].by, 'Ann'); assert.equal(asked[0].id, ra.roomId); assert.equal(asked[0].laps, 2);
  assert.equal((await (await fetch(`http://localhost:${PORT}/races`)).json()).length, 1); assert.equal((await rooms()).some(r => r.code === ra.roomId), false);
  const rb = await join('joinById', asked[0].id, { name: 'Bo', car: 'chiron' }), bots = [], paid = []; rb.onMessage('paid', m => paid.push(m)); ra.onMessage('paid', m => paid.push(m)); rb.onMessage('b', u => bots.push(u.length)); rb.onMessage('bots', l => bots.push(l));
  assert.ok(await until(() => ra.state.players.size === 2)); assert.equal(me(rb).car, 'chiron'); assert.notEqual(me(ra).car, 'camry'); assert.equal(ra.state.level, 3);
  rb.send('go'); await wait(200); assert.equal(ra.state.phase, 'open'); ra.send('go'); assert.ok(await until(() => ra.state.phase === 'count'));
  await assert.rejects(new Client(URL).joinById(ra.roomId, {}));
  ra.send('bots', [{ i: 2, name: 'Vega', car: 'chiron' }]); rb.send('bots', [{ i: 3, name: 'Cheat', car: 'chiron' }]); ra.sendBytes('b', new Uint8Array(18));
  assert.ok(await until(() => bots.length === 2)); assert.equal(bots[0][0].name, 'Vega');
  // both drive round the checkpoints at 125 m/s (a Chiron may do 142); one skips half the lap and must not finish
  const P = [...T.gates, ...T.gates], at = d => { let k = 0; for (;;) { const p = P[k % P.length], q = P[(k + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d <= l) return [p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l]; d -= l; k++; } };
  assert.ok(await until(() => ra.state.phase === 'race', 9000)); const t0 = Date.now(); let t = 1; rb.sendBytes('m', move({ x: T.gates[0][0], z: T.gates[0][1] - 9, t: 1 })); ra.sendBytes('m', move({ x: T.gates[0][0], z: T.gates[0][1], t: 1 }));
  ra.sendBytes('m', move({ x: T.gates[70][0], z: T.gates[70][1], t: 2, flags: 16 }));
  while (!me(rb).time && Date.now() - t0 < 150000) { const p = at((Date.now() - t0) / 1000 * 125); rb.sendBytes('m', move({ x: p[0], z: p[1], t: ++t, fix: me(rb).fix })); await wait(45); }
  assert.ok(me(rb).time > 118000 && me(rb).time < 135000, 'time ' + JSON.stringify([me(rb).time, me(rb).gate, me(rb).fix, rb.state.phase, me(rb).x, me(rb).z])); assert.equal(me(rb).fix, 0); assert.ok(me(ra).gate < 5); assert.equal(me(ra).time, 0);
  ra.send('botdone', { i: 2, time: 90000 }); assert.ok(await until(() => rb.state.results.includes('Vega'))); const res = JSON.parse(rb.state.results); assert.deepEqual(res.map(r => r.name), ['Vega', 'Bo']);
  assert.deepEqual(paid.map(p => p.place), [1]); assert.ok(paid[0].coins > 30000);                                              // only the finisher is paid
  await ra.leave(); await rb.leave(); a.send('away', false); assert.ok(await until(() => me(a).away === false)); assert.equal(me(a).x, 100); await a.leave(); await b.leave();
});
