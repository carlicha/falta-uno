// POST { act: 'report' | 'block' | 'unblock' }: reportar un anuncio, bloquear a alguien o desbloquear a todos.
import { Fail, redis, json, isId, userId, ipHash, limit, handler } from '../lib/store.js';

export const REASONS = ['Insultos o acoso', 'Se hace pasar por otra persona', 'Spam o boosting', 'Otro motivo'];

export default handler(async req => {
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const me = await userId(req), { act, id, reason } = req.body || {};
  await limit(req, 'safety', 20);
  if (act === 'unblock') { await redis('HDEL', 'blocks', me); return { ok: true }; }
  if (!isId(id) || id === me) throw new Fail(400, 'Ese anuncio no existe.');
  if (act === 'report') {
    if (!REASONS.includes(reason)) throw new Fail(400, 'Elige un motivo.');
    if (!await redis('HEXISTS', 'ads', id)) throw new Fail(404, 'Ese anuncio ya no está.');
    const all = await json('reports', id, {});
    all[me] = { reason, ip: ipHash(req), at: Date.now() };
    await redis('HSET', 'reports', id, JSON.stringify(all));
  } else if (act !== 'block') throw new Fail(400, 'Acción desconocida.');
  // Reportar también bloquea: no tienes por qué seguir viéndolo.
  const mine = await json('blocks', me, []);
  if (!mine.includes(id)) await redis('HSET', 'blocks', me, JSON.stringify([...mine, id].slice(-200)));
  return { ok: true };
});
