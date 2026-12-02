// Verifies a Google Identity Services ID token server-side.
// The frontend sends the credential (a JWT issued by Google) it receives
// from Google's own sign-in. We never trust a name/email typed into a form:
// Google's tokeninfo endpoint checks the token's signature, and we check
// that it was issued for this app (aud), by Google (iss), has not expired
// (exp), and that the email is verified by Google (email_verified).
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const credential = req.body && req.body.credential;
  if (!credential) return res.status(400).json({ error: 'Missing credential' });
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
    if (!r.ok) return res.status(401).json({ error: 'Invalid Google token' });
    const t = await r.json();
    if (t.aud !== process.env.GOOGLE_CLIENT_ID) return res.status(401).json({ error: 'Token was not issued for this app' });
    if (t.iss !== 'https://accounts.google.com' && t.iss !== 'accounts.google.com') return res.status(401).json({ error: 'Token was not issued by Google' });
    if (Number(t.exp) * 1000 <= Date.now()) return res.status(401).json({ error: 'Token has expired' });
    if (t.email_verified !== 'true') return res.status(401).json({ error: 'Email is not verified by Google' });
    return res.status(200).json({ sub: t.sub, name: t.name, email: t.email, picture: t.picture, email_verified: true });
  } catch (e) {
    return res.status(500).json({ error: 'Could not verify Google sign-in' });
  }
}
