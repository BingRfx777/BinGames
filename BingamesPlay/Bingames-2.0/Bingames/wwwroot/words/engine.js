(function(root){
'use strict';
const SIZE=15, MID=7;
const LETTERS={A:[9,1],B:[2,3],C:[3,3],D:[4,2],E:[12,1],F:[2,4],G:[3,2],H:[3,3],I:[8,1],J:[1,7],K:[1,5],L:[4,1],M:[2,3],N:[6,1],O:[8,1],P:[2,3],Q:[1,9],R:[6,1],S:[5,1],T:[6,1],U:[4,2],V:[2,4],W:[2,4],X:[1,7],Y:[2,4],Z:[1,9]};
const point=l=>LETTERS[l]?.[1]||0;
const key=(r,c,size=SIZE)=>r*size+c;
const row=(i,size=SIZE)=>Math.floor(i/size), col=(i,size=SIZE)=>i%size;
const inside=(r,c,size=SIZE)=>r>=0&&r<size&&c>=0&&c<size;
function layout(size,groups){
 const grid=Array(size*size).fill('');
 for(const [type,pairs] of Object.entries(groups))for(const [r,c] of pairs){
  for(const rr of new Set([r,size-1-r]))for(const cc of new Set([c,size-1-c]))grid[key(rr,cc,size)]=type;
 }
 const mid=Math.floor(size/2);grid[key(mid,mid,size)]='dw';return grid;
}
// Original 15x15 Classic: a symmetrical layout with scoring paths distinct from existing boards.
const premium=layout(15,{
 tw:[[0,0],[0,7],[7,0]],
 dw:[[1,1],[2,3],[3,2],[5,5]],
 tl:[[1,6],[6,1],[3,5],[5,3]],
 dl:[[0,4],[4,0],[2,6],[6,2],[4,7],[7,4],[6,6]]
});
const quickPremium=layout(13,{
 tw:[[0,6],[6,0]],
 dw:[[1,1],[3,3],[3,6],[6,3]],
 tl:[[2,2],[4,4],[1,5],[5,1]],
 dl:[[4,6],[6,4],[5,5],[2,4],[4,2]]
});
const royalePremium=layout(13,{
 tw:[[0,3],[3,0],[0,6]],
 dw:[[1,1],[2,5],[5,2],[4,4]],
 tl:[[1,4],[4,1],[3,6],[6,3]],
 dl:[[0,0],[0,1],[1,0],[2,2],[3,4],[4,3],[5,5]]
});
for(const [r,c] of [[0,2],[2,0],[1,5],[5,1],[3,3]])for(const rr of new Set([r,12-r]))for(const cc of new Set([c,12-c]))royalePremium[key(rr,cc,13)]='dw';
// Regal Gold follows the original generated purple-and-gold concept.
const regalPremium=layout(15,{
 tw:[[0,0]],
 dw:[[1,1],[1,7],[2,2],[3,3],[5,5],[6,6],[7,1]],
 tl:[[0,6],[2,5],[4,7],[5,2],[6,0],[7,4]],
 dl:[[0,3],[1,4],[3,0],[3,6],[4,4],[6,3]]
});
const TABLE_TYPES=Object.freeze({
 classic:Object.freeze({label:'Classic',size:15,mid:7,description:'15 × 15 balanced board, 100 tiles and a 40-point full-rack bonus.',bagLimit:100,quietLimit:6,fullRackBonus:40,premium:Object.freeze([...premium])}),
 quick:Object.freeze({label:'Quick Play',size:13,mid:6,description:'13 × 13 center-focused bonuses, 60 tiles and a shorter match.',bagLimit:60,quietLimit:4,fullRackBonus:40,premium:Object.freeze(quickPremium)}),
 royale:Object.freeze({label:'Royale',size:13,mid:6,description:'13 × 13 extra double-word squares and a 60-point full-rack bonus.',bagLimit:100,quietLimit:6,fullRackBonus:60,premium:Object.freeze(royalePremium)}),
 regal:Object.freeze({label:'Regal Gold',size:15,mid:7,description:'15 × 15 plum-and-gold board, original scoring pattern and a 40-point full-rack bonus.',bagLimit:100,quietLimit:6,fullRackBonus:40,premium:Object.freeze(regalPremium)})
});
const validTableType=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(TABLE_TYPES,id);
const tableRules=id=>TABLE_TYPES[validTableType(id)?id:'classic'];

function shuffle(a){const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;}
function makeBag(tableType='classic'){return shuffle(Object.entries(LETTERS).flatMap(([letter,[count]])=>Array(count).fill(letter))).slice(0,tableRules(tableType).bagLimit);}
function newState(mode='computer',tableType='classic'){
 tableType=validTableType(tableType)?tableType:'classic';
 const bag=makeBag(tableType),players=[{name:mode==='computer'?'You':'Player 1',rack:bag.splice(0,7),score:0},{name:mode==='computer'?'Bing AI':'Player 2',rack:bag.splice(0,7),score:0}];
 return {mode,tableType,bag,players,board:Array(tableRules(tableType).size**2).fill(null),current:0,history:[],turns:0,quiet:0,over:false,words:0,best:0};
}
function contiguous(board,r,c,dr,dc,size=SIZE){
 while(inside(r-dr,c-dc,size)&&board[key(r-dr,c-dc,size)]){r-=dr;c-=dc;}
 const cells=[];while(inside(r,c,size)&&board[key(r,c,size)]){cells.push(key(r,c,size));r+=dr;c+=dc;}return cells;
}
function assess(board,placements,dictionary,tableType='classic'){
 const rules=tableRules(tableType),premium=rules.premium,SIZE=rules.size,MID=rules.mid;
 const key=(r,c)=>r*SIZE+c,row=i=>Math.floor(i/SIZE),col=i=>i%SIZE,inside=(r,c)=>r>=0&&c>=0&&r<SIZE&&c<SIZE;
 if(board.length!==SIZE*SIZE)return {ok:false,message:'Board size does not match the selected game.'};
 if(!placements.length)return {ok:false,message:'Place at least one letter.'};
 const used=new Set(),combined=board.slice();
 for(const p of placements){
  if(!Number.isInteger(p.i)||p.i<0||p.i>=SIZE*SIZE||used.has(p.i)||board[p.i]||!LETTERS[p.letter])return {ok:false,message:'Each new tile must occupy an empty square.'};
  combined[p.i]=p.letter;used.add(p.i);
 }
 const sameRow=placements.every(p=>row(p.i)===row(placements[0].i)),sameCol=placements.every(p=>col(p.i)===col(placements[0].i));
 if(!sameRow&&!sameCol)return {ok:false,message:'Place your letters in one row or column.'};
 const opening=!board.some(Boolean);
 if(opening&&!used.has(key(MID,MID)))return {ok:false,message:'The first word must cross the center star.'};
 if(!opening&&!placements.some(p=>[[1,0],[-1,0],[0,1],[0,-1]].some(([dr,dc])=>inside(row(p.i)+dr,col(p.i)+dc)&&board[key(row(p.i)+dr,col(p.i)+dc)])))return {ok:false,message:'Connect your new letters to a word on the board.'};
 let dr=sameRow?0:1,dc=sameRow?1:0;
 if(placements.length===1){
  const p=placements[0];if(contiguous(combined,row(p.i),col(p.i),1,0,SIZE).length>contiguous(combined,row(p.i),col(p.i),0,1,SIZE).length){dr=1;dc=0;}
 }
 const main=contiguous(combined,row(placements[0].i),col(placements[0].i),dr,dc,SIZE);
 if(!placements.every(p=>main.includes(p.i)))return {ok:false,message:'There cannot be gaps between letters in your word.'};
 const words=[];
 if(main.length>1)words.push(main);
 for(const p of placements){const cross=contiguous(combined,row(p.i),col(p.i),dc,dr,SIZE);if(cross.length>1)words.push(cross);}
 if(!words.length)return {ok:false,message:'Words must have at least two letters.'};
 let sum=0;const result=[];
 for(const cells of words){
  const word=cells.map(i=>combined[i]).join('');
  if(!dictionary.has(word))return {ok:false,message:word+' is not in the game dictionary.',word};
  let subtotal=0,mult=1;
  for(const i of cells){let v=point(combined[i]);if(used.has(i)){if(premium[i]==='dl')v*=2;if(premium[i]==='tl')v*=3;if(premium[i]==='dw')mult*=2;if(premium[i]==='tw')mult*=3;}subtotal+=v;}
  const score=subtotal*mult;sum+=score;result.push({word,score});
 }
 const bonus=placements.length===7?rules.fullRackBonus:0;
 return {ok:true,score:sum+bonus,words:result,bonus};
}
function refill(player,bag){while(player.rack.length<7&&bag.length)player.rack.push(bag.shift());}
function conclude(s){
 if(s.quiet>=tableRules(s.tableType).quietLimit||(!s.bag.length&&s.players.some(p=>!p.rack.length))){s.over=true;return;}
 s.current=1-s.current;
}
function commit(s,placements,dictionary){
 const current=s.players[s.current],rack=[...current.rack];
 for(const p of placements){const i=rack.indexOf(p.letter);if(i<0)return {ok:false,message:'That tile is not in your rack.'};rack.splice(i,1);}
 const result=assess(s.board,placements,dictionary,s.tableType);if(!result.ok)return result;
 for(const p of placements)s.board[p.i]=p.letter;
 current.rack=rack;current.score+=result.score;refill(current,s.bag);
 s.history.unshift({player:current.name,word:result.words.map(w=>w.word).join(' + '),score:result.score});s.turns++;s.quiet=0;s.words+=result.words.length;s.best=Math.max(s.best,result.score);conclude(s);return result;
}
function skip(s,description='Pass'){
 s.history.unshift({player:s.players[s.current].name,word:description,score:0});s.turns++;s.quiet++;conclude(s);
}
function exchange(s,indices){
 const rack=s.players[s.current].rack;indices=[...new Set(indices)].filter(i=>i>=0&&i<rack.length).sort((a,b)=>b-a);
 if(!indices.length||s.bag.length<indices.length)return false;
 const removed=indices.map(i=>rack.splice(i,1)[0]);refill(s.players[s.current],s.bag);s.bag=shuffle([...s.bag,...removed]);skip(s,'Swapped '+removed.length+' tile'+(removed.length===1?'':'s'));return true;
}
function getAI(dictionary){
 const list=[...dictionary].filter(w=>w.length>=2&&w.length<=7&&!/[^A-Z]/.test(w));
 const indexed={};for(const w of list){for(const l of new Set(w)){(indexed[l]??=[]).push(w);}}
 return function find(s){
  const rules=tableRules(s.tableType),SIZE=rules.size,MID=rules.mid;
  const key=(r,c)=>r*SIZE+c,row=i=>Math.floor(i/SIZE),col=i=>i%SIZE,inside=(r,c)=>r>=0&&c>=0&&r<SIZE&&c<SIZE;
  const board=s.board,rack=s.players[s.current].rack;const counts={};for(const l of rack)counts[l]=(counts[l]||0)+1;
  let best=null,visited=0;const seen=new Set();
  function tryWord(w,r,c,dr,dc){
   if(!inside(r,c)||!inside(r+(w.length-1)*dr,c+(w.length-1)*dc))return;
   if(inside(r-dr,c-dc)&&board[key(r-dr,c-dc)])return;
   const er=r+w.length*dr,ec=c+w.length*dc;if(inside(er,ec)&&board[key(er,ec)])return;
   const id=key(r,c)+':'+dr+':'+w;if(seen.has(id))return;
   const needed={},placements=[];let overlap=false;
   for(let a=0;a<w.length;a++){
    const i=key(r+a*dr,c+a*dc),l=w[a];if(board[i]){if(board[i]!==l)return;overlap=true;continue;}
    needed[l]=(needed[l]||0)+1;if(needed[l]>(counts[l]||0))return;placements.push({i,letter:l});
   }
   if(!placements.length||placements.length>rack.length||(!overlap&&board.some(Boolean)))return;
   seen.add(id);const v=assess(board,placements,dictionary,s.tableType);if(v.ok&&(!best||v.score>best.score))best={placements,score:v.score,words:v.words};
  }
  let anchors=board.map((l,i)=>l?i:-1).filter(i=>i>=0);
  if(!anchors.length){for(const w of list){for(let offset=0;offset<w.length;offset++)tryWord(w,MID,MID-offset,0,1);}return best;}
  // Explore a randomized, bounded subset of occupied anchors so the UI remains responsive.
  anchors=shuffle(anchors).slice(0,28);
  for(const i of anchors){
   const l=board[i],candidates=indexed[l]||[];
   for(const w of candidates){for(let a=w.indexOf(l);a>=0;a=w.indexOf(l,a+1)){
     tryWord(w,row(i),col(i)-a,0,1);tryWord(w,row(i)-a,col(i),1,0);if(++visited>220000)return best;
   }}
  }
  return best;
 };
}
const api={SIZE,MID,LETTERS,point,key,row,col,inside,premium,TABLE_TYPES,validTableType,tableRules,shuffle,makeBag,newState,assess,commit,skip,exchange,getAI};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BingsWordGames=api;
})(typeof window==='undefined'?globalThis:window);
