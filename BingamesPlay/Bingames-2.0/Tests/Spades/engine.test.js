'use strict';
const assert = require('node:assert/strict');
const E = require('../../Bingames/wwwroot/spades/engine.js');
const c=(rank,suit)=>E.deck().find(card=>card.rank===rank&&card.suit===suit);
const hands=E.deal();
assert.equal(hands.length,4);
assert.ok(hands.every(h=>h.length===13));
assert.equal(new Set(hands.flat().map(card=>card.id)).size,52);
assert.equal(E.winner([{player:0,card:c('A','♥')},{player:1,card:c('2','♠')}]).player,1);
assert.equal(E.winner([{player:0,card:c('K','♥')},{player:1,card:c('A','♣')}]).player,0);
assert.deepEqual(E.legal([c('A','♠'),c('2','♥')],[],false).map(card=>card.id),['2♥']);
assert.deepEqual(E.legal([c('A','♠'),c('2','♥')],[{player:0,card:c('K','♥')}],true).map(card=>card.id),['2♥']);
assert.equal(E.scoreTeam([3,2],[4,3],9).delta,-48);
assert.equal(E.scoreTeam([0,3],[0,3],0).delta,130);
assert.equal(E.scoreTeam(['blind',3],[1,3],0).delta,-169);
assert.equal(E.scoreTeam([3,2],[2,2],0).delta,-50);
for(let k=0;k<100;k++){
  const s={hands:E.deal(),bids:[3,3,3,3],taken:[0,0,0,0],trick:[],broken:false,difficulty:k%2?'standard':'casual'};
  let p=0;
  for(let t=0;t<13;t++){
    s.trick=[];
    for(let j=0;j<4;j++){
      const card=E.botPlay(s,p);
      assert.ok(E.legal(s.hands[p],s.trick,s.broken).includes(card));
      s.hands[p].splice(s.hands[p].indexOf(card),1);
      s.trick.push({player:p,card});
      if(card.suit==='♠')s.broken=true;
      p=(p+1)%4;
    }
    p=E.winner(s.trick).player;
    s.taken[p]++;
  }
  assert.equal(s.taken.reduce((a,b)=>a+b,0),13);
  assert.ok(s.hands.every(h=>h.length===0));
}
console.log('PASS: all engine checks and 100 full rounds.');
