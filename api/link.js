// POST {}: crea un código de un solo uso. POST { code }: este navegador pasa a ser la persona que creó el código.
import { randomInt } from 'node:crypto';
import { Fail, redis, userId, adopt, limit, handler } from '../lib/store.js';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export default handler(async req => {
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const me = await userId(req), raw = req.body?.code;
  await limit(req, 'link', 10);
  if (raw === undefined) {
    const code = Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join('');
    await redis('SET', `link:${code}`, me, 'EX', 600);
    return { code };
  }
  const code = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const to = code.length === 8 && await redis('GET', `link:${code}`);
  if (!to) throw new Fail(404, 'Ese código no vale o ha caducado.');
  await redis('DEL', `link:${code}`);
  await adopt(me, to);
  return { ok: true };
});
