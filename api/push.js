// GET: clave pública. POST: activa los avisos en este navegador. DELETE: los apaga.
import { Fail, redis, json, userId, limit, handler } from '../lib/store.js';
import { vapid, validSub, notify } from '../lib/push.js';

export default handler(async req => {
  if (req.method === 'GET') return { key: (await vapid()).publicKey };
  const me = await userId(req), b = req.body || {};
  await limit(req, 'push', 20);
  const subs = (await json('push', me, [])).filter(s => s.endpoint !== (b.sub?.endpoint || b.endpoint));
  if (req.method === 'POST') {
    if (!validSub(b.sub)) throw new Fail(400, 'Este navegador no permite avisos.');
    subs.push({ endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } });
  }
  await redis('HSET', 'push', me, JSON.stringify(subs.slice(-6)));
  if (req.method === 'POST') await notify(me, 'Avisos activados', 'Te avisaremos cuando alguien se apunte o haya match.');
  return { ok: true };
});
