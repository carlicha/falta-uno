// Servidor y rango actuales según Riot. Devuelve null si no hay RIOT_API_KEY.
import { Fail, redis, hash } from './store.js';

const PLATFORM = { euw1: 'EUW', eun1: 'EUNE', la1: 'LAN', la2: 'LAS', na1: 'NA', br1: 'BR', tr1: 'TR', kr: 'KR', jp1: 'JP', oc1: 'OCE' };
const TIER = { IRON: 'Hierro', BRONZE: 'Bronce', SILVER: 'Plata', GOLD: 'Oro', PLATINUM: 'Platino', EMERALD: 'Esmeralda', DIAMOND: 'Diamante', MASTER: 'Maestro', GRANDMASTER: 'Gran Maestro', CHALLENGER: 'Aspirante' };

async function riot(host, path) {
  const r = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': process.env.RIOT_API_KEY } });
  if (r.status === 404) throw new Fail(404, 'Riot no encuentra ese Riot ID.');
  if (!r.ok) { console.error('Riot', r.status, path.split('/').slice(0, 5).join('/')); throw new Fail(502, 'Riot no responde ahora.'); }
  return r.json();
}

export async function rankOf(id) {
  if (!process.env.RIOT_API_KEY) return null;
  const key = `riot:${hash(id.toLowerCase())}`, saved = await redis('GET', key);
  if (saved) return JSON.parse(saved);
  const [name, tag] = id.split('#').map(x => encodeURIComponent(x.trim()));
  const { puuid } = await riot('europe', `/riot/account/v1/accounts/by-riot-id/${name}/${tag}`);
  const { region } = await riot('europe', `/riot/account/v1/region/by-game/lol/by-puuid/${puuid}`);
  const platform = String(region).toLowerCase();
  if (!PLATFORM[platform]) throw new Fail(404, 'Servidor no disponible en esta web.');
  const solo = (await riot(platform, `/lol/league/v4/entries/by-puuid/${puuid}`)).find(e => e.queueType === 'RANKED_SOLO_5x5');
  const out = { server: PLATFORM[platform], rank: TIER[solo?.tier] || 'Sin rango' };
  await redis('SET', key, JSON.stringify(out), 'EX', 600);
  return out;
}
