// POST: te apuntas a un anuncio, o correspondes a quien se ha apuntado al tuyo (match). DELETE: te desapuntas.
import { ROLES, Fail, redis, json, isId, fresh, userId, notBanned, limit, riotId, handler } from '../lib/store.js';
import { notify } from '../lib/push.js';

const open = (ad, role) => ad.want.includes(role) && !ad.seats?.[role];
const save = (id, ad) => redis('HSET', 'ads', id, JSON.stringify(ad));

// Al hacer match, quien se apuntó a un equipo ocupa su hueco.
async function sit(owner, uid, role, riot) {
  const ad = await json('ads', owner, null);
  if (!ad?.team || !open(ad, role) || Object.values(ad.seats || {}).some(s => s.uid === uid)) return;
  await save(owner, { ...ad, seats: { ...ad.seats, [role]: { uid, riot } } });
}
async function leave(owner, uid) {
  const ad = await json('ads', owner, null);
  if (!ad || !Object.values(ad.seats || {}).some(s => s.uid === uid)) return;
  await save(owner, { ...ad, seats: Object.fromEntries(Object.entries(ad.seats).filter(([, s]) => s.uid !== uid)) });
}

export default handler(async req => {
  if (!['POST', 'DELETE'].includes(req.method)) throw new Fail(405, 'Método no permitido.');
  const me = await userId(req), b = req.body || {}, id = String(b.id || '');
  if (!isId(id)) throw new Fail(400, 'Ese anuncio no existe.');
  await limit(req, 'joins', 40);
  const cur = await json('joins', me, { list: {} });
  const list = Object.fromEntries(Object.entries(cur.list || {}).filter(([, x]) => fresh(x)));
  const write = () => Object.keys(list).length ? redis('HSET', 'joins', me, JSON.stringify({ list })) : redis('HDEL', 'joins', me);
  if (req.method === 'DELETE') {
    delete list[id];
    await write(); await leave(id, me); await leave(me, id);
    return { ok: true };
  }
  await notBanned(me);
  if (id === me) throw new Fail(400, 'Ese anuncio es tuyo.');
  const [ad, mineAd, back, b1, b2] = await Promise.all([json('ads', id, null), json('ads', me, null), json('joins', id, {}), json('blocks', me, []), json('blocks', id, [])]);
  if (b1.includes(id) || b2.includes(me)) throw new Fail(404, 'Ese anuncio ya no está.');
  // Si esa persona ya se ha apuntado a ti, puedes corresponder aunque no tenga anuncio.
  const theirs = back.list?.[me], mutual = !!theirs && fresh(theirs);
  if (!mutual && (!ad || !fresh(ad))) throw new Fail(404, 'Ese anuncio ya no está.');
  if (!ROLES.includes(b.role) || (!mutual && !open(ad, b.role))) throw new Fail(400, 'Esa posición ya está ocupada o no la buscan.');
  if (mutual && mineAd?.team && fresh(mineAd) && !open(mineAd, theirs.role)) throw new Fail(400, 'Esa posición de tu equipo ya está ocupada.');
  if (Object.keys(list).length >= 30 && !list[id]) throw new Fail(400, 'Estás apuntado a demasiados anuncios.');
  const riot = riotId(b.riot), again = !!list[id];
  list[id] = { riot, role: b.role, at: Date.now() };
  await write();
  if (mutual) {
    await sit(me, id, theirs.role, theirs.riot); await sit(id, me, b.role, riot);
    await redis('HSETNX', 'met', [me, id].sort().join(':'), Date.now());
  }
  // Como mucho un aviso por hora y persona, para que nadie pueda molestar apuntándose y desapuntándose.
  if (!again && await redis('SET', `ntf:${mutual ? 'm' : 'j'}:${me}:${id}`, 1, 'NX', 'EX', 3600)) {
    await (mutual ? notify(id, '¡Es un match!', `${riot} también quiere jugar contigo.`) : notify(id, 'Alguien se ha apuntado', `${riot} quiere jugar contigo de ${b.role}.`));
  }
  return { ok: true };
});
