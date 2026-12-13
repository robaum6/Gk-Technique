/* GK Technique: AI match review (#matches, #match-<id>).
   A coach adds match footage (a YouTube link, or up to 4 video files saved to the site), the AI logs every
   goalkeeper action with a timestamp and a rating, and the coach can jump the video to each moment,
   correct anything, and see which training topics and sessions fit. Reviews are private to the coach:
   data/users/<uid>/lists/matches/<id>. */
(function () {
  const G = window.GK, $ = s => document.querySelector(s);
  const S = () => window.GKStore, A = () => window.GKapp;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const TYPES = {save: 'Save', catch: 'Catch', parry: 'Parry', goal: 'Goal conceded', cross: 'Cross', '1v1': '1v1', distribution: 'Distribution', positioning: 'Positioning', communication: 'Communication'};
  const RES = {good: 'Good', ok: 'OK', poor: 'Needs work'};
  const TOPICS = {fw: 'Footwork & Handling', ss: 'Shot Stopping', dv: 'Diving', ov: '1v1s', cb: 'Cutbacks', cr: 'Crosses'};
  const FILTERS = [['all', 'All'], ['stops', 'Saves'], ['goal', 'Goals'], ['cross', 'Crosses'], ['1v1', '1v1s'], ['distribution', 'Distribution'], ['other', 'Other']];
  const inFilter = (m, f) => f === 'all' || (f === 'stops' ? ['save', 'catch', 'parry'].includes(m.type) : f === 'other' ? ['positioning', 'communication'].includes(m.type) : m.type === f);
  const secs = t => { const p = String(t || '0').split(':').map(Number); return p.reduce((a, n) => a * 60 + (n || 0), 0); };
  const mmss = n => { n = Math.max(0, Math.round(n)); const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = n % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const ytId = u => { try { const x = new URL(u); const h = x.hostname.replace(/^(www|m)\./, ''); if (h === 'youtu.be') return x.pathname.slice(1, 12); if (h === 'youtube.com') return x.searchParams.get('v') || (x.pathname.match(/^\/(shorts|live|embed)\/([\w-]{11})/) || [])[2] || null; } catch (e) {} return null; };

  let list = [], sub = null, uid = null, cur = null, filt = 'all', saveT = null;
  const col = () => S().db.collection('data/users/' + uid + '/lists/matches');
  function listen() {
    const st = S();
    if (!st || !st.ready) return false;
    const me = st.db && st.me ? st.me : null;
    if (me === uid) return true;
    uid = me; if (sub) { try { sub(); } catch (e) {} sub = null; }
    list = [];
    if (uid) sub = col().onSnapshot(sn => {
      list = sn.docs.map(d => Object.assign({id: d.id}, d.data())).sort((a, b) => (b.at || 0) - (a.at || 0));
      const h = location.hash.slice(1);
      if (h === 'matches') { const box = $('#mrlistbox'); if (box) box.innerHTML = listHTML(); else view(h); }
      if (h.startsWith('match-') && cur && h === 'match-' + cur.id) { const fresh = list.find(m => m.id === cur.id); if (fresh && fresh.status !== cur.status) view(h); }
    }, () => {});
    return true;
  }
  setInterval(listen, 500);

  /* ---------- list + new review ---------- */
  function view(h) {
    if (!listen()) { $('#view').innerHTML = '<div class="wrap page"><h1>Match analysis</h1><p>Loading…</p></div>'; setTimeout(() => view(h), 400); return; }
    if (!uid) { $('#view').innerHTML = `<div class="wrap page up"><h1>Match analysis</h1><p>Sign in to review match footage with AI, for your goalkeepers or your own games.</p><p><button class="btn pri" onclick="window.GKSignIn && GKSignIn()">Sign in or create an account</button></p></div>`; return; }
    if (h.startsWith('match-')) return review(h.slice(6));
    $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>Match analysis</h1>
      <p>Add match footage and AI logs every goalkeeper action with a timestamp: saves, goals, crosses, 1v1s and distribution. Jump to each moment, correct anything, and get the training topics that fit. Only you can see your reviews.</p></div></section>
      <div class="wrap up mrpage">
      <section class="upcard"><h2>New match review</h2>
        <div class="mrgrid">
          <label class="stack" for="mrt"><b>Match</b><input id="mrt" maxlength="80" placeholder="e.g. vs Raleigh FC U14"></label>
          <label class="stack" for="mrd"><b>Date</b><input id="mrd" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
          <label class="stack" for="mrk"><b>Goalkeeper</b><input id="mrk" maxlength="60" placeholder="Keeper's name" value="${window.GKRole && GKRole.get() === 'keeper' ? esc((window.GKAuth && GKAuth.user && GKAuth.user.displayName) || '') : ''}"></label>
          <label class="stack" for="mrc"><b>Keeper's kit</b><input id="mrc" maxlength="60" placeholder="e.g. green shirt, black shorts"></label>
          <label class="stack" for="mro"><b>Other team's keeper wears</b><input id="mro" maxlength="60" placeholder="Optional, e.g. yellow shirt"></label>
          <label class="stack" for="mrs"><b>First half, our keeper defends the goal on the</b><select id="mrs"><option value="">Not sure</option><option value="left">Left of the screen</option><option value="right">Right of the screen</option></select></label>
        </div>
        <label class="stack" for="mry"><b>Match video</b><span class="small">A YouTube link (public), or upload up to 4 videos below, e.g. first and second half.</span></label>
        <input id="mry" type="url" inputmode="url" placeholder="Paste a YouTube link">
        <div class="dzor"><span>or</span></div>
        <div class="rowf"><label class="btn ghost">Upload match videos<input id="mrf" type="file" accept="video/*" multiple hidden></label><span class="small">Up to 4 videos, 250 MB each. Long matches: upload halves or highlights. A lower recording quality (720p) is plenty.</span></div>
        <ul class="dzflist" id="mrfl"></ul>
        <label class="stack" for="mrn"><b>Anything to focus on</b> <span class="small">Optional</span></label><input id="mrn" maxlength="300" placeholder="e.g. focus on crosses and distribution">
        <p class="small">Only use footage you have permission to use. Videos are saved privately to your account so you can replay moments; deleting the review deletes them.</p>
        <div class="row"><button class="btn pri" id="mrgo">Analyse match</button><span class="status" id="mrst" role="status"></span></div>
      </section>
      <section class="upcard"><h2>My reviews</h2><div id="mrlistbox">${listHTML()}</div></section></div>`;
    bindNew();
  }

  const listHTML = () => list.length ? `<ul class="dzlist mrlist">${list.map(m => `<li><a href="#match-${esc(m.id)}"><b>${esc(m.title || 'Match')}</b><span>${esc([m.date, m.keeper].filter(Boolean).join(' · '))}${m.status === 'done' ? ` · ${(m.moments || []).length} moments` : m.status === 'error' ? ' · <em class="vtag priv">Needs another try</em>' : m.status === 'confirm' ? ' · <em class="vtag priv">Confirm your keeper</em>' : ' · <em class="vtag">Analysing…</em>'}</span></a></li>`).join('')}</ul>` : '<p class="small">No reviews yet.</p>';
  let picks = [];
  function bindNew() {
    picks = [];
    const draw = () => {
      $('#mrfl').innerHTML = picks.map((f, k) => `<li><span>${k + 1}. ${esc(f.name)} · ${(f.size / 1048576).toFixed(0)} MB</span><span class="dzfb"><button class="ib" data-up="${k}" aria-label="Move up" ${k ? '' : 'disabled'}>↑</button><button class="ib" data-rm="${k}" aria-label="Remove">×</button></span></li>`).join('');
      $('#mrfl').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { picks.splice(+b.dataset.rm, 1); draw(); });
      $('#mrfl').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const k = +b.dataset.up; [picks[k - 1], picks[k]] = [picks[k], picks[k - 1]]; draw(); });
    };
    $('#mrf').onchange = () => {
      const st = $('#mrst'); st.textContent = ''; st.classList.remove('bad');
      for (const f of $('#mrf').files) {
        if (picks.length >= 4) { st.textContent = 'Up to 4 videos per review.'; st.classList.add('bad'); break; }
        if (!/^video\//.test(f.type)) { st.textContent = f.name + ' is not a video.'; st.classList.add('bad'); continue; }
        if (f.size > 250 * 1024 * 1024) { st.textContent = f.name + ' is over 250 MB. Upload a half or highlights, or save it at 720p.'; st.classList.add('bad'); continue; }
        picks.push(f);
      }
      $('#mrf').value = ''; if (picks.length) $('#mry').value = ''; draw();
    };
    $('#mrgo').onclick = async () => {
      const st = $('#mrst'), b = $('#mrgo'), yt = $('#mry').value.trim();
      st.classList.remove('bad');
      if (yt && !ytId(yt)) { st.textContent = 'That is not a YouTube link. For other sites, save the video and upload it.'; st.classList.add('bad'); return; }
      if (!yt && !picks.length) { st.textContent = 'Add a YouTube link or upload the match videos first.'; st.classList.add('bad'); return; }
      b.disabled = true;
      const doc = {title: $('#mrt').value.trim() || 'Match', date: $('#mrd').value, keeper: $('#mrk').value.trim(), kit: $('#mrc').value.trim(), other: $('#mro').value.trim(), side: $('#mrs').value, focus: $('#mrn').value.trim(), status: 'uploading', at: Date.now(), moments: []};
      const id = Math.random().toString(36).slice(2, 10);
      try {
        await col().doc(id).set(doc);
        if (yt) doc.yt = yt;
        else {
          const assets = await window.claude.use('assets'), total = picks.reduce((a, f) => a + f.size, 0); let done = 0;
          doc.videos = [];
          const durs = await Promise.all(picks.map(f => fileLength(URL.createObjectURL(f))));
          for (const [k, f] of picks.entries()) {
            const r = await assets.uploadWithProgress(f, p => { st.textContent = `Saving video ${k + 1} of ${picks.length}… ${Math.round((done + p * f.size) / total * 100)}%`; });
            doc.videos.push(Object.assign({url: r.url, name: f.name.slice(0, 120)}, durs[k] ? {dur: Math.round(durs[k])} : {})); done += f.size;
          }
        }
        doc.status = 'analysing';
        await col().doc(id).set(doc);
        location.hash = 'match-' + id;
        analyse(id, doc);
      } catch (e) { b.disabled = false; st.textContent = S().errText(e); st.classList.add('bad'); }
    };
  }

  /* ---------- AI ---------- */
  // How long a YouTube video is, from YouTube's own player (null if it can't tell).
  function ytLength(id) {
    return new Promise(res => {
      const done = v => { clearTimeout(to); try { pl && pl.destroy(); } catch (e) {} box.remove(); res(v > 0 ? v : null); };
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-9999px;width:200px;height:120px'; const host = document.createElement('div'); box.appendChild(host); document.body.appendChild(box);
      let pl = null; const to = setTimeout(() => done(null), 15000);
      const make = () => { try { pl = new YT.Player(host, {videoId: id, host: 'https://www.youtube-nocookie.com', events: {onReady: e => done(e.target.getDuration()), onError: () => done(null)}}); } catch (e) { done(null); } };
      if (window.YT && YT.Player) return make();
      const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); make(); };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) { const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.onerror = () => done(null); document.head.appendChild(sc); }
    });
  }
  const parse = text => JSON.parse(text.replace(/^```(json)?/m, '').replace(/```\s*$/m, '').trim());
  const cleanMoments = arr => (Array.isArray(arr) ? arr : []).slice(0, 300).map(m => ({v: Math.max(1, Math.min(4, parseInt(m.v, 10) || 1)), t: String(m.t || '0:00').slice(0, 8), type: TYPES[m.type] ? m.type : 'positioning', result: RES[m.result] ? m.result : 'ok', note: String(m.note || '').slice(0, 400), chk: m.sure === false}));
  const byCount = (lists, n) => { const c = new Map(); lists.flat().forEach(x => { const k = String(x).trim(); if (k) c.set(k, (c.get(k) || 0) + 1); }); return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]); };

  const running = {};
  // Keep the list in step with a review the page has just changed, so a redraw doesn't show an older copy.
  const patch = (id, doc) => { const it = list.find(x => x.id === id); if (it) Object.assign(it, JSON.parse(JSON.stringify(doc))); };
  const SEG20 = 20 * 60;   // every video is watched 20 minutes at a time: shorter parts mean fewer missed moments
  const parts20 = (v, len) => { const out = []; for (let s0 = 0; s0 < len; s0 += SEG20) out.push({v, start: Math.max(0, s0 - 15), end: Math.min(Math.ceil(len), s0 + SEG20)}); if (out.length > 1 && out[out.length - 1].end - out[out.length - 1].start < 150) { out[out.length - 2].end = out.pop().end; } return out; };
  // Length of a saved video, read from the file itself.
  const fileLength = url => new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; const to = setTimeout(() => res(null), 20000); v.onloadedmetadata = () => { clearTimeout(to); res(isFinite(v.duration) ? v.duration : null); }; v.onerror = () => { clearTimeout(to); res(null); }; v.src = url; });
  const noteOf = doc => [doc.keeper && `The goalkeeper's name is ${doc.keeper}.`, doc.kit && `The goalkeeper to review wears: ${doc.kit}.`, doc.other && `The OTHER team's goalkeeper (ignore them) wears: ${doc.other}.`,
    doc.side && `In the first half, the goalkeeper to review defends the goal on the ${doc.side} of the screen (so the ${doc.side === 'left' ? 'right' : 'left'} goal in the second half).`,
    doc.keeperOk && `CONFIRMED BY THE COACH from the footage: the goalkeeper to review is ${doc.keeperOk}`, doc.focus && `Focus: ${doc.focus}.`].filter(Boolean).join(' ');
  const describe = g => g ? [g.ours && g.ours.kit, g.ours && g.ours.number && 'number ' + g.ours.number, g.ours && g.ours.goal && g.ours.goal !== 'unclear' && 'defending the ' + g.ours.goal + ' goal on screen at ' + (g.ours.seenAt || 'the start')].filter(Boolean).join(', ') : '';

  async function analyse(id, doc) {
    if (running[id]) return;
    running[id] = true;
    const say = t => { const el = $('#mrlive'); if (el && location.hash === '#match-' + id) el.textContent = t; };
    const busy = n => say('Google\'s video AI is busy. Trying again (' + n + ' of 3)…');
    // Save, and update the list straight away so a redraw doesn't see the old status and start this again.
    const store = async extra => { Object.assign(doc, extra); patch(id, doc); try { await col().doc(id).set(doc); } catch (e) {} };
    let gFiles = null;
    const call = async (body, label) => window.GKVideo(Object.assign({}, body, doc.yt ? {url: doc.yt} : {files: gFiles}), noteOf(doc), label ? t => say(label + ' (' + (t.match(/"t"\s*:/g) || []).length + ' moments so far)') : null, busy);
    // Uploaded videos are copied to Google once; every later step reuses the copies.
    const prepare = async () => { if (doc.yt) return; say('Getting the videos ready for the AI… (big files can take a minute)'); await window.GKVideo({storage: doc.videos.map(v => v.url), mode: 'prepare', onFiles: f => { gFiles = f; }}, '', null, busy); if (!gFiles) throw new Error('The videos could not be prepared. Try again.'); };
    try {
      // 1. How long each video is.
      if (doc.yt && !doc.len) { say('Checking how long the video is…'); const len = await ytLength(ytId(doc.yt)); if (len) doc.len = Math.round(len); }
      if (!doc.yt) for (const v of doc.videos) if (!v.dur) { say('Checking how long the videos are…'); const d = await fileLength(v.url); if (d) v.dur = Math.round(d); }
      await prepare();
      // 2. Which keeper? The AI says who it would follow and the coach confirms, before the long analysis.
      if (!doc.keeperOk) {
        say('Finding your goalkeeper in the first few minutes…');
        const st0 = doc.yt ? 0 : 0, en0 = Math.min(240, doc.yt ? (doc.len || 240) : (doc.videos[0].dur || 240));
        let guess = null;
        try { guess = parse(await call({mode: 'keeper', seg: {v: 1, start: st0, end: Math.max(30, en0)}})); } catch (e) { if (e instanceof SyntaxError) guess = null; else throw e; }
        await store({status: 'confirm', guess: guess || {ours: {}, other: {}, sure: false}});
        running[id] = false;
        if (location.hash === '#match-' + id) review(id);
        return;
      }
      // 3. Watch every video in 20-minute parts (finished parts are kept if this is resumed).
      let parts = [];
      if (doc.yt) parts = doc.len ? parts20(1, doc.len) : [];
      else doc.videos.forEach((v, k) => { parts.push(...(v.dur ? parts20(k + 1, v.dur) : [{v: k + 1, start: 0, end: 0}])); });
      let results;
      if (!parts.length) {
        // A YouTube video whose length is unknown: try it whole, and split it if Google says it's too long.
        say('AI is watching the match. This can take a few minutes for long videos…');
        try { results = [await call({mode: 'match'}, 'AI is watching the match and logging moments…').then(parse)]; results[0].v = 1; }
        catch (e) {
          const m = /TOO_LONG (\d+)/.exec((e && e.message) || ''); if (!m) throw e;
          doc.len = Math.ceil(+m[1] / 95 * 1.03); parts = parts20(1, doc.len);
        }
      }
      if (parts.length) {
        const key = JSON.stringify(parts), prev = doc.partial && doc.partial.key === key ? doc.partial.done : [];
        results = prev.slice();
        for (let k = results.length; k < parts.length; k++) {
          const p = parts[k], whole = !p.end;
          const lab = parts.length > 1 ? `Watching part ${k + 1} of ${parts.length}${doc.videos && doc.videos.length > 1 ? ' (video ' + p.v + ')' : ''}${whole ? '' : ' · ' + mmss(p.start) + '–' + mmss(p.end)}…` : 'AI is watching the match and logging moments…';
          say(lab);
          let j;
          try { j = parse(await call(Object.assign({mode: 'match'}, whole ? (doc.yt ? {} : {only: p.v}) : {seg: p}), lab)); }
          catch (e) { if (!doc.yt && /not found|NOT_FOUND|PERMISSION|does not exist|expired/i.test(e.message || '')) { gFiles = null; await prepare(); j = parse(await call(Object.assign({mode: 'match'}, whole ? {only: p.v} : {seg: p}), lab)); } else throw e; }
          j.v = p.v;
          results.push(j);
          await store({partial: {key, done: results}, status: 'analysing'});
        }
      }
      // 4. Combine the parts: every moment (minus repeats where parts overlap), the most common strengths, work-ons and topics.
      let moments = cleanMoments(results.flatMap(j => (j.moments || []).map(m => Object.assign({}, m, {v: j.v || m.v})))).sort((a, b) => a.v - b.v || secs(a.t) - secs(b.t));
      moments = moments.filter((m, i) => !moments.slice(0, i).some(o => o.v === m.v && o.type === m.type && Math.abs(secs(o.t) - secs(m.t)) <= 5));
      let summary = results.map(j => String(j.summary || '').trim()).filter(Boolean).join(' ');
      if (summary.length > 800) summary = summary.slice(0, 800).replace(/[^.!?]*$/, '') || summary.slice(0, 800);
      const out = Object.assign({}, doc, {status: 'done', summary, strengths: byCount(results.map(j => (j.strengths || []).slice(0, 5)), 5).map(x => x.slice(0, 200)),
        workOn: byCount(results.map(j => (j.workOn || []).slice(0, 5)), 5).map(x => x.slice(0, 200)), topics: byCount(results.map(j => (j.topics || []).filter(t => TOPICS[t])), 4), moments, error: ''});
      delete out.partial; delete out.guess;
      out.keeperSeen = doc.keeperOk || String((results.find(j => j.keeper) || {}).keeper || '').slice(0, 200);
      // 5. Close check: re-watch about 25 seconds around each moment at a higher frame rate, to confirm it's our keeper and pin the exact second.
      if (moments.length && (doc.yt || gFiles)) {
        const B = 8, batches = [];
        for (let i = 0; i < moments.length; i += B) batches.push(moments.slice(i, i + B));
        let checked = 0, one = false;
        const check = async group => {
          const windows = group.map(m => ({v: m.v, s: Math.max(0, secs(m.t) - 12), e: secs(m.t) + 12, t: m.t, type: m.type, note: m.note}));
          const j = parse(await call({mode: 'verify', windows}));
          (j.checks || []).forEach(c => {
            const m = group[(parseInt(c.i, 10) || 0) - 1]; if (!m) return;
            const w = windows[group.indexOf(m)], t = secs(c.t);
            if (c.ours === 'no') { m.drop = true; return; }
            m.chk = c.ours !== 'yes';
            if (c.t && t >= w.s - 2 && t <= w.e + 2) m.t = mmss(t);
            if (TYPES[c.type]) m.type = c.type;
            if (RES[c.result]) m.result = c.result;
            if (c.note) m.note = String(c.note).slice(0, 400);
          });
        };
        for (let bi = 0; bi < batches.length; bi++) {
          say(`Checking each moment closely: ${Math.min(moments.length, (bi + 1) * B)} of ${moments.length}…`);
          try {
            if (one) { for (const m of batches[bi]) { try { await check([m]); } catch (e) {} } }
            else await check(batches[bi]);
            checked++;
          } catch (e) {
            if (/ONE_AT_A_TIME/.test(e.message || '')) { one = true; bi--; continue; }   // Google wants one clip per request
            // A failed batch keeps its moments as they were; the rest still get checked.
          }
        }
        const dropped = moments.filter(m => m.drop).length;
        out.moments = moments.filter(m => !m.drop).map(({drop, ...m}) => m).sort((a, b) => a.v - b.v || secs(a.t) - secs(b.t));
        out.checked = {batches: checked, of: batches.length, dropped};
      }
      patch(id, out); await col().doc(id).set(out);
    } catch (e) {
      let msg = e instanceof SyntaxError ? 'The AI\'s answer could not be read. Try again.' : S().errText(e);
      if (/TOO_LONG/.test(msg)) msg = 'Part of this video is too long for the AI to watch in one go. Try again, or upload the match as separate halves (up to 4 videos).';
      const bad = Object.assign({}, doc, {status: 'error', error: msg}); patch(id, bad); try { await col().doc(id).set(bad); } catch (x) {}
    }
    running[id] = false;
  }

  // The keeper check card: what the AI thinks, and buttons to confirm or correct it.
  function confirmHTML(m) {
    const g = m.guess || {}, o = g.ours || {}, other = g.other || {};
    const bits = [o.kit && `<b>Kit:</b> ${esc(o.kit)}`, o.number && `<b>Number:</b> ${esc(o.number)}`, o.goal && o.goal !== 'unclear' && `<b>Defending:</b> the ${esc(o.goal)} goal on screen`, o.how && `<b>How it knows:</b> ${esc(o.how)}`, other.kit && `<b>The other keeper:</b> ${esc(other.kit)}`].filter(Boolean);
    return `<section class="upcard mrconfirm"><h2>Is this your keeper?</h2>
      ${bits.length ? `<p>Before watching the whole match, the AI checked the first few minutes. It would follow:</p><ul>${bits.map(b => `<li>${b}</li>`).join('')}</ul>` : '<p>The AI couldn\'t tell which goalkeeper to follow from the first few minutes. Describe your keeper so it follows the right one.</p>'}
      ${o.seenAt ? `<p><button class="btn ghost sm" id="mrksee" data-t="${esc(o.seenAt)}">▶ See them at ${esc(o.seenAt)}</button></p>` : ''}
      ${g.sure === false && bits.length ? '<p class="small">The AI wasn\'t sure. Check before you start.</p>' : ''}
      <div id="mrkownbox" ${bits.length ? 'hidden' : ''}><label class="stack" for="mrkown"><b>Describe your keeper</b><input id="mrkown" maxlength="200" placeholder="e.g. Pink shirt, black shorts, number 1, defends the left goal first"></label></div>
      <div class="rowf">${bits.length ? '<button class="btn pri" id="mrkok">Yes, analyse the match</button><button class="btn ghost" id="mrkno">No, it\'s the other keeper</button><button class="btn ghost" id="mrkdesc">Describe them myself</button>' : '<button class="btn pri" id="mrkok">Analyse the match</button>'}</div></section>`;
  }

  /* ---------- one review ---------- */
  function review(id) {
    const m = list.find(x => x.id === id);
    if (!m) { $('#view').innerHTML = '<div class="wrap page"><h1>Match review</h1><p>Loading…</p></div>'; setTimeout(() => location.hash === '#match-' + id && view('match-' + id), 600); return; }
    // Keep unsaved edits on this review; reload it from the database only when switching review or when its status changes.
    if (!cur || cur.id !== id || cur.status !== m.status) cur = JSON.parse(JSON.stringify(m));
    const busy = cur.status === 'analysing' || cur.status === 'uploading';
    if (cur.status === 'analysing' && !running[id]) analyse(id, cur);
    const yid = cur.yt ? ytId(cur.yt) : null, vids = cur.videos || [];
    const player = yid ? `<div class="mrplay"><iframe id="mrif" src="https://www.youtube-nocookie.com/embed/${esc(yid)}?rel=0&playsinline=1" title="Match video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`
      : vids.length ? `<div class="mrplay">${vids.length > 1 ? `<div class="mrtabs">${vids.map((v, k) => `<button class="chip" data-vt="${k}" aria-pressed="${k === 0}">Video ${k + 1}</button>`).join('')}</div>` : ''}<video id="mrv" src="${esc(vids[0].url)}" controls playsinline preload="metadata"></video></div>` : '';
    const ms = cur.moments || [], cnt = f => ms.filter(f).length;
    const stops = cnt(x => ['save', 'catch', 'parry'].includes(x.type)), goals = cnt(x => x.type === 'goal');
    const crosses = ms.filter(x => x.type === 'cross'), dist = ms.filter(x => x.type === 'distribution');
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
    const stat = (n, l) => `<div class="mrstat"><b>${n}</b><span>${l}</span></div>`;
    const sug = (cur.topics || []).map(t => { const ss = A().ALL().filter(s => s.topic === t && !s.concept).slice(0, 2); return `<div class="mrsug"><a class="chip" href="#topic-${t}">${esc(TOPICS[t])} →</a>${ss.length ? `<div class="slist">${ss.map(s => A().card(s, true)).join('')}</div>` : ''}</div>`; }).join('');
    $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>${esc(cur.title || 'Match')}</h1>
      <span class="mrmeta">${esc([cur.date, cur.keeper, cur.kit].filter(Boolean).join(' · '))}</span></div></section>
      <div class="wrap up mrpage"><p class="mrback"><a href="#matches">← All match analyses</a></p>
      ${busy ? `<section class="upcard"><h2>Analysing…</h2><p id="mrlive">${cur.status === 'uploading' ? 'Saving the videos…' : 'AI is watching the match. This can take a few minutes for long videos. You can leave this page; come back to see the result.'}</p></section>` : ''}
      ${cur.status === 'confirm' ? confirmHTML(cur) : ''}
      ${cur.status === 'error' ? `<section class="upcard"><h2>That didn't work</h2><p class="bad">${esc(cur.error || 'Something went wrong.')}</p><p><button class="btn pri" id="mrretry">Try again</button></p></section>` : ''}
      <div class="mrtop">${player}
      ${cur.status === 'done' ? `<section class="upcard mrsum"><h2>Summary</h2><p>${esc(cur.summary)}</p>
        <div class="mrstats">${stat(stops, 'Saves')}${stat(goals, 'Goals conceded')}${stat(pct(crosses.filter(x => x.result !== 'poor').length, crosses.length), 'Crosses dealt with')}${stat(pct(dist.filter(x => x.result !== 'poor').length, dist.length), 'Distribution OK')}</div>
        ${(cur.strengths || []).length ? `<h3>Strengths</h3><ul>${cur.strengths.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${(cur.workOn || []).length ? `<h3>Work on</h3><ul>${cur.workOn.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>` : ''}</div>
      ${cur.status === 'done' ? `<section class="upcard"><h2>Moments <span class="small">${ms.length}</span></h2>
        ${cur.checked ? `<p class="small">Each moment was re-watched closely to confirm it's your keeper and the exact time${cur.checked.dropped ? `; ${cur.checked.dropped} belonging to the other keeper ${cur.checked.dropped === 1 ? 'was' : 'were'} removed` : ''}${cur.checked.batches < cur.checked.of ? ` (${cur.checked.of - cur.checked.batches} group${cur.checked.of - cur.checked.batches === 1 ? '' : 's'} couldn't be checked)` : ''}. Moments marked <em class="mrchk">Check</em> need a look.</p>` : ''}${cur.keeperSeen ? `<p class="small">AI followed: ${esc(cur.keeperSeen)}</p>` : ''}
        <div class="filters mrf">${FILTERS.map(([k, l]) => `<button class="chip" data-mf="${k}" aria-pressed="${filt === k}">${l} <span class="small">${cnt(x => inFilter(x, k))}</span></button>`).join('')}</div>
        <ul class="mrmoments">${ms.map((x, k) => inFilter(x, filt) ? `<li class="r-${x.result}"><button class="mrtime" data-go="${k}" aria-label="Play from ${esc(x.t)}">▶ ${esc(x.t)}${vids.length > 1 ? ' · V' + x.v : ''}</button>
          <span class="mrbody"><span class="mrhead"><b>${esc(TYPES[x.type])}</b>${x.chk ? '<em class="mrchk" title="The AI wasn\'t sure this is your keeper">Check</em>' : ''}<select data-res="${k}" aria-label="Rating">${Object.entries(RES).map(([v, l]) => `<option value="${v}" ${x.result === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span>
          <textarea data-note="${k}" rows="2" aria-label="Note">${esc(x.note)}</textarea></span><button class="ib" data-del="${k}" aria-label="Delete moment">×</button></li>` : '').join('')}</ul>
        <details class="mradd"><summary>+ Add a moment the AI missed</summary><div class="rowf">
          <input id="mat" placeholder="Time, e.g. 23:15" style="max-width:130px">${vids.length > 1 ? `<select id="mav">${vids.map((v, k) => `<option value="${k + 1}">Video ${k + 1}</option>`).join('')}</select>` : ''}
          <select id="matype">${Object.entries(TYPES).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><select id="mares">${Object.entries(RES).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          <input id="manote" placeholder="Note" style="flex:2"><button class="btn" id="maadd">Add</button></div>${vids.length ? '<p class="small">Tip: pause the video where it happens and leave the time empty to use that moment.</p>' : ''}</details></section>
      ${sug ? `<section class="upcard"><h2>What to train next</h2><p class="small">Topics and sessions that fit this performance.</p>${sug}</section>` : ''}` : ''}
      <p class="rowf"><button class="btn ghost" id="mrre" ${busy ? 'disabled' : ''}>Analyse again</button><button class="btn ghost danger" id="mrdel">Delete review</button><span class="status" id="mrsave" role="status"></span></p></div>`;
    bindReview(id, yid, vids);
  }

  function bindReview(id, yid, vids) {
    const save = () => { clearTimeout(saveT); $('#mrsave').textContent = 'Saving…'; saveT = setTimeout(async () => { try { await col().doc(id).set(cur); $('#mrsave').textContent = 'Saved'; } catch (e) { $('#mrsave').textContent = 'Could not save: ' + S().errText(e); } }, 600); };
    const pick = k => { const v = $('#mrv'); if (!v || !vids[k]) return; if (v.dataset.k !== String(k)) { v.src = vids[k].url; v.dataset.k = String(k); } document.querySelectorAll('[data-vt]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.vt === k))); };
    document.querySelectorAll('[data-vt]').forEach(b => b.onclick = () => pick(+b.dataset.vt));
    const go = x => {
      const t = Math.max(0, secs(x.t) - 3);
      if (yid) { $('#mrif').src = `https://www.youtube-nocookie.com/embed/${yid}?rel=0&playsinline=1&autoplay=1&start=${t}`; }
      else { pick(x.v - 1); const v = $('#mrv'); const seek = () => { v.currentTime = t; v.play().catch(() => {}); }; v.readyState ? seek() : v.addEventListener('loadedmetadata', seek, {once: true}); }
      ($('.mrplay') || document.body).scrollIntoView({block: 'start', behavior: 'smooth'});
    };
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(cur.moments[+b.dataset.go]));
    document.querySelectorAll('[data-res]').forEach(s => s.onchange = () => { cur.moments[+s.dataset.res].result = s.value; s.closest('li').className = 'r-' + s.value; delete cur.moments[+s.dataset.res].chk; const tag = s.closest('li').querySelector('.mrchk'); if (tag) tag.remove(); save(); });
    document.querySelectorAll('[data-note]').forEach(t => t.oninput = () => { cur.moments[+t.dataset.note].note = t.value.slice(0, 400); save(); });
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { cur.moments.splice(+b.dataset.del, 1); save(); review(id); });
    document.querySelectorAll('[data-mf]').forEach(b => b.onclick = () => { filt = b.dataset.mf; review(id); });
    const add = $('#maadd');
    if (add) add.onclick = () => {
      let t = $('#mat').value.trim(); const v = $('#mrv');
      if (!t && v) t = mmss(v.currentTime);
      if (!/^\d{1,2}(:\d{2}){1,2}$/.test(t)) { $('#mat').focus(); return; }
      cur.moments.push({v: +(($('#mav') || {}).value || (v ? +(v.dataset.k || 0) + 1 : 1)), t, type: $('#matype').value, result: $('#mares').value, note: $('#manote').value.trim().slice(0, 400)});
      cur.moments.sort((a, b) => a.v - b.v || secs(a.t) - secs(b.t)); save(); review(id);
    };
    // Keeper check: confirm, pick the other keeper, or describe them.
    const kOK = $('#mrkok'), kNo = $('#mrkno'), kDesc = $('#mrkdesc'), kSee = $('#mrksee');
    const startWith = desc => { cur.keeperOk = desc.slice(0, 300); cur.status = 'analysing'; delete cur.guess; patch(id, cur); const c = cur; col().doc(id).set(c).then(() => { review(id); analyse(id, c); }); };
    if (kOK) kOK.onclick = () => { const own = ($('#mrkown') || {}).value; startWith((own && own.trim()) || describe(cur.guess) || [cur.kit, cur.side && 'defending the ' + cur.side + ' goal in the first half'].filter(Boolean).join(', ') || 'the goalkeeper described above'); };
    if (kNo) kNo.onclick = () => { const g = cur.guess || {}, o = (g.other && g.other.kit) || ''; startWith(`NOT the keeper in ${(g.ours && g.ours.kit) || 'the kit the AI first picked'}. It is the other team's goalkeeper${o ? ', in ' + o : ''}${g.ours && g.ours.goal && g.ours.goal !== 'unclear' ? ', defending the opposite goal to the ' + g.ours.goal + ' one at the start' : ''}.`); };
    if (kDesc) kDesc.onclick = () => { const box = $('#mrkownbox'); box.hidden = false; $('#mrkown').focus(); };
    if (kSee) kSee.onclick = () => go({v: 1, t: kSee.dataset.t});
    const again = () => { if (cur.status === 'done') delete cur.partial; cur.status = 'analysing'; patch(id, cur); const c = cur; col().doc(id).set(c).then(() => { review(id); analyse(id, c); }); };
    const re = $('#mrre'); if (re) re.onclick = () => { if (re.dataset.sure !== '1') { re.dataset.sure = '1'; re.textContent = 'Replace the current moments? Click again'; return; } again(); };
    const rt = $('#mrretry'); if (rt) rt.onclick = again;
    const del = $('#mrdel');
    del.onclick = async () => {
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Delete review and its videos? Click again'; return; }
      try { const assets = await window.claude.use('assets'); for (const v of vids) await assets.remove(v.url); await col().doc(id).delete(); location.hash = 'matches'; }
      catch (e) { $('#mrsave').textContent = 'Could not delete: ' + S().errText(e); }
    };
  }

  G.views = G.views || {};
  G.views.matches = view;
  if (/^#match(es|-)/.test(location.hash)) setTimeout(() => A() && A().route(), 0);
})();
