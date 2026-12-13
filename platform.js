/* GK Technique platform adapter.
   The app was first built as a Claude page, where window.claude.use(name) supplies a database, the signed-in user,
   file uploads and AI drafting. This file provides the same interface on top of Firebase (sign-in, Firestore, Storage)
   and the site's own AI function, so the rest of the app runs unchanged. */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithRedirect, getRedirectResult, sendEmailVerification, reload as reloadUser, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, deleteUser} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFirestore, doc as fdoc, collection as fcol, setDoc, deleteDoc, getDoc, getDocs, onSnapshot as fsnap} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {getStorage, ref as sref, uploadBytes, uploadBytesResumable, getDownloadURL, listAll, deleteObject} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';

const C = window.GK_CONFIG || {};
// Google sign-in runs through this site's own address (netlify.toml forwards /__/auth/ to Firebase), so it works
// in browsers that block third-party storage or pop-ups. On a local test server, Firebase's own address is used.
const fbConf = Object.assign({}, C.firebase);
if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && C.signInThroughSite !== false) fbConf.authDomain = location.host;
const app = initializeApp(fbConf);
const auth = getAuth(app);
const fs = getFirestore(app);
const storage = getStorage(app);

let current = null, holdReload = false;
let redirectError = null;
getRedirectResult(auth).catch(e => { redirectError = e; document.dispatchEvent(new CustomEvent('gk-auth-error', {detail: e})); });
const authReady = new Promise(res => {
  let first = true;
  onAuthStateChanged(auth, async u => {
    const was = current ? current.uid : null;
    current = u;
    if (u) {
      // Keep a public display name so other coaches see who added a session.
      try { await setDoc(fdoc(fs, 'users/' + u.uid), {name: (u.displayName || (u.email || '').split('@')[0] || 'Coach').slice(0, 80), at: Date.now()}, {merge: true}); } catch (e) {}
    }
    if (first) { first = false; res(); return; }
    if ((u ? u.uid : null) !== was && !holdReload) location.reload();
  });
});

/* ---------- db ---------- */
const wrapDoc = s => ({id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata});
const wrapQuery = s => ({docs: s.docs.map(wrapDoc), size: s.size, empty: s.empty, metadata: s.metadata});
const nice = e => { if (e && e.code === 'permission-denied') { const x = new Error('You don\'t have permission to do that. Make sure you are signed in.'); x.code = 'permission-denied'; return x; } return e; };
function docRef(path) {
  const r = fdoc(fs, path);
  return {
    id: r.id, path,
    async set(v) { try { await setDoc(r, JSON.parse(JSON.stringify(v))); } catch (e) { throw nice(e); } },
    async delete() { try { await deleteDoc(r); } catch (e) { throw nice(e); } },
    async get() { return wrapDoc(await getDoc(r)); },
    onSnapshot(cb, err) { return fsnap(r, s => cb(wrapDoc(s)), e => err && err(nice(e))); }
  };
}
function colRef(path) {
  const r = fcol(fs, path);
  return {
    id: r.id, path,
    doc: id => docRef(path + '/' + id),
    onSnapshot(cb, err) { return fsnap(r, s => cb(wrapQuery(s)), e => err && err(nice(e))); }
  };
}
const db = {doc: docRef, collection: colRef};

/* ---------- user ---------- */
const isOwnerNow = () => !!(current && current.email && current.emailVerified !== false && C.ownerEmail && current.email.toLowerCase() === C.ownerEmail.toLowerCase());
const user = {
  async id() { return current ? current.uid : null; },
  async me() { return current ? {id: current.uid, name: current.displayName || ''} : null; },
  async isOwner() { return isOwnerNow(); },
  async canEdit() { return isOwnerNow(); },
  async can(name) { return name === 'data.write' ? !!current : null; },
  async profiles(ids) {
    const out = {};
    await Promise.all((ids || []).map(async id => { try { const s = await getDoc(fdoc(fs, 'users/' + id)); out[id] = {id, name: (s.exists() && s.data().name) || ''}; } catch (e) { out[id] = {id, name: ''}; } }));
    return out;
  }
};

