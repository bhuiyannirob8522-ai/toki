TOKI - Gemini API + Vercel
============================

WHAT THIS IS
TOKI is a chatbot that answers with the Gemini API, using YOUR OWN
API key from Google AI Studio. It runs on Vercel for free.

FILES
  index.html    - the TOKI app (this page)
  api/chat.js   - server code that calls Gemini with your secret key
  vercel.json   - Vercel settings
  package.json  - marks api/chat.js as an ES module
  .env.example  - shows the variable name to set on Vercel

DEPLOY IN 5 MINUTES
1. Get a key: open Google AI Studio, API keys page, Create API key, copy it.
2. Put these files in one folder. chat.js goes inside a folder named api.
3. Upload the folder to GitHub, then on Vercel: Add New > Project > Import.
   Framework preset: Other. No build command. No output directory.
   (Or run: npm install -g vercel, then: vercel --prod)
4. On Vercel open your project: Settings > Environment Variables.
   Name: GEMINI_API_KEY    Value: paste your key. Save for Production + Preview.
5. Redeploy once, open your .vercel.app link, and in TOKI choose
   API Key (top button) > Vercel Server mode > Save settings.

MODES
- Vercel Server mode: key stays secret on Vercel. Best for a public link.
- Direct mode: TOKI calls Gemini from the browser with a key saved in
  that browser only. Fine for private use. Do not share that site publicly.

TROUBLESHOOTING
- "GEMINI_API_KEY is not set": add the variable on Vercel and redeploy.
- "API key not valid": copy a fresh key from Google AI Studio.
- Rate limit / 429: free tier daily limit reached. Wait and try again.
