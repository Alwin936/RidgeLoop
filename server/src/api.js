import express from 'express';
import { bank, Refused } from './bank.js';
import { originAllowed } from './config.js';

// so many requests per window and address
const limit = (max, seconds) => { const seen = new Map(); setInterval(() => seen.clear(), seconds * 1000).unref();
  return (req, res, next) => { const n = (seen.get(req.ip) || 0) + 1; seen.set(req.ip, n); n > max ? res.status(429).json({ error: 'Too many tries. Wait a moment.' }) : next(); }; };

export function addApi(app) {
  app.set('trust proxy', 1);                          // Render and similar hosts put one proxy in front
  const api = express.Router();
  api.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !originAllowed(origin)) return res.status(403).json({ error: 'This website may not use this server.' });
    res.set({ 'Access-Control-Allow-Origin': origin || '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400', Vary: 'Origin', 'Cache-Control': 'no-store' });
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (!bank.on) return res.status(501).json({ error: 'This server has no database.', local: true });
    next();
  });
  api.use(limit(240, 60), express.json({ limit: '4kb' }));
  const open = (path, guard, work) => api.post(path, guard, async (req, res) => { res.json(await work(req.body ?? {})); });
  open('/register', limit(20, 3600), b => bank.register(b));
  open('/login', limit(10, 60), b => bank.login(b));
  // everything below needs the token of a signed-in browser
  const own = (method, path, work, any = false) => api[method](path, async (req, res) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1], id = token && await bank.who(token, any);
    if (!id) throw new Refused(401, 'Sign in again.');
    res.json(await work(id, req.body ?? {}, token) ?? {});
  });
  own('get', '/me', id => bank.profile(id), true);
  own('post', '/logout', async (_id, _b, token) => { await bank.logout(token); });
  own('post', '/save', (id, b) => bank.save(id, b), true);
  own('post', '/name', (id, b) => bank.rename(id, b));
  own('post', '/starter', (id, b) => bank.starter(id, b.car));
  own('post', '/buy', (id, b) => bank.buy(id, b.car));
  own('post', '/drive', (id, b) => bank.drive(id, b));
  own('post', '/race/start', (id, b) => bank.raceStart(id, b));
  own('post', '/race/end', (id, b) => bank.raceEnd(id, b));
  api.use((e, _req, res, _next) => {
    if (e instanceof Refused) return res.status(e.status).json({ error: e.message });
    if (e.type?.startsWith?.('entity.') || e instanceof SyntaxError) return res.status(400).json({ error: 'That request is not valid.' });
    console.error('api:', e.message); res.status(503).json({ error: 'The save server is not answering. Try again in a moment.' });
  });
  app.use('/api', api);
}
