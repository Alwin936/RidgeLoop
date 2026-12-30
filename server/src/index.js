import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CityRoom } from './CityRoom.js';
import { RaceRoom } from './RaceRoom.js';
import { addApi } from './api.js';
import { bank } from './bank.js';
import { migrate } from './db.js';
import { config, originAllowed } from './config.js';

// which websites' pages may read this server's answers (joining is checked again in CityRoom.onAuth)
matchMaker.controller.getCorsHeaders = headers => {
  const origin = headers.get('origin');
  return { 'Access-Control-Allow-Origin': originAllowed(origin) ? origin || '*' : 'null', Vary: 'Origin' };
};

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ maxPayload: 4096, pingInterval: 4000, pingMaxRetries: 2 }),
  express: app => {
    app.disable('x-powered-by');
    app.get('/health', (_req, res) => { res.json({ ok: true, saves: bank.on }); });
    addApi(app);
    // open public rooms, for the lobby
    app.get('/rooms', async (_req, res) => {
      const rooms = await matchMaker.query({ name: 'city', private: false });
      res.set('Cache-Control', 'no-store').json(rooms.map(r => ({ code: r.roomId, players: r.clients, max: r.maxClients })));
    });
    // races that still take players
    app.get('/races', async (_req, res) => {
      const rooms = await matchMaker.query({ name: 'race', private: false, locked: false });
      res.set('Cache-Control', 'no-store').json(rooms.filter(r => r.metadata?.track).map(r => ({ ...r.metadata, id: r.roomId, players: r.clients, max: r.maxClients })));
    });
  },
});
server.define('city', CityRoom);
server.define('race', RaceRoom);
process.on('unhandledRejection', e => console.error('error:', e));          // one player's problem must not stop the game for all
if (bank.on) await migrate(); else console.warn('DATABASE_URL is not set: progress is not saved, and every car may be driven online');
await server.listen(config.port);
console.log(`Ridge Loop server on port ${config.port}, ${config.tickRate} updates a second`);
