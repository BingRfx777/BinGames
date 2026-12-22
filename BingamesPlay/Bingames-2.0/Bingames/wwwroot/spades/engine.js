(function(root){
const suits=['♠','♥','♣','♦'], ranks=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
function deck(){return suits.flatMap(suit=>ranks.map((rank,i)=>({suit,rank,value:i+2,id:rank+suit})))}
function shuffled(cards=deck(),rand=Math.random){const a=cards.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function sortHand(h){return h.sort((a,b)=>suits.indexOf(a.suit)-suits.indexOf(b.suit)||b.value-a.value)}
function deal(rand=Math.random){const d=shuffled(deck(),rand);return Array.from({length:4},(_,i)=>sortHand(d.slice(i*13,(i+1)*13)))}
function legal(hand,trick,broken){if(!hand.length)return [];if(trick.length){const follow=hand.filter(c=>c.suit===trick[0].card.suit);return follow.length?follow:hand.slice()}if(!broken){const non=hand.filter(c=>c.suit!=='♠');if(non.length)return non}return hand.slice()}
function winner(trick){if(!trick.length)return null;const lead=trick[0].card.suit;const power=c=>c.suit==='♠'?100+c.value:c.suit===lead?c.value:0;return trick.reduce((best,entry)=>power(entry.card)>power(best.card)?entry:best)}
function bid(hand){let v=0;for(const s of suits){const h=hand.filter(c=>c.suit===s);if(s==='♠'){v+=h.filter(c=>c.value>=11).length;v+=Math.max(0,h.length-3)*.65;v+=h.some(c=>c.value===10)?.3:0}else{v+=h.some(c=>c.value===14)?1:0;v+=h.some(c=>c.value===13)&&h.length>=2?.65:0;v+=h.some(c=>c.value===12)&&h.length>=3?.25:0;if(h.length===0&&hand.filter(c=>c.suit==='♠').length>=2)v+=.4}}return Math.max(1,Math.min(8,Math.round(v)))}
function botPlay(state,p,random=Math.random){const valid=legal(state.hands[p],state.trick,state.broken);const sorted=valid.slice().sort((a,b)=>((a.suit==='♠'?20:0)+a.value)-((b.suit==='♠'?20:0)+b.value));const current=winner(state.trick);const winning=sorted.filter(c=>winner([...state.trick,{player:p,card:c}]).player===p);const ownNil=state.bids[p]===0||state.bids[p]==='blind';const partner=(p+2)%4;const partnerNil=state.bids[partner]===0||state.bids[partner]==='blind';if(state.difficulty==='casual'&&random()<.18)return valid[Math.floor(random()*valid.length)];if(ownNil&&state.taken[p]===0){if(!current)return sorted[0];const losing=sorted.filter(c=>!winning.includes(c));return losing.length?losing[losing.length-1]:sorted[0]}if(state.mode==='individual'){
  // No partner in Solo Play: pursue only this player's own bid, then avoid bags.
  const made=state.taken[p]>=(typeof state.bids[p]==='number'?state.bids[p]:0);
  if(made){if(!current)return sorted[0];const losing=sorted.filter(c=>!winning.includes(c));return losing.length?losing[losing.length-1]:sorted[0]}
  if(!current){const aces=sorted.filter(c=>c.value===14&&c.suit!=='♠');return aces[0]||sorted[sorted.length-1]}
  return winning[0]||sorted[0];
}if(current&&current.player===partner&&(!partnerNil||state.taken[partner]>0))return sorted[0];if(current&&current.player===partner&&partnerNil&&winning.length)return winning[0];if(current&&winning.length&&(state.trick.length===3||partnerNil))return winning[0];if(!current){const aces=sorted.filter(c=>c.value===14&&c.suit!=='♠');if(aces.length)return aces[0];return sorted[0]}if(winning.length)return winning[0];return sorted[0]}
function scoreTeam(bids,taken,oldBags){let contract=0,regular=0,nilScore=0;for(let i=0;i<2;i++){if(bids[i]==='blind'||bids[i]===0){const bonus=bids[i]==='blind'?200:100;nilScore+=taken[i]===0?bonus:-bonus;regular+=taken[i]}else{contract+=bids[i];regular+=taken[i]}}const made=regular>=contract;const over=made?regular-contract:0;const bags=oldBags+over;const penalty=Math.floor(bags/10)*100;return {contract,tricks:regular,made,over,nilScore,penalty,bags:bags%10,delta:(made?contract*10+over:-contract*10)+nilScore-penalty}}
// Individual variant uses the same bid, bag, and nil values, but never pools tricks.
function scoreIndividual(bid,taken,oldBags=0){
  const nil=bid===0||bid==='blind';
  const contract=nil?0:bid;
  const made=nil?taken===0:taken>=contract;
  const over=nil?taken:made?taken-contract:0;
  const nilScore=nil?(made?1:-1)*(bid==='blind'?200:100):0;
  const totalBags=oldBags+over;
  const penalty=Math.floor(totalBags/10)*100;
  const base=nil?nilScore:made?contract*10:-contract*10;
  return {contract,tricks:taken,made,over,nilScore,penalty,bags:totalBags%10,delta:base+over-penalty};
}
function individualWinner(scores,target=500){
  const high=Math.max(...scores);
  if(high<target||scores.filter(s=>s===high).length!==1)return null;
  return scores.indexOf(high);
}
const api={suits,ranks,deck,deal,legal,winner,bid,botPlay,scoreTeam,scoreIndividual,individualWinner};if(typeof module!=='undefined')module.exports=api;else root.Engine=api;
})(typeof window!=='undefined'?window:globalThis);
