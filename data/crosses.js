/* Crosses: built only from the club's own session plans. */
GK.sessions.push(
{id:'cr-1', topic:'cr', level:'E', n:1, title:'Crossing + 1v1s', subs:['Bubble shots','Recovery','1v1','Tracking the ball','Claiming crosses','Distribution'], moment:'Defending the box → defending the goal',
 source:'"Crossing + 1v1s" · Michael Hoff',
 objective:'Move between bubble saves, 1v1s and a claimed cross, with fast recovery onto each new ball line and distribution after the claim.',
 equip:'Goal, 1 flat dot, balls',
 tech:{progs:[
  {name:'Screen 1 · Bubbles and recovery', setup:'GK starts on a dot at the top middle of the 6-yard box. S2 central, 14 yards out. S1 (right) and S3 (left) 2 yards wide of the 6-yard box, 12 yards out.',
   seq:['A — GK drops at an angle from the dot into S1 for a bubble shot.','B — GK rolls to S2.','C — S2 passes to S3.','D — S3 bubble shot.','E — GK recovers to S2 for a bubble.'],
   dg:'G;O 0 6 y;K 0 6 GK;S 12 12 S1;S 0 14 S2;S -12 12 S3;B 12.6 12.8;B 0.8 14.8;B 1.4 14.6;B -11.4 12.8;g 0.9 5.3 3.4 2.8 A 0;h 11 11.4 4.4 3 A 1;p 3.8 3.8 1.2 12.8 B -1.6;p -0.9 13.7 -10.8 12 C;h -11 11.4 -1.2 3.4 D 1;g 2.8 2.4 0.6 3.4 E 0;h -0.3 12.8 -0.3 4.4 E 0'},
  {name:'Screen 2 · 1v1 and live shot', setup:'Same layout as Screen 1.',
   seq:['A — GK drops at an angle from the dot into S1 for a bubble shot.','B — GK rolls to S2.','C — S2 passes to S3.','D — S3 goes 1v1.','E — GK recovers to S2 for a live shot.'],
   dg:'G;O 0 6 y;K 0 6 GK;S 12 12 S1;S 0 14 S2;S -12 12 S3;B 12.6 12.8;B 0.8 14.8;B 1.4 14.6;B -11.4 12.8;g 0.9 5.3 3.4 2.8 A 0;h 11 11.4 4.4 3 A 1;p 3.8 3.8 1.2 12.8 B -1.6;p -0.9 13.7 -10.8 12 C;d -11 11.4 -4 6.6 D;g 2.8 2.4 0.6 3.4 E 0;s -0.3 12.8 -0.3 4.4 E'}]},
 game:{name:'Screen 3 · 1v1 into a cross', setup:'Same layout as Screens 1–2 (GK starts on the dot), with two changes: a new S3 stands next to S2 at the top middle (S3 on S2\'s right), so the wide-left server becomes S4; and S5 is out wide left near the byline.',
  seq:['A — GK drops at an angle from the dot into S1 for a bubble shot, then rolls the ball to S3.','B — S2 (who already has a ball) pings it out wide to S5; GK recovers onto S3\'s ball line.','C — S3 plays a through ball to S4 for a 1v1.','D — S5 crosses for the GK to claim (S1 moves in a little in case the GK doesn\'t claim).','E — If the GK claims, throw to S2\'s hands; S2 rolls it out to themself for a shot. If the GK doesn\'t claim, S2 gets a ball and shoots.'],
  dg:'G;O 0 6 y;K 0 6 GK;S 12 12 S1;S -2.2 14 S2;S 3.2 14 S3;S -12 12 S4;S -17 3 S5;B 12.6 12.8;B -3 14.8;B -16.2 3.6;g 0.9 5.3 3.4 2.8 A 0;h 11 11.4 4.4 3 A 1;p 3.9 3.8 3.4 12.8 A 0.6;p -3 13.4 -16.2 4.2 B -2;g 3 2.2 1.8 3.4 B 0;p 2.4 13.2 -4 7.4 C -1;r -11 11.4 -4.8 7.8 C;h -16 2.8 -3 2.2 D 1.6;h -0.6 6.8 -2.2 12.8 E 1.6;s -2.8 12.8 -1.4 3.8 E 1.4'}}
);
