import { config } from './config.js';

// Who shares traffic with whom. Two or more players in the same 512 m square form a group: the one who was there
// first simulates its traffic and streams it (message 'c'); the rest show those cars. Alone, nothing is streamed.
export function groupTraffic(room) {
  const cells = new Map();
  room.state.players.forEach((p, id) => {
    if (!p.on || p.away || !p.traffic || !p.t) return;
    const k = Math.floor(p.x / config.chunk) + ',' + Math.floor(p.z / config.chunk);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(id);
  });
  const next = new Map(), was = room.lone ?? new Map(), now = Date.now(), here = new Map();
  for (const [k, ids] of cells) {
    for (const id of ids) here.set(id, was.get(id)?.k === k ? was.get(id) : { k, since: now });
    if (ids.length < 2) continue;
    // keep the present owner while they stay; otherwise the player who has been in the chunk longest takes over
    const owner = ids.find(id => { const g = room.groups.get(id); return g && g.owner === id && g.k === k; })
      ?? ids.reduce((a, b) => (here.get(b).since < here.get(a).since ? b : a));
    const g = { k, owner, members: ids };
    for (const id of ids) next.set(id, g);
  }
  room.lone = here;
  for (const c of room.clients) {
    const a = room.groups.get(c.sessionId), b = next.get(c.sessionId), say = g => (g ? g.owner + '|' + g.members.join() : '');
    if (say(a) !== say(b)) c.send('share', b ? { owner: b.owner, members: b.members } : null);
  }
  room.groups = next;
}
