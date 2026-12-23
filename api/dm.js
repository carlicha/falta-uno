// POST { id, text, riot }: mensaje directo. Máximo dos por persona y conversación; se borran a los 3 días.
import { Fail, redis, json, isId, fresh, userId, notBanned, limit, riotId, handler } from '../lib/store.js';
import { notify } from '../lib/push.js';

const MAX = 2;

export default handler(async req => {
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const me = await userId(req), { id, text, riot } = req.body || {};
  if (!isId(id) || id === me) throw new Fail(400, 'No se puede escribir a esa persona.');
  await notBanned(me);
  await limit(req, 'dm', 20);
  const t = String(text ?? '').replace(/[^\P{C}\n]/gu, '').trim().slice(0, 160);
  if (!t) throw new Fail(400, 'Escribe algo.');
  if (/https?:|www\.|\b[\w-]+\.(com|net|org|gg|es|io|ru|xyz|link|me|ly|app|site|top)\b/i.test(t)) throw new Fail(400, 'No se pueden mandar enlaces.');
  const key = [me, id].sort().join(':');
  const [mine, theirs, joined, old, b1, b2] = await Promise.all([json('ads', me, null), json('ads', id, null), json('joins', id, {}), json('dms', key, { m: [], n: {} }), json('blocks', me, []), json('blocks', id, [])]);
  if (b1.includes(id) || b2.includes(me)) throw new Fail(404, 'No se puede escribir a esa persona.');
  const m = old.m.filter(fresh);
  // Solo a quien tiene anuncio, se ha apuntado al tuyo o ya te ha escrito.
  if (!(theirs && fresh(theirs)) && !(joined.list?.[me] && fresh(joined.list[me])) && !m.length) throw new Fail(404, 'Esa persona ya no está.');
  if (m.filter(x => x.f === me).length >= MAX) throw new Fail(400, 'Ya le has mandado tus 2 mensajes. Agrégale en el cliente para seguir hablando.');
  const name = mine && fresh(mine) ? mine.riot : riotId(riot);
  m.push({ f: me, t, at: Date.now() });
  await redis('HSET', 'dms', key, JSON.stringify({ m, n: { ...old.n, [me]: name, ...(theirs ? { [id]: theirs.riot } : {}) } }));
  await notify(id, `Mensaje de ${name}`, t);
  return { ok: true };
});
