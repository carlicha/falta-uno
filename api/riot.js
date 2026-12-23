// GET /api/riot?id=Nombre%23TAG: servidor y rango actuales. Se activa al añadir RIOT_API_KEY en Vercel.
import { limit, riotId, handler } from '../lib/store.js';
import { rankOf } from '../lib/riot.js';

export default handler(async req => {
  if (!process.env.RIOT_API_KEY) return { off: true };
  const id = riotId(req.query.id);
  await limit(req, 'riot', 30);
  return rankOf(id);
});
