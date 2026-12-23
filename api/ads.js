// GET: tablón. POST: publica o actualiza tu anuncio. PATCH: «disponible ahora». DELETE: retira tu anuncio.
import { ROLES, SERVERS, RANKS, MODES, VOICES, TAGS, TEAM_MODES, MAX_ADS, Fail, redis, json, userId, notBanned, limit, readAll, riotId, fresh, handler } from '../lib/store.js';
import { rankOf } from '../lib/riot.js';

const HOUR = 36e5, HIDE_AT = 3;
const one = (v, list, what) => { if (!list.includes(v)) throw new Fail(400, `Revisa el campo ${what}.`); return v; };
const roles = v => { const r = Array.isArray(v) ? ROLES.filter(x => v.includes(x)) : []; if (!r.length) throw new Fail(400, 'Marca al menos una posición tuya y una que te falte.'); return r; };
const text = (v, max) => String(v ?? '').replace(/[^\P{C}\n]/gu, '').trim().slice(0, max);

async function board(req) {
  const me = await userId(req, false);
  const [ads, joins, blocks, reports, kudos, linked, dms] = await Promise.all(['ads', 'joins', 'blocks', 'reports', 'kudos', 'linked', 'dms'].map(readAll));
  const cut = id => me && ((blocks[me] || []).includes(id) || (blocks[id] || []).includes(me));
  // Se oculta un anuncio cuando lo reportan varias personas desde conexiones distintas, hasta revisarlo.
  const review = id => new Set(Object.values(reports[id] || {}).map(x => x.ip)).size >= HIDE_AT;
  const seen = {};
  for (const [uid, j] of Object.entries(joins)) {
    // Cada persona ve sus propias candidaturas y las que recibe, no las ajenas.
    const list = Object.fromEntries(Object.entries(j.list || {}).filter(([ad, x]) => fresh(x) && me && (uid === me ? !cut(ad) : ad === me && !cut(uid))));
    if (Object.keys(list).length) seen[uid] = { list };
  }
  const out = Object.entries(ads).filter(([id, a]) => fresh(a) && !cut(id) && (id === me || !review(id))).map(([id, a]) => {
    const seats = a.seats || {}, inside = id === me || Object.values(seats).some(s => s.uid === me), likes = {};
    for (const tags of Object.values(kudos[id] || {})) for (const t of tags) likes[t] = (likes[t] || 0) + 1;
    return {
      ...a, id, likes, linked: !!linked[id], review: id === me && review(id),
      // Quién ocupa cada hueco solo lo ve el propio equipo.
      seats: Object.fromEntries(Object.entries(seats).map(([r, s]) => [r, inside ? s : true])),
    };
  }).sort((a, b) => b.at - a.at);
  const given = me ? Object.fromEntries(Object.entries(kudos).filter(([, k]) => k[me]).map(([id, k]) => [id, k[me]])) : {};
  const talks = Object.entries(dms).flatMap(([k, d]) => {
    const ids = k.split(':'), uid = ids.find(x => x !== me), m = d.m.filter(fresh);
    return me && ids.includes(me) && uid && m.length && !cut(uid) ? [{ uid, riot: d.n[uid] || joins[uid]?.list?.[me]?.riot || '', msgs: m.map(x => ({ mine: x.f === me, t: x.t, at: x.at })) }] : [];
  }).sort((a, b) => b.msgs.at(-1).at - a.msgs.at(-1).at);
  return { me, ads: out, joins: seen, dms: talks, given, blocked: me ? (blocks[me] || []).length : 0, linked: !!(me && linked[me]), discord: !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET) };
}

export default handler(async req => {
  if (req.method === 'GET') return board(req);
  const me = await userId(req), b = req.body || {};
  if (req.method === 'DELETE') { await redis('HDEL', 'ads', me); return board(req); }
  await notBanned(me);
  await limit(req, 'ads', 25);
  const prev = await json('ads', me, null);
  if (req.method === 'PATCH') {
    if (!prev || !fresh(prev)) throw new Fail(404, 'Tu anuncio ya no está. Publícalo otra vez.');
    await redis('HSET', 'ads', me, JSON.stringify({ ...prev, now: b.now ? Date.now() + HOUR : 0 }));
    return board(req);
  }
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const mode = one(b.mode, MODES, 'modo'), team = !!b.team && TEAM_MODES.includes(mode), mine = roles(b.mine), want = roles(b.want);
  if (team && mine.some(r => want.includes(r))) throw new Fail(400, 'En un equipo, cada posición es de una sola persona.');
  const ad = {
    riot: riotId(b.riot), server: one(b.server, SERVERS, 'servidor'), rank: one(b.rank, RANKS, 'rango'), mode, team, mine, want,
    when: text(b.when, 60), voice: one(b.voice, VOICES, 'voz'), msg: text(b.msg, 240), tags: Array.isArray(b.tags) ? TAGS.filter(t => b.tags.includes(t)).slice(0, 3) : [],
    champ: /^[A-Za-z0-9]{2,24}$/.test(b.champ) ? b.champ : '', ctype: b.ctype === 'play' ? 'play' : 'main',
    now: b.now ? Date.now() + HOUR : 0, at: Date.now(),
    seats: team ? Object.fromEntries(Object.entries(prev?.seats || {}).filter(([r]) => want.includes(r))) : {},
  };
  // Con la clave de Riot manda el rango real, no el que escriba la persona.
  try { const real = await rankOf(ad.riot); if (real) Object.assign(ad, real, { ver: true }); }
  catch (e) { if (e.status === 404) throw e; console.error('Rango', e.message); }
  const [all, joins, dms] = await Promise.all([readAll('ads'), readAll('joins'), readAll('dms')]);
  const old = Object.keys(all).filter(id => !fresh(all[id]));
  if (old.length) await redis('HDEL', 'ads', ...old);
  const stale = Object.keys(joins).filter(id => !Object.values(joins[id].list || {}).some(fresh));
  if (stale.length) await redis('HDEL', 'joins', ...stale);
  const quiet = Object.keys(dms).filter(k => !dms[k].m.some(fresh));
  if (quiet.length) await redis('HDEL', 'dms', ...quiet);
  if (!all[me] && Object.keys(all).length - old.length >= MAX_ADS) throw new Fail(503, 'El tablón está lleno. Prueba más tarde.');
  await redis('HSET', 'ads', me, JSON.stringify(ad));
  return board(req);
});
