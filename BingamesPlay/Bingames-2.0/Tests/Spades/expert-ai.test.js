'use strict';
const assert=require('node:assert/strict');
const E=require('../../Bingames/wwwroot/spades/engine.js');
const AI=require('../../Bingames/wwwroot/spades/expert-ai.js');
const {performance}=require('node:perf_hooks');
function rng(seed){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}

// The Expert algorithm must never access another player's actual hidden hand.
const own=E.deal(rng(18))[0];
const hidden=new Proxy([own,[],[],[]],{get(target,key){
 if(key==='1'||key==='2'||key==='3')throw Error('Tried to read hidden opponent cards: '+key);
 return Reflect.get(target,key);
}});
const privateState={mode:'individual',hands:hidden,bids:[3,3,3,3],taken:[0,0,0,0],bags:[0,0,0,0],scores:[0,0,0,0],history:[],trick:[],broken:false};
const move=AI.choose(privateState,0,rng(20));assert.ok(E.legal(own,[],false).includes(move));
const otherHands=E.deal(rng(99));
otherHands[0]=own;
assert.equal(AI.choose({...privateState,hands:otherHands},0,rng(20)).id,move.id);

// Sampled worlds contain every unseen card once, obeying public voids and exact counts.
const actual=E.deal(rng(76));let turn=0;
const round={mode:'individual',hands:actual,history:[],trick:[],broken:false,bids:[3,3,3,3],taken:[0,0,0,0],difficulty:'standard'};
for(let t=0;t<7;t++){
 round.trick=[];
 for(let i=0;i<4;i++){
  const c=E.botPlay(round,turn);actual[turn].splice(actual[turn].indexOf(c),1);round.trick.push({player:turn,card:c});if(c.suit==='♠')round.broken=true;turn=(turn+1)%4;
 }
 round.history.push(round.trick.slice());turn=E.winner(round.trick).player;round.taken[turn]++;
}
round.trick=[];
const model=AI.model(actual[turn],turn,round.history,[]);
assert.ok(model);
let sampled=AI.sample(model,rng(17));
assert.ok(sampled);
assert.equal(new Set(sampled.flat().map(c=>c.id)).size,24);
for(let p=0;p<4;p++)assert.equal(sampled[p].length,6);
for(const trick of round.history){for(const m of trick)if(m.card.suit!==trick[0].card.suit)assert.ok(sampled[m.player].every(c=>c.suit!==trick[0].card.suit));}
const inferred=AI.choose(round,turn,rng(19));assert.ok(E.legal(actual[turn],[],round.broken).includes(inferred));

// Fixed-seed match comparison: one Expert against three Standard players.
const random=rng(401),timings=[],bidTimings=[];
let totals=[0,0],made=[0,0],count=[0,0];
const rounds=120;
for(let k=0;k<rounds;k++){
 const pExpert=k%4,leader=(k+2)%4;
 const s={mode:'individual',difficulty:'standard',hands:E.deal(random),bids:[],history:[],trick:[],broken:false,taken:[0,0,0,0],bags:[0,0,0,0],scores:[0,0,0,0]};
 let time=performance.now();
 s.bids=s.hands.map((h,p)=>p===pExpert?AI.bid(h,p,false,leader,random):E.bid(h));
 bidTimings.push(performance.now()-time);
 assert.ok(s.bids.every(b=>Number.isInteger(b)&&b>=0&&b<=13));
 let p=leader;
 for(let t=0;t<13;t++){
  s.trick=[];
  for(let i=0;i<4;i++){
   time=performance.now();const c=p===pExpert?AI.choose(s,p,random):E.botPlay(s,p,random);
   if(p===pExpert)timings.push(performance.now()-time);
   assert.ok(E.legal(s.hands[p],s.trick,s.broken).includes(c),'Expert move must be legal');
   s.hands[p].splice(s.hands[p].indexOf(c),1);s.trick.push({player:p,card:c});if(c.suit==='♠')s.broken=true;p=(p+1)%4;
  }
  s.history.push(s.trick.slice());p=E.winner(s.trick).player;s.taken[p]++;
 }
 assert.equal(s.taken.reduce((a,b)=>a+b,0),13);assert.ok(s.hands.every(h=>!h.length));
 for(let i=0;i<4;i++){const result=E.scoreIndividual(s.bids[i],s.taken[i],0),type=i===pExpert?0:1;totals[type]+=result.delta;made[type]+=result.made?1:0;count[type]++;}
}
timings.sort((a,b)=>a-b);
const expert=totals[0]/count[0],standard=totals[1]/count[1];
assert.ok(expert>standard,'Expert should outperform Standard in the fixed-seed simulation');
console.log('PASS: hidden-hand isolation, void inference, 120 legal complete rounds.');
console.log('Average score per round: Expert '+expert.toFixed(1)+', Standard '+standard.toFixed(1)+'.');
console.log('Contracts made: Expert '+(100*made[0]/count[0]).toFixed(1)+'%, Standard '+(100*made[1]/count[1]).toFixed(1)+'%.');
console.log('Expert move p95: '+timings[Math.floor(timings.length*.95)].toFixed(2)+' ms in this simulated environment.');
