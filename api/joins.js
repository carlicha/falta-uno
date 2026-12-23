// POST: te apuntas a un anuncio, o correspondes a quien se ha apuntado al tuyo (match). DELETE: te desapuntas.
import { ROLES, LIFE, Fail, redis, userId, limit, riotId, handler } from '../lib/store.js';

export default handler(async req => {
  if (!['POST', 'DELETE'].includes(req.method)) throw new Fail(405, 'Método no permitido.');
  const me = userId(req), b = req.body || {}, id = String(b.id || '');
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Fail(400, 'Ese anuncio no existe.');
  await limit(req, 'joins', 40);
  const cur = JSON.parse((await redis('HGET', 'joins', me)) || '{"list":{}}');
  const list = Object.fromEntries(Object.entries(cur.list || {}).filter(([, x]) => Date.now() - x.at < LIFE));
  if (req.method === 'DELETE') delete list[id];
  else {
    const raw = await redis('HGET', 'ads', id), ad = raw && JSON.parse(raw);
    if (id === me) throw new Fail(400, 'Ese anuncio es tuyo.');
    // Si esa persona ya se ha apuntado a ti, puedes corresponder aunque no tenga anuncio.
    const theirs = JSON.parse((await redis('HGET', 'joins', id)) || '{}').list?.[me];
    const back = theirs && Date.now() - theirs.at < LIFE;
    if (!back && (!ad || Date.now() - ad.at >= LIFE)) throw new Fail(404, 'Ese anuncio ya no está.');
    if (!ROLES.includes(b.role) || (!back && !ad.want.includes(b.role))) throw new Fail(400, 'Ya no buscan esa posición.');
    if (Object.keys(list).length >= 30 && !list[id]) throw new Fail(400, 'Estás apuntado a demasiados anuncios.');
    list[id] = { riot: riotId(b.riot), role: b.role, at: Date.now() };
  }
  if (Object.keys(list).length) await redis('HSET', 'joins', me, JSON.stringify({ list }));
  else await redis('HDEL', 'joins', me);
  return { ok: true };
});
