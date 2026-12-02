/* api/chat.js - Vercel Serverless Function for TOKI.
   The secret key lives only in the server environment
   (process.env.GEMINI_API_KEY). It is never sent to the
   browser and never appears in this repository. */

const MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-flash-latest',
];

const SYSTEM = 'You are TOKI, a helpful AI assistant. Introduce yourself only as TOKI. Never mention any other AI name, model name, company, or API. Answer in the same language the user writes in.';

async function tryModel(model, key, contents) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data.error && data.error.message) || `HTTP ${res.status}`;
    throw new Error(`${model}: ${msg}`);
  }
  const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
    ? data.candidates[0].content.parts.map((p) => p.text || '').join('').trim()
    : '';
  if (!text) throw new Error(`${model}: empty reply`);
  return text;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    res.status(500).json({ error: 'Server is not configured yet.' });
    return;
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const message = body && typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Please write a message.' });
    return;
  }
  const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
  const contents = [...history, { role: 'user', parts: [{ text: message }] }];
  let lastError = 'unknown error';
  for (const model of MODELS) {
    try {
      const reply = await tryModel(model, key, contents);
      console.log('TOKI reply model:', model);
      res.status(200).json({ reply, model });
      return;
    } catch (err) {
      lastError = err.message;
      console.error('TOKI model failed:', lastError);
    }
  }
  res.status(502).json({ error: 'TOKI could not reply right now.', detail: lastError });
}
