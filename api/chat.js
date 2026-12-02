/* api/chat.js - Vercel Serverless Function for TOKI.
   The secret key lives only in the server environment
   (process.env.GEMINI_API_KEY). It is never sent to the
   browser and never appears in this repository. */

const MODELS = [
      'gemini-3.8-flash',
     'gemini-4-hydrogen','gemini-3.6-flash',
     'gemini-3.5-flash',
     
     'gemini-3.5-flash-lite',
     'gemini-3.1-flash-lite',
     'gemini-flash-latest',
   ];


const SYSTEM = 'You are TOKI, a helpful AI assistant. Do not introduce yourself in every reply. Answer directly and naturally, like a normal helpful assistant, without starting with "I am TOKI" or any self-introduction. Only say who you are if the user asks who you are, what your name is, or greets you for the first time, and then keep it brief and natural. Never mention any other AI name, model name, company, or API. Answer in the same language the user writes in.';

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
  const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
    ? data.candidates[0].content.parts.map((p) => p.text || '').join('').trim()
    : '';
  if (!text) throw new Error(`${model}: empty reply`);
  return text;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { message, history = [] } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'message is required' });
    }
    const key = process.env.GEMINI_API_KEY;
    if (!key) return res.status(500).json({ error: 'Server key not configured' });

    const contents = [
      ...history
        .filter((m) => m && m.role && m.text)
        .slice(-10)
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }],
        })),
      { role: 'user', parts: [{ text: message }] },
    ];

    let lastError;
    for (const model of MODELS) {
      try {
        const reply = await tryModel(model, key, contents);
                console.log('toki answered with model:', model);
         return res.status(200).json({ reply });
      } catch (e) {
        lastError = e;
      }
    }
    return res.status(502).json({ error: 'All models failed', detail: String(lastError) });
  } catch (e) {
    return res.status(500).json({ error: 'Server error', detail: String(e) });
  }
}
