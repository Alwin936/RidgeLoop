import { randomInt } from 'node:crypto';
import { Room, ServerError, matchMaker } from '@colyseus/core';
import { CityState, Player } from './state.js';
import { FLAG, readMove } from './protocol.js';
import { MoveGuard } from './movement.js';
import { config, originAllowed } from './config.js';
import cars from './cars.json' with { type: 'json' };

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // no 0/O, 1/I/L
const code = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const firstCar = Object.keys(cars)[0];
const knownCar = id => (typeof id === 'string' && Object.hasOwn(cars, id) ? id : firstCar);

export function cleanName(raw) {
  // printable characters only, single spaces, 16 at most
  const s = typeof raw === 'string' ? raw.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  return Array.from(s).slice(0, 16).join('').trim();
}

export class CityRoom extends Room {
  maxClients = config.playersPerRoom;
  patchRate = 1000 / config.tickRate;
  maxMessagesPerSecond = 60;
  autoDispose = false;                                 // an empty room waits a while, so its code still works
  state = new CityState();
  guards = new Map();

  static onAuth(_token, _options, context) {
    if (!originAllowed(context.headers.get('origin'))) throw new ServerError(403, 'This website may not use this server.');
    return true;
  }

  async onCreate(options) {
    if ((await matchMaker.query({})).length > config.maxRooms) throw new ServerError(503, 'The server is full. Try again later.');
    let id = code();
    while ((await matchMaker.query({ roomId: id })).length) id = code();
    this.roomId = id;                                  // the room ID is the invite code
    if (options?.private === true) await this.setPrivate(true);
    this.closeWhenEmpty();

    this.onMessageBytes('m', (client, bytes) => this.move(client, bytes));
    this.onMessage('car', (client, id) => {
      const p = this.state.players.get(client.sessionId);
      if (p && Object.hasOwn(cars, id)) { p.car = id; this.guards.get(client.sessionId).setCar(cars[id]); }
    });
    // round-trip time, and a shared clock so everyone sees the same traffic lights
    this.onMessage('ping', (client, t) => client.send('pong', [Number(t) || 0, Date.now()]));
  }

  move(client, bytes) {
    const p = this.state.players.get(client.sessionId), m = readMove(bytes);
    if (!p || !m || m.fix !== p.fix) return;           // moves made before a correction arrived are void
    p.t = m.t;
    if (!this.guards.get(client.sessionId).allows(p, m, Date.now())) { p.fix = (p.fix + 1) & 255; return; }
    p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.pitch = m.pitch; p.roll = m.roll;
    p.vx = m.vx; p.vz = m.vz; p.steer = m.steer; p.flags = m.flags & ~FLAG.teleport;
  }

  onJoin(client, options) {
    this.emptyTimer?.clear();
    const all = [...this.state.players.values()], used = new Set(all.map(p => p.slot)), names = new Set(all.map(p => p.name));
    let slot = 0; while (used.has(slot)) slot++;
    const base = cleanName(options?.name) || 'Driver';
    let name = base; for (let n = 2; names.has(name); n++) name = `${Array.from(base).slice(0, 13).join('')} ${n}`;
    const id = knownCar(options?.car);
    this.state.players.set(client.sessionId, new Player().assign({ name, car: id, on: true, slot, t: 0, fix: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, steer: 0, flags: 0 }));
    this.guards.set(client.sessionId, new MoveGuard(cars[id], Date.now()));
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
