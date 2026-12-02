/* api/transcribe.js - Vercel Serverless Function for TOKI.
   MediaRecorder fallback for mobile voice input: the browser
   records audio and POSTs it here as raw audio. The server sends
   it to the same free gemini-3.5-flash-lite model for transcription.
   The transcript is returned for editing only - it is never sent
   as a chat message automatically. The secret key lives only in
   the server environment (process.env.GEMINI_API_KEY). */
const MODEL = 'gemini-3.5-flash-lite';
const PROMPT = 'Transcribe this audio exactly, in the language spoken. Return only the transcript.';
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Server is missing GEMINI_API_KEY' });
  let buffer = null;
  try {
    if (Buffer.isBuffer(req.body)) {
      buffer = req.body;
    } else if (typeof req.body === 'string' && req.body) {
      buffer = Buffer.from(req.body, 'base64');
    } else if (req.body && typeof req.body === 'object' && req.body.data) {
      buffer = Buffer.from(req.body.data, 'base64');
    } else {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      buffer = Buffer.concat(chunks);
    }
  } catch (e) {
    return res.status(400).json({ error: 'Could not read audio', detail: String(e) });
  }
  if (!buffer || !buffer.length) return res.status(400).json({ error: 'No audio received' });
  if (buffer.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'Audio is too long' });
  const mimeType = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`;
  try {
    const geminiRes = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inlineData: { mimeType, data: buffer.toString('base64') } }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 512 },
      }),
    });
    const data = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      const msg = (data.error && data.error.message) || `HTTP ${geminiRes.status}`;
      return res.status(502).json({ error: 'Transcription failed', detail: msg });
    }
    const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
    const transcript = String(text || '').trim();
    if (!transcript) return res.status(502).json({ error: 'Transcription returned no text' });
    return res.status(200).json({ transcript });
  } catch (err) {
    return res.status(502).json({ error: 'Transcription failed', detail: String(err) });
  }
}
