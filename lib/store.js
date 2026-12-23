// Base de datos Redis (Upstash por HTTP, u otro proveedor por conexión directa) y utilidades comunes de la API.
import { createHash } from 'node:crypto';
import { createClient } from 'redis';

export const ROLES = ['Top', 'Jungla', 'Mid', 'ADC', 'Support'];
export const SERVERS = ['EUW', 'EUNE', 'LAN', 'LAS', 'NA', 'BR', 'TR', 'KR', 'JP', 'OCE'];
export const RANKS = ['Sin rango', 'Hierro', 'Bronce', 'Plata', 'Oro', 'Platino', 'Esmeralda', 'Diamante', 'Maestro', 'Gran Maestro', 'Aspirante'];
export const MODES = ['SoloQ en dúo', 'Flex', 'Normales', 'ARAM', 'Clash'];
export const VOICES = ['Discord', 'Chat del juego', 'Me da igual'];
export const TAGS = ['Tranquilo', 'Tryhard', 'Sin flamear', 'Para subir', 'Para echar risas', 'Dúo fijo'];
export const KUDOS = ['Buen rollo', 'Comunica bien', 'Juega en equipo', 'Repetiría'];
export const TEAM_MODES = ['Flex', 'Clash'];
export const LIFE = 3 * 864e5;
export const MAX_ADS = 500;

export class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Vercel permite poner un prefijo a las variables, así que se buscan por su final.
export function credentials(env = process.env) {
  for (const [u, t] of [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['REDIS_REST_URL', 'REDIS_REST_TOKEN']]) {
    for (const name of Object.keys(env)) {
      const token = name.endsWith(u) && env[name.slice(0, -u.length) + t];
      if (token && env[name]) return { url: env[name], token };
    }
  }
  // Las direcciones rediss:// de Upstash llevan dentro los mismos datos.
  for (const name of Object.keys(env)) {
    if (!/(KV|REDIS)_URL$/.test(name)) continue;
    try {
      const x = new URL(env[name]);
      if (x.hostname.endsWith('.upstash.io') && x.password) return { url: `https://${x.hostname}`, token: decodeURIComponent(x.password) };
    } catch { /* no es una dirección válida */ }
  }
  for (const name of Object.keys(env)) if (/_URL$/.test(name) && /^rediss?:\/\//.test(env[name])) return { direct: env[name] };
  const sql = Object.values(env).some(v => /^postgres(ql)?:\/\//.test(v));
  throw new Fail(503, sql ? 'La base de datos conectada es Postgres, no Redis.' : 'Falta conectar una base de datos Redis en Vercel.');
}

// La conexión se reutiliza mientras la función siga viva.
let client;
async function direct(url, cmd) {
  if (!client) {
    const c = createClient({ url, socket: { connectTimeout: 5000, reconnectStrategy: n => (n > 3 ? new Error('sin conexión') : 200) } });
    c.on('error', e => console.error('Redis', e.message));
    client = c.connect().then(() => c, e => { client = null; throw e; });
  }
  const c = await client;
  if (!c.isOpen) { client = null; return direct(url, cmd); }
  const out = await c.sendCommand(cmd.map(String));
  // Según el protocolo, HGETALL puede llegar como objeto o Map en vez de lista.
  if (out instanceof Map) return [...out].flat();
  return out && typeof out === 'object' && !Array.isArray(out) ? Object.entries(out).flat() : out;
}

export async function redis(...cmd) {
  const { url, token, direct: tcp } = credentials();
  if (tcp) return direct(tcp, cmd);
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`Redis: ${j.error || r.status}`);
  return j.result;
}

export const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 24);

// Cada navegador guarda una clave secreta; aquí solo se usa su huella como identificador.
export function deviceId(req) {
  const t = String(req.headers['x-token'] || '');
  return /^[a-f0-9]{64}$/.test(t) ? hash(t) : null;
}

// Varios navegadores de la misma persona (enlazados por código o Discord) comparten identificador.
export async function userId(req, required = true) {
  const d = deviceId(req);
  if (d) return (await redis('HGET', 'alias', d)) || d;
  if (required) throw new Fail(401, 'Recarga la página y prueba otra vez.');
  return null;
}

export async function notBanned(uid) {
  if (await redis('GET', `ban:${uid}`)) throw new Fail(403, 'Tu cuenta está suspendida por reportes de otros jugadores.');
}

export const json = async (key, field, empty) => JSON.parse((await redis('HGET', key, field)) || 'null') ?? empty;
export const isId = v => /^[a-f0-9]{24}$/.test(v);
export const fresh = x => Date.now() - x.at < LIFE;

// Pasa todo lo de `from` a `to`: desde ese momento son la misma persona.
export async function adopt(from, to) {
  if (from === to) return;
  const [mine, theirs, a, b] = await Promise.all([redis('HGET', 'ads', from), redis('HGET', 'ads', to), json('push', from, []), json('push', to, [])]);
  if (mine && !theirs) await redis('HSET', 'ads', to, mine);
  if (a.length) await redis('HSET', 'push', to, JSON.stringify([...b, ...a].slice(-6)));
  for (const key of ['ads', 'joins', 'push', 'blocks']) await redis('HDEL', key, from);
  for (const key of ['alias', 'discord']) {
    const flat = (await redis('HGETALL', key)) || [];
    for (let i = 0; i < flat.length; i += 2) if (flat[i + 1] === from) await redis('HSET', key, flat[i], to);
  }
  await redis('HSET', 'alias', from, to);
}

export const ipHash = req => hash(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local');

export async function limit(req, name, max, seconds = 600) {
  const key = `rl:${name}:${ipHash(req)}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const n = await redis('INCR', key);
  if (n === 1) await redis('EXPIRE', key, seconds);
  if (n > max) throw new Fail(429, 'Vas demasiado rápido. Espera unos minutos.');
}

export async function readAll(key) {
  const flat = (await redis('HGETALL', key)) || [];
  const out = {};
  for (let i = 0; i < flat.length; i += 2) { try { out[flat[i]] = JSON.parse(flat[i + 1]); } catch { /* dato roto: se ignora */ } }
  return out;
}

export function riotId(v) {
  const s = String(v ?? '').trim();
  if (!/^[^#\p{C}]{3,16}#[^#\s\p{C}]{3,5}$/u.test(s)) throw new Fail(400, 'Escribe tu Riot ID completo: Nombre#TAG.');
  return s;
}

export const handler = fn => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try { res.status(200).json(await fn(req)); }
  catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    res.status(e.status || 500).json({ error: e instanceof Fail ? e.message : 'Algo ha fallado. Prueba otra vez.' });
  }
};
