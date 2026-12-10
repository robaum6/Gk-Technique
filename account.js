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
    const prov = A.provider, google = prov === 'google.com';
    v.innerHTML = `<div class="wrap page up acct-page"><h1>Settings</h1>
      <section><h2>Profile</h2>
        <label class="stack" for="acname"><b>Your name</b> <span class="small">Shown as "by …" on the sessions you publish.</span></label>
        <div class="rowf"><input id="acname" maxlength="80" value="${esc(u.displayName || '')}" autocomplete="name"><button class="btn" id="acnamego">Save name</button></div>
        <p class="status" id="acnamest" role="status"></p>
        <dl class="kv"><dt>Email</dt><dd>${esc(u.email || '')}${u.email ? (A.emailVerified ? ' · confirmed' : ' · <b>not confirmed</b>') : ''}</dd>
        <dt>Signed in with</dt><dd>${google ? 'Google' : 'Email and password'}</dd>
        <dt>Role</dt><dd>${A.isOwner ? 'Program owner' : 'Coach'}</dd>
        <dt>Verified coach</dt><dd id="acver">Checking…</dd></dl>
        ${u.email && !A.emailVerified ? '<div class="rowf"><button class="btn" id="acconf">Send confirmation email</button><button class="btn ghost" id="acconf2">I\'ve confirmed it</button></div><p class="status" id="acconfst" role="status"></p>' : ''}
      </section>
      ${themeBox}
      <section><h2>Password</h2>
        ${google ? '<p>You sign in with Google, so there\'s no separate password here. Manage it in your Google account.</p>'
          : `<p>We'll email a link to <b>${esc(u.email)}</b> to set a new password.</p><p><button class="btn" id="acpw">Email me a password reset link</button></p><p class="status" id="acpwst" role="status"></p>`}
      </section>
      <section><h2>Your data</h2>
        <p>Download a copy of everything you've saved: published and private sessions, drafts and tactics boards.</p>
        <p class="rowf"><button class="btn" id="acexp">Download my data</button><a class="btn ghost" href="#library">My library</a><a class="btn ghost" href="#tactics">My tactics boards</a></p>
        <p class="status" id="acexpst" role="status"></p>
      </section>
      <section><h2>Sign out</h2><p><button class="btn" id="acout">Sign out on this device</button></p></section>
      <section class="danger"><h2>Delete account</h2>
        <p>Permanently deletes your account, every session you've published or saved privately, your drafts, tactics boards and uploaded files. This can't be undone.</p>
        <label for="acdel">Type <b>DELETE</b> to confirm</label>
        <div class="rowf"><input id="acdel" autocomplete="off" autocapitalize="characters"><button class="btn danger" id="acdelgo" disabled>Delete my account</button></div>
        <p class="status" id="acdelst" role="status"></p>
      </section></div>`;
    bindTheme();
    A.verified().then(ok => { const el = $('#acver'); if (el) el.innerHTML = ok ? '✓ Verified' : 'Not yet. <a href="#design">Request it on Design a session</a>'; });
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
        said('acexpst', `Downloaded: ${data.publicSessions.length} public and ${data.privateSessions.length} private sessions, ${data.drafts.length} drafts, ${data.tacticsBoards.length} boards.`);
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
  function bindTheme() { document.querySelectorAll('#themeopts input').forEach(r => r.onchange = () => setTheme(r.value)); }

  G.views = G.views || {};
  G.views.account = view;
  // Redraw only when someone signs in or out, not on every profile change.
  let lastUid = null;
  document.addEventListener('gk-auth', () => { const u = window.GKAuth && window.GKAuth.user, id = u ? u.uid : ''; if (id === lastUid) return; lastUid = id; if (location.hash === '#account') view(); });
  if (location.hash === '#account' && window.GKapp) setTimeout(() => window.GKapp.route && window.GKapp.route(), 0);
})();
