/* api/chat.js - Vercel Serverless Function for TOKI.
   The secret key lives only in the server environment
   (process.env.GEMINI_API_KEY). It is never sent to the
   browser and never appears in this repository. */
const ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const SYSTEM = 'You are TOKI, a helpful AI assistant. Do not introduce yourself in every reply. Answer directly and helpfully.';
async function tryModel(model, key, contents) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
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
  const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if (!text) throw new Error(`${model}: empty response`);
  return text;
}
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Server is missing GEMINI_API_KEY' });
  const { message, history = [], model } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'message is required' });
  }
  const chosen = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
  const contents = [];
  if (Array.isArray(history)) {
    for (const item of history.slice(-10)) {
      if (!item || typeof item.text !== 'string') continue;
      contents.push({ role: item.role === 'model' ? 'model' : 'user', parts: [{ text: item.text }] });
    }
  }
  contents.push({ role: 'user', parts: [{ text: message }] });
  try {
    const reply = await tryModel(chosen, key, contents);
    console.log('toki answered with model:', chosen);
    return res.status(200).json({ reply, model: chosen });
  } catch (err) {
    const fallback = chosen === ALLOWED_MODELS[0] ? ALLOWED_MODELS[1] : ALLOWED_MODELS[0];
    console.log('toki model failed, trying fallback once:', chosen, '->', fallback, String(err));
    try {
      const reply = await tryModel(fallback, key, contents);
      console.log('toki answered with model:', fallback, '(fallback for', chosen + ')');
      return res.status(200).json({ reply, model: fallback });
    } catch (err2) {
      return res.status(502).json({ error: 'Both models failed', detail: String(err2) });
    }
  }
}
