// Avisos en el móvil. Las claves se crean solas la primera vez y se guardan en la base de datos.
import webpush from 'web-push';
import { redis, json } from './store.js';

export async function vapid() {
  let k = await redis('GET', 'vapid');
  if (!k) { await redis('SET', 'vapid', JSON.stringify(webpush.generateVAPIDKeys()), 'NX'); k = await redis('GET', 'vapid'); }
  return JSON.parse(k);
}

// Solo se envía a los servicios de avisos de los navegadores, nunca a otra dirección.
const HOSTS = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.apple\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*notify\.windows\.com$/];
export function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && HOSTS.some(h => h.test(u.hostname)) && s.endpoint.length < 1200 && /^[\w-]{20,200}=*$/.test(s.keys.p256dh) && /^[\w-]{10,100}=*$/.test(s.keys.auth);
  } catch { return false; }
}

export async function notify(uid, title, body) {
  try {
    const subs = await json('push', uid, []);
    if (!subs.length) return;
    const k = await vapid(), gone = [];
    await Promise.all(subs.map(s => webpush.sendNotification(s, JSON.stringify({ title, body }), {
      vapidDetails: { subject: 'https://falta-uno-psi.vercel.app', publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 21600, urgency: 'high', timeout: 4000,
    }).catch(e => { if ([404, 410].includes(e.statusCode)) gone.push(s.endpoint); else console.error('Aviso', e.statusCode || e.message); })));
    if (gone.length) await redis('HSET', 'push', uid, JSON.stringify(subs.filter(s => !gone.includes(s.endpoint))));
  } catch (e) { console.error('Avisos', e.message); }
}
