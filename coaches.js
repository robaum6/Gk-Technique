/* GK Technique: Coaches index (#coaches) and coach pages (#coach-<uid>).
   Every coach with a public session is listed. Coaches who create a public profile (Settings)
   also show their photo, club, bio and links. Profiles live in the "profiles" collection. */
(function () {
  const G = window.GK, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const S = () => window.GKStore, A = () => window.GKapp;
  G.profiles = G.profiles || {};
  let q = '', verOnly = false, sub = null, usub = null, accounts = {};

  // Start listening to profiles once the database is ready.
  function listen() {
    const st = S();
    if (sub || !st || !st.ready || !st.db) return;
    sub = st.db.collection('profiles').onSnapshot(snap => {
      const m = {};
      snap.docs.forEach(d => { const v = d.data(); if (v && v.on) m[d.id] = v; });
      G.profiles = m;
      const h = location.hash.slice(1);
      const ae = document.activeElement; if ((h === 'coaches' || h.startsWith('coach-')) && !(ae && ae.closest && ae.closest('.coachidx input'))) view(h);
    }, () => {});
    // Every account confirmed as a coach. Goalkeepers never appear; an older account appears once it's confirmed as a coach on its next visit.
    usub = st.db.collection('users').onSnapshot(snap => {
      const m = {};
      snap.docs.forEach(d => { const v = d.data(); if (v && v.role === 'coach' && typeof v.name === 'string' && v.name.trim()) m[d.id] = v.name.trim(); });
      accounts = m;
      const h = location.hash.slice(1);
      const ae = document.activeElement; if ((h === 'coaches' || h.startsWith('coach-')) && !(ae && ae.closest && ae.closest('.coachidx input'))) view(h);
    }, () => {});
  }
  const poll = setInterval(() => { listen(); if (sub) clearInterval(poll); }, 400);

  /* ---------- who is a coach ---------- */
  function coaches() {
    const by = {};
    for (const s of G.community || []) {
      if (!s.up || s.up.priv) continue;
      const c = by[s.up.uid] = by[s.up.uid] || {uid: s.up.uid, sessions: [], author: ''};
      c.sessions.push(s);
      if (s.author && !c.author) c.author = s.author;
    }
    for (const uid of Object.keys(G.profiles)) by[uid] = by[uid] || {uid, sessions: [], author: ''};
    for (const uid of Object.keys(accounts)) by[uid] = by[uid] || {uid, sessions: [], author: ''};
    return Object.values(by).map(c => {
      const p = G.profiles[c.uid] || null;
      const topics = [...new Set(c.sessions.map(s => s.topic))];
      return Object.assign(c, {p, name: (p && p.name) || accounts[c.uid] || c.author || 'Coach', topics, ver: G.verified && G.verified.has(c.uid)});
    }).sort((a, b) => (b.ver - a.ver) || (!!b.p - !!a.p) || (b.sessions.length - a.sessions.length) || a.name.localeCompare(b.name));
  }
  const tname = k => { try { return A().topic(k).name; } catch (e) { return k; } };
  const avatar = (c, big) => c.p && c.p.photo
    ? `<img class="cav${big ? ' big' : ''}" src="${esc(c.p.photo)}" alt="" loading="lazy">`
    : `<span class="cav${big ? ' big' : ''}" aria-hidden="true">${esc(c.name.slice(0, 1).toUpperCase())}</span>`;
  const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '';

  function view(h) {
    listen();
    if (h.startsWith('coach-')) return page(h.slice(6));
    const all = coaches(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = c => [c.name, c.p && c.p.club, c.p && c.p.loc, c.p && c.p.role, c.p && c.p.lic, c.p && c.p.ages, c.p && c.p.bio, c.topics.map(tname).join(' '), c.sessions.map(s => s.title).join(' ')].join(' ').toLowerCase();
    const list = all.filter(c => (!verOnly || c.ver) && words.every(w => hay(c).includes(w)));
    $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>Coaches</h1>
      <p>Goalkeeper coaches who share sessions on GK Technique. Open a coach to see their profile and public sessions.</p>
      <div class="filters coachidx"><input class="search" id="cq" type="search" placeholder="Search coaches by name, club, location or topic" value="${esc(q)}" aria-label="Search coaches" autocomplete="off">
      <button class="chip" id="cver" aria-pressed="${verOnly}">✓ Verified coaches</button></div></div></section>
      <div class="wrap"><p class="small cnum" role="status">${list.length} coach${list.length === 1 ? '' : 'es'}${words.length || verOnly ? ' found' : ''}</p>
      ${list.length ? `<div class="cgrid">${list.map(c => `<a class="ccard" href="#coach-${esc(c.uid)}">${avatar(c)}<span class="cbody"><b>${esc(c.name)}${c.ver ? ' <em class="cver">✓ Verified</em>' : ''}</b>
        ${c.p && (c.p.role || c.p.club || c.p.loc) ? `<span class="cmeta">${esc([c.p.role, c.p.club, c.p.loc].filter(Boolean).join(' · '))}</span>` : ''}
        <span class="cmeta">${c.sessions.length ? c.sessions.length + ' public session' + (c.sessions.length === 1 ? '' : 's') : 'No public sessions yet'}${c.topics.length ? ' · ' + esc(c.topics.slice(0, 3).map(tname).join(', ')) : ''}</span></span></a>`).join('')}</div>`
        : `<p>${all.length ? 'No coaches match that search.' : 'No coaches yet. Publish a public session and you\'ll appear here.'}</p>`}
      <p class="small cfoot">Every coach with an account is listed here. Add a photo, club and bio in <a href="#account">Settings → Public coach profile</a>.</p></div>`;
    const inp = $('#cq');
    inp.oninput = () => { q = inp.value; const pos = inp.selectionStart; view('coaches'); const n = $('#cq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} };
    $('#cver').onclick = () => { verOnly = !verOnly; view('coaches'); };
  }

  function page(uid) {
    const c = coaches().find(x => x.uid === uid), v = $('#view');
    if (!c) { v.innerHTML = `<div class="wrap page"><h1>Coach not found</h1><p>This coach has no public sessions or profile. <a href="#coaches">Back to all coaches</a></p></div>`; return; }
    const p = c.p || {}, links = [['Website', safeUrl(p.web)], ['Instagram', safeUrl(p.ig)], ['YouTube', safeUrl(p.yt)]].filter(l => l[1]);
    const facts = [['Club', p.club], ['Role', p.role], ['Location', p.loc], ['Qualifications', p.lic], ['Experience', p.yrs ? p.yrs + (/^\d+$/.test(p.yrs) ? ' years' : '') : ''], ['Ages coached', p.ages]].filter(f => f[1]);
    const me = S() && S().me === uid;
    v.innerHTML = `<section class="hero compact"><div class="wrap cpage">${avatar(c, true)}<div><h1>${esc(c.name)}</h1>
      <p>${c.ver ? '<em class="cver">✓ Verified coach</em> ' : ''}${c.sessions.length ? c.sessions.length + ' public session' + (c.sessions.length === 1 ? '' : 's') : 'No public sessions yet'}</p>
      ${me ? `<p><a class="btn" href="#account">${c.p ? 'Edit my profile' : 'Create my profile'}</a></p>` : ''}</div></div></section>
      <div class="wrap">
      ${c.p ? `<div class="cprof">${p.bio ? `<p class="cbio">${esc(p.bio).replace(/\n/g, '<br>')}</p>` : ''}
        ${facts.length ? `<dl class="kv">${facts.map(f => `<dt>${f[0]}</dt><dd>${esc(f[1])}</dd>`).join('')}</dl>` : ''}
        ${links.length ? `<p class="clinks">${links.map(l => `<a class="btn ghost" href="${esc(l[1])}" target="_blank" rel="noopener nofollow">${l[0]} ↗</a>`).join('')}</p>` : ''}</div>` : ''}
      <h2>Public sessions</h2>
      ${c.sessions.length ? `<div class="slist">${c.sessions.sort((a, b) => (b.at || 0) - (a.at || 0)).map(s => A().card(s, true)).join('')}</div>` : '<p class="small">No public sessions yet.</p>'}
      <p><a href="#coaches">← All coaches</a></p></div>`;
  }

  G.views = G.views || {};
  G.views.coaches = view;
  window.GKCoaches = {coaches};
})();
