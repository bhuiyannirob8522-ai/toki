// Returns the public Google OAuth client ID for Google Identity Services.
// This ID is a public identifier, not a secret. It is set in Vercel as
// GOOGLE_CLIENT_ID (Production + Preview) and must match the OAuth client
// created in Google Cloud (project TOKI, client "TOKI Web").
export default function handler(req, res) {
  res.status(200).json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null });
}
