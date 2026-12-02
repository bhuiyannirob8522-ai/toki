/* api/chats.js - Vercel Serverless Function for TOKI.
   Signed-in chat storage. The frontend POSTs {credential, chats} to
   save or {credential, action:'load'} to load. The credential is a
   Google ID token; it is verified server-side with Google's tokeninfo
   endpoint (same as api/auth/google.js) and the Google user id (sub)
   is used as the storage key - no user data is trusted from the client.
   Guest chats are never sent here and never persisted.
   Storage: Vercel KV (free tier) via its REST API. Provision it in the
   Vercel dashboard (Storage -> KV) and set KV_REST_API_URL and
   KV_REST_API_TOKEN in the project environment. Until then this endpoint
   answers 503 and the app keeps signed-in chats in memory only for that
   session. No database credential or API key is ever sent to the page. */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const kvUrl = process.env.KV_REST_API_URL;
  const kvToken = process.env.KV_REST_API_TOKEN;
  if (!kvUrl || !kvToken) return res.status(503).json({ error: 'Chat storage is not configured', detail: 'Provision Vercel KV (free tier) in the Vercel dashboard and set KV_REST_API_URL and KV_REST_API_TOKEN.' });
  const body = req.body || {};
  if (!body.credential) return res.status(400).json({ error: 'Missing credential' });
  let tokenInfo;
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(body.credential));
    if (!r.ok) return res.status(401).json({ error: 'Invalid Google token' });
    tokenInfo = await r.json();
    if (tokenInfo.aud !== process.env.GOOGLE_CLIENT_ID) return res.status(401).json({ error: 'Token was not issued for this app' });
    if (tokenInfo.iss !== 'https://accounts.google.com' && tokenInfo.iss !== 'accounts.google.com') return res.status(401).json({ error: 'Token was not issued by Google' });
    if (Number(tokenInfo.exp) * 1000 <= Date.now()) return res.status(401).json({ error: 'Token has expired' });
    if (tokenInfo.email_verified !== 'true') return res.status(401).json({ error: 'Email is not verified by Google' });
  } catch (e) {
    return res.status(500).json({ error: 'Could not verify Google sign-in' });
  }
  const key = 'toki:chats:' + tokenInfo.sub;
  const base = String(kvUrl).replace(/\/$/, '');
  const kv = (path, opts) => fetch(base + path, { method: (opts && opts.method) || 'GET', headers: { ...((opts && opts.headers) || {}), Authorization: 'Bearer ' + kvToken }, body: opts && opts.body });
  try {
    if (body.action === 'load' || !Array.isArray(body.chats)) {
      const r = await kv('/get/' + encodeURIComponent(key));
      const d = await r.json().catch(() => ({}));
      let chats = [];
      if (d && typeof d.result === 'string') { try { chats = JSON.parse(d.result); } catch (e) { chats = []; } }
      return res.status(200).json({ chats: Array.isArray(chats) ? chats.slice(0, 50) : [] });
    }
    const chats = body.chats.slice(0, 50);
    const r = await kv('/set/' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(chats) });
    if (!r.ok) return res.status(502).json({ error: 'Could not save chats' });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ error: 'Chat storage failed', detail: String(e) });
  }
}
