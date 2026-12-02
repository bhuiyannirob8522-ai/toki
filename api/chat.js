/* api/chat.js - Vercel Serverless Function for TOKI.
   The secret key lives only in the server environment
   (process.env.GEMINI_API_KEY). It is never sent to the
   browser and never appears in this repository.
   It supports: Fast gemini-3.5-flash-lite (default)
   and Strong gemini-4-hydrogen.
   Live context (server side only, completely free,
   no key and no billing change):
   - current date and time in Asia/Dhaka, today and
     tomorrow, in English and Bengali, are always
     given to the model, so date/day/time questions
     are answered from the server clock, not from
     the model's training knowledge.
   - prayer times: when the user asks about prayer /
     namaz times, live times are fetched from the
     free Aladhan API for Cumilla, Bangladesh
     (method 1, University of Islamic Sciences,
     Karachi - the method commonly used for
     Bangladesh / South Asia), for today and tomorrow.
     Aladhan takes the date as a path segment:
     /timingsByCity/DD-MM-YYYY?city=... - a ?date=
     query parameter is ignored and returns today.
   - weather: when the user asks about the weather,
     live weather is fetched from the free Open-Meteo
     API (no key) for Cumilla, Bangladesh.
   If a live lookup fails, the model is told not to
   guess a time or a temperature - the chat itself
   still works.
   Identity: TOKI was made by Nirob. In Bengali the
   name is তকি, never তোকি.
*/
const ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FAST_MODEL = 'gemini-3.5-flash-lite';
const STRONG_MODEL = 'gemini-4-hydrogen';
const SYSTEM = "You are TOKI. Your name is TOKI (in Bengali: তকি). Your creator and maker is Nirob - Nirob made and created you. When asked who made you, who your creator is, what your name is, or a similar question, answer that: your name is TOKI (তকি in Bengali) and Nirob made you. Never say you were made by Google, Gemini, Meta or OpenAI, and never claim any other creator. In Bengali, always spell your name তকি, never তোকি. You are a friendly AI assistant. Answer in the same language as the user: Bengali for Bengali, English for English. Use simple words. Give a complete answer when the user asks for detail, steps or an explanation. Keep simple questions short and direct - one or two sentences is enough for a simple question. Do not start ordinary replies with 'I am TOKI' - give your name or creator only when directly asked. Never guess a date, time, prayer time or weather value: use only the live facts given in the system message and in the user's message. If no live fact is given for something, say you do not know it instead of inventing one.";
const TZ = 'Asia/Dhaka';
const PRAYER_CITY = 'Cumilla';
const PRAYER_COUNTRY = 'Bangladesh';
const WEATHER_LAT = 23.46;
const WEATHER_LON = 91.18;
function cleanReply(text){
  let out = String(text || '');
  out = out.replace(/^\s*(?:I am TOKI\.?|I'm TOKI\.?|আমি TOKI\.?|আমি তোকি\.?)\s*/i, '');
  out = out.replace(/তোকি/g, 'তকি');
  return out.trim();
}
function toBnDigits(s){
  return String(s).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}
function fmtEnDate(d){
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
function fmtBnDate(d){
  return new Intl.DateTimeFormat('bn-BD', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
function fmtEnTime(d){
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
}
function fmtBnTime(d){
  return new Intl.DateTimeFormat('bn-BD', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
}
function dhakaParts(d){
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d);
  const out = {};
  for (const p of parts) out[p.type] = p.value;
  return out;
}
function cleanPrayerTime(t){
  return String(t || '').replace(/\s*\(.*\)\s*$/, '').trim();
}
function format12h(t){
  const clean = cleanPrayerTime(t);
  const m = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return clean;
  let h = Number(m[1]);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return h + ':' + m[2] + ' ' + ampm;
}
function hasAny(text, words){
  const lower = String(text || '').toLowerCase();
  return words.some((w) => lower.includes(w));
}
async function fetchJson(url, timeoutMs){
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs || 6000) });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}
async function getPrayerTimes(date){
  const p = dhakaParts(date);
  const dd = String(p.day).padStart(2, '0');
  const mm = String(p.month).padStart(2, '0');
  const yyyy = p.year;
  const url = 'https://api.aladhan.com/v1/timingsByCity/' + dd + '-' + mm + '-' + yyyy + '?city=' + encodeURIComponent(PRAYER_CITY) + '&country=' + encodeURIComponent(PRAYER_COUNTRY) + '&method=1';
  const data = await fetchJson(url, 6000);
  const timings = data && data.data && data.data.timings;
  if (!timings) return null;
  return timings;
}
function prayerLine(label, timings){
  const names = [['Fajr', 'Fajr'], ['Sunrise', 'Sunrise'], ['Dhuhr', 'Dhuhr'], ['Asr', 'Asr'], ['Maghrib', 'Maghrib'], ['Isha', 'Isha']];
  const parts = names.map(([key, name]) => name + ' ' + format12h(timings[key]));
  const fajrBn = toBnDigits(format12h(timings.Fajr));
  return label + ': ' + parts.join(', ') + ' (Fajr in Bengali digits: ' + fajrBn + ')';
}
function weatherDescription(code){
  const c = Number(code);
  if (c === 0) return 'clear sky';
  if (c === 1) return 'mainly clear';
  if (c === 2) return 'partly cloudy';
  if (c === 3) return 'overcast';
  if (c === 45 || c === 48) return 'foggy';
  if (c >= 51 && c <= 57) return 'drizzle';
  if (c >= 61 && c <= 67) return 'rain';
  if (c >= 71 && c <= 77) return 'snow';
  if (c >= 80 && c <= 82) return 'rain showers';
  if (c === 85 || c === 86) return 'snow showers';
  if (c >= 95) return 'thunderstorm';
  return 'unknown';
}
async function getWeather(){
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + WEATHER_LAT + '&longitude=' + WEATHER_LON + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FDhaka&forecast_days=2';
  const data = await fetchJson(url, 6000);
  if (!data || !data.current || !data.daily) return null;
  const cur = data.current;
  const daily = data.daily;
  const lines = [];
  lines.push('Now: ' + cur.temperature_2m + ' C (feels like ' + cur.apparent_temperature + ' C), ' + weatherDescription(cur.weather_code) + ', humidity ' + cur.relative_humidity_2m + '%, wind ' + cur.wind_speed_10m + ' km/h, precipitation ' + cur.precipitation + ' mm.');
  if (Array.isArray(daily.time) && daily.time.length > 0) {
    lines.push('Today (' + daily.time[0] + '): high ' + daily.temperature_2m_max[0] + ' C, low ' + daily.temperature_2m_min[0] + ' C, rain chance ' + (daily.precipitation_probability_max ? daily.precipitation_probability_max[0] : '?') + '%.');
  }
  if (Array.isArray(daily.time) && daily.time.length > 1) {
    lines.push('Tomorrow (' + daily.time[1] + '): high ' + daily.temperature_2m_max[1] + ' C, low ' + daily.temperature_2m_min[1] + ' C, rain chance ' + (daily.precipitation_probability_max ? daily.precipitation_probability_max[1] : '?') + '%.');
  }
  return lines.join(' ');
}
async function buildLiveContext(message){
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const lines = [];
  lines.push('Live facts for this chat (Asia/Dhaka, Bangladesh). Use these exact values - do not use your training knowledge for dates, times, prayer times or weather.');
  lines.push('Right now: ' + fmtEnDate(now) + ', ' + fmtEnTime(now) + '. Bengali: ' + fmtBnDate(now) + ', ' + fmtBnTime(now) + '.');
  lines.push('Today: ' + fmtEnDate(now) + ' (' + fmtBnDate(now) + ').');
  lines.push('Tomorrow: ' + fmtEnDate(tomorrow) + ' (' + fmtBnDate(tomorrow) + ').');
  lines.push('If the user asks what day, date or time it is today or tomorrow, or what time it is now, answer from these facts.');
  const wantsPrayer = hasAny(message, ['নামাজ', 'নামায', 'ফজর', 'ফজরের', 'যোহর', 'জোহর', 'আসর', 'মাগরিব', 'এশা', 'ইশা', 'আজান', 'সালাত', 'ওয়াক্ত', 'prayer', 'fajr', 'dhuhr', 'zuhr', 'asr', 'maghrib', 'isha', 'salah', 'namaz', 'azan', 'pray']);
  const wantsWeather = hasAny(message, ['আবহাওয়া', 'আবহাওয়া', 'বৃষ্টি', 'তাপমাত্রা', 'গরম', 'ঠান্ডা', 'শীত', 'রোদ', 'মেঘ', 'weather', 'rain', 'temperature', 'forecast', 'humid', 'wind', 'sunny', 'cloudy', 'storm']);
  if (wantsPrayer) {
    const [todayTimings, tomorrowTimings] = await Promise.all([getPrayerTimes(now), getPrayerTimes(tomorrow)]);
    if (todayTimings || tomorrowTimings) {
      lines.push('Prayer times for ' + PRAYER_CITY + ', ' + PRAYER_COUNTRY + ' (live, Aladhan API, method 1):');
      if (todayTimings) lines.push(prayerLine('Today (' + fmtEnDate(now) + ')', todayTimings));
      if (tomorrowTimings) lines.push(prayerLine('Tomorrow (' + fmtEnDate(tomorrow) + ')', tomorrowTimings));
      lines.push('If the user asks only for Fajr tomorrow, answer with tomorrow Fajr time and tomorrow date, in the user language.');
    } else {
      lines.push('The live prayer-time lookup failed just now, so do not guess a prayer time. Say the live lookup is unavailable and suggest checking the Aladhan prayer times for Cumilla.');
    }
  }
  if (wantsWeather) {
    const weather = await getWeather();
    if (weather) {
      lines.push('Weather for ' + PRAYER_CITY + ', ' + PRAYER_COUNTRY + ' (live, Open-Meteo, no key): ' + weather);
    } else {
      lines.push('The live weather lookup failed just now, so do not guess the weather. Say the live lookup is unavailable.');
    }
  }
  return lines.join('\n');
}
async function tryModel(model, key, contents, systemText){
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      system_instruction: {parts: [{text: systemText || SYSTEM}]},
      contents,
      generationConfig: {temperature: 0.3, maxOutputTokens: 2048},
    }),
  });
  const data = await res.json().catch(() => ({}));
  if(!res.ok){
    const msg = (data.error && data.error.message) || `HTTP ${res.status}`;
    throw new Error(`${model}: ${msg}`);
  }
  const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if(!text) throw new Error(`${model}: empty response`);
  return cleanReply(text);
}
export default async function handler(req, res){
  if(req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'});
  const key = process.env.GEMINI_API_KEY;
  if(!key) return res.status(500).json({error: 'Server is missing GEMINI_API_KEY'});
  const {message, history = [], model} = req.body || {};
  if(!message || typeof message !== 'string'){
    return res.status(400).json({error: 'message is required'});
  }
  const chosen = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
  const liveContext = await buildLiveContext(message);
  const systemText = liveContext ? SYSTEM + '\n\n' + liveContext : SYSTEM;
  const contents = [];
  if(Array.isArray(history)){
    for(const item of history.slice(-6)){
      if(!item || typeof item.text !== 'string') continue;
      contents.push({role: item.role === 'model' ? 'model' : 'user', parts: [{text: item.text}]});
    }
  }
  const messageForModel = liveContext ? message + '\n\n[' + liveContext + ']' : message;
  contents.push({role: 'user', parts: [{text: messageForModel}]});
  try{
    const reply = await tryModel(chosen, key, contents, systemText);
    return res.status(200).json({reply, model: chosen});
  }catch(err){
    if(chosen !== STRONG_MODEL){
      return res.status(502).json({error: 'Model failed', detail: String(err)});
    }
    try{
      const reply = await tryModel(FAST_MODEL, key, contents, systemText);
      return res.status(200).json({reply, model: FAST_MODEL});
    }catch(err2){
      return res.status(502).json({error: 'Both models failed', detail: String(err2)});
    }
  }
}
