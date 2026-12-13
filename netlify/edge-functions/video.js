// GK Technique "build from a YouTube video": Google's Gemini watches a public YouTube video
// and writes detailed coach's notes of the goalkeeper drills in it. The site then turns those
// notes into a session with the normal AI drafting.
// Settings (Netlify > Site configuration > Environment variables):
//   GEMINI_API_KEY    your Google AI Studio key (required)
//   FIREBASE_API_KEY  the apiKey from config.js (required, used to check sign-in)
//   GEMINI_MODEL      optional first choice of model; if it is busy the site falls back to the others below
const json = (status, error) => new Response(JSON.stringify({error}), {status, headers: {'content-type': 'application/json'}});

// Accepts youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, m.youtube.com and music links. Returns the 11-character id.
function youtubeId(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/); if (m) id = m[2]; }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

const PROMPT = note => `You are an experienced goalkeeper coach. Watch this video closely and write detailed notes that another coach could use to set up and run the same goalkeeper training, without seeing the video.

POSITIONS: give every position as (x, y) in yards on this grid, imagining the drill drawn from above with the goal at the top:
- y = distance out from the goal line (y=0 is the goal line, the penalty spot is y=12, the edge of the 18-yard box is y=18).
- x = distance sideways from the centre of the goal, as seen by a player on the field looking at the goal: negative = to their left, positive = to their right. Full-goal posts are at x=-4 and x=4; the 6-yard box runs x=-10 to 10; the 18-yard box x=-22 to 22.
- If a mini goal or poles are used instead of the full goal, still put that goal at about (0, 0) unless it is clearly somewhere else.
HOW TO GET POSITIONS RIGHT, for each drill:
1. First write a "Camera:" line saying where the camera is (behind the goal, side-on, from the field facing the goal, high/drone) and which pitch markings you can see. If the camera is behind the goal, the goalkeeper's left (as they face the field) is a field player's RIGHT, so convert to the grid above.
2. Anchor people to markings before giving numbers, e.g. "S1 stands on the corner of the 6-yard box on the field player's left" → (-10, 6). Use the goal width (8 yards), box lines and players' heights (about 2 yards) to judge distances.
3. Watch the whole drill before deciding, because the camera may move.

For each separate drill or activity, in the order they appear:
- Name: a short descriptive name, and the timestamps where it starts and ends.
- Camera: as above.
- Setup: the goal type (full goal, mini goal, poles, cones) and a "Positions:" line listing EVERY person and object with grid coordinates, e.g. "Positions: GK (0, 1); S1 (-8, 12); S2 (8, 12); mannequin (0, 7); cone (-3, 4)". Count the cones, poles, mannequins, mini goals and balls and list each one. Only include servers or attackers who actually play the ball in this drill. Name servers S1, S2, S3 and attacking players A1, A2 in the order they first play the ball.
- Sequence: numbered steps in order. Each step is ONE ball action or ONE movement, and what the goalkeeper does in response, e.g. "S1 drives a low shot from (-8, 12) at the bottom corner by the post at (4, 0); GK sets and makes a low diving save". Say where each ball and each run goes FROM and TO, with coordinates.
- Reps and rotation, and every progression or variation the video shows (list each one, even small changes such as a new starting position or a second ball).
- Coaching points: anything the coach in the video says, plus technique you can clearly see (hand shape, body position, footwork pattern).
- Scoring, if it is a game.

Be specific, and say "about" where you are estimating. Only describe what actually happens; if you are not sure, write "unclear" rather than guessing. Do not invent drills. Skip intros, talking to camera and adverts. Do not stop early: describe every drill and progression until the end of the video.
If the video does not show goalkeeper training at all, reply with only: NOT_GK
${note ? `\nThe coach adds: <<<${note}>>>` : ''}`;

// Session videos are first listed drill by drill, so each drill can then be watched on its own.
const DRILLS_PROMPT = note => `You are an experienced goalkeeper coach. List every separate goalkeeper drill, activity, progression block or game in this video, in order, with the time it starts and ends. A new drill starts when the setup, the servers' positions or the task clearly changes. Skip intros, talking to camera and adverts.
Reply with JSON only: {"gk": true, "drills": [{"name": "short name", "start": "M:SS", "end": "M:SS"}]}
If the video does not show goalkeeper training at all, reply {"gk": false, "drills": []}.
${note ? `\nThe coach adds: <<<${note}>>>` : ''}`;

