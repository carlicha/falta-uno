// GET /api/riot?id=Nombre%23TAG: servidor y rango actuales. Se activa al añadir RIOT_API_KEY en Vercel.
import { Fail, redis, limit, riotId, hash, handler } from '../lib/store.js';

const PLATFORM = { euw1: 'EUW', eun1: 'EUNE', la1: 'LAN', la2: 'LAS', na1: 'NA', br1: 'BR', tr1: 'TR', kr: 'KR', jp1: 'JP', oc1: 'OCE' };
const TIER = { IRON: 'Hierro', BRONZE: 'Bronce', SILVER: 'Plata', GOLD: 'Oro', PLATINUM: 'Platino', EMERALD: 'Esmeralda', DIAMOND: 'Diamante', MASTER: 'Maestro', GRANDMASTER: 'Gran Maestro', CHALLENGER: 'Aspirante' };

async function riot(host, path) {
  const r = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': process.env.RIOT_API_KEY } });
  if (r.status === 404) throw new Fail(404, 'Riot no encuentra ese Riot ID.');
  if (!r.ok) { console.error('Riot', r.status, path.split('/').slice(0, 5).join('/')); throw new Fail(502, 'Riot no responde ahora.'); }
  return r.json();
}

export default handler(async req => {
  if (!process.env.RIOT_API_KEY) return { off: true };
  const id = riotId(req.query.id), key = `riot:${hash(id.toLowerCase())}`;
  await limit(req, 'riot', 30);
  const saved = await redis('GET', key);
  if (saved) return JSON.parse(saved);
  const [name, tag] = id.split('#').map(encodeURIComponent);
  const { puuid } = await riot('europe', `/riot/account/v1/accounts/by-riot-id/${name}/${tag}`);
  const { region } = await riot('europe', `/riot/account/v1/region/by-game/lol/by-puuid/${puuid}`);
  const platform = String(region).toLowerCase();
  if (!PLATFORM[platform]) throw new Fail(404, 'Servidor no disponible en esta web.');
  const entries = await riot(platform, `/lol/league/v4/entries/by-puuid/${puuid}`);
  const solo = entries.find(e => e.queueType === 'RANKED_SOLO_5x5');
  const out = { server: PLATFORM[platform], rank: TIER[solo?.tier] || 'Sin rango' };
  await redis('SET', key, JSON.stringify(out), 'EX', 600);
  return out;
});