/* ---------- file uploads ---------- */
const rid = () => Math.random().toString(36).slice(2, 10);
const assets = {
  async upload(file) {
    if (!current) throw new Error('Sign in to upload files.');
    const id = rid() + rid();
    const safe = (file.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-60);
    const r = sref(storage, `uploads/${current.uid}/${id}-${safe}`);
    await uploadBytes(r, file, {contentType: file.type || 'application/octet-stream'});
    return {id, url: await getDownloadURL(r), contentType: file.type};
  },
  // Same as upload, with a progress callback (0 to 1) for big files such as match videos.
  async uploadWithProgress(file, onProgress) {
    if (!current) throw new Error('Sign in to upload files.');
    const id = rid() + rid(), safe = (file.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-60);
    const r = sref(storage, `uploads/${current.uid}/${id}-${safe}`);
    await new Promise((res, rej) => { const t = uploadBytesResumable(r, file, {contentType: file.type || 'application/octet-stream'}); t.on('state_changed', sn => onProgress && onProgress(sn.bytesTransferred / (sn.totalBytes || 1)), rej, res); });
    return {id, url: await getDownloadURL(r), contentType: file.type};
  },
  // Delete one of this coach's own uploads by its download link.
  async remove(url) { if (!current || !url) return; try { await deleteObject(sref(storage, url)); } catch (e) {} }
};

/* ---------- AI drafting (through the site's own function, which holds the API key) ---------- */
const toB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
async function sample(prompt, opts = {}) {
  if (!current) { const e = new Error('Sign in to use AI drafting.'); e.code = 'not_granted'; throw e; }
  const token = await current.getIdToken();
  const images = [];
  for (const b of (opts.images || []).slice(0, 6)) images.push({type: b.type || 'image/jpeg', data: await toB64(b)});
  const res = await fetch(C.aiEndpoint || '/api/draft', {
    method: 'POST', signal: opts.signal,
    headers: {'content-type': 'application/json', authorization: 'Bearer ' + token},
    body: JSON.stringify({prompt, images, tier: opts.modelTier || 'complex'})
  });
  if (res.status === 429) { const e = new Error('Too many requests right now. Wait a minute and try again.'); e.code = 'rate_limited'; throw e; }
  if (!res.ok || !res.body) { let m = ''; try { m = (await res.json()).error; } catch (e) {} throw new Error(m || 'AI drafting is not available right now.'); }
  // The function streams Anthropic's server-sent events through unchanged.
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', stop = null;
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    buf += dec.decode(value, {stream: true});
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = chunk.split('\n').find(l => l.startsWith('data:'));
      if (!line) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { text += ev.delta.text; opts.onText && opts.onText({text}); }
      else if (ev.type === 'message_delta' && ev.delta) stop = ev.delta.stop_reason || stop;
      else if (ev.type === 'error') throw new Error((ev.error && ev.error.message) || 'AI drafting failed.');
    }
  }
  return {text, truncated: stop === 'max_tokens'};
}
sample.limits = async () => ({images: 6});

/* ---------- AI watches a public YouTube video (Gemini, through the site's /api/video function) ---------- */
const BUSY = /high demand|overloaded|unavailable|try again later|very busy|resource.?exhausted/i;
async function watchVideo(url, note, onText, onRetry) {
  // Google's video models are sometimes overloaded. If nothing has come back yet, wait and try the next model.
  for (let attempt = 0; ; attempt++) {
    let got = false;
    try { return await watchOnce(url, note, t => { got = true; onText && onText(t); }, attempt); }
    catch (e) {
      if (got || attempt >= 3 || !BUSY.test(e.message || '')) throw e;
      onRetry && onRetry(attempt + 1);
      await new Promise(r => setTimeout(r, 4000 * (attempt + 1)));
    }
  }
}
async function watchOnce(url, note, onText, attempt) {
  if (!current) throw new Error('Sign in to build a session from a video.');
  const token = await current.getIdToken();
  const res = await fetch(C.videoEndpoint || '/api/video', {
    method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + token},
    body: JSON.stringify(Object.assign(Array.isArray(url) ? {files: url} : typeof url === 'string' ? {url} : url.uri ? {file: url} : Object.assign({}, url), {note: note || '', attempt: Math.min(attempt, 2)}))
  });
  if (!res.ok || !res.body) { let m = ''; try { m = (await res.json()).error; } catch (e) {} throw new Error(m || 'Building from a video is not available right now.'); }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', finish = '';
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    buf += dec.decode(value, {stream: true}).replace(/\r/g, '');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = chunk.split('\n').find(l => l.startsWith('data:'));
      if (!line) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (ev.error) throw new Error(ev.error.message || 'The video AI failed.');
      if (ev.gkFiles) { if (url && typeof url.onFiles === 'function') url.onFiles(ev.gkFiles); continue; }
      const c = ev.candidates && ev.candidates[0];
      if (!c) continue;
      for (const p of (c.content && c.content.parts) || []) if (typeof p.text === 'string') { text += p.text; onText && onText(text); }
      if (c.finishReason) finish = c.finishReason;
    }
  }
  text = text.trim();
  if (!text && url && url.mode === 'prepare') return '';   // only getting uploaded videos ready: no answer expected
  if (!text) throw new Error(finish === 'SAFETY' ? 'The AI would not describe that video.' : 'The AI could not read that video. It only works with public YouTube videos.');
  if (/^NOT_GK\b/.test(text)) throw new Error('That video does not seem to show goalkeeper training.');
  return text;
}
window.GKVideo = watchVideo;