// Before a match is analysed, the AI says which goalkeeper it would follow, and the coach confirms.
const KEEPER_PROMPT = note => `You are an experienced goalkeeper coach about to review match footage of ONE goalkeeper. Use the description below to find that goalkeeper in this part of the video.
Reply with JSON only: {"ours": {"kit": "shirt, shorts and socks colours", "number": "shirt number or empty", "goal": "which goal they defend as seen on screen: left, right, top, bottom or unclear", "seenAt": "M:SS when they are clearly visible", "how": "in a few words, how you know it is them"}, "other": {"kit": "the other team's goalkeeper's kit, or empty if not seen"}, "sure": true}
Set "sure" to false if you can't tell which goalkeeper is meant.
${note ? `\nAbout the goalkeeper: <<<${note}>>>` : ''}`;

// Match review: the AI logs every goalkeeper action with a timestamp and rates it, as JSON.
const MATCH_PROMPT = (note, n) => `You are an experienced goalkeeper coach reviewing match footage of ONE goalkeeper.${n > 1 ? ` There are ${n} videos, in order (for example first half then second half); give each moment the number of the video it is in.` : ''}
STEP 1, find the right goalkeeper. Use the kit described below, which goal they defend, and the other goalkeeper's kit. Teams swap ends at half-time, so the keeper you review defends the other goal after the break. Ignore the other team's goalkeeper completely. In "keeper", say in a few words how you recognised them.
STEP 2, log EVERY action by THAT goalkeeper, in time order, including routine ones: shots saved, caught or parried, goals conceded, crosses (claimed, punched or missed), 1v1s and through balls, back-passes received, distribution (throws, passes, goal kicks, kicks from hand), and clear positioning, starting-position or communication moments. A typical half has 15 to 40 goalkeeper actions; if you have far fewer, watch again for back-passes, collected balls and distribution you missed.
TYPES, decided by what happens to the ball, watched carefully at the moment of contact:
- "catch": the keeper ends up HOLDING a shot or loose ball (including smothering it on the ground).
- "parry": the keeper pushes or deflects a shot away and does not hold it (including spills and fumbles).
- "save": any other stop of a shot without holding it: a block with the body or legs, a tip over the bar or round the post.
- "goal": the shot goes in.
- "cross": any ball crossed or delivered into the box from wide or from a set piece (corners, wide free kicks), whatever the keeper does with it. Record how they dealt with it in "cx". A low cross the keeper gathers is a cross, not a catch.
- "1v1": an attacker running at the keeper with the ball, or a through ball the keeper races out for.
- "distribution": the keeper releasing the ball to a teammate or clearing it (throw, pass, goal kick, kick from hand).
Do not guess a type from the commentary or the replay alone; judge what the keeper does in the live action.
TIMESTAMPS: give the moment the keeper acts on the ball (the save, catch, punch, throw or kick; for a goal, the moment the shot is struck), as M:SS in that video (H:MM:SS past an hour). Not when the attack starts. Be exact to the second.
For each, give the type, a result rating, one short coaching note in plain words (what happened and what was good or should change), and "sure": false if you can't clearly see it is this goalkeeper.
Then sum up the goalkeeper's performance: 2-4 strengths, 2-4 things to work on, and which training topics fit best.
Be honest and specific. Only include what you can actually see; if the keeper is off screen, don't guess.
Reply with JSON only, exactly this shape:
{"keeper": "how you recognised them", "summary": "2-3 sentences", "strengths": ["..."], "workOn": ["..."], "topics": ["one or more of: fw (footwork & handling), ss (shot stopping), dv (diving), ov (1v1s), cb (cutbacks), cr (crosses)"],
 "moments": [{"v": 1, "t": "12:34", "type": "save|catch|parry|goal|cross|1v1|distribution|positioning|communication", "result": "good|ok|poor", "note": "...", "sure": true}]}
EXTRA DETAIL for the stats. Add these fields to a moment when they apply, and leave them out otherwise:
- Every shot on target the keeper faces (save, catch, parry, goal, or a 1v1 that ends in a shot): "diff": how hard it was for a keeper at this level to stop: "easy" (weak or straight at them), "medium", or "hard" (powerful, well placed, close range or deflected). "from": where it was struck: "6yd" (inside the 6-yard box), "box" (inside the penalty box, central), "wide" (inside the box from a tight angle), or "outside" (outside the box). "to": where it was going in the goal as the SHOOTER sees it: "low-left", "low-mid", "low-right", "mid-left", "mid-mid", "mid-right", "high-left", "high-mid" or "high-right".
- RATING GOALS: if a goal comes directly from this goalkeeper's own mistake (a missed punch or claim, a spill, a fumble, a bad pass), rate its "diff" by how saveable the situation was BEFORE his mistake (usually "easy" or "medium"), not by how hard the final finish was, and say in the note that it was his error. Only shots on target get "diff": a catch of a through ball, back-pass or loose ball gets no "diff", "from" or "to".
- parry: "reb": "safe" (pushed wide or out of play) or "danger" (back into the area where an attacker could reach it).
- cross: "cx": "claimed" (caught), "punched", "missed" (came but didn't get it) or "stayed" (stayed on the line).
- distribution: "dk": "throw", "pass" (with the feet, from the ground), "goalkick" or "volley" (kick from the hands); "long": true if it travels more than about 35 yards; "done": true if it reaches a teammate, false if it is lost.
- 1v1: "won": true if the keeper stops the attacker scoring, false if not.
- Any action outside the penalty box (sweeping, clearing a through ball, receiving a back-pass high up): "out": true.
${note ? `\nThe coach adds: <<<${note}>>>` : ''}`;

