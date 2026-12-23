// Moderación. Se activa con ADMIN_KEY en Vercel. GET: anuncios reportados. POST { id, act: 'ok' | 'ban' }.
import { timingSafeEqual, createHash } from 'node:crypto';
import { Fail, redis, isId, limit, readAll, handler } from '../lib/store.js';

const sha = v => createHash('sha256').update(String(v || '')).digest();

export default handler(async req => {
  if (!process.env.ADMIN_KEY || process.env.ADMIN_KEY.length < 10) throw new Fail(503, 'Añade ADMIN_KEY en Vercel, de 10 caracteres o más, y vuelve a desplegar.');
  await limit(req, 'admin', 60);
  if (!timingSafeEqual(sha(req.headers['x-admin']), sha(process.env.ADMIN_KEY))) { await limit(req, 'adminbad', 8); throw new Fail(401, 'Clave incorrecta.'); }
  if (req.method === 'POST') {
    const { id, act } = req.body || {};
    if (!isId(id) || !['ok', 'ban'].includes(act)) throw new Fail(400, 'Acción desconocida.');
    if (act === 'ban') { await redis('SET', `ban:${id}`, 1, 'EX', 2592000); await redis('HDEL', 'ads', id); await redis('HDEL', 'joins', id); }
    await redis('HDEL', 'reports', id);
  }
  const [reports, ads] = await Promise.all([readAll('reports'), readAll('ads')]);
  return { list: Object.entries(reports).map(([id, r]) => ({ id, riot: ads[id]?.riot, msg: ads[id]?.msg, reasons: Object.values(r).map(x => x.reason) })).sort((a, b) => b.reasons.length - a.reasons.length) };
});
