/* Header sign-in for the standalone site: Google or email and password. */
(() => {
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const nav = document.querySelector('nav.views');
  const slot = document.createElement('div');
  slot.className = 'acct';
  nav.appendChild(slot);

  function paint() {
    const A = window.GKAuth, u = A && A.user;
    if (!A) { slot.innerHTML = ''; return; }
    if (!u) { slot.innerHTML = '<button class="btn acctbtn" id="acctin">Sign in</button>'; slot.querySelector('#acctin').onclick = () => open('in'); return; }
    const name = u.displayName || (u.email || '').split('@')[0] || 'Coach';
    slot.innerHTML = `<details class="acctmenu"><summary aria-label="Account"><span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span><span class="acctname">${esc(name)}</span></summary><div class="acctpop"><b>${esc(name)}</b><span>${esc(u.email || '')}</span>${A.isOwner ? '<em>Program owner</em>' : ''}${!A.emailVerified && u.email ? '<div class="acctver"><span>Your email isn\'t confirmed yet.</span><button class="btn sm" id="acctver">Send confirmation email</button><button class="btn ghost sm" id="acctchk">I\'ve confirmed it</button><small id="acctvst"></small></div>' : ''}${window.GKRole && GKRole.get() === 'keeper' ? '<a href="#portal">My portal</a><a href="#matches">Match analysis</a><a href="#quizzes">Quizzes</a><a href="#favorites">My favorites</a>' : '<a href="#library">My library</a><a href="#favorites">My favorites</a><a href="#matches">Match reviews</a><a href="#quizzes">Quizzes</a><a href="#design">My drafts</a><a href="#tactics">My tactics boards</a>'}<a href="#account">Settings</a><button class="btn ghost" id="acctout">Sign out</button></div></details>`;
    slot.querySelector('#acctout').onclick = () => A.signOut();
    // Keep the menu fully on screen wherever the account button ends up (e.g. wrapped to a new line on tablets).
    const det = slot.querySelector('.acctmenu'), pop = slot.querySelector('.acctpop');
    const fit = () => {
      pop.style.right = ''; pop.style.left = '';
      if (!det.open || getComputedStyle(pop).position === 'fixed') return;
      const r = pop.getBoundingClientRect(), pad = 8;
      if (r.left < pad) pop.style.right = (parseFloat(getComputedStyle(pop).right) || 0) - (pad - r.left) + 'px';
      else if (r.right > innerWidth - pad) pop.style.right = (parseFloat(getComputedStyle(pop).right) || 0) + (r.right - innerWidth + pad) + 'px';
    };
    det.addEventListener('toggle', fit); addEventListener('resize', fit);
    pop.querySelectorAll('a').forEach(l => l.addEventListener('click', () => { det.open = false; }));
    const sv = slot.querySelector('#acctver'), ck = slot.querySelector('#acctchk'), vs = slot.querySelector('#acctvst');
    if (sv) sv.onclick = async () => { try { await A.sendVerify(); vs.textContent = 'Sent. Open the link in the email, then click "I\'ve confirmed it".'; } catch (e) { vs.textContent = msgOf(e); } };
    if (ck) ck.onclick = async () => { try { if (await A.refresh()) location.reload(); else vs.textContent = 'Not confirmed yet. Open the link in the email first.'; } catch (e) { vs.textContent = msgOf(e); } };
  }

  const msgOf = e => {
    const c = (e && e.code) || '';
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'That email and password don\'t match.';
    if (c.includes('email-already-in-use')) return 'There\'s already an account with that email. Sign in instead.';
    if (c.includes('weak-password')) return 'Use a password of at least 6 characters.';
    if (c.includes('invalid-email')) return 'Check the email address.';
    if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '';
    if (c.includes('popup-blocked')) return 'Your browser blocked the Google sign-in window. Click the blocked pop-up icon at the right end of the address bar, choose "Always allow pop-ups" for this site, then try again. Or use email and password below.';
    if (c.includes('account-exists')) return 'That email already has an account with a password. Sign in with email and password instead.';
    if (c.includes('unauthorized-domain')) return 'This web address isn\'t allowed to sign in yet. The site owner needs to add it in Firebase under Authentication \u2192 Settings \u2192 Authorized domains.';
    if (c.includes('api-key-not-valid')) return 'The site\'s Firebase settings (config.js) aren\'t filled in correctly.';
    if (c.includes('too-many-requests')) return 'Too many tries. Wait a minute and try again.';
    return (e && e.message) || 'Something went wrong. Try again.';
  };

  function open(mode) {
    close();
    const box = document.createElement('div');
    box.className = 'authm'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Sign in');
    const up = mode === 'up';
    box.innerHTML = `<div class="authp up">
      <button class="authx" aria-label="Close">\u00d7</button>
      <h2>${up ? 'Create your account' : 'Sign in'}</h2>
      ${up ? '<fieldset class="rolepick"><legend>I\'m a</legend><label><input type="radio" name="arole" value="coach" checked><span><b>Coach</b><small>Design and publish sessions</small></span></label><label><input type="radio" name="arole" value="keeper"><span><b>Goalkeeper</b><small>Match analysis, quizzes, sessions</small></span></label></fieldset>' : '<p class="small">Welcome back.</p>'}
      <button class="btn gbtn" id="ag"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>Continue with Google</button>
      <div class="author"><span>or</span></div>
      <form id="af" class="ugrid authgrid">
       ${up ? '<label class="wide">Your name<input id="an" autocomplete="name" maxlength="80" required></label>' : ''}
       <label class="wide">Email<input id="ae" type="email" autocomplete="email" required></label>
       <label class="wide">Password<input id="ap" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="6" required></label>
       <button class="btn pri wide" type="submit">${up ? 'Create account' : 'Sign in'}</button>
      </form>
      <p class="status" id="ast" role="status"></p>
      <p class="small authsw">${up ? 'Already have an account? <a href="#" id="asw">Sign in</a>' : 'New here? <a href="#" id="asw">Create an account</a> \u00b7 <a href="#" id="arst">Forgot password?</a>'}</p>
    </div>`;
    document.body.appendChild(box);
    const st = (t, bad) => { const s = box.querySelector('#ast'); s.textContent = t; s.classList.toggle('bad', !!bad); };
    box.querySelector('.authx').onclick = close;
    box.onclick = e => { if (e.target === box) close(); };
    if (window.GKRole) { GKRole.pending(up ? 'coach' : null); box.querySelectorAll('[name=arole]').forEach(r => r.onchange = () => GKRole.pending(r.value)); }
    box.querySelector('#asw').onclick = e => { e.preventDefault(); open(up ? 'in' : 'up'); };
    const rs = box.querySelector('#arst');
    if (rs) rs.onclick = async e => { e.preventDefault(); const em = box.querySelector('#ae').value.trim(); if (!em) return st('Type your email above first.', true); try { await GKAuth.reset(em); st('Check your email for a reset link.'); } catch (er) { st(msgOf(er), true); } };
    box.querySelector('#ag').onclick = async () => { st('Taking you to Google\u2026'); try { await GKAuth.google(); } catch (er) { st(msgOf(er), true); } };
    box.querySelector('#af').onsubmit = async e => {
      e.preventDefault();
      const em = box.querySelector('#ae').value.trim(), pw = box.querySelector('#ap').value;
      st(up ? 'Creating your account\u2026' : 'Signing in\u2026');
      try { if (up) await GKAuth.signUp(box.querySelector('#an').value.trim(), em, pw); else await GKAuth.email(em, pw); st('Signed in.'); }
      catch (er) { st(msgOf(er), true); }
    };
    setTimeout(() => (box.querySelector('#an') || box.querySelector('#ae')).focus(), 50);
    document.addEventListener('keydown', esc1);
  }
  function esc1(e) { if (e.key === 'Escape') close(); }
  function close() { const b = document.querySelector('.authm'); if (b) b.remove(); document.removeEventListener('keydown', esc1); }

  window.GKSignIn = () => open('in');
  document.addEventListener('gk-auth-error', e => { const m = msgOf(e.detail); if (!m) return; open('in'); const s = document.querySelector('#ast'); if (s) { s.textContent = 'Google sign-in didn\u2019t finish: ' + m; s.classList.add('bad'); } });
  document.addEventListener('gk-auth', paint);
  document.addEventListener('gk-role', () => { if (!document.querySelector('.acctmenu[open]')) paint(); });
  document.addEventListener('click', e => { const m = document.querySelector('.acctmenu[open]'); if (m && !m.contains(e.target)) m.open = false; });
  paint();
})();
