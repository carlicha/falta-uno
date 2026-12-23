// GET: tablón. POST: publica o actualiza tu anuncio. DELETE: retira tu anuncio.
import { ROLES, SERVERS, RANKS, MODES, VOICES, LIFE, MAX_ADS, Fail, redis, userId, limit, readAll, riotId, handler } from '../lib/store.js';

const one = (v, list, what) => { if (!list.includes(v)) throw new Fail(400, `Revisa el campo ${what}.`); return v; };
const roles = v => { const r = Array.isArray(v) ? ROLES.filter(x => v.includes(x)) : []; if (!r.length) throw new Fail(400, 'Marca al menos una posición tuya y una que te falte.'); return r; };
const text = (v, max) => String(v ?? '').replace(/[^\P{C}\n]/gu, '').trim().slice(0, max);
const fresh = x => Date.now() - x.at < LIFE;

async function board(req) {
  const me = userId(req, false);
  const [ads, joins] = await Promise.all([readAll('ads'), readAll('joins')]);
  const seen = {};
  for (const [uid, j] of Object.entries(joins)) {
    // Cada persona ve sus propias candidaturas y las que recibe su anuncio, no las ajenas.
    const list = Object.fromEntries(Object.entries(j.list || {}).filter(([ad, x]) => fresh(x) && me && (uid === me || ad === me)));
    if (Object.keys(list).length) seen[uid] = { list };
  }
  return { me, ads: Object.entries(ads).filter(([, a]) => fresh(a)).map(([id, a]) => ({ ...a, id })).sort((a, b) => b.at - a.at), joins: seen };
}

export default handler(async req => {
  if (req.method === 'GET') return board(req);
  const me = userId(req);
  if (req.method === 'DELETE') { await redis('HDEL', 'ads', me); return board(req); }
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  await limit(req, 'ads', 12);
  const b = req.body || {};
  const ad = {
    riot: riotId(b.riot), server: one(b.server, SERVERS, 'servidor'), rank: one(b.rank, RANKS, 'rango'), mode: one(b.mode, MODES, 'modo'),
    mine: roles(b.mine), want: roles(b.want), when: text(b.when, 60), voice: one(b.voice, VOICES, 'voz'), msg: text(b.msg, 240),
    champ: /^[A-Za-z0-9]{2,24}$/.test(b.champ) ? b.champ : '', ctype: b.ctype === 'play' ? 'play' : 'main', at: Date.now(),
  };
  const all = await readAll('ads');
  const old = Object.keys(all).filter(id => !fresh(all[id]));
  if (old.length) await redis('HDEL', 'ads', ...old);
  if (!all[me] && Object.keys(all).length - old.length >= MAX_ADS) throw new Fail(503, 'El tablón está lleno. Prueba más tarde.');
  await redis('HSET', 'ads', me, JSON.stringify(ad));
  return board(req);
});
