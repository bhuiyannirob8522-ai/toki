/* api/chat.js - Vercel Serverless Function for TOKI.
   The secret key lives only in the server environment
   (process.env.GEMINI_API_KEY). It is never sent to the
   browser and never appears in this repository. */
const ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FAST_MODEL = 'gemini-3.5-flash-lite';
const STRONG_MODEL = 'gemini-4-hydrogen';
const SYSTEM = "You are TOKI, a friendly AI assistant. Answer in the same language the user used: Bengali for Bengali, English for English. For a simple question, give a short, direct answer first — usually one or two sentences, never more than a short paragraph unless the user asks for detail. Use simple words and short sentences. Do not introduce yourself, do not start with 'I am TOKI', and do not repeat the question. If you do not know, say so briefly. Never invent facts, prices, or dates.";
function cleanReply(text) {
  return String(text || '').replace(/^\s*(?:I am TOKI\.?|I'm TOKI\.?|আমি TOKI\.?)\s*/i, '').trim();
}
async function tryModel(model, key, contents) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 512 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data.error && data.error.message) || `HTTP ${res.status}`;
    throw new Error(`${model}: ${msg}`);
  }
  const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if (!text) throw new Error(`${model}: empty response`);
  return cleanReply(text);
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
    for (const item of history.slice(-6)) {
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
    if (chosen !== STRONG_MODEL) {
      return res.status(502).json({ error: 'Model failed', detail: String(err) });
    }
    console.log('toki model failed, trying fallback once:', chosen, '->', FAST_MODEL, String(err));
    try {
      const reply = await tryModel(FAST_MODEL, key, contents);
      console.log('toki answered with model:', FAST_MODEL, '(fallback for', chosen + ')');
      return res.status(200).json({ reply, model: FAST_MODEL });
    } catch (err2) {
      return res.status(502).json({ error: 'Both models failed', detail: String(err2) });
    }
  }
}
