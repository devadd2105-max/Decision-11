/**
 * Decision 11 — optional AI commentary proxy (Cloudflare Worker).
 *
 * The game never needs this. It exists so the optional "AI commentary" setting can call an AI
 * model without an API key ever appearing in the browser or in this repository.
 *
 * The key lives only in Cloudflare as a secret:
 *   npx wrangler secret put MY_SECRET_API_KEY
 * Local testing reads it from .dev.vars (listed in .gitignore, never committed).
 *
 * Requests: POST { "prompt": "..." }   Response: { "text": "..." }
 */
const ALLOWED_ORIGINS = [
  'https://devadd2105-max.github.io'
  // add 'http://localhost:8000' here while testing locally, then remove it
];
const MODEL = 'gemini-2.5-flash';
const MAX_PROMPT = 600;

function cors(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = Object.assign({ 'Content-Type': 'application/json' }, cors(origin));
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers });
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response(JSON.stringify({ error: 'origin not allowed' }), { status: 403, headers });
    if (!env.MY_SECRET_API_KEY) return new Response(JSON.stringify({ error: 'proxy not configured' }), { status: 500, headers });

    let body;
    try { body = await request.json(); } catch (e) { return new Response(JSON.stringify({ error: 'bad JSON' }), { status: 400, headers }); }
    const prompt = String(body && body.prompt || '').slice(0, MAX_PROMPT);
    if (!prompt) return new Response(JSON.stringify({ error: 'empty prompt' }), { status: 400, headers });

    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.MY_SECRET_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are a calm, neutral cricket commentator. Reply with one short line, no more than 25 words. Never question or change the umpire’s decision.' }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 60, temperature: 0.8 }
      })
    });
    if (!upstream.ok) return new Response(JSON.stringify({ error: 'upstream ' + upstream.status }), { status: 502, headers });
    const data = await upstream.json();
    const text = (((data.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join('').trim();
    return new Response(JSON.stringify({ text }), { status: 200, headers });
  }
};