// Second pass: short clips around each logged moment, watched closely, to confirm the keeper and the exact second.
const hms = n => { n = Math.max(0, Math.round(n)); const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = n % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const VERIFY_PROMPT = (note, w) => `You are an experienced goalkeeper coach checking moments that were logged from match footage of ONE goalkeeper.
You get ${w.length} short clip${w.length > 1 ? 's' : ''}, in order. For each clip, here is what was logged:
${w.map((x, i) => `Clip ${i + 1} (from ${hms(x.s)} to ${hms(x.e)} in ${x.v > 1 ? 'video ' + x.v : 'the video'}): logged at ${x.t} as "${x.type}": ${x.note || ''}`).join('\n')}
For each clip, watch closely and decide:
- "ours": "yes" if the logged action is really by the goalkeeper described below, "no" if it is the other team's goalkeeper or no goalkeeper action happens, "unsure" if you can't tell.
- "t": the exact second the keeper acts on the ball (save, catch, punch, throw or kick; for a goal, when the shot is struck), as its position in the FULL video (M:SS, or H:MM:SS past an hour). It must be inside that clip's time range.
- "type", "result" and a short corrected coaching "note" in plain words.
- "held": true if, at the end of the action, the keeper is HOLDING the ball (a catch or a claimed cross), false if the ball ends up anywhere else (pushed away, punched, deflected, dropped, in the net). Watch the hands closely; this decides catch vs parry.
- "what": in a few plain words, exactly what the keeper does with the ball (e.g. "catches it at chest height", "palms it wide", "spills it in front of him").
- If you can see them clearly, also give: for a shot "diff" (easy|medium|hard; for a goal caused by the keeper's own mistake, rate how saveable it was before the mistake) and "to" (low-left … high-right as the shooter sees the goal); for a cross "cx" (claimed|punched|missed|stayed); for distribution "done" (true if it reached a teammate); for a 1v1 "won" (true|false).
Reply with JSON only: {"checks": [{"i": 1, "ours": "yes|no|unsure", "t": "12:34", "type": "save|catch|parry|goal|cross|1v1|distribution|positioning|communication", "result": "good|ok|poor", "held": true, "what": "...", "note": "...", "diff": "medium", "to": "low-left"}]}
${note ? `\nAbout the goalkeeper: <<<${note}>>>` : ''}`;

// Copy one of the coach's own uploaded videos from Firebase Storage to Google, in pieces, without it passing through the browser again.
async function fromStorage(url, key, G) {
  const head = await fetch(url, {headers: {Range: 'bytes=0-0'}});
  const total = Number(((head.headers.get('content-range') || '').split('/')[1]) || 0), mime = (head.headers.get('content-type') || 'video/mp4').split(';')[0];
  try { await head.body?.cancel(); } catch (e) {}
  if (!total) throw new Error('Could not open the uploaded video.');
  const st = await fetch(G + '/upload/v1beta/files', {method: 'POST', headers: {'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
    'X-Goog-Upload-Header-Content-Length': String(total), 'X-Goog-Upload-Header-Content-Type': mime, 'content-type': 'application/json'}, body: JSON.stringify({file: {display_name: 'gk-match-' + Date.now()}})});
  const up = st.headers.get('x-goog-upload-url'), g = parseInt(st.headers.get('x-goog-upload-chunk-granularity'), 10) || 262144;
  if (!st.ok || !up) throw new Error('Could not send the video to the AI.');
  const CH = g * Math.max(1, Math.ceil(8 * 1024 * 1024 / g));
  for (let off = 0; off < total; off += CH) {
    const end = Math.min(total, off + CH), last = end >= total;
    const part = await (await fetch(url, {headers: {Range: `bytes=${off}-${end - 1}`}})).arrayBuffer();
    const r = await fetch(up, {method: 'POST', headers: {'Content-Length': String(part.byteLength), 'X-Goog-Upload-Offset': String(off), 'X-Goog-Upload-Command': last ? 'upload, finalize' : 'upload'}, body: part});
    if (!r.ok) throw new Error('Sending the video to the AI failed (' + r.status + ').');
    if (last) { const f = (await r.json()).file || {}; return {name: f.name, uri: f.uri, mime: f.mimeType || mime}; }
  }
}

export default async (request) => {
  if (request.method !== 'POST') return json(405, 'Use POST.');
  const key = Netlify.env.get('GEMINI_API_KEY'), fbKey = Netlify.env.get('FIREBASE_API_KEY');
  if (!key || !fbKey) return json(500, 'Building from a video is not set up yet. Add GEMINI_API_KEY on Netlify.');

  // 1. Only signed-in coaches can use it.
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, 'Sign in to build a session from a video.');
  const who = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(fbKey), {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({idToken: token})
  });
  if (!who.ok) return json(401, 'Your sign-in has expired. Sign in again.');
  let uid = ''; try { uid = ((await who.json()).users || [])[0].localId || ''; } catch (e) {}

  const step = new URL(request.url).searchParams.get('step');
  const G = 'https://generativelanguage.googleapis.com';

  // 2a. Uploaded video files (Google deletes them by itself after 48 hours) (saved from Instagram, TikTok, Facebook, a phone…) go to Google in small pieces:
  //     "start" opens an upload, each "chunk" passes a few MB straight through, the last one finishes it.
  if (step === 'start') {
    let b; try { b = await request.json(); } catch (e) { return json(400, 'Bad request.'); }
    const size = Math.floor(Number(b.size) || 0), mime = String(b.mime || '');
    if (!/^video\/[\w.+-]+$/.test(mime)) return json(400, 'That file is not a video.');
    if (size <= 0 || size > 200 * 1024 * 1024) return json(400, 'Videos can be up to 200 MB.');
    const r = await fetch(G + '/upload/v1beta/files', {method: 'POST', headers: {'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': mime, 'content-type': 'application/json'},
      body: JSON.stringify({file: {display_name: 'gk-' + Date.now()}})});
    const up = r.headers.get('x-goog-upload-url');
    if (!r.ok || !up) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {} return json(502, 'Could not start the upload' + (m ? ': ' + m : '.')); }
    // Google says how big each piece must be (a multiple of this, except the last).
    const gran = parseInt(r.headers.get('x-goog-upload-chunk-granularity'), 10) || 262144;
    return new Response(JSON.stringify({upload: up, gran}), {headers: {'content-type': 'application/json'}});
  }
  if (step === 'chunk') {
    const up = request.headers.get('x-gk-upload') || '', off = request.headers.get('x-gk-offset') || '0', last = request.headers.get('x-gk-last') === '1';
    if (!up.startsWith(G + '/upload/')) return json(400, 'Bad upload address.');
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 17 * 1024 * 1024) return json(400, 'Piece too big.');
    const r = await fetch(up, {method: 'POST', headers: {'Content-Length': String(bytes.byteLength), 'X-Goog-Upload-Offset': off, 'X-Goog-Upload-Command': last ? 'upload, finalize' : 'upload'}, body: bytes});
    if (!r.ok) { let m = ''; try { m = (await r.text()).slice(0, 200); } catch (e) {} console.log('[video] chunk ' + off + ' -> ' + r.status + ' ' + m); return json(502, 'Upload failed (' + r.status + ')' + (m ? ': ' + m : '') + '. Try again.'); }
    if (!last) return new Response('{"ok":true}', {headers: {'content-type': 'application/json'}});
    const f = (await r.json()).file || {};
    return new Response(JSON.stringify({name: f.name, uri: f.uri, mime: f.mimeType}), {headers: {'content-type': 'application/json'}});
  }

  // 2b. What to watch: a YouTube link, or a video uploaded above.
  let body;
  try { body = await request.json(); } catch (e) { return json(400, 'Bad request.'); }
  const okFile = f => f && typeof f.uri === 'string' && f.uri.startsWith(G + '/') && /^files\/[\w-]+$/.test(f.name || '');
  const files = (Array.isArray(body.files) ? body.files : body.file ? [body.file] : []).filter(okFile).slice(0, 4);
  // Match videos the coach already saved to the site: only their own uploads are accepted.
  const mine = u => typeof u === 'string' && uid && u.startsWith('https://firebasestorage.googleapis.com/') && decodeURIComponent(u).includes('/o/uploads/' + uid + '/');
  const stored = (Array.isArray(body.storage) ? body.storage : []).filter(mine).slice(0, 4);
  const mode = ['match', 'verify', 'keeper', 'drills', 'prepare'].includes(body.mode) ? body.mode : 'session';
  const isMatch = mode === 'match', isVerify = mode === 'verify';
  const wins = isVerify && Array.isArray(body.windows) ? body.windows.slice(0, 10).map(x => ({v: Math.max(1, Math.min(4, parseInt(x.v, 10) || 1)), s: Math.max(0, Math.floor(+x.s || 0)), e: Math.max(1, Math.ceil(+x.e || 0)), t: String(x.t || '').slice(0, 9), type: String(x.type || '').slice(0, 20), note: String(x.note || '').slice(0, 200)})).filter(x => x.e > x.s && x.e - x.s <= 90) : [];
  if (isVerify && !wins.length) return json(400, 'Nothing to check.');
  if (mode === 'prepare' && !stored.length) return json(400, 'No videos to prepare.');
  const file = files[0] || (stored.length ? {pending: true} : null);
  const id = file ? null : youtubeId(body.url || '');
  if (!file && !id) return json(400, 'That does not look like a YouTube link. For Instagram, TikTok or Facebook, save the video to your phone and upload it instead.');
  const note = (typeof body.note === 'string' ? body.note.slice(0, 1500) : '') + (files.length > 1 && mode === 'session' && !body.seg ? `\n(There are ${files.length} videos, in order. Treat them as parts of one session and keep the drills in that order.)` : '');
  // seg = {v, start, end}: watch only that stretch of video v (seconds). Used for long matches, the keeper check and single drills.
  const sg = body.seg || {};
  const seg = !isVerify && Number.isFinite(+sg.start) && Number.isFinite(+sg.end) && +sg.end > +sg.start
    ? {v: Math.max(1, Math.min(4, parseInt(sg.v, 10) || 1)), start: Math.max(0, Math.floor(+sg.start)), end: Math.min(6 * 3600, Math.ceil(+sg.end))} : null;
  const only = !seg && parseInt(body.only, 10) > 0 ? Math.min(4, parseInt(body.only, 10)) : 0;
  const fps = mode === 'session' && seg ? 2 : null;   // a single drill is watched at 2 frames a second for better positions
  const mmss = n => { n = Math.max(0, Math.round(n)); const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), x = n % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const ytPart = () => ({file_data: {file_uri: 'https://www.youtube.com/watch?v=' + id}});
  const filePart = f => ({file_data: {mime_type: String(f.mime || 'video/mp4'), file_uri: f.uri}});
  const clip = (base, x) => Object.assign({}, base, {video_metadata: {start_offset: x.s + 's', end_offset: x.e + 's', fps: 3}});
  const exp = body.exp && typeof body.exp === 'object' ? body.exp : {};   // optional test settings: {fps, res}
  const expFps = (isMatch || isVerify) && Number(exp.fps) > 0 ? Math.max(0.2, Math.min(5, Number(exp.fps))) : null;
  // What Gemini watches, once any stored videos have been copied across.
  const buildParts = () => (expFps ? buildParts0().map(m => Object.assign({}, m, {video_metadata: Object.assign({}, m.video_metadata || {}, {fps: expFps})})) : buildParts0());
  const buildParts0 = () => {
    const base = id ? [ytPart()] : files.map(filePart);
    if (isVerify) return wins.map(x => clip(base[Math.min(base.length - 1, x.v - 1)], x));
    if (seg) return [Object.assign({}, base[Math.min(base.length - 1, seg.v - 1)], {video_metadata: Object.assign({start_offset: seg.start + 's', end_offset: seg.end + 's'}, fps ? {fps} : {})})];
    if (only) return [base[Math.min(base.length - 1, only - 1)]];   // one whole video of several
    return base;
  };
  let mediaParts = stored.length ? [] : buildParts();
  const many = files.length > 1 || stored.length > 1;
  const where = seg && many ? ' of video ' + seg.v : '';
  const segNote = !seg ? '' : mode === 'session' ? `\nIMPORTANT: you are only watching ONE drill, "${String(body.drill || '').slice(0, 80)}", from ${mmss(seg.start)} to ${mmss(seg.end)}${where}. Describe only this drill (with all its progressions) in full detail; give timestamps as positions in the full video.`
    : `\nIMPORTANT: you are only watching the part${where} from ${mmss(seg.start)} to ${mmss(seg.end)}. Give every timestamp as its position in the FULL video (between ${mmss(seg.start)} and ${mmss(seg.end)})${isMatch ? ', and base the summary, strengths and things to work on only on this part' : ''}.`;
  const promptText = () => isVerify ? VERIFY_PROMPT(note.trim(), wins) : isMatch ? MATCH_PROMPT(note.trim(), 1) + segNote : mode === 'keeper' ? KEEPER_PROMPT(note.trim()) + segNote : mode === 'drills' ? DRILLS_PROMPT(note.trim()) + (many ? `\nThere are ${Math.max(files.length, stored.length)} videos, in order; add "v": the number of the video each drill is in, with its times in that video.` : '') : PROMPT(note.trim()) + segNote;
  // Output limits are generous: these models spend part of the allowance thinking before they answer, and a cut-off answer loses moments.
  const RES = {low: 'MEDIA_RESOLUTION_LOW', medium: 'MEDIA_RESOLUTION_MEDIUM', high: 'MEDIA_RESOLUTION_HIGH'};
  const genConfig = isVerify ? {temperature: 0.1, maxOutputTokens: 24000, responseMimeType: 'application/json', mediaResolution: RES[exp.res] || 'MEDIA_RESOLUTION_HIGH'}
    : isMatch ? {temperature: 0.2, maxOutputTokens: 40000, responseMimeType: 'application/json', mediaResolution: RES[exp.res] || 'MEDIA_RESOLUTION_LOW'}
    : mode === 'keeper' ? {temperature: 0.1, maxOutputTokens: 12000, responseMimeType: 'application/json'}
    : mode === 'drills' ? {temperature: 0.1, maxOutputTokens: 12000, responseMimeType: 'application/json', mediaResolution: 'MEDIA_RESOLUTION_LOW'}
    : null;


  // 3. Ask Gemini to watch it, streaming so long videos don't time out.
  // Netlify needs the response to start within 40 seconds, but Gemini can take longer to watch a video.
  // So answer straight away with a stream, send a small "still working" ping every few seconds,
  // and pass Gemini's text through as it arrives. Errors go down the same stream.
  const models = [...new Set([Netlify.env.get('GEMINI_MODEL'), 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'].filter(Boolean))];
  const start = Math.max(0, Math.min(models.length - 1, parseInt(body.attempt, 10) || 0));
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      let open = true;
      const send = t => { if (open) { try { ctrl.enqueue(enc.encode(t)); } catch (e) { open = false; } } };
      const fail = m => send('data: ' + JSON.stringify({error: {message: m}}) + '\n\n');
      const ping = setInterval(() => send(': working\n\n'), 5000);
      send(': started\n\n');
      try {
        // An uploaded video needs a moment on Google's side before it can be watched.
        // Bring stored match videos across to Google first (can take a minute for big files).
        if (stored.length) {
          for (const [k, u] of stored.entries()) { send(': copying video ' + (k + 1) + '\n\n'); files.push(await fromStorage(u, key, G)); }
          // Tell the page which copies Google now has, so later steps can reuse them without copying again.
          send('data: ' + JSON.stringify({gkFiles: files.map(f => ({name: f.name, uri: f.uri, mime: f.mime}))}) + '\n\n');
          mediaParts = buildParts();
        }
        for (const [k, f] of files.entries()) {
          for (let n = 0; n < 60; n++) {
            const r = await fetch(G + '/v1beta/' + f.name, {headers: {'x-goog-api-key': key}});
            const st = r.ok ? (await r.json()).state : 'FAILED';
            if (st === 'ACTIVE') break;
            if (st === 'FAILED') return fail('Google could not read video ' + (k + 1) + '. Try an MP4 file.');
            await new Promise(res => setTimeout(res, 3000));
          }
        }
        if (mode === 'prepare') return;   // only copying the videos across
        let last = '', status = 0;
        let meta = true;   // false once a model refuses a custom frame rate
        for (let k = start; k < models.length; k++) {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(models[k])}:streamGenerateContent?alt=sse`, {
            method: 'POST',
            headers: {'content-type': 'application/json', 'x-goog-api-key': key},
            body: JSON.stringify({
              contents: [{parts: [...mediaParts.map(m => meta || !m.video_metadata || !m.video_metadata.fps ? m : Object.assign({}, m, {video_metadata: Object.assign({}, m.video_metadata, {fps: undefined})})), {text: promptText()}]}],
              generationConfig: genConfig || {temperature: 0.3, maxOutputTokens: 20000}
            })
          });
          if (r.ok && r.body) {
            const reader = r.body.getReader();
            for (;;) { const {value, done} = await reader.read(); if (done) break; if (open) { try { ctrl.enqueue(value); } catch (e) { open = false; } } }
            return;
          }
          let m = ''; try { m = (await r.json()).error.message || ''; } catch (e) {}
          last = m; status = r.status;
          console.log('[video] ' + models[k] + ' -> ' + r.status + ' ' + m.slice(0, 300));
          // Some models refuse a custom frame rate: ask the same model again without it.
          if (r.status === 400 && meta && /fps|video_metadata|videoMetadata/i.test(m)) { meta = false; k--; continue; }
          if (r.status === 400 && genConfig && genConfig.mediaResolution && /media_?resolution/i.test(m)) { delete genConfig.mediaResolution; k--; continue; }   // a model that won't take that resolution: ask again without it
          if (r.status === 400 && isVerify && wins.length > 1 && /video|file_data|part/i.test(m) && !/token/i.test(m)) return fail('ONE_AT_A_TIME ' + m);
          if (r.status === 400 && /private|unlisted|not available|could not|unsupported/i.test(m)) return fail('The AI could not open that video. It only works with public YouTube videos.');
          if (r.status === 401 || r.status === 403) return fail('The Gemini key on Netlify was refused: ' + m);
          // Too long to watch in one go: tell the page how long it is so it can split it into parts.
          if (r.status === 400 && /token count exceeds/i.test(m)) return fail('TOO_LONG ' + ((m.match(/input token count:?\s*(\d+)/i) || [])[1] || '') + ' ' + m);
          // 404: that model is not available on this key; 429/500/503: busy. Either way try the next model.
          if (![404, 429, 500, 503].includes(r.status)) return fail(m || 'The video AI failed (' + r.status + '). Try again.');
        }
        const said = last ? ' (Google said: ' + last.slice(0, 160) + ')' : '';
        fail(status === 429 && /quota|limit|exhausted/i.test(last) ? 'The video AI has hit its free usage limit for now. Try again in a few minutes, or tomorrow if it keeps happening.' + said : 'The video AI is very busy right now. Wait a minute and try again.' + said);
      } catch (e) {
        fail('The video AI failed: ' + (e && e.message || e));
      } finally {
        clearInterval(ping);
        if (open) { try { ctrl.close(); } catch (e) {} }
      }
    }
  });
  return new Response(stream, {headers: {'content-type': 'text/event-stream', 'cache-control': 'no-store'}});
};

export const config = {path: '/api/video'};
