// Base de datos Redis (Upstash) por HTTP y utilidades comunes de la API.
import { createHash } from 'node:crypto';

export const ROLES = ['Top', 'Jungla', 'Mid', 'ADC', 'Support'];
export const SERVERS = ['EUW', 'EUNE', 'LAN', 'LAS', 'NA', 'BR', 'TR', 'KR', 'JP', 'OCE'];
export const RANKS = ['Sin rango', 'Hierro', 'Bronce', 'Plata', 'Oro', 'Platino', 'Esmeralda', 'Diamante', 'Maestro', 'Gran Maestro', 'Aspirante'];
export const MODES = ['SoloQ en dúo', 'Flex', 'Normales', 'ARAM', 'Clash'];
export const VOICES = ['Discord', 'Chat del juego', 'Me da igual'];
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
  const other = Object.keys(env).some(n => /(REDIS|KV|POSTGRES|DATABASE|MONGODB)\w*_UR[LI]$/.test(n));
  throw new Fail(503, other ? 'La base de datos conectada no es Upstash Redis.' : 'Falta conectar la base de datos en Vercel.');
}

export async function redis(...cmd) {
  const { url, token } = credentials();
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`Redis: ${j.error || r.status}`);
  return j.result;
}

export const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 24);

// Cada navegador guarda una clave secreta; aquí solo se usa su huella como identificador.
export function userId(req, required = true) {
  const t = String(req.headers['x-token'] || '');
  if (/^[a-f0-9]{64}$/.test(t)) return hash(t);
  if (required) throw new Fail(401, 'Recarga la página y prueba otra vez.');
  return null;
}

export async function limit(req, name, max, seconds = 600) {
  const ip = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
  const key = `rl:${name}:${hash(ip)}:${Math.floor(Date.now() / 1000 / seconds)}`;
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
