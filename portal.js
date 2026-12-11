/* GK Technique: goalkeeper (player) accounts, the player portal (#portal) and topic quizzes (#quizzes, #quiz-<topic>).
   Role:    data/users/<uid>/lists/prefs/me  {role: 'coach' | 'keeper'}  (coach when not set)
   Scores:  data/users/<uid>/lists/quiz/<topic>  {best, last, total, at}  (signed out: kept on this device) */
(function () {
  const G = window.GK, $ = s => document.querySelector(s);
  const S = () => window.GKStore, A = () => window.GKapp;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  /* ---------- quiz questions: [question, [options], index of the right one, why] ---------- */
  const Q = {
    fw: [
      ['A shot comes straight at you at stomach height. Which catch should you use?', ['W (contour) catch', 'Basket catch', 'One-handed parry', 'Punch'], 1, 'Balls at stomach or chest height are scooped into the body with a basket catch, so the body is a second barrier.'],
      ['A shot comes at head height. Which catch should you use?', ['Basket catch', 'Scoop', 'W (contour) catch', 'Block with the chest'], 2, 'At head height and above, make a W with your thumbs and fingers behind the ball and catch it in front of your eyes.'],
      ['What should your weight be on in the set position?', ['Your heels', 'The balls of your feet', 'One leg', 'Flat feet, locked knees'], 1, 'Weight on the balls of the feet, knees slightly bent, lets you push off quickly in any direction.'],
      ['When shuffling across the goal, you should…', ['Cross your feet over', 'Keep your feet from crossing and stay square to the ball', 'Turn your back to the ball', 'Jump with both feet together'], 1, 'Shuffling keeps you square and balanced so you can set and react at any moment.'],
      ['When would you use a cross-step instead of a shuffle?', ['To cover a longer distance quickly', 'When the shooter is about to strike', 'For every small movement', 'Only when diving'], 0, 'The cross-step covers ground fast, for example moving to cover the far post. For short adjustments, shuffle.'],
      ['A ball is lobbed over your head. What is your first movement?', ['Turn and sprint to the goal line', 'A drop step back, still facing the ball', 'Jump straight up', 'Stay still and hope'], 1, 'A drop step lets you move backwards quickly while still watching the ball.'],
      ['Why put a knee or leg behind your hands for a low ball?', ['It looks better', 'As a second barrier if the ball slips through your hands', 'To kick the ball away', 'It is faster'], 1, 'A long or K barrier stops a fumble from going through your legs.'],
      ['You make a catch. What do you do next?', ['Throw it out straight away', 'Bring it into your chest and secure it', 'Bounce it', 'Hold it out in front of you'], 1, 'Secure the ball into your chest first. Then look to distribute.'],
      ['Where should your eyes be as the ball arrives?', ['On the shooter', 'On the ball, all the way into your hands', 'On your defenders', 'On the goal line'], 1, 'Watch the ball right into your hands. Most handling errors come from looking away early.']
    ],
    ss: [
      ['What is the "ball line"?', ['The goal line', 'An imaginary line from the ball to the centre of the goal', 'The edge of the six-yard box', 'The line of the wall at a free kick'], 1, 'Standing on the line between the ball and the centre of the goal splits the goal evenly.'],
      ['When should you be set (still and balanced)?', ['After the ball is struck', 'As the shooter is about to strike', 'Only on penalties', 'Never, keep moving'], 1, 'If you are still moving when the ball is struck, you cannot push off in the right direction.'],
      ['You cannot hold a powerful shot. Where should you parry it?', ['Back to the middle of the goal', 'Wide, away from danger', 'Straight up in front of you', 'Toward the penalty spot'], 1, 'Parry wide and away from attackers. Never back into the danger zone.'],
      ['As the ball moves closer to goal, your starting position should…', ['Move back to the goal line', 'Come off your line to narrow the angle', 'Stay exactly the same', 'Move to the far post'], 1, 'Coming forward reduces the space the shooter can see. Don\'t come so far that you can be lobbed.'],
      ['A shot from a tight angle. Which post must you protect?', ['The far post', 'The near post', 'Neither, stay central', 'Both equally'], 1, 'Never be beaten at the near post from a tight angle. Cover it and react to anything across.'],
      ['A shot is dropping just under the crossbar and you can\'t catch it safely. Best option?', ['Punch it back into the box', 'Tip it over the bar', 'Let it go', 'Head it'], 1, 'Push it up and over the bar with your fingers and palm. A corner is better than a goal.'],
      ['After a save, the ball drops near an attacker. What do you do?', ['Stay down and appeal', 'Get up quickly and set again on the new ball line', 'Turn to your defenders', 'Run back to the centre of the goal'], 1, 'A second save starts with getting up fast and re-setting on the new ball line.'],
      ['Why stay on your feet as long as possible?', ['To save energy', 'Going down early gives the shooter the rest of the goal', 'It is a rule', 'To see your teammates'], 1, 'If you commit early, the shooter just picks the open side.'],
      ['Where are your hands in the set position?', ['Behind your back', 'Ready, in front of you around waist height', 'Above your head', 'On your knees'], 1, 'Hands ready and in front of you can reach high and low balls quickly.']
    ],
    dv: [
      ['In set-step-dive, which way is the step?', ['Backward toward the goal line', 'A short step forward and across toward the ball', 'A big step away from the ball', 'No step, just fall'], 1, 'Step forward at an angle to attack the ball and cut it off sooner.'],
      ['Which leg do you push off when diving?', ['The leg nearest the ball', 'The leg furthest from the ball', 'Both legs', 'Whichever is stronger'], 0, 'Drive off the leg nearest the ball to get across the goal.'],
      ['Which part of your body should land first?', ['Your stomach', 'Your elbows', 'Your side (hip and shoulder)', 'Your knees'], 2, 'Landing on your side is safer and keeps your hands free to hold the ball.'],
      ['For a low dive, where do your hands go?', ['Both on top of the ball', 'Bottom hand behind the ball, top hand on top', 'One hand only', 'Both under the ball'], 1, 'Bottom hand stops the ball, top hand pins it. The ground acts as a third hand.'],
      ['When is a collapse dive used?', ['For balls far away in the top corner', 'For low balls close to your body', 'For crosses', 'For back passes'], 1, 'Collapse your legs to get down quickly to a ball close to you.'],
      ['Which direction should you dive?', ['Backward toward the goal', 'Forward or across, attacking the ball', 'Straight up', 'Away from the ball'], 1, 'Diving backward gives the ball more time and space. Attack it.'],
      ['Why keep your arms extended toward the ball?', ['To look bigger', 'To avoid landing on your elbows and lose the ball', 'It makes you faster on the ground', 'It doesn\'t matter'], 1, 'Landing on your elbows jars the ball loose and can hurt.'],
      ['You dive and only parry the ball. What next?', ['Lie still', 'Get up quickly, ready for the rebound', 'Celebrate', 'Look at the referee'], 1, 'Recovering fast is part of the dive. The second save often matters most.'],
      ['Diving in training is safest on…', ['Concrete', 'Soft grass or mats', 'Gravel', 'Artificial turf only'], 1, 'Learn and repeat diving technique on soft surfaces to protect your body.']
    ],
    ov: [
      ['An attacker breaks through with the ball under control. What is your first aim?', ['Run at them as fast as possible', 'Close the angle and make yourself big', 'Stay on your line', 'Shout at defenders'], 1, 'Narrow the angle and make the goal look small. Make the attacker decide.'],
      ['When is the best time to move forward quickly?', ['While the ball is away from the attacker\'s feet', 'As they shoot', 'After they shoot', 'Never'], 0, 'Move when the ball is away from their foot, and be set as they touch it.'],
      ['The attacker takes a heavy touch. What should you do?', ['Back off', 'Attack the ball and smother it', 'Wait to see what happens', 'Dive at their feet early'], 1, 'A loose touch is your chance to win the ball before they reach it.'],
      ['What is a block (spread) save?', ['A punch', 'Making your body big with arms and legs spread to block a close shot', 'Catching with one hand', 'A dive backward'], 1, 'Up close you have no time to dive. Spread big to cover as much of the goal as possible.'],
      ['When you smother the ball, what leads?', ['Your head', 'Your feet', 'Your hands, with your body behind the ball', 'Your knees'], 2, 'Lead with your hands to the ball and protect your head and body.'],
      ['Why stay on your feet as long as possible in a 1v1?', ['To save energy', 'Going down early lets the attacker go round you or chip you', 'You are not allowed to dive', 'For a better view of the crowd'], 1, 'Going down early commits you. Stay up and make them decide first.'],
      ['The attacker has control and teammates are recovering. What can you do?', ['Rush out immediately', 'Delay: stay patient and buy time for your defenders', 'Turn around', 'Go back to your line'], 1, 'Delaying gives defenders time to get back and makes the attacker\'s choice harder.'],
      ['A through ball is played behind your defence. What decides whether you come?', ['If you can get there first', 'Always come', 'Never come', 'What the crowd shouts'], 0, 'Decide early: if you can win it, go and call "Keeper!". If not, hold your position.'],
      ['You foul the attacker in a 1v1 inside your box. What can happen?', ['Nothing', 'A free kick outside the box', 'A penalty and possibly a card', 'A goal kick'], 2, 'Go for the ball, not the player. A foul gives away a penalty and can mean a card.']
    ],
    cb: [
      ['What is a cutback?', ['A long kick upfield', 'A ball pulled back from near the byline across the box', 'A back pass to the keeper', 'A corner kick'], 1, 'The winger gets near the byline and plays the ball back to a runner in the box.'],
      ['A winger dribbles toward the byline inside the box. Where do you start?', ['Far post', 'Near the near post, ready to move across', 'Penalty spot', 'Centre of the goal line'], 1, 'Protect the near post first, but stay ready for the ball back across.'],
      ['Which area is most dangerous after a cutback?', ['The corner flag', 'Around the penalty spot', 'The halfway line', 'Behind the goal'], 1, 'Shots from around the penalty spot are where most cutback goals come from.'],
      ['You can reach the cutback pass. What should you do?', ['Let it go to the runner', 'Intercept it', 'Stay at the near post', 'Wait for the shot'], 1, 'If you can get to the pass first, intercepting stops the chance completely.'],
      ['You can\'t reach the cutback. What next?', ['Stay at the near post', 'Recover quickly and set on the new ball line facing the shooter', 'Lie down', 'Run out to the shooter'], 1, 'Move across fast and set so you are ready for the shot.'],
      ['What should you tell your defenders when a winger is near the byline?', ['Nothing', 'To pick up runners in the middle', 'To go forward', 'To stand on the line'], 1, 'Organise defenders to mark the runners arriving for the cutback.'],
      ['What can tell you a cutback is coming?', ['The winger\'s head goes down and hips open toward the middle', 'The referee\'s whistle', 'The winger stopping completely', 'Nothing, it is a guess'], 0, 'Read the winger\'s body shape: hips opening to the middle usually means a pass back.'],
      ['Why not dive at the near post too early?', ['It is too tiring', 'It leaves the rest of the goal open for the cutback', 'You might get muddy', 'Referees don\'t like it'], 1, 'Committing early gives the runner an empty goal.'],
      ['A driven cutback deflects toward goal. What do you do?', ['Parry it wide, away from danger', 'Parry it into the middle', 'Ignore it', 'Catch it one-handed'], 0, 'If you can\'t hold it, push it wide and away from attackers.']
    ],
    cr: [
      ['You decide to come for a cross. What do you shout?', ['"Away!"', '"Keeper!" early and loud', 'Nothing', '"Man on!"'], 1, 'An early, loud "Keeper!" tells defenders to get out of the way.'],
      ['How do you take off for a high cross?', ['Off two feet standing still', 'Off one leg, driving the other knee up', 'From your knees', 'With a backward jump'], 1, 'One-leg take-off gives more height and the raised knee protects you.'],
      ['Where should you catch a high cross?', ['At the highest point you can reach, in front of your head', 'At chest height', 'Behind your head', 'After it bounces'], 0, 'Catching at your highest point beats attackers to the ball.'],
      ['Where do you start when a cross may come from wide?', ['On the goal line at the near post', 'A little off your line with an open body to see the ball and the box', 'At the penalty spot', 'Behind the goal line'], 1, 'An open body shape lets you see the crosser and the runners, and move to the ball.'],
      ['When should you punch instead of catch?', ['Always', 'When you can\'t catch safely, like in heavy traffic or a wet ball', 'Never', 'Only on corners'], 1, 'Catch when you can. Punch when a catch is too risky.'],
      ['When you punch, where should the ball go?', ['High, far and wide', 'Straight down', 'Back toward the crosser\'s teammates in the middle', 'Into your own net'], 0, 'Height, distance and width give your team time to recover.'],
      ['A ball comes straight at you through traffic. Which punch?', ['One-fist', 'Two-fist', 'Open hand slap', 'Elbow'], 1, 'A two-fist punch gives a bigger, more solid surface for a ball coming straight at you.'],
      ['What should you decide early on a cross?', ['Whether to come, stay or drop back', 'Which teammate to blame', 'Nothing until it arrives', 'Whether to go up for a header'], 0, 'Decide early. Late decisions lead to being caught in no man\'s land.'],
      ['You decide to stay. What now?', ['Turn your back on the play', 'Set on your line, ready for a header, and organise defenders', 'Run to the edge of the box', 'Sit down'], 1, 'Staying is a decision too: get set and tell defenders who to mark.']
    ]
  };
  const NAMES = Object.fromEntries(G.topics.map(t => [t.id, t.name]));
  const color = id => (G.topics.find(t => t.id === id) || {}).color || 'var(--navy)';

  /* ---------- account: role and scores ---------- */
  let uid = null, role = 'coach', scores = {}, subs = [], profile = {};
  const LS = 'gkQuiz', PEND = 'gkRolePending';
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const base = () => 'data/users/' + uid + '/lists/';
  const announce = () => {
    document.body.classList.toggle('keeper', role === 'keeper');
    document.dispatchEvent(new Event('gk-role'));
    // Goalkeepers can't design sessions: send them away from the designer if they land there.
    if (role === 'keeper' && /^#(design|edit-|upload)/.test(location.hash) && A()) A().route();
  };
  function rerender() { const h = location.hash.slice(1); if (h === 'portal' || h === 'quizzes') views[h](); }

  setInterval(() => {
    const st = S();
    if (!st || !st.ready) return;
    const me = st.db && st.me ? st.me : null;
    if (me === uid) return;
    uid = me; subs.forEach(u => { try { u(); } catch (e) {} }); subs = [];
    profile = {};
    if (!uid) { role = 'coach'; scores = lsGet(LS) || {}; announce(); rerender(); return; }
    subs.push(st.db.doc(base() + 'prefs/profile').onSnapshot(d => { profile = d.exists ? d.data() : {}; document.dispatchEvent(new Event('gk-profile')); rerender(); }, () => {}));
    role = lsGet('gkRole:' + uid) || 'coach'; announce();
    subs.push(st.db.doc(base() + 'prefs/me').onSnapshot(async d => {
      const pend = lsGet(PEND);
      if (d.exists && d.data().role) role = d.data().role === 'keeper' ? 'keeper' : 'coach';
      else if (pend) {   // first sign-in after creating an account: save the choice made on the sign-up form
        role = pend === 'keeper' ? 'keeper' : 'coach';
        try { await st.db.doc(base() + 'prefs/me').set({role, at: Date.now()}); } catch (e) {}
        if (role === 'keeper' && (location.hash === '' || location.hash === '#home')) location.hash = 'portal';
      }
      lsSet(PEND, null); lsSet('gkRole:' + uid, role); announce(); rerender();
    }, () => {}));
    // Carry over quiz scores from this device, then follow the account's scores.
    const carry = lsGet(LS) || {};
    subs.push(st.db.collection(base() + 'quiz').onSnapshot(sn => {
      scores = {}; sn.docs.forEach(d => { scores[d.id] = d.data(); });
      for (const [t, v] of Object.entries(carry)) if (!scores[t] || (v.best || 0) > (scores[t].best || 0)) st.db.doc(base() + 'quiz/' + t).set(v).catch(() => {});
      lsSet(LS, null); rerender();
    }, () => {}));
  }, 400);

  async function setRole(r) {
    role = r === 'keeper' ? 'keeper' : 'coach';
    if (uid) { lsSet('gkRole:' + uid, role); await S().db.doc(base() + 'prefs/me').set({role, at: Date.now()}); }
    announce();
  }
  async function saveScore(t, got, total) {
    const old = scores[t] || {}, v = {best: Math.max(old.best || 0, got), last: got, total, tries: (old.tries || 0) + 1, at: Date.now()};
    scores[t] = v;
    if (uid) { try { await S().db.doc(base() + 'quiz/' + t).set(v); } catch (e) {} } else lsSet(LS, scores);
  }
  async function saveProfile(p) {
    const clean = {club: String(p.club || '').slice(0, 80), age: String(p.age || '').slice(0, 20), yrs: String(p.yrs || '').slice(0, 20), foot: String(p.foot || '').slice(0, 10), goals: String(p.goals || '').slice(0, 500), at: Date.now()};
    await S().db.doc(base() + 'prefs/profile').set(clean); profile = clean;
  }
  window.GKRole = {get: () => role, set: setRole, pending: r => lsSet(PEND, r), get profile() { return profile; }, saveProfile};

  /* ---------- pages ---------- */
  const scoreTxt = t => { const s = scores[t]; return s ? `Best ${s.best}/${s.total}` : 'Not taken yet'; };
  const views = {
    quizzes() {
      const done = Object.keys(Q).filter(t => scores[t]).length;
      $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>Quizzes</h1>
        <span class="mrmeta">Test what you know about each topic: ${Object.values(Q)[0].length} questions each, with the answer explained after you finish.${uid ? '' : ' Sign in to save your scores to your account.'}</span></div></section>
        <div class="wrap qzpage up"><p class="small mrback">${done} of ${Object.keys(Q).length} quizzes taken</p>
        <div class="qzgrid">${Object.keys(Q).map(t => `<a class="qzcard" href="#quiz-${t}" style="--tc:${color(t)}"><b>${esc(NAMES[t])}</b><span>${Q[t].length} questions</span><em>${scoreTxt(t)}</em></a>`).join('')}</div></div>`;
    },
    portal() {
      const st = S();
      if (!uid) {
        $('#view').innerHTML = `<div class="wrap page up"><h1>Player portal</h1><p>Your own space as a goalkeeper: analyse your match clips with AI, take topic quizzes, and keep your favorite sessions.</p>
          <p><button class="btn pri" id="ppin">Sign in or create an account</button> <a class="btn ghost" href="#quizzes">Try a quiz</a></p></div>`;
        $('#ppin').onclick = () => window.GKSignIn && GKSignIn();
        return;
      }
      const name = ((window.GKAuth && GKAuth.user && GKAuth.user.displayName) || '').split(' ')[0];
      $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>${name ? 'Hi ' + esc(name) : 'Player portal'}</h1>
        <span class="mrmeta">${esc([profile.club, profile.age, profile.yrs ? profile.yrs + (/^\d+$/.test(profile.yrs) ? (profile.yrs === '1' ? ' year' : ' years') + ' in goal' : '') : ''].filter(Boolean).join(' · ') || 'Your goalkeeper portal: match analysis, quizzes and your favorite sessions.')}</span></div></section>
        <div class="wrap qzpage up">
        ${role === 'keeper' ? '' : '<p class="small ppnote">This page is built for goalkeepers. To use it as your home page, switch your account to Goalkeeper in <a href="#account">Settings</a>.</p>'}
        ${profile.goals ? `<section class="upcard ppgoals"><h2>My goals this season</h2><p>${esc(profile.goals)}</p><p class="small"><a href="#account">Edit in Settings</a></p></section>` : role === 'keeper' ? '<p class="small ppnote"><a href="#account">Add your club, age group and goals for the season in Settings →</a></p>' : ''}
        <div class="qzgrid">
          <a class="qzcard" href="#matches" style="--tc:var(--navy)"><b>Analyse my match</b><span>Upload your clips and AI logs every save, cross and 1v1</span></a>
          <a class="qzcard" href="#quizzes" style="--tc:var(--cr)"><b>Quizzes</b><span>${Object.keys(Q).filter(t => scores[t]).length} of ${Object.keys(Q).length} taken</span></a>
          <a class="qzcard" href="#favorites" style="--tc:var(--ss)"><b>My favorites</b><span>${(window.GKFavs ? GKFavs.list.length : 0)} saved sessions</span></a>
          <a class="qzcard" href="#group" style="--tc:var(--fw)"><b>Browse sessions</b><span>Every topic and level</span></a>
        </div>
        <section class="upcard"><h2>My match reviews</h2><div id="ppm"><p class="small">Loading…</p></div></section>
        <section class="upcard"><h2>My quiz scores</h2><ul class="ppq">${Object.keys(Q).map(t => `<li><a href="#quiz-${t}">${esc(NAMES[t])}</a><span>${scoreTxt(t)}</span></li>`).join('')}</ul></section>
        </div>`;
      const u = st.db.collection(base() + 'matches').onSnapshot(sn => {
        u();
        const box = $('#ppm'); if (!box) return;
        const ms = sn.docs.map(d => Object.assign({id: d.id}, d.data())).sort((a, b) => (b.at || 0) - (a.at || 0));
        const last = ms.find(m => m.status === 'done' && (m.topics || []).length);
        box.innerHTML = ms.length ? `<ul class="ppq">${ms.slice(0, 4).map(m => `<li><a href="#match-${esc(m.id)}">${esc(m.title || 'Match')}</a><span>${esc(m.date || '')}${m.status === 'done' ? '' : ' · ' + esc(m.status || '')}</span></li>`).join('')}</ul>${ms.length > 4 ? '<p><a href="#matches">See all</a></p>' : ''}
          ${last ? `<p class="small"><b>Work on next</b> (from ${esc(last.title || 'your last match')}):</p><div class="rowf">${last.topics.filter(t => Q[t]).map(t => `<a class="chip" href="#quiz-${t}">${esc(NAMES[t])} quiz →</a>`).join('')}</div>` : ''}`
          : '<p>No match reviews yet. <a href="#matches">Analyse your first match</a>.</p>';
      }, () => { const box = $('#ppm'); if (box) box.innerHTML = '<p class="small">Couldn\'t load your reviews.</p>'; });
    },
    quiz(t) {
      if (!Q[t]) { location.replace('#quizzes'); return; }
      const qs = Q[t].map(([q, opts, ans, why]) => { const o = opts.map((x, i) => ({x, ok: i === ans})); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return {q, o, why}; });
      $('#view').innerHTML = `<section class="hero compact"><div class="wrap"><h1>${esc(NAMES[t])} quiz</h1>
        <span class="mrmeta">${qs.length} questions. ${scores[t] ? 'Your best: ' + scores[t].best + '/' + scores[t].total + '.' : 'Pick one answer for each.'}</span></div></section>
        <div class="wrap qzpage up" style="--tc:${color(t)}"><p class="mrback"><a href="#quizzes">← All quizzes</a></p>
        <form id="qzf">${qs.map((x, i) => `<fieldset class="qzq" data-i="${i}"><legend><span>${i + 1}</span>${esc(x.q)}</legend>
          ${x.o.map((o, k) => `<label class="qzo"><input type="radio" name="q${i}" value="${k}"><span>${esc(o.x)}</span></label>`).join('')}<p class="qzwhy" hidden></p></fieldset>`).join('')}
        <div class="row"><button class="btn pri" type="submit">Check my answers</button><span class="status" id="qzst" role="status"></span></div></form>
        <div id="qzres"></div></div>`;
      $('#qzf').onsubmit = async e => {
        e.preventDefault();
        const picks = qs.map((x, i) => { const r = document.querySelector(`input[name=q${i}]:checked`); return r ? +r.value : -1; });
        const miss = picks.indexOf(-1);
        if (miss >= 0) { $('#qzst').textContent = `Answer question ${miss + 1} first.`; document.querySelector(`[data-i="${miss}"]`).scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
        let got = 0;
        qs.forEach((x, i) => {
          const fs = document.querySelector(`[data-i="${i}"]`), ok = x.o[picks[i]].ok; if (ok) got++;
          fs.classList.add(ok ? 'right' : 'wrong'); fs.querySelectorAll('input').forEach(r => r.disabled = true);
          fs.querySelectorAll('.qzo').forEach((l, k) => { if (x.o[k].ok) l.classList.add('ans'); });
          const w = fs.querySelector('.qzwhy'); w.hidden = false; w.innerHTML = `<b>${ok ? '✓ Correct.' : '✗ Not quite.'}</b> ${esc(x.why)}`;
        });
        const best = Math.max(got, (scores[t] || {}).best || 0);
        await saveScore(t, got, qs.length);
        $('#qzf .row').remove();
        const msg = got === qs.length ? 'Perfect score!' : got >= qs.length * 0.7 ? 'Nice work.' : 'Read the explanations and try again.';
        $('#qzres').innerHTML = `<section class="upcard qzscore"><h2>You scored ${got}/${qs.length}</h2><p>${msg} ${best > got ? `Your best is ${best}/${qs.length}.` : ''}</p>
          <div class="rowf"><button class="btn pri" id="qzagain">Try again</button><a class="btn ghost" href="#topic-${t}">${esc(NAMES[t])} sessions</a><a class="btn ghost" href="#quizzes">All quizzes</a></div>
          ${uid ? '' : '<p class="small">Sign in to save your scores to your account.</p>'}</section>`;
        $('#qzagain').onclick = () => { views.quiz(t); scrollTo(0, 0); };
        $('#qzres').scrollIntoView({behavior: 'smooth', block: 'center'});
      };
    }
  };
  G.views = G.views || {};
  G.views.portal = () => views.portal();
  G.views.quizzes = h => h.startsWith('quiz-') ? views.quiz(h.slice(5)) : views.quizzes();
  if (/^#(portal|quizzes|quiz-)/.test(location.hash)) setTimeout(() => A() && A().route(), 0);
  window.GKQuiz = {topics: Object.keys(Q), count: t => (Q[t] || []).length};
})();
