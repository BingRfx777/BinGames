const assert=require('node:assert/strict');
const E=require('../../Bingames/wwwroot/words/engine.js');
global.window={};require('../../Bingames/wwwroot/words/words.js');
const dict=new Set(window.WORDS);
const blank=(type='classic')=>Array(E.tableRules(type).size**2).fill(null);
const line=(word,r,c,h=true,type='classic')=>[...word].map((letter,i)=>({letter,i:E.key(r+(h?0:i),c+(h?i:0),E.tableRules(type).size)}));
let b=blank();
assert.equal(E.assess(b,line('CAT',7,6),dict).ok,true);
assert.equal(E.assess(b,line('CAT',0,0),dict).ok,false);
assert.equal(E.assess(b,line('QZX',7,6),dict).ok,false);
let s=E.newState();s.players[0].rack=['C','A','T','S','R','E','N'];let result=E.commit(s,line('CAT',7,6),dict);assert.equal(result.ok,true);assert.equal(s.current,1);assert.equal(s.board[E.key(7,7)],'A');
assert.equal(E.assess(s.board,line('DOG',0,0),dict).ok,false);
let cross=[{i:E.key(6,7),letter:'B'},{i:E.key(8,7),letter:'T'}];assert.equal(E.assess(s.board,cross,dict).ok,true);
assert.equal(E.assess(s.board,cross,dict).words[0].word,'BAT');
assert.equal(dict.has('CATS'),true);assert.equal(dict.has('PLAYING'),true);
let before=s.players[1].rack.length+s.bag.length;assert.equal(E.exchange(s,[0,1]),true);assert.equal(s.players[1].rack.length+s.bag.length,before);
let aiState=E.newState();aiState.players[0].rack=['A','C','T','S','R','E','N'];let bot=E.getAI(dict);let move=bot(aiState);assert.ok(move);assert.equal(E.assess(aiState.board,move.placements,dict).ok,true);
E.commit(aiState,move.placements,dict);aiState.players[1].rack=['S','E','A','R','T','D','O'];move=bot(aiState);assert.ok(move);assert.equal(E.assess(aiState.board,move.placements,dict).ok,true);
for(let i=0;i<6;i++)E.skip(aiState);assert.ok(aiState.over);
console.log('All engine tests passed.');

assert.equal(E.newState('local','quick').bag.length,46);
assert.equal(E.newState('local','classic').bag.length,86);
assert.notDeepEqual(E.tableRules('quick').premium,E.tableRules('classic').premium);
assert.notDeepEqual(E.tableRules('royale').premium,E.tableRules('classic').premium);
const classic7=E.assess(blank(),line('PLAYING',7,4),dict,'classic');
const royale7=E.assess(blank('royale'),line('PLAYING',6,3,true,'royale'),dict,'royale');
assert.ok(classic7.ok&&royale7.ok);assert.equal(classic7.bonus,40);assert.equal(royale7.bonus,60);
const quick=E.newState('local','quick');for(let i=0;i<4;i++)E.skip(quick);assert.equal(quick.over,true);
const shared=require('../../Bingames/wwwroot/words/game-rules.json');assert.deepEqual(shared.tables,E.TABLE_TYPES);console.log('Board selection and board-specific scoring tests passed.');

assert.equal(E.SIZE,15);assert.equal(E.MID,7);
assert.equal(E.tableRules('classic').premium.length,225);
assert.equal(E.tableRules('quick').premium.length,169);
assert.equal(E.tableRules('royale').premium.length,169);
for(const type of Object.keys(E.TABLE_TYPES)){
 const rule=E.tableRules(type),s=E.newState('local',type);
 assert.equal(s.board.length,rule.size**2);
 const center=E.key(rule.mid,rule.mid,rule.size);
 assert.equal(rule.premium[center],'dw');
 assert.equal(E.assess(s.board,line('CAT',rule.mid,rule.mid-1,true,type),dict,type).ok,true);
 s.players[0].rack=['C','A','T','S','R','E','N'];const ai=E.getAI(dict)(s);assert.ok(ai);assert.ok(E.assess(s.board,ai.placements,dict,type).ok);
 for(let r=0;r<rule.size;r++)for(let c=0;c<rule.size;c++)assert.equal(rule.premium[E.key(r,c,rule.size)],rule.premium[E.key(rule.size-1-r,rule.size-1-c,rule.size)]);
}
console.log('Mixed 15×15 and 13×13 boards, symmetry, and AI tests passed.');

const regal=E.tableRules('regal');
assert.equal(regal.size,15);assert.equal(regal.premium.length,225);
const map=(r,c)=>regal.premium[E.key(r-1,c-1,regal.size)];
assert.equal(map(1,1),'tw');assert.equal(map(1,4),'dl');assert.equal(map(1,7),'tl');assert.equal(map(2,8),'dw');
assert.equal(map(8,8),'dw');assert.equal(map(15,15),'tw');
assert.notDeepEqual(regal.premium,E.tableRules('classic').premium);
console.log('Regal Gold concept placement and scoring verified.');
