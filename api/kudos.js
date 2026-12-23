// POST { id, tags }: valora en positivo a alguien con quien hiciste match hace al menos 20 minutos.
import { KUDOS, Fail, redis, json, isId, userId, notBanned, limit, handler } from '../lib/store.js';

export default handler(async req => {
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const me = await userId(req), { id, tags } = req.body || {};
  await notBanned(me);
  await limit(req, 'kudos', 20);
  const since = isId(id) && await redis('HGET', 'met', [me, id].sort().join(':'));
  if (!since) throw new Fail(403, 'Solo puedes valorar a gente con la que has hecho match.');
  if (Date.now() - since < 12e5) throw new Fail(403, 'Podrás valorar 20 minutos después del match.');
  const all = await json('kudos', id, {}), ok = Array.isArray(tags) ? KUDOS.filter(t => tags.includes(t)) : [];
  if (ok.length) all[me] = ok; else delete all[me];
  await redis('HSET', 'kudos', id, JSON.stringify(all));
  return { ok: true };
});
