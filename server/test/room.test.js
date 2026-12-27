import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';

const PORT = 25670, URL = `ws://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
let proc;
before(async () => {
  proc = spawn('node', ['src/index.js'], { env: { ...process.env, PORT, EMPTY_ROOM_SECONDS: '2', RECONNECT_SECONDS: '3', ALLOWED_ORIGINS: '' }, stdio: 'inherit' });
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
