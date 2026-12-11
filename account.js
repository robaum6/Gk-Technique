/* GK Technique: Settings / My account page (#account). */
(function () {
  const G = window.GK, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  /* ---------- Theme: System / Light / Dark, remembered on this device ---------- */
  const getTheme = () => { try { const t = localStorage.getItem('gkTheme'); return t === 'light' || t === 'dark' ? t : 'system'; } catch (e) { return 'system'; } };
  function setTheme(t) {
    try { if (t === 'system') localStorage.removeItem('gkTheme'); else localStorage.setItem('gkTheme', t); } catch (e) {}
    if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  }
  window.GKTheme = {get: getTheme, set: setTheme};

  const said = (id, text, bad) => { const el = $('#' + id); if (el) { el.textContent = text; el.classList.toggle('bad', !!bad); } };
  const errOf = e => {
    const c = (e && e.code) || '';
    if (c.includes('requires-recent-login')) return 'For safety, sign out, sign back in, then try again straight away.';
    if (c.includes('network')) return 'No connection. Check your internet and try again.';
    return (e && e.message) || 'Something went wrong. Try again.';
  };

  async function view() {
    const v = $('#view'), A = window.GKAuth;
    if (!A) { v.innerHTML = '<div class="wrap page"><h1>Settings</h1><p>Loading…</p></div>'; return; }
    await A.ready;
    if (location.hash !== '#account') return;
    const u = A.user, theme = getTheme();
    const themeBox = `<section><h2>Appearance</h2><p class="small">Saved on this device.</p>
      <fieldset class="themeopts" id="themeopts"><legend class="sr">Theme</legend>
      ${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<label><input type="radio" name="theme" value="${k}" ${theme === k ? 'checked' : ''}>${t}</label>`).join('')}</fieldset></section>`;
    if (!u) {
      v.innerHTML = `<div class="wrap page up acct-page"><h1>Settings</h1>${themeBox}
        <section><h2>Account</h2><p>Sign in to change your name, password and data.</p><p><button class="btn pri" id="acsign">Sign in or create an account</button></p></section></div>`;
      $('#acsign').onclick = () => window.GKSignIn && window.GKSignIn();
      bindTheme(); return;
    }
    const prov = A.provider, google = prov === 'google.com', keeper = !!(window.GKRole && GKRole.get() === 'keeper');
    shownRole = keeper ? 'keeper' : 'coach';
    v.innerHTML = `<div class="wrap page up acct-page"><h1>Settings</h1>
      <section><h2>Profile</h2>
        <label class="stack" for="acname"><b>Your name</b> <span class="small">${keeper ? 'Shown on your portal and match analyses.' : 'Shown as "by …" on the sessions you publish.'}</span></label>
        <div class="rowf"><input id="acname" maxlength="80" value="${esc(u.displayName || '')}" autocomplete="name"><button class="btn" id="acnamego">Save name</button></div>
        <p class="status" id="acnamest" role="status"></p>
        <dl class="kv"><dt>Email</dt><dd>${esc(u.email || '')}${u.email ? (A.emailVerified ? ' · confirmed' : ' · <b>not confirmed</b>') : ''}</dd>
        <dt>Signed in with</dt><dd>${google ? 'Google' : 'Email and password'}</dd>
        <dt>Account type</dt><dd>${A.isOwner ? 'Program owner · ' : ''}<select id="acrole" aria-label="Account type"><option value="coach">Coach</option><option value="keeper"${window.GKRole && GKRole.get() === 'keeper' ? ' selected' : ''}>Goalkeeper</option></select> <span class="small" id="acrolest" role="status"></span></dd>
        ${keeper ? '' : '<dt>Verified coach</dt><dd id="acver">Checking…</dd>'}</dl>
        ${u.email && !A.emailVerified ? '<div class="rowf"><button class="btn" id="acconf">Send confirmation email</button><button class="btn ghost" id="acconf2">I\'ve confirmed it</button></div><p class="status" id="acconfst" role="status"></p>' : ''}
      </section>
      ${keeper ? playerBox() : '<section id="acprof"><h2>Public coach profile</h2><p>Loading…</p></section>'}
      ${themeBox}
      <section><h2>Password</h2>
        ${google ? '<p>You sign in with Google, so there\'s no separate password here. Manage it in your Google account.</p>'
          : `<p>We'll email a link to <b>${esc(u.email)}</b> to set a new password.</p><p><button class="btn" id="acpw">Email me a password reset link</button></p><p class="status" id="acpwst" role="status"></p>`}
      </section>
      <section><h2>Your data</h2>
        <p>Download a copy of everything you've saved: ${keeper ? 'match analyses, quiz scores, favorites and your player profile' : 'published and private sessions, drafts and tactics boards'}.</p>
        <p class="rowf"><button class="btn" id="acexp">Download my data</button>${keeper ? '<a class="btn ghost" href="#portal">My portal</a><a class="btn ghost" href="#matches">Match analysis</a>' : '<a class="btn ghost" href="#library">My library</a><a class="btn ghost" href="#tactics">My tactics boards</a>'}</p>
        <p class="status" id="acexpst" role="status"></p>
      </section>
      <section><h2>Sign out</h2><p><button class="btn" id="acout">Sign out on this device</button></p></section>
      <section class="danger"><h2>Delete account</h2>
        <p>${keeper ? 'Permanently deletes your account, match analyses and uploaded videos, quiz scores, favorites and player profile.' : 'Permanently deletes your account, every session you\'ve published or saved privately, your drafts, tactics boards and uploaded files.'} This can't be undone.</p>
        <label for="acdel">Type <b>DELETE</b> to confirm</label>
        <div class="rowf"><input id="acdel" autocomplete="off" autocapitalize="characters"><button class="btn danger" id="acdelgo" disabled>Delete my account</button></div>
        <p class="status" id="acdelst" role="status"></p>
      </section></div>`;
    bindTheme();
    if (keeper) bindPlayer(); else profileBox(u);
    if (roleMsg) { said('acrolest', roleMsg); roleMsg = ''; }
    if (!keeper) A.verified().then(ok => { const el = $('#acver'); if (el) el.innerHTML = ok ? '✓ Verified' : 'Not yet. <a href="#design">Request it on Design a session</a>'; });
    const rs = $('#acrole'); if (rs) rs.onchange = async () => { roleMsg = rs.value === 'keeper' ? 'Saved. Your menu now shows My portal.' : 'Saved.'; try { await GKRole.set(rs.value); } catch (e) { roleMsg = ''; said('acrolest', errOf(e), true); } };
    $('#acnamego').onclick = async () => { const b = $('#acnamego'); b.disabled = true; try { await A.rename($('#acname').value); said('acnamest', 'Saved.'); } catch (e) { said('acnamest', errOf(e), true); } b.disabled = false; };
    const c1 = $('#acconf'), c2 = $('#acconf2');
    if (c1) c1.onclick = async () => { try { await A.sendVerify(); said('acconfst', 'Sent. Open the link in the email, then click "I\'ve confirmed it".'); } catch (e) { said('acconfst', errOf(e), true); } };
    if (c2) c2.onclick = async () => { try { if (await A.refresh()) location.reload(); else said('acconfst', 'Not confirmed yet. Open the link in the email first.', true); } catch (e) { said('acconfst', errOf(e), true); } };
    const pw = $('#acpw');
    if (pw) pw.onclick = async () => { pw.disabled = true; try { await A.reset(u.email); said('acpwst', 'Sent. Check your inbox (and spam) for the reset link.'); } catch (e) { pw.disabled = false; said('acpwst', errOf(e), true); } };
    $('#acexp').onclick = async () => {
      said('acexpst', 'Collecting your data…');
      try {
        const data = await A.exportData(), blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'GK Technique data ' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        said('acexpst', keeper ? `Downloaded: ${data.matchReviews.length} match analyses, ${data.quizScores.length} quiz scores, ${data.favorites.length} favorites.` : `Downloaded: ${data.publicSessions.length} public and ${data.privateSessions.length} private sessions, ${data.drafts.length} drafts, ${data.tacticsBoards.length} boards.`);
      } catch (e) { said('acexpst', errOf(e), true); }
    };
    $('#acout').onclick = () => A.signOut();
    const del = $('#acdel'), dgo = $('#acdelgo');
    del.oninput = () => { dgo.disabled = del.value.trim().toUpperCase() !== 'DELETE'; };
    dgo.onclick = async () => {
      if (del.value.trim().toUpperCase() !== 'DELETE') return;
      dgo.disabled = true; said('acdelst', 'Deleting everything…');
      try { await A.deleteAccount(); } catch (e) { dgo.disabled = false; said('acdelst', errOf(e), true); }
    };
  }
  /* ---------- Player profile (goalkeepers; private to them) ---------- */
  let shownRole = '', roleMsg = '';
  const AGES = ['', 'U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'U17', 'U18', 'U19', 'College', 'Adult'];
  function playerBox() {
    const p = (window.GKRole && GKRole.profile) || {};
    const sel = (id, opts, val) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === (val || '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    return `<section id="acplayer"><h2>Player profile</h2><p class="small">Private to you. Shown at the top of your portal.</p>
      <div class="mrgrid">
        <label class="stack" for="ppclub"><b>Club or team</b><input id="ppclub" maxlength="80" value="${esc(p.club || '')}" placeholder="e.g. Raleigh FC U14"></label>
        <label class="stack" for="ppage"><b>Age group</b>${sel('ppage', AGES.map(a => [a, a || 'Choose…']), p.age)}</label>
        <label class="stack" for="ppyrs"><b>Years in goal</b><input id="ppyrs" maxlength="20" inputmode="numeric" value="${esc(p.yrs || '')}" placeholder="e.g. 3"></label>
        <label class="stack" for="ppfoot"><b>Stronger foot</b>${sel('ppfoot', [['', 'Choose…'], ['Right', 'Right'], ['Left', 'Left'], ['Both', 'Both']], p.foot)}</label>
      </div>
      <label class="stack" for="ppgoals"><b>My goals this season</b> <span class="small">Up to 500 characters.</span></label>
      <textarea id="ppgoals" maxlength="500" rows="3" placeholder="e.g. Come for more crosses, improve my distribution with my left foot">${esc(p.goals || '')}</textarea>
      <div class="row"><button class="btn pri" id="ppsave">Save profile</button><span class="status" id="ppst" role="status"></span></div></section>`;
  }
  function bindPlayer() {
    const box = $('#acplayer'); box.addEventListener('input', () => { box.dataset.dirty = '1'; });
    $('#ppsave').onclick = async () => {
      const b = $('#ppsave'); b.disabled = true;
      try { await GKRole.saveProfile({club: $('#ppclub').value.trim(), age: $('#ppage').value, yrs: $('#ppyrs').value.trim(), foot: $('#ppfoot').value, goals: $('#ppgoals').value.trim()}); said('ppst', 'Saved.'); }
      catch (e) { said('ppst', errOf(e), true); }
      b.disabled = false;
    };
  }
  /* ---------- Public coach profile ---------- */
  const TOPICS = [['fw', 'Footwork & Handling'], ['ss', 'Shot Stopping'], ['dv', 'Diving'], ['ov', '1v1s'], ['cb', 'Cutbacks'], ['cr', 'Crosses']];
  async function profileBox(u, note) {
    const box = $('#acprof');
    let st = window.GKStore; for (let i = 0; i < 40 && !(st && st.ready && st.db); i++) { await new Promise(r => setTimeout(r, 150)); st = window.GKStore; }
    if (!box || !box.isConnected) return;
    if (!st || !st.db) { box.innerHTML = '<h2>Public coach profile</h2><p>Could not load your profile. Refresh the page.</p>'; return; }
    let p = null; try { const d = await st.db.doc('profiles/' + u.uid).get(); p = d.exists ? d.data() : null; } catch (e) {}
    const has = !!p; p = p || {};
    const f = (id, label, val, extra = '') => `<label class="stack" for="${id}"><b>${label}</b>${extra}</label><input id="${id}" value="${esc(val || '')}" maxlength="120">`;
    box.innerHTML = `<h2>Public coach profile</h2>
      <p>You're listed on the <a href="#coaches">Coaches</a> page once you publish a public session. A profile adds your photo, club, bio and links to your coach page. ${has ? `<a href="#coach-${esc(u.uid)}">View my coach page</a>` : ''}</p>
      <div class="cpedit">
        <div class="cpphoto"><span id="cpimg">${p.photo ? `<img class="cav big" src="${esc(p.photo)}" alt="">` : `<span class="cav big">${esc((u.displayName || 'C').slice(0, 1).toUpperCase())}</span>`}</span>
          <span class="rowf"><label class="btn ghost">${p.photo ? 'Change photo' : 'Add a photo'}<input id="cpfile" type="file" accept="image/*" hidden></label>${p.photo ? '<button class="btn ghost" id="cpnophoto">Remove</button>' : ''}</span></div>
        ${f('cpclub', 'Club or organisation', p.club)}
        ${f('cprole', 'Role', p.role, '<span class="small">e.g. Head of Goalkeeping, U14 GK coach</span>')}
        ${f('cploc', 'Location', p.loc, '<span class="small">e.g. Boston, MA</span>')}
        ${f('cplic', 'Qualifications', p.lic, '<span class="small">e.g. USSF Goalkeeping C, UEFA B</span>')}
        ${f('cpyrs', 'Years coaching', p.yrs)}
        ${f('cpages', 'Ages coached', p.ages, '<span class="small">e.g. U10–U18, college</span>')}
        <label class="stack" for="cpbio"><b>About you</b><span class="small">Up to 1,000 characters.</span></label><textarea id="cpbio" rows="5" maxlength="1000">${esc(p.bio || '')}</textarea>
        ${f('cpweb', 'Website', p.web, '<span class="small">Full link starting with https://</span>')}
        ${f('cpig', 'Instagram', p.ig, '<span class="small">Link to your profile, starting with https://</span>')}
        ${f('cpyt', 'YouTube', p.yt, '<span class="small">Link starting with https://</span>')}
        <div class="rowf"><button class="btn pri" id="cpsave">${has ? 'Save profile' : 'Create my profile'}</button>${has ? '<button class="btn ghost danger" id="cpdel">Remove my profile</button>' : ''}</div>
        <p class="status" id="cpst" role="status"></p></div>`;
    if (note) said('cpst', note);
    let photo = p.photo || '';
    const fl = $('#cpfile');
    fl.onchange = async () => {
      const file = fl.files[0]; if (!file) return;
      if (!/^image\//.test(file.type)) return said('cpst', 'Choose a photo (JPG or PNG).', true);
      if (file.size > 8e6) return said('cpst', 'That photo is too big. Use one under 8 MB.', true);
      said('cpst', 'Uploading photo…');
      try {
        const small = await shrink(file), assets = await window.claude.use('assets'), r = await assets.upload(small);
        photo = r.url; $('#cpimg').innerHTML = `<img class="cav big" src="${esc(photo)}" alt="">`; said('cpst', 'Photo ready. Click Save to keep it.');
      } catch (e) { said('cpst', errOf(e), true); }
    };
    const np = $('#cpnophoto'); if (np) np.onclick = () => { photo = ''; $('#cpimg').innerHTML = `<span class="cav big">${esc((u.displayName || 'C').slice(0, 1).toUpperCase())}</span>`; said('cpst', 'Photo removed. Click Save to keep this.'); };
    const link = id => { const v = $('#' + id).value.trim(); if (!v) return ''; if (!/^https:\/\/\S+\.\S+/i.test(v)) throw new Error('Links must be full addresses starting with https://'); return v.slice(0, 200); };
    $('#cpsave').onclick = async () => {
      const b = $('#cpsave'); b.disabled = true;
      try {
        const val = id => $('#' + id).value.trim().slice(0, 120);
        const doc = {on: true, name: (u.displayName || '').slice(0, 80) || 'Coach', photo, club: val('cpclub'), role: val('cprole'), loc: val('cploc'), lic: val('cplic'), yrs: val('cpyrs').slice(0, 20), ages: val('cpages'),
          bio: $('#cpbio').value.trim().slice(0, 1000), web: link('cpweb'), ig: link('cpig'), yt: link('cpyt'), at: Date.now()};
        await st.db.doc('profiles/' + u.uid).set(doc);
        said('cpst', has ? 'Saved.' : 'Profile created.');
        if (!has) profileBox(u, 'Profile created. You\'re now on the Coaches page with your profile.');
      } catch (e) { said('cpst', errOf(e), true); }
      b.disabled = false;
    };
    const del = $('#cpdel');
    if (del) del.onclick = async () => {
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Click again to remove'; setTimeout(() => { if (del.isConnected) { del.dataset.sure = ''; del.textContent = 'Remove my profile'; } }, 4000); return; }
      try { await st.db.doc('profiles/' + u.uid).delete(); profileBox(u, 'Profile removed. Your public sessions still list you on the Coaches page.'); } catch (e) { said('cpst', errOf(e), true); }
    };
  }
  // Resize a profile photo to 600px so pages load fast.
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 600 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
      return new File([blob], 'profile.jpg', {type: 'image/jpeg'});
    } catch (e) { return file; }
  }
  function bindTheme() { document.querySelectorAll('#themeopts input').forEach(r => r.onchange = () => setTheme(r.value)); }

  G.views = G.views || {};
  G.views.account = view;
  // Redraw only when someone signs in or out, not on every profile change.
  let lastUid = null;
  document.addEventListener('gk-auth', () => { const u = window.GKAuth && window.GKAuth.user, id = u ? u.uid : ''; if (id === lastUid) return; lastUid = id; if (location.hash === '#account') view(); });
  document.addEventListener('gk-profile', () => {
    const box = $('#acplayer'); if (!box || box.dataset.dirty) return;
    const p = GKRole.profile || {};
    [['ppclub', 'club'], ['ppage', 'age'], ['ppyrs', 'yrs'], ['ppfoot', 'foot'], ['ppgoals', 'goals']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.value = p[k] || ''; });
  });
  // Redraw when the account type loads or changes, so goalkeepers see the player version.
  document.addEventListener('gk-role', () => { if (location.hash === '#account' && window.GKRole && document.querySelector('#acrole') && GKRole.get() !== shownRole) view(); });
  if (location.hash === '#account' && window.GKapp) setTimeout(() => window.GKapp.route && window.GKapp.route(), 0);
})();