/* Send a video file (saved from Instagram, TikTok, Facebook, a phone camera…) to Google for the AI to watch.
   It goes through the site's /api/video function in 4 MB pieces. Returns what GKVideo needs instead of a link. */
async function uploadVideo(file, onProgress) {
  if (!current) throw new Error('Sign in to build a session from a video.');
  const ep = C.videoEndpoint || '/api/video', tok = async () => 'Bearer ' + await current.getIdToken();
  const err = async r => { let m = ''; try { m = (await r.json()).error; } catch (e) {} return new Error(m || 'Upload failed. Try again.'); };
  const mime = file.type || 'video/mp4';
  const s = await fetch(ep + '?step=start', {method: 'POST', headers: {'content-type': 'application/json', authorization: await tok()}, body: JSON.stringify({size: file.size, mime})});
  if (!s.ok) throw await err(s);
  // Pieces must be a multiple of the size Google asks for; aim for about 4 MB each.
  const {upload, gran} = await s.json(), g = Math.max(262144, Number(gran) || 262144), CH = g * Math.max(1, Math.ceil(4 * 1024 * 1024 / g));
  for (let off = 0; off < file.size; off += CH) {
    const end = Math.min(file.size, off + CH), last = end >= file.size;
    let r, tries = 0;
    do {
      r = await fetch(ep + '?step=chunk', {method: 'POST', headers: {authorization: await tok(), 'x-gk-upload': upload, 'x-gk-offset': String(off), 'x-gk-last': last ? '1' : '0', 'content-type': 'application/octet-stream'}, body: file.slice(off, end)});
    } while (!r.ok && ++tries < 3 && await new Promise(res => setTimeout(res, 1500 * tries)) === undefined);
    if (!r.ok) throw await err(r);
    onProgress && onProgress(end / file.size);
    if (last) { const f = await r.json(); if (!f.uri) throw new Error('Upload did not finish. Try again.'); return {name: f.name, uri: f.uri, mime: f.mime || mime}; }
  }
}
window.GKVideoUpload = uploadVideo;

/* ---------- the window.claude interface the app expects ---------- */
const spaces = {db, user, assets, sample};
const api = {use: async name => { await authReady; return spaces[name] || null; }};
if (window.__gkPlatform) window.__gkPlatform(api); else window.claude = api;

