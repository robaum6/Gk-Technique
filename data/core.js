window.GK = {
intro: "Goalkeeper sessions for ages 11–18, Classic through Academy, sorted by topic and level. Each session is built for one coach working with 3–6 goalkeepers, with resting keepers serving. Open a session for its full plan and drill diagrams, or add your own with Design a session or Upload a session.",
topics: [
 {id:'fw', name:'Footwork & Handling', short:'FH', color:'var(--fw)', subs:'Set position, shuffle, cross-step, drop step, recovery, scoop, basket, W/contour, catch vs parry'},
 {id:'ss', name:'Shot Stopping', short:'SS', color:'var(--ss)', subs:'Collapse and power dives, tips, parries, reaction saves, second saves, positioning'},
 {id:'dv', name:'Diving', short:'DV', color:'var(--dv)', subs:'Collapse dive, set-step-dive, power dive, low, mid and high dives, landing, getting up'},
 {id:'ov', name:'1v1s', short:'1v1', color:'var(--ov)', subs:'Block, spread, smother, approach, delay, through balls, defending the space'},
 {id:'cb', name:'Cutbacks', short:'CB', color:'var(--cb)', subs:'Near-post position, ball line, intercept vs drop, recovery, reaction saves'},
 {id:'cr', name:'Crosses', short:'CR', color:'var(--cr)', subs:'Starting position, high catch, punch, tip over, decisions, traffic, communication'}
],
levels: {
 B:{name:'Beginner', who:'Classic · U11–U13 · new GKs'},
 A:{name:'Advanced', who:'Upper Classic / ECNL-RL · U13–U16'},
 E:{name:'Elite', who:'Academy / ECNL · U15–U19'}
},
sessions: [],
warmups: [
 {id:'handfoot', name:'Hand-Foot'},{id:'nets', name:'Nothing but Nets'},{id:'rondo', name:'GK Rondo'}
],
principles: {
 intro: "Shared language for every session, organized by the moments of the game used in US Soccer goalkeeper education: defending the goal, defending the space, defending the box (area), and attacking (distribution). Coaches teach through game-like scenarios, guided questions and clear decision rules.",
 levels: [
  ['Distances', 'Shots from 8–14 yd; crosses from 15–20 yd wide', 'Shots 6–18 yd; varied angles; crosses from the byline', 'Full range incl. 2–4 yd reaction; crosses from deep and byline'],
  ['Service speed', 'Thrown or 50–60% struck', '70–80% struck, some disguise', 'Match speed, disguised, deflections'],
  ['Decisions', 'One known action per rep', 'Two-option choice (catch/parry, stay/go)', 'Open play: GK reads and chooses every time'],
  ['Opponents', 'Servers only', 'Live rebounds, passive runners', 'Live attackers and defenders, transitions'],
  ['Reps and rest', '3–4 reps, full recovery', '4–5 reps, short recovery', '5–6 reps or timed rounds at game intensity'],
  ['Distribution', 'Roll or throw back to the server', 'Throw/pass to a target within 3 sec', 'Counter-attack: target chosen under pressure']
 ],
 sections: [
  {h:'Defending the goal', items:[
   ['Ball line', 'Imaginary line from the ball to the middle of the goal. Footwork gets the GK onto it before the shot.'],
   ['Starting position', 'Where the GK stands before the action: on the ball line, at a depth that balances shots over the head and the space in behind.'],
   ['Set position', 'Feet shoulder-width, weight on the balls of the feet, knees soft, hands ready at hip to chest height. Set as the shooter plants their foot.'],
   ['Handling shapes', 'Scoop (ground balls, knees close or kneeling), basket or cradle (stomach height), W/contour (chest to head height), high W (above the head).'],
   ['Save priority', 'Catch if you can; parry wide to a safe zone if you can\'t; tip over or around the post for high or out-of-reach balls.'],
   ['Second save', 'After a parry or spill, get up fast, find the ball, and get set again on the new ball line.']]},
  {h:'1v1s and defending the space', p:'Five things can happen in a 1v1: make a save, cut down the angle and force a miss, delay until help arrives, commit a foul, or concede. Teach the first three; avoid the last two.', items:[
   ['Block', '0–2 yards from the ball. Narrow, low, arms leading and swatting in front of the body.'],
   ['Spread', '3–6 yards. Maximize frame with arms and legs at full extension, chest facing the ball, speed through the save.'],
   ['Smother', 'Ball is loose and winnable. Arms lead to protect the head, eyes on the ball, keep speed through the action.'],
   ['Approach', 'Sprint when the attacker\'s touch is long, slow down and get set about 2 yards out; never get caught moving at the strike.'],
   ['Defending the space', 'Starting position relative to the back line lets the GK attack through balls before the attacker gets there.']]},
  {h:'Defending the box (crosses and cutbacks)', items:[
   ['Cross starting position', 'Off the line and towards the back half of the goal for deep crosses; tighter to the near post as the ball goes towards the byline.'],
   ['Cutback position', 'Near post, just past the post and an arm\'s length away, hips facing the ball for as long as possible.'],
   ['Inside or outside the 6', 'Cutback inside the 6 and slow: attack it. Outside the 6 or fast: drop onto the new ball line and get set.'],
   ['Take-off', 'One-foot take-off with the knee nearest the opponents driven up for protection; catch at the highest point.'],
   ['Catch, punch or stay', 'Catch when clear; punch (two fists for height and distance, one fist to redirect) in traffic; stay and get set if you can\'t win it.'],
   ['Communication', '"Keeper!" when coming, "Away!" when not; early, loud, one word.']]},
  {h:'Attacking (distribution)', items:[
   ['Roll', 'Fast, low, on the ground to a nearby foot. Used after a claim when a teammate is open close by.'],
   ['Throw', 'Overarm or javelin to a wide player or into space to start a counter.'],
   ['Pass', 'Two-touch then one-touch, open body, play away from pressure.'],
   ['Speed of play', 'Look before you catch; release within 3 seconds when the counter is on.']]}
 ]
}
};
