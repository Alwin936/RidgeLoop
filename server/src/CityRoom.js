import { randomInt } from 'node:crypto';
import { Room, ServerError, matchMaker } from '@colyseus/core';
import { CityState, Player } from './state.js';
import { FLAG, readMove } from './protocol.js';
import { MoveGuard } from './movement.js';
import { groupTraffic } from './traffic.js';
import { cleanName } from './names.js';
import { bank } from './bank.js';
import { config, originAllowed } from './config.js';
import cars from './cars.json' with { type: 'json' };

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // no 0/O, 1/I/L
const code = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const firstCar = Object.hasOwn(cars, 'cayman') ? 'cayman' : Object.keys(cars)[0];
export const knownCar = id => (typeof id === 'string' && Object.hasOwn(cars, id) ? id : firstCar);

export class CityRoom extends Room {
  maxClients = config.playersPerRoom;
  patchRate = 1000 / config.tickRate;
  maxMessagesPerSecond = 60;
  autoDispose = false;                                 // an empty room waits a while, so its code still works
  state = new CityState();
  guards = new Map();

  // with a database, a player is known by the token of their browser, and drives only cars they own
  static async onAuth(_token, options, context) {
    if (!originAllowed(context.headers.get('origin'))) throw new ServerError(403, 'This website may not use this server.');
    if (!bank.on) return true;
    const id = await bank.who(options?.token);
    if (!id) throw new ServerError(401, 'Sign in again. Reload the page.');
    const owned = await bank.owned(id);
    if (!owned.size) throw new ServerError(403, 'Choose your first car before you go online.');
    return { id, cars: [...owned] };
  }

  // the first steps are the same for driving rooms and race rooms
  async open(options) {
    if ((await matchMaker.query({})).length > config.maxRooms) throw new ServerError(503, 'The server is full. Try again later.');
    let id = code();
    while ((await matchMaker.query({ roomId: id })).length) id = code();
    this.roomId = id;                                  // the room ID is the invite code
    if (options?.private === true) await this.setPrivate(true);
    this.onMessageBytes('m', (client, bytes) => this.move(client, bytes));
    // round-trip time, and a shared clock so everyone sees the same traffic lights
    this.onMessage('ping', (client, t) => client.send('pong', [Number(t) || 0, Date.now()]));
  }

  async onCreate(options) {
    await this.open(options);
    this.closeWhenEmpty();
    this.onMessage('car', async (client, id) => {
      const p = this.state.players.get(client.sessionId);
      if (!(await this.mayDrive(client, id))) return;
      if (p && Object.hasOwn(cars, id)) { p.car = id; this.guards.get(client.sessionId).setCar(cars[id].mph); }
    });
    // away: this player is in a race and will come back to where they left
    this.onMessage('away', (client, on) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      p.away = on === true; p.vx = p.vz = 0; if (!p.away) this.guards.get(client.sessionId).returned(Date.now());
    });
    // traffic is shared only while two or more players are in the same chunk: one of them drives it, the others are told
    this.onMessage('traffic', (client, on) => { const p = this.state.players.get(client.sessionId); if (p) p.traffic = on !== false; });
    this.groups = new Map();
    this.clock.setInterval(() => groupTraffic(this), config.chunkCheckMs);
    this.onMessageBytes('c', (client, bytes) => {
      const g = this.groups.get(client.sessionId);
      if (!g || g.owner !== client.sessionId || bytes.length > config.trafficBytes) return;
      for (const c of this.clients) if (c !== client && g.members.includes(c.sessionId)) c.sendBytes('c', bytes);
    });
    // races open anywhere on the server are announced in every room
    this.offer = race => this.broadcast('race', race);
    await this.presence.subscribe('race', this.offer);
  }

  onDispose() { if (this.offer) this.presence.unsubscribe('race', this.offer); }

  move(client, bytes) {
    const p = this.state.players.get(client.sessionId), m = readMove(bytes);
    if (!p || !m || m.fix !== p.fix) return;           // moves made before a correction arrived are void
    p.t = m.t;
    if (!this.guards.get(client.sessionId).allows(p, m, Date.now())) { p.fix = (p.fix + 1) & 255; return; }
    p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.pitch = m.pitch; p.roll = m.roll;
    p.vx = m.vx; p.vz = m.vz; p.steer = m.steer; p.flags = m.flags & ~FLAG.teleport;
    return true;
  }

  onJoin(client, options) {
    this.emptyTimer?.clear();
    const all = [...this.state.players.values()], used = new Set(all.map(p => p.slot)), names = new Set(all.map(p => p.name));
    let slot = 0; while (used.has(slot)) slot++;
    const base = cleanName(options?.name) || 'Driver';
    let name = base; for (let n = 2; names.has(name); n++) name = `${Array.from(base).slice(0, 13).join('')} ${n}`;
    const id = this.carFor(options?.car, client);
    this.state.players.set(client.sessionId, new Player().assign({ name, car: id, on: true, away: false, traffic: options?.traffic !== false, slot, gate: 0, time: 0, t: 0, fix: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, steer: 0, flags: 0 }));
    this.guards.set(client.sessionId, new MoveGuard(cars[id].mph, Date.now()));
  }

  carFor(id, client) { const own = client.auth?.cars; return own && !own.includes(id) ? own.find(c => Object.hasOwn(cars, c)) ?? firstCar : knownCar(id); }
  async mayDrive(client, id) {
    const a = client.auth; if (!a?.cars || a.cars.includes(id)) return true;
    a.cars = await bank.owned(a.id).then(s => [...s]).catch(() => a.cars); return a.cars.includes(id);      // perhaps bought a moment ago
  }

  // connection lost without pressing Leave: hold the seat
  onDrop(client) {
    const p = this.state.players.get(client.sessionId);
    if (p) { p.on = false; p.vx = p.vz = 0; }
    this.allowReconnection(client, config.reconnectSeconds);
  }

  onReconnect(client) {
    const p = this.state.players.get(client.sessionId);
    if (p) { p.on = true; this.guards.get(client.sessionId).returned(Date.now()); }
  }

  onLeave(client) {
    this.state.players.delete(client.sessionId); this.guards.delete(client.sessionId);
    if (!this.state.players.size) this.closeWhenEmpty();
  }

  closeWhenEmpty() {
    this.emptyTimer?.clear();
    this.emptyTimer = this.clock.setTimeout(() => { if (!this.state.players.size) this.disconnect(); }, config.emptyRoomSeconds * 1000);
  }
}
