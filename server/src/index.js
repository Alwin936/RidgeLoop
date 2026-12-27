import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CityRoom } from './CityRoom.js';
import { config, originAllowed } from './config.js';

// which websites' pages may read this server's answers (joining is checked again in CityRoom.onAuth)
matchMaker.controller.getCorsHeaders = headers => {
  const origin = headers.get('origin');
  return { 'Access-Control-Allow-Origin': originAllowed(origin) ? origin || '*' : 'null', Vary: 'Origin' };
};

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ maxPayload: 2048, pingInterval: 4000, pingMaxRetries: 2 }),
  express: app => {
    app.disable('x-powered-by');
    app.get('/health', (_req, res) => { res.json({ ok: true }); });
    // open public rooms, for the lobby
    app.get('/rooms', async (_req, res) => {
      const rooms = await matchMaker.query({ name: 'city', private: false });
      res.set('Cache-Control', 'no-store').json(rooms.map(r => ({ code: r.roomId, players: r.clients, max: r.maxClients })));
    });
  },
});
server.define('city', CityRoom);
await server.listen(config.port);
console.log(`Ridge Loop server on port ${config.port}, ${config.tickRate} updates a second`);
