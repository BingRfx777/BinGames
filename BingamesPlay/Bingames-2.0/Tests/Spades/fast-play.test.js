'use strict';
// Exercise the real solo game controller with a simulated clock and minimal DOM.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const web=join(__dirname,'../../Bingames/wwwroot/spades');
const Engine=require(join(web,'engine.js'));
const ExpertAI=require(join(web,'expert-ai.js'));
const nodes=new Map();
class Node{
  constructor(){this._html='';this.writes=0;this.style={};this.attributes={};this.classList={toggle(){},add(){},remove(){},contains(){return false}};}
  get innerHTML(){return this._html}
  set innerHTML(html){this._html=html;this.writes++}
  querySelector(){return null}
  querySelectorAll(){return []}
  addEventListener(){}
  setAttribute(k,v){this.attributes[k]=v}
}
const document={activeElement:null,addEventListener(){},getElementById(id){if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)}};
const queue=new Map();let seq=0,captures=0,syncs=0;
const window={};
const ctx=vm.createContext({window,document,Engine,ExpertAI,
  setTimeout(fn,ms){const id=++seq;queue.set(id,{fn,ms});return id},
  clearTimeout(id){queue.delete(id)},
  DealAnimation:{active:false,cancel(){},play({onFinish}){onFinish()},skip(){}},
  TrickAnimation:{capture(){captures++;return {}},sync(){syncs++},cancel(){}}
});
vm.runInContext(readFileSync(join(web,'render-cache.js'),'utf8'),ctx);
ctx.RenderCache=window.RenderCache;
vm.runInContext(readFileSync(join(web,'app.js'),'utf8'),ctx);
const evalGame=s=>vm.runInContext(s,ctx);
assert.equal(evalGame('state.phase'),'hidden');
evalGame("submitBid(3)");
assert.equal(evalGame('state.phase'),'play');
const initialWrites=nodes.get('hand').writes,initialCaptures=captures;
evalGame('render();render();render();');
assert.equal(nodes.get('hand').writes,initialWrites);
assert.equal(captures,initialCaptures);
let iterations=0,botDelays=0,trickHolds=0,ownTurns=0;
while(evalGame("state.phase!=='result'")){
  if(++iterations>200)throw new Error('Game did not finish.');
  if(evalGame("state.phase==='play'&&state.turn===0")){
    evalGame('playCard(0,E.legal(state.hands[0],state.trick,state.broken)[0])');
    ownTurns++;
  }else{
    assert.equal(queue.size,1);
    const [id,t]=queue.entries().next().value;queue.delete(id);
    if(t.ms===260)botDelays++;
    else if(t.ms===520)trickHolds++;
    else throw new Error('Unexpected play delay: '+t.ms);
    t.fn();
  }
}
assert.equal(ownTurns,13);
assert.equal(botDelays,39);
assert.equal(trickHolds,13);
assert.equal(evalGame('state.taken.reduce((a,b)=>a+b,0)'),13);
assert.equal(evalGame('state.hands.every(h=>h.length===0)'),true);
assert.equal(evalGame('state.result.length'),4);
assert.equal(evalGame('state.scores.length'),4);
assert.equal(evalGame('state.bags.length'),4);
assert.equal(evalGame('state.result.every((r,p)=>r.tricks===state.taken[p]&&r.delta===state.scores[p])'),true);
assert.equal((nodes.get('scores').innerHTML.match(/solo-score/g)||[]).length,4);
assert.doesNotMatch(nodes.get('scores').innerHTML,/Your team|Opponents|Bing & Violet/);
evalGame('showResult()');
assert.match(nodes.get('modalContent').innerHTML,/Bing \(you\)/);
assert.match(nodes.get('modalContent').innerHTML,/Mason/);
assert.match(nodes.get('modalContent').innerHTML,/Violet/);
assert.match(nodes.get('modalContent').innerHTML,/Jade/);
assert.doesNotMatch(nodes.get('modalContent').innerHTML,/Your team|Opponents/);
// Each player's score and bag balance accumulate independently.
evalGame("closeModal();state.scores=[100,200,300,400];state.bags=[0,9,0,0];state.bids=[3,2,4,1];state.taken=[2,3,5,3];finishRound()");
assert.deepEqual(Array.from(evalGame('state.scores')),[70,121,341,412]);
assert.deepEqual(Array.from(evalGame('state.bags')),[0,0,1,2]);
evalGame('resetGame()');
assert.deepEqual(Array.from(evalGame('state.scores')),[0,0,0,0]);
assert.deepEqual(Array.from(evalGame('state.bags')),[0,0,0,0]);
assert(syncs>0);
console.log('PASS: full solo round through real UI controller; 39 fast bot turns, 13 trick holds, no redundant hand writes.');
