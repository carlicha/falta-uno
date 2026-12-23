// GET: lista de campeones y su chibi oficial de TFT, si existe. Sale de Data Dragon, los datos públicos de Riot.
import { Fail } from '../lib/store.js';

const DD = 'https://ddragon.leagueoflegends.com';
const get = async path => { const r = await fetch(DD + path); if (!r.ok) throw new Fail(502, 'Riot no responde ahora.'); return r.json(); };

export function chibis(champions, tacticians) {
  const best = {};
  for (const t of Object.values(tacticians)) {
    const m = /^(Prestige )?Chibi (.+)$/.exec(t.name);
    if (!m) continue;
    // «Chibi Amumu» gana a «Chibi Surprise Party Amumu»: se queda el nombre más corto.
    const c = champions.filter(x => m[2] === x.en || m[2].endsWith(` ${x.en}`)).sort((a, b) => b.en.length - a.en.length)[0];
    if (c && (!best[c.id] || t.name.length < best[c.id].size)) best[c.id] = { size: t.name.length, file: t.image.full };
  }
  return best;
}

export default async function (req, res) {
  try {
    const [v] = await get('/api/versions.json');
    const [es, en, tft] = await Promise.all([
      get(`/cdn/${v}/data/es_ES/champion.json`), get(`/cdn/${v}/data/en_US/champion.json`),
      get(`/cdn/${v}/data/en_US/tft-tactician.json`).catch(() => ({ data: {} })),
    ]);
    const list = Object.values(es.data).map(c => ({ id: c.id, name: c.name, en: en.data[c.id]?.name || c.name, img: c.image.full }));
    const best = chibis(list, tft.data);
    for (const c of list) if (best[c.id]) c.chibi = best[c.id].file;
    list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ v, list });
  } catch (e) {
    console.error(e);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'No se pudo cargar la lista de campeones.' });
  }
}
