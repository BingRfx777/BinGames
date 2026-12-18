'use strict';
const assert=require('node:assert/strict');
const E=require('../../Bingames/wwwroot/spades/engine.js');
const score=(b,t,old=0)=>E.scoreIndividual(b,t,old);
assert.equal(score(3,2).delta,-30);
assert.equal(score(3,3).delta,30);
assert.equal(score(3,5).delta,32);
assert.equal(score(3,5,9).delta,-68);
assert.equal(score(3,5,9).bags,1);
assert.equal(score(5,2,7).bags,7);
assert.equal(score(0,0).delta,100);
assert.equal(score(0,1).delta,-99);
assert.equal(score(0,1,9).delta,-199);
assert.equal(score('blind',0).delta,200);
assert.equal(score('blind',2).delta,-198);
assert.equal(score('blind',2).made,false);
assert.equal(score(0,0).made,true);
// Failing one's own bid is not rescued by the opposite player's tricks.
const bids=[3,2,4,1],taken=[2,3,5,3];
const results=bids.map((b,p)=>score(b,taken[p]));
assert.deepEqual(results.map(r=>r.delta),[-30,21,41,12]);
assert.deepEqual(results.map(r=>r.bags),[0,1,1,2]);
assert.equal(E.individualWinner([490,460,320,100]),null);
assert.equal(E.individualWinner([500,499,300,50]),0);
assert.equal(E.individualWinner([530,530,500,100]),null);
assert.equal(E.individualWinner([400,600,500,0]),1);
assert.equal(E.individualWinner([-201,400,300,100]),null);
// Solo AI takes a needed trick even when the opposite seat is winning.
const card=(rank,suit)=>E.deck().find(c=>c.rank===rank&&c.suit===suit);
let state={mode:'individual',difficulty:'standard',hands:[[card('2','♥'),card('A','♥')],[],[],[]],trick:[{player:2,card:card('K','♥')},{player:3,card:card('3','♥')}],broken:false,bids:[2,3,3,3],taken:[0,0,0,0]};
assert.equal(E.botPlay(state,0).rank,'A');
state.taken[0]=2;assert.equal(E.botPlay(state,0).rank,'2');
// Simulate one hundred independent matches at round level.
for(let k=0;k<100;k++){
 const s={mode:'individual',hands:E.deal(),bids:[],taken:[0,0,0,0],trick:[],broken:false,difficulty:k%2?'standard':'casual'};
 s.bids=s.hands.map(E.bid);let p=k%4;
 for(let t=0;t<13;t++){
   s.trick=[];
   for(let j=0;j<4;j++){
     const c=E.botPlay(s,p);assert.ok(E.legal(s.hands[p],s.trick,s.broken).includes(c));
     s.hands[p].splice(s.hands[p].indexOf(c),1);s.trick.push({player:p,card:c});
     if(c.suit==='♠')s.broken=true;p=(p+1)%4;
   }
   p=E.winner(s.trick).player;s.taken[p]++;
 }
 assert.equal(s.taken.reduce((n,x)=>n+x,0),13);
 assert.ok(s.hands.every(h=>h.length===0));
 assert.ok(s.bids.map((b,p)=>score(b,s.taken[p])).every(r=>Number.isFinite(r.delta)));
}
console.log('PASS: independent bids, nil, bags, ties, winner detection, solo AI, 100 complete individual rounds.');
