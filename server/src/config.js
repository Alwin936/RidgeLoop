const number = (name, fallback, min, max) => {
  const v = Number(process.env[name]); return process.env[name] && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};
export const config = {
  port: number('PORT', 2567, 0, 65535),
  tickRate: number('TICK_RATE', 25, 5, 60),
  playersPerRoom: number('PLAYERS_PER_ROOM', 12, 1, 12),       // the starting grid has 12 places
  maxRooms: number('MAX_ROOMS', 100, 1, 10000),
  reconnectSeconds: number('RECONNECT_SECONDS', 30, 0, 600),
  raceWaitSeconds: number('RACE_WAIT_SECONDS', 45, 5, 600),     // how long an online race waits for players
  chunk: 512,                                                  // metres: players within the same square share traffic
  chunkCheckMs: 400, trafficBytes: 3600,
  emptyRoomSeconds: number('EMPTY_ROOM_SECONDS', 300, 1, 86400),
};
// e.g. ALLOWED_ORIGINS=https://my-game.vercel.app,https://my-game-*.vercel.app   (empty: any site)
const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean)
  .map(s => new RegExp('^' + s.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]*') + '$', 'i'));
export const originAllowed = origin => !allowed.length || (!!origin && allowed.some(r => r.test(origin)));
