/* GK Technique: step-by-step diagram animation.
   Every diagram with lines gets Play / step controls. Lines play in order of their step letters
   (A, B, C… then 1, 2, 3…; lines without a letter play last, one at a time). Passes, shots and
   balls in the air move a ball; runs, dribbles and goalkeeper movements move the linked player
   (a line's "@S1" link from the diagram editor, or else the player nearest its start).
   The matching step in the text beside the diagram is highlighted. */
(function () {
  const U = 10, BASE = 1100;                // yards -> SVG units; ms per step at 1x
  const ORDER = 'ABCDEFGH123456789';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';

  function steps(svg) {
    const arrows = [...svg.querySelectorAll('g[data-ai]')].map(g => {
      const q = g.dataset.q.split(' ').map(Number);
      return {g, k: g.dataset.k, lab: g.dataset.lab || '', who: g.dataset.who || '', q, badge: svg.querySelector(`g[data-al="${g.dataset.ai}"]`)};
    });
    const lettered = arrows.filter(a => a.lab).sort((a, b) => ORDER.indexOf(a.lab) - ORDER.indexOf(b.lab));
    const out = [];
    for (const a of lettered) { const last = out[out.length - 1]; if (last && last.lab === a.lab) last.arrows.push(a); else out.push({lab: a.lab, arrows: [a]}); }
    for (const a of arrows.filter(a => !a.lab)) out.push({lab: '', arrows: [a]});
    return out;
  }
  const at = (q, t) => [(1 - t) ** 2 * q[0] + 2 * (1 - t) * t * q[2] + t * t * q[4], (1 - t) ** 2 * q[1] + 2 * (1 - t) * t * q[3] + t * t * q[5]];
  const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

  function attach(fig) {
    if (fig.dataset.anim) return;
    const svg = fig.querySelector('svg');
    if (!svg) return;
    const seq = steps(svg);
    if (!seq.length) return;
    fig.dataset.anim = '1';
    const players = [...svg.querySelectorAll('g[data-pl]')].map(g => ({g, lab: (g.dataset.pl || '').toUpperCase(), x0: +g.dataset.x, y0: +g.dataset.y, x: +g.dataset.x, y: +g.dataset.y}));
    const statics = [...svg.querySelectorAll('[data-ball]')];
    const prog = fig.closest('.prog, .dzblock');
    const lis = prog ? [...prog.querySelectorAll('ol.steps li, .dzstep:not(.cp1)')] : [];
    let ball = null, cur = -1, timer = null, speed = 1, playing = false;

    const bar = document.createElement('div');
    bar.className = 'animbar';
    bar.innerHTML = `<button type="button" class="ab play" aria-label="Play animation">▶ Play</button><button type="button" class="ab" data-d="-1" aria-label="Previous step">⏮</button><button type="button" class="ab" data-d="1" aria-label="Next step">⏭</button><span class="astep" aria-live="polite"></span><button type="button" class="ab spd" aria-label="Animation speed">1×</button><button type="button" class="ab rst" aria-label="Show the full diagram" hidden>Show all</button>`;
    (fig.querySelector('.dg') || svg).after(bar);
    const bPlay = bar.querySelector('.play'), bRst = bar.querySelector('.rst'), lab = bar.querySelector('.astep');

    const moverFor = (a, kGoalie) => {
      if (a.who) { const p = players.find(p => p.lab === a.who.toUpperCase()); if (p) return p; }
      const cand = players.filter(p => !kGoalie || p.lab.startsWith('GK')).concat(kGoalie ? players : []);
      let best = null, d = 2.6;
      for (const p of cand) { const e = Math.hypot(p.x - a.q[0], p.y - a.q[1]); if (e < d) { d = e; best = p; } }
      return best;
    };
    const place = p => p.g.setAttribute('transform', `translate(${((p.x - p.x0) * U).toFixed(2)} ${((p.y - p.y0) * U).toFixed(2)})`);
    const setBall = (x, y) => {
      if (!ball) { ball = document.createElementNS(NS, 'circle'); ball.setAttribute('r', '3.2'); ball.setAttribute('fill', '#fff'); ball.setAttribute('stroke', '#111'); ball.setAttribute('stroke-width', '1.1'); ball.setAttribute('class', 'aball'); svg.appendChild(ball); }
      ball.setAttribute('cx', (x * U).toFixed(2)); ball.setAttribute('cy', (y * U).toFixed(2));
    };
    const dim = (a, on) => { a.g.style.opacity = on ? '1' : '.14'; if (a.badge) a.badge.style.opacity = on ? '1' : '.3'; };
    const highlight = i => {
      const L = i >= 0 && seq[i] ? seq[i].lab : '';
      lis.forEach(li => { const t = (li.querySelector('.lbl') || {}).textContent || (li.querySelector('select') || {}).value || ''; li.classList.toggle('anow', !!L && t.trim() === L); });
      lab.textContent = i >= 0 ? `Step ${i + 1} of ${seq.length}${L ? ' · ' + L : ''}` : '';
    };
    // Plan each line of a step: what moves, from where, along which curve.
    const plan = st => st.arrows.map(a => {
      const ballLine = 'psh'.includes(a.k), p = ballLine ? (a.who ? moverFor(a) : null) : moverFor(a, a.k === 'g');
      const q = a.q.slice();
      if (ballLine && p) { q[0] = p.x; q[1] = p.y; }                 // ball leaves from where the linked player is now
      if (!ballLine && p) { q[2] += p.x - q[0]; q[3] += p.y - q[1]; q[0] = p.x; q[1] = p.y; }
      return {a, p: ballLine ? null : p, q, ball: ballLine || a.k === 'd'};
    });
    const finish = pl => pl.forEach(m => { if (m.p) { m.p.x = m.q[4]; m.p.y = m.q[5]; place(m.p); } if (m.ball) setBall(m.q[4], m.q[5]); dim(m.a, true); });

    // Put everything back to the start. "full" shows the whole diagram again; otherwise lines are dimmed ready to play.
    function clear(full) {
      cur = -1;
      players.forEach(p => { p.x = p.x0; p.y = p.y0; p.g.removeAttribute('transform'); });
      if (ball) { ball.remove(); ball = null; }
      statics.forEach(b => b.style.opacity = full ? '' : '.35');
      seq.forEach(st => st.arrows.forEach(a => full ? (a.g.style.opacity = '', a.badge && (a.badge.style.opacity = '')) : dim(a, false)));
      highlight(-1); bRst.hidden = full;
      if (fig._pv3) fig._pv3.clear(full);
    }
    function reset(full) { clearTimeout(timer); timer = null; playing = false; clear(full); bPlay.textContent = '▶ Play'; bPlay.setAttribute('aria-label', 'Play animation'); }
    // Jump straight to the state after step i-1, then animate step i.
    function goTo(i, animate) {
      clear(false);
      for (let j = 0; j < i; j++) { cur = j; finish(plan(seq[j])); }
      cur = i; highlight(i);
      const pl = plan(seq[i]);
      // In 3D view the same step plays in the 3D scene, alongside the (hidden) top-down one.
      const in3d = fig.classList.contains('pvon') && window.GKPitch && fig.querySelector(':scope > .pvimg');
      const p3 = in3d ? window.GKPitch.controller(fig).go(i, animate, BASE * 1.25 / speed).catch(() => {}) : null;
      if (p3) { finish(pl); return p3; }
      if (!animate || reduce) { finish(pl); return Promise.resolve(); }
      return new Promise(done => {
        const t0 = performance.now(), dur = BASE / speed;
        pl.forEach(m => dim(m.a, true));
        const tick = now => {
          if (cur !== i) return done();
          const t = Math.min(1, (now - t0) / dur), e = ease(t);
          for (const m of pl) {
            const [x, y] = at(m.q, e);
            if (m.p) { m.p.x = x; m.p.y = y; place(m.p); }
            if (m.ball) setBall(x, y);
          }
          if (t < 1) requestAnimationFrame(tick); else { finish(pl); done(); }
        };
        requestAnimationFrame(tick);
      });
    }
    async function play(from) {
      playing = true; bPlay.textContent = '❚❚ Pause'; bPlay.setAttribute('aria-label', 'Pause animation');
      for (let i = from; i < seq.length && playing; i++) {
        await goTo(i, true);
        if (!playing) return;
        await new Promise(r => { timer = setTimeout(r, 350 / speed); });
      }
      if (playing) { playing = false; bPlay.textContent = '↺ Replay'; bPlay.setAttribute('aria-label', 'Replay animation'); }
    }
    bPlay.onclick = () => {
      if (playing) { playing = false; clearTimeout(timer); bPlay.textContent = '▶ Play'; bPlay.setAttribute('aria-label', 'Play animation'); return; }
      play(cur >= 0 && cur < seq.length - 1 ? cur + 1 : 0);
    };
    bar.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      playing = false; clearTimeout(timer);
      const i = Math.max(0, Math.min(seq.length - 1, cur + +b.dataset.d));
      goTo(i, true); bPlay.textContent = i < seq.length - 1 ? '▶ Play' : '↺ Replay';
    });
    bar.querySelector('.spd').onclick = e => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; e.target.textContent = (speed === 0.5 ? '½' : speed) + '×'; };
    bRst.onclick = () => reset(true);
    // Tap a lettered step in the text to jump to it.
    lis.forEach(li => {
      const t = ((li.querySelector('.lbl') || {}).textContent || '').trim(), i = seq.findIndex(s => s.lab === t);
      if (t && i >= 0 && li.tagName === 'LI') { li.classList.add('ajump'); li.title = 'Show this step in the diagram'; li.onclick = () => { playing = false; clearTimeout(timer); goTo(i, true); }; }
    });
  }

  // Attach to every diagram on the page whenever the page changes.
  const scan = () => document.querySelectorAll('.sheet figure.dwrap, .dzdg').forEach(attach);
  new MutationObserver(() => requestAnimationFrame(scan)).observe(document.getElementById('view') || document.body, {childList: true, subtree: true});
  window.GKAnim = {attach, scan};
})();
