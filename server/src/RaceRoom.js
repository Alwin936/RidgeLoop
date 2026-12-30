import { ServerError } from '@colyseus/core';
import { CityRoom, knownCar } from './CityRoom.js';
import { RaceState } from './state.js';
import { config } from './config.js';
import { bank, prize } from './bank.js';
import cars from './cars.json' with { type: 'json' };
import tracks from './tracks.json' with { type: 'json' };

const int = (v, min, max, or) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : or);
const COUNT = 7000, LATE = 90, NEAR = 45;           // ms from closing the grid to green; s after the winner; m around a checkpoint

// One race for players from any room. They keep their seat in their own room and go back there afterwards.
export class RaceRoom extends CityRoom {
  autoDispose = true;
  state = new RaceState();
  bots = new Map();                                 // grid place -> { name, car, time } of computer-driven cars

  async onCreate(options) {
    await this.open(options);
    const s = this.state, tier = ['S', 'A', 'B', 'C', 'D'].includes(options?.tier) ? options.tier : 'C';
    const track = this.track = tracks.find(t => t.id === options?.track) ?? tracks[0];
    Object.assign(s, { phase: 'open', tier, track: track.id, laps: int(options?.laps, 2, 10, 2), field: int(options?.field, 2, 12, 8),
      bots: options?.bots !== false, level: int(options?.level, 0, 3, 1), host: '', start: 0, close: Date.now() + config.raceWaitSeconds * 1000, results: '' });
    this.maxClients = s.field;
    this.finished = [];
    this.clock.setInterval(() => this.tick(), 200);
    this.onMessage('car', async (client, id) => {
      const p = this.state.players.get(client.sessionId);
      if (p && s.phase === 'open' && await this.mayDrive(client, id)) { p.car = this.carFor(id, client); this.guards.get(client.sessionId).setCar(cars[p.car].mph); }
    });
    this.onMessage('go', client => { if (client.sessionId === s.host && s.phase === 'open') this.close(); });
    // the host's machine drives the computer's cars; their state is passed on to the others
    this.onMessageBytes('b', (client, bytes) => {
      if (client.sessionId !== s.host || bytes.length > 400) return;
      for (const c of this.clients) if (c !== client) c.sendBytes('b', bytes);
    });
    this.onMessage('bots', (client, list) => {
      if (client.sessionId !== s.host || !Array.isArray(list) || !s.bots) return;
      for (const b of list.slice(0, 12)) if (b && !this.bots.has(b.i)) this.bots.set(int(b.i, 0, 11, 0), { name: String(b.name).slice(0, 16), car: this.carFor(b.car), time: 0 });
      this.broadcast('bots', list.slice(0, 12), { except: client });
    });
    this.onMessage('botdone', (client, b) => {
      const bot = client.sessionId === s.host && this.bots.get(b?.i);
      if (bot && !bot.time && s.phase === 'race') { bot.time = int(b.time, 1, Date.now() - s.start + 2000, 1); this.rank(); }
    });
  }

  // a car of the race's tier; with a database, one the player owns
  carFor(id, client) {
    const tier = this.state.tier, own = client?.auth?.cars, may = k => cars[k].race && cars[k].tier === tier && (!own || own.includes(k));
    return typeof id === 'string' && Object.hasOwn(cars, id) && may(id) ? id : Object.keys(cars).find(may);
  }

  async onJoin(client, options) {
    if (!this.carFor(null, client)) throw new ServerError(403, `You need a tier ${this.state.tier} sedan, coupe or sports car for this race.`);
    if (client.auth?.id && this.clients.some(c => c !== client && c.auth?.id === client.auth.id)) throw new ServerError(403, 'You are already in this race.');
    super.onJoin(client, options);
    if (!this.state.host) {
      this.state.host = client.sessionId;
      const s = this.state;
      this.info = { tier: s.tier, track: s.track, name: this.track.name, laps: s.laps, by: s.players.get(client.sessionId).name, close: s.close };
      await this.setMetadata(this.info);
      if (options?.private !== true) this.presence.publish('race', { ...this.info, id: this.roomId, wait: Math.round((s.close - Date.now()) / 1000) });
    }
  }

  onLeave(client) {
    super.onLeave(client);
    if (this.state.host === client.sessionId) this.state.host = [...this.state.players.keys()][0] ?? '';
  }
  onDrop(client) {
    super.onDrop(client);
    const s = this.state; if (s.host === client.sessionId) s.host = [...s.players.entries()].find(([, p]) => p.on)?.[0] ?? s.host;
  }
  closeWhenEmpty() {}                                // removed by the framework once everyone has left

  close() {
    const s = this.state; s.start = Date.now() + COUNT; s.phase = 'count'; this.lock();
  }

  move(client, bytes) {
    if (!super.move(client, bytes)) return;
    const s = this.state, p = s.players.get(client.sessionId), now = Date.now();
    if (s.phase !== 'race' || p.time) return;
    // checkpoints must be passed in order; the last one is the finishing line itself
    const G = this.track.gates, n = G.length, last = s.laps * n;
    for (let k = 0; k < 4; k++) {
      const g = G[p.gate % n];
      if (Math.hypot(p.x - g[0], p.z - g[1]) > NEAR) break;
      if (p.gate >= last) {
        const a = G[1]; if ((p.x - g[0]) * (a[0] - g[0]) + (p.z - g[1]) * (a[1] - g[1]) < 0) break;
        p.time = Math.max(1, now - s.start); this.rank(); this.pay(client, p); return;
      }
      p.gate++;
    }
  }

  // coins for finishing, counted by the server itself
  async pay(client, p) {
    const s = this.state, all = JSON.parse(s.results), place = 1 + all.filter(r => r.time < p.time).length, people = this.people ??= s.players.size;
    const field = people + this.bots.size, metres = this.track.len * s.laps, coins = field > 1 ? prize({ tier: s.tier, metres, level: s.level, place, field, people }) : 0;
    if (!bank.on || !client.auth?.id) { client.send('paid', { coins, place }); return; }
    try { client.send('paid', { coins, place, player: await bank.earn(client.auth.id, coins, 'online race', { room: this.roomId, place, car: p.car, ms: p.time }) }); }
    catch (e) { console.error('prize not paid:', e.message); }
  }

  rank() {
    const s = this.state, all = [...[...s.players.values()].map(p => ({ name: p.name, car: p.car, time: p.time, gate: p.gate })), ...[...this.bots.values()].map(b => ({ ...b, bot: true }))];
    s.results = JSON.stringify(all.filter(a => a.time).sort((a, b) => a.time - b.time));
  }

  tick() {
    const s = this.state, now = Date.now(), here = [...s.players.values()].filter(p => p.on);
    if (s.phase === 'open' && now >= s.close) {
      if (here.length > 1 || s.bots) this.close(); else s.close = now + config.raceWaitSeconds * 1000;      // nobody to race yet: keep waiting
    } else if (s.phase === 'count' && now >= s.start) { s.phase = 'race'; this.people = here.length; }
    else if (s.phase === 'race') {
      const done = here.filter(p => p.time); if (done.length && !this.until) this.until = now + LATE * 1000;
      if (here.length && done.length === here.length || this.until && now > this.until) { this.rank(); s.phase = 'done'; this.clock.setTimeout(() => this.disconnect(), 120000); }
    }
  }
}
