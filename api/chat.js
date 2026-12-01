/* api/chat.js - Vercel Serverless Function for TOKI.
   Your Gemini key stays secret here, on the server.
   Set it on Vercel: Settings > Environment Variables > GEMINI_API_KEY.
   Note: gemini-2.5-flash and gemini-2.0-flash are no longer available to
   newly created API keys, so the server uses gemini-3.8-flash (the model
   Gemini itself recommends) for those requests. gemini-2.5-pro is passed
   through unchanged. */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not set on Vercel yet. Add it in Project Settings > Environment Variables, then redeploy.' });
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const requested = body.model || 'gemini-3.8-flash';
    const retired = ['gemini-2.5-flash', 'gemini-2.0-flash'];
    const model = retired.indexOf(requested) !== -1 ? 'gemini-3.8-flash' : requested;
    const contents = (Array.isArray(body.contents) && body.contents.length)
      ? body.contents
      : [{ role: 'user', parts: [{ text: String(body.message || 'Hello') }] }];
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are TOKI, a friendly AI assistant. Answer clearly and helpfully. Reply in the language the user writes in.' }] },
        contents: contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 1024 }
      })
    });
    const data = await r.json();
    if (!r.ok) {
      res.status(r.status).json({ error: (data.error && data.error.message) || 'Gemini API error' });
      return;
    }
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    const text = parts.map(function (p) { return p.text || ''; }).join('');
    res.status(200).json({ text: text || 'No answer came back. Please try again.' });
  } catch (e) {
    res.status(500).json({ error: 'Server error: ' + e.message });
  }
}
