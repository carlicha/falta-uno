// POST: empieza la entrada con Discord. GET: vuelta desde Discord. Se activa con DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET.
import { randomBytes } from 'node:crypto';
import { Fail, redis, userId, adopt, limit, handler } from '../lib/store.js';

const on = () => process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET;
const back = req => `https://${req.headers.host}/api/discord`;

const start = res => handler(async req => {
  if (req.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  if (!on()) throw new Fail(503, 'La entrada con Discord aún no está activada.');
  const me = await userId(req);
  await limit(req, 'discord', 10);
  const state = randomBytes(24).toString('hex');
  await redis('SET', `state:${state}`, me, 'EX', 600);
  // La cookie ata la vuelta a este mismo navegador: nadie puede enlazarte su cuenta con un enlace.
  res.setHeader('Set-Cookie', `fu_state=${state}; Path=/api/discord; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  return { url: `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify', redirect_uri: back(req), state })}` };
});

async function finish(req, res) {
  const go = r => { res.statusCode = 302; res.setHeader('Location', `/?discord=${r}`); res.setHeader('Cache-Control', 'no-store'); res.end(); };
  try {
    const state = String(req.query.state || ''), cookie = /(?:^|; )fu_state=([a-f0-9]{48})/.exec(req.headers.cookie || '')?.[1];
    if (!on() || !req.query.code || !/^[a-f0-9]{48}$/.test(state) || state !== cookie) return go('no');
    const me = await redis('GET', `state:${state}`);
    if (!me) return go('no');
    await redis('DEL', `state:${state}`);
    const t = await fetch('https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: String(req.query.code), redirect_uri: back(req) }) });
    if (!t.ok) throw new Error(`token ${t.status}`);
    const u = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${(await t.json()).access_token}` } });
    const { id } = await u.json();
    if (!u.ok || !/^\d{5,25}$/.test(id)) throw new Error(`usuario ${u.status}`);
    const known = await redis('HGET', 'discord', id);
    if (known) await adopt(me, known); else await redis('HSET', 'discord', id, me);
    await redis('HSET', 'linked', known || me, 1);
    go('ok');
  } catch (e) { console.error('Discord', e.message); go('no'); }
}

export default (req, res) => (req.method === 'GET' ? finish(req, res) : start(res)(req, res));