/* ---------- sign-in for the header ---------- */
window.GKAuth = {
  ready: authReady,
  get user() { return current; },
  get isOwner() { return isOwnerNow(); },
  // Google sign-in: a full-page trip to Google and back (no pop-up to block).
  google: () => { const pr = new GoogleAuthProvider(); pr.setCustomParameters({prompt: 'select_account'}); return signInWithRedirect(auth, pr); },
  get lastError() { return redirectError; },
  // Email-and-password accounts start unconfirmed. Confirming the email is needed for the owner account.
  get emailVerified() { return !!(current && current.emailVerified); },
  get provider() { return current && current.providerData && current.providerData[0] ? current.providerData[0].providerId : ''; },
  sendVerify: () => sendEmailVerification(current),
  refresh: async () => { if (!current) return false; await reloadUser(current); await current.getIdToken(true); return current.emailVerified; },
  email: (e, p) => signInWithEmailAndPassword(auth, e, p),
  signUp: async (name, e, p) => { holdReload = true; try { const c = await createUserWithEmailAndPassword(auth, e, p); if (name) { await updateProfile(c.user, {displayName: name}); try { await setDoc(fdoc(fs, 'users/' + c.user.uid), {name: name.slice(0, 80), at: Date.now()}, {merge: true}); } catch (x) {} } location.reload(); return c; } catch (err) { holdReload = false; throw err; } },
  reset: e => sendPasswordResetEmail(auth, e),
  /* ---------- My account ---------- */
  rename: async name => {
    name = String(name || '').trim().slice(0, 80);
    if (!current || !name) throw new Error('Enter a name.');
    await updateProfile(current, {displayName: name});
    await setDoc(fdoc(fs, 'users/' + current.uid), {name, at: Date.now()}, {merge: true});
    try { const pr = fdoc(fs, 'profiles/' + current.uid); if ((await getDoc(pr)).exists()) await setDoc(pr, {name}, {merge: true}); } catch (e) {}
    try { localStorage.setItem('gkCoachName', name); } catch (e) {}
    document.dispatchEvent(new Event('gk-auth'));
  },
  verified: async () => { if (!current) return false; try { return (await getDoc(fdoc(fs, 'ver/' + current.uid))).exists(); } catch (e) { return false; } },
  // Everything this coach has saved, as plain data.
  // Coach or goalkeeper, on the public users list so the Coaches page can leave goalkeepers out.
  setPublicRole: async role => { if (!current) return; await setDoc(fdoc(fs, 'users/' + current.uid), {name: (current.displayName || (current.email || '').split('@')[0] || 'Coach').slice(0, 80), role: role === 'keeper' ? 'keeper' : 'coach'}, {merge: true}); },
  exportData: async () => {
    if (!current) throw new Error('Sign in first.');
    const u = current.uid, rows = async p => { try { return (await getDocs(fcol(fs, p))).docs.map(d => Object.assign({id: d.id}, d.data())); } catch (e) { return []; } };
    return {exported: new Date().toISOString(), account: {name: current.displayName || '', email: current.email || '', signIn: (current.providerData[0] || {}).providerId || ''},
      publicSessions: await rows('lib/' + u + '/s'), privateSessions: await rows('priv/' + u + '/s'),
      drafts: (await rows('data/users/' + u)).filter(d => d.id !== 'lists'), tacticsBoards: await rows('data/users/' + u + '/lists/boards'), favorites: await rows('data/users/' + u + '/lists/favs'), matchReviews: await rows('data/users/' + u + '/lists/matches'), quizScores: await rows('data/users/' + u + '/lists/quiz'), myQuizzes: await rows('quizzes/' + u + '/q'), preferences: await rows('data/users/' + u + '/lists/prefs')};
  },
  // Deletes the coach's sessions, drafts, boards, uploads and profile, then the sign-in account itself.
  deleteAccount: async () => {
    if (!current) throw new Error('Sign in first.');
    const u = current.uid, wipe = async p => { try { for (const d of (await getDocs(fcol(fs, p))).docs) await deleteDoc(d.ref); } catch (e) {} };
    await wipe('lib/' + u + '/s'); await wipe('priv/' + u + '/s'); await wipe('data/users/' + u + '/lists/boards'); await wipe('data/users/' + u + '/lists/favs'); await wipe('data/users/' + u + '/lists/matches'); await wipe('data/users/' + u + '/lists/quiz'); await wipe('data/users/' + u + '/lists/prefs'); await wipe('data/users/' + u);
    await wipe('quizzes/' + u + '/q');
    for (const p of ['quizzes/' + u, 'lib/' + u, 'req/' + u, 'profiles/' + u, 'users/' + u]) { try { await deleteDoc(fdoc(fs, p)); } catch (e) {} }
    try { const all = await listAll(sref(storage, 'uploads/' + u)); for (const it of all.items) { try { await deleteObject(it); } catch (e) {} } } catch (e) {}
    try { localStorage.removeItem('gkCoachName'); } catch (e) {}
    holdReload = true;
    try { await deleteUser(current); } catch (e) { holdReload = false; throw e; }
    location.hash = 'home'; location.reload();
  },
  signOut: () => signOut(auth)
};
authReady.then(() => document.dispatchEvent(new Event('gk-auth')));
