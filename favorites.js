/* GK Technique: favorite sessions (#favorites), grouped by topic.
   Signed in: saved to the coach's account (data/users/<uid>/lists/favs/<sessionId>).
   Signed out: saved on this device, and moved into the account at the next sign-in. */
(function () {
  const G = window.GK, $ = s => document.querySelector(s);
  const A = () => window.GKapp, S = () => window.GKStore;
  const LS = 'gkFavs';
  const local = () => { try { return new Set(JSON.parse(localStorage.getItem(LS) || '[]')); } catch (e) { return new Set(); } };
  const saveLocal = set => { try { localStorage.setItem(LS, JSON.stringify([...set])); } catch (e) {} };
  let favs = local(), uid = null, sub = null;
  const col = () => S().db.collection('data/users/' + uid + '/lists/favs');

  function changed() {
    // Update the button on an open session, star badges on cards, and the favorites page.
    const b = $('#favbtn'), h = location.hash.slice(1);
    if (b) { const on = favs.has(h); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '★ Favorited' : '☆ Favorite'; }
    document.querySelectorAll('a.card[href^="#"]').forEach(a => a.classList.toggle('fav', favs.has(a.getAttribute('href').slice(1))));
    if (h === 'favorites') view();
  }

  // Follow sign-in: switch to the account's list and carry over anything saved on this device.
  setInterval(() => {
    const st = S();
    if (!st || !st.ready) return;
    const me = st.db && st.me ? st.me : null;
    if (me === uid) return;
    uid = me;
    if (sub) { try { sub(); } catch (e) {} sub = null; }
    if (!uid) { favs = local(); changed(); return; }
    const carry = [...local()];
    sub = col().onSnapshot(snap => { favs = new Set(snap.docs.map(d => d.id)); changed(); }, () => {});
    if (carry.length) Promise.all(carry.map(id => col().doc(id).set({at: Date.now()}))).then(() => saveLocal(new Set())).catch(() => {});
  }, 400);

  async function toggle(id) {
    const on = !favs.has(id);
    on ? favs.add(id) : favs.delete(id);
    changed();
    if (uid) {
      try { on ? await col().doc(id).set({at: Date.now()}) : await col().doc(id).delete(); }
      catch (e) { on ? favs.delete(id) : favs.add(id); changed(); }
    } else saveLocal(favs);
  }

  function view() {
    const app = A(), all = app.ALL().concat((G.mine || []).filter(s => favs.has(s.id)));
    const list = all.filter(s => favs.has(s.id));
    const lvOrder = Object.keys(G.levels || {});
    let html = '';
    for (const t of G.topics) {
      const ss = list.filter(s => s.topic === t.id).sort((a, b) => (lvOrder.indexOf(a.level) - lvOrder.indexOf(b.level)) || a.title.localeCompare(b.title));
      if (!ss.length) continue;
      html += `<div class="favgrp" style="--tc:${t.color}"><i></i><h2>${app.esc(t.name)}</h2><span class="small">${ss.length} session${ss.length === 1 ? '' : 's'}</span></div><div class="slist">${ss.map(s => app.card(s, true)).join('')}</div>`;
    }
    $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>My favorites</h1>
      <p>Sessions you've starred, sorted by topic. Tap <b>☆ Favorite</b> at the top of any session to add it here.${uid ? '' : ' You\'re signed out, so favorites are saved on this device and move to your account when you sign in.'}</p></div></section>
      <div class="wrap">${html || `<p class="favnone">No favorites yet. Open a session from <a href="#group">Group sessions</a> or <a href="#one">1-on-1</a> and tap ☆ Favorite.</p>`}</div>`;
  }

  window.GKFavs = {has: id => favs.has(id), toggle, get list() { return [...favs]; }};
  G.views = G.views || {};
  G.views.favorites = view;
  if (location.hash === '#favorites') setTimeout(() => A() && A().route(), 0);
})();
