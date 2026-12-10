// GK Technique AI drafting: turns a coach's plan (pictures + text) or notes into a session.
// Runs on Netlify. It checks the coach is signed in, then streams Claude's answer straight back.
// Settings (Netlify > Site configuration > Environment variables):
//   ANTHROPIC_API_KEY  your Anthropic API key (required)
//   FIREBASE_API_KEY   the apiKey from config.js (required, used to check sign-in)
//   ANTHROPIC_MODEL    optional, defaults to claude-sonnet-5-5
const json = (status, error) => new Response(JSON.stringify({error}), {status, headers: {'content-type': 'application/json'}});

export default async (request) => {
  if (request.method !== 'POST') return json(405, 'Use POST.');
  const key = Netlify.env.get('ANTHROPIC_API_KEY'), fbKey = Netlify.env.get('FIREBASE_API_KEY');
  if (!key || !fbKey) return json(500, 'AI drafting is not set up yet. Add ANTHROPIC_API_KEY and FIREBASE_API_KEY on Netlify.');

  // 1. Only signed-in coaches can use the AI (this is what stops strangers spending your API credit).
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, 'Sign in to use AI drafting.');
  const who = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(fbKey), {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({idToken: token})
  });
  if (!who.ok) return json(401, 'Your sign-in has expired. Sign in again.');

  // 2. Check the request.
  let body;
  try { body = await request.json(); } catch (e) { return json(400, 'Bad request.'); }
  const prompt = typeof body.prompt === 'string' ? body.prompt.slice(0, 40000) : '';
  if (!prompt) return json(400, 'Nothing to draft.');
  const images = (Array.isArray(body.images) ? body.images : []).slice(0, 6)
    .filter(i => i && typeof i.data === 'string' && /^image\/(jpeg|png|webp|gif)$/.test(i.type) && i.data.length < 7000000);

  // 3. Ask Claude and stream the answer back.
  const content = images.map(i => ({type: 'image', source: {type: 'base64', media_type: i.type, data: i.data}}));
  content.push({type: 'text', text: prompt});
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01'},
    body: JSON.stringify({model: Netlify.env.get('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', max_tokens: 16000, stream: true, messages: [{role: 'user', content}]})
  });
  if (r.status === 429) return json(429, 'Too many requests right now. Wait a minute and try again.');
  if (!r.ok || !r.body) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {} return json(502, m || 'AI drafting failed. Try again.'); }
  return new Response(r.body, {headers: {'content-type': 'text/event-stream', 'cache-control': 'no-store'}});
};

export const config = {path: '/api/draft'};
