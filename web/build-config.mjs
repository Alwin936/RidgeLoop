// Vercel runs this when it builds the site: puts MULTIPLAYER_URL (e.g. wss://my-server.onrender.com) into config.js
import { writeFileSync } from 'node:fs';
const url = (process.env.MULTIPLAYER_URL || '').trim().replace(/\/+$/, '');
if (url && !/^(wss?|https?):\/\/[^\s/]+/.test(url)) { console.error('MULTIPLAYER_URL must start with wss:// (or ws:// on your own machine)'); process.exit(1); }
if (!url) console.warn('MULTIPLAYER_URL is not set: this site will be single-player only');
writeFileSync(new URL('config.js', import.meta.url), `window.GAME_CONFIG=${JSON.stringify({ multiplayer: url })};\n`);
