/* Expert Spades: bounded information-set rollouts using only public cards and the
   player's own hand. Opponents' actual hidden hands are never read. */
(function(root,factory){
  const api=factory(typeof module!=='undefined'?require('./engine.js'):root.Engine);
  if(typeof module!=='undefined')module.exports=api;else root.ExpertAI=api;
})(typeof window!=='undefined'?window:globalThis,function(E){
  'use strict';
  const FULL_DECK=E.deck(), SUITS=E.suits;
  const SAMPLES=10, BID_SAMPLES=24;
  const isNil=b=>b===0||b==='blind'||b===-1;
  const normal=b=>typeof b==='number'&&b>0?b:0;
  const partnerOf=p=>(p+2)%4;
  const cardPower=c=>c.value+(c.suit==='♠'?20:0);
  const sum=a=>a.reduce((v,x)=>v+x,0);
  function power(c,lead){return c.suit==='♠'?100+c.value:c.suit===lead?c.value:0;}
  function winner(moves){const lead=moves[0].card.suit;let best=moves[0];for(let i=1;i<moves.length;i++)if(power(moves[i].card,lead)>power(best.card,lead))best=moves[i];return best;}
  function choices(hand,trick,broken){
    if(trick.length){const suit=trick[0].card.suit,follow=hand.filter(c=>c.suit===suit);return follow.length?follow:hand;}
    if(!broken){const non=hand.filter(c=>c.suit!=='♠');if(non.length)return non;}
    return hand;
  }
  function rndInt(random,n){return Math.min(n-1,Math.max(0,Math.floor(random()*n)));}
  function shuffled(list,random){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=rndInt(random,i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
  // Capture only the observations this player is allowed to know.
  function model(own,p,history,trick){
    const voids=Array.from({length:4},()=>new Set()),counts=[13,13,13,13],seen=new Set();
    let broken=false;
    for(const moves of [...(history||[]),trick]){
      if(!moves.length)continue;
      const lead=moves[0].card.suit;
      if(lead==='♠'&&!broken)for(const s of SUITS)if(s!=='♠')voids[moves[0].player].add(s);
      for(const m of moves){if(seen.has(m.card.id)||counts[m.player]<=0)return null;seen.add(m.card.id);counts[m.player]--;if(m.card.suit!==lead)voids[m.player].add(lead);if(m.card.suit==='♠')broken=true;}
    }
    if(counts[p]!==own.length||own.some(c=>seen.has(c.id)))return null;
    const ids=new Set(own.map(c=>c.id));
    const unseen=FULL_DECK.filter(c=>!seen.has(c.id)&&!ids.has(c.id));
    if(unseen.length!==sum(counts)-own.length)return null;
    const rows=unseen.map(c=>({card:c,allowed:[0,1,2,3].filter(s=>s!==p&&!voids[s].has(c.suit))}));
    if(rows.some(r=>!r.allowed.length))return null;
    return {p,own,counts,rows};
  }
  // Random allocations honour known voids and exact remaining hand sizes.
  // A bounded retry loop avoids pathological search or UI stalls.
  function sample(m,random){
    if(!m)return null;
    for(let attempt=0;attempt<18;attempt++){
      const remaining=m.counts.slice();remaining[m.p]=0;
      const hands=Array.from({length:4},()=>[]);hands[m.p]=m.own.slice();
      const rows=shuffled(m.rows,random).sort((a,b)=>a.allowed.length-b.allowed.length);
      let failed=false;
      for(const row of rows){
        const available=row.allowed.filter(p=>remaining[p]>0);
        if(!available.length){failed=true;break;}
        let r=random()*sum(available.map(p=>remaining[p])),seat=available[available.length-1];
        for(const p of available){r-=remaining[p];if(r<0){seat=p;break;}}
        hands[seat].push(row.card);remaining[seat]--;
      }
      if(!failed&&remaining.every(n=>n===0))return hands;
    }
    return null;
  }
  function weakest(cards){let best=cards[0];for(const c of cards)if(cardPower(c)<cardPower(best))best=c;return best;}
  function strongest(cards){let best=cards[0];for(const c of cards)if(cardPower(c)>cardPower(best))best=c;return best;}
  // A fast public-information policy for the simulated future moves.
  function policy(hand,p,trick,broken,bids,taken,team,maximise=false){
    const legal=choices(hand,trick,broken);
    if(legal.length===1)return legal[0];
    const partner=partnerOf(p),nil=isNil(bids[p])&&taken[p]===0,
          partnerNil=team&&isNil(bids[partner])&&taken[partner]===0;
    const needed=maximise?13:team?normal(bids[p])+normal(bids[partner])-taken[p]-taken[partner]:normal(bids[p])-taken[p];
    if(!trick.length){
      if(nil||needed<=0){
        // Prefer a low lead from a short suit to make future discards possible.
        let best=legal[0],bestScore=Infinity;
        for(const c of legal){const count=hand.filter(x=>x.suit===c.suit).length;const score=c.value+(c.suit==='♠'?9:0)+count*.45;if(score<bestScore){bestScore=score;best=c;}}
        return best;
      }
      const aces=legal.filter(c=>c.suit!=='♠'&&c.value===14);
      if(aces.length)return aces[0];
      const trumps=legal.filter(c=>c.suit==='♠');
      if(trumps.length>=3&&strongest(trumps).value>=12)return strongest(trumps);
      // Strong honors and short suits give the best opportunity to gain a trick.
      let best=legal[0],high=-Infinity;
      for(const c of legal){const count=hand.filter(x=>x.suit===c.suit).length;const v=c.value+Math.max(0,3-count)*.8-(c.suit==='♠'?2:0);if(v>high){high=v;best=c;}}
      return best;
    }
    const lead=trick[0].card.suit,cur=winner(trick),curPower=power(cur.card,lead);
    const win=legal.filter(c=>power(c,lead)>curPower),lose=legal.filter(c=>power(c,lead)<=curPower);
    if(nil)return lose.length?strongest(lose):weakest(legal);
    if(partnerNil&&cur.player===partner&&win.length)return weakest(win);
    if(team&&cur.player===partner&&!partnerNil)return needed<=0&&lose.length?strongest(lose):weakest(legal);
    if(needed<=0)return lose.length?strongest(lose):weakest(legal);
    if(win.length){
      // In fourth position a small winner is enough; earlier, a high trump or
      // honor is safer when the current winner can still be overtaken.
      if(trick.length===3)return weakest(win);
      const high=strongest(win),low=weakest(win);
      return high.value>=12&&high.suit===low.suit&&low.value<10?high:low;
    }
    return weakest(legal);
  }
  function playOut(hands,turn,trick,broken,bids,taken,team,forced,maximise=false){
    const h=hands.map(x=>x.slice()),t=taken.slice();let moves=trick.slice(),p=turn,first=true;
    let remaining=sum(h.map(x=>x.length));
    while(remaining>0){
      if(!h[p].length)return null;
      const card=first&&forced?forced:policy(h[p],p,moves,broken,bids,t,team,maximise);
      first=false;const at=h[p].findIndex(c=>c.id===card.id);if(at<0)return null;
      h[p].splice(at,1);remaining--;moves.push({player:p,card});if(card.suit==='♠')broken=true;
      if(moves.length===4){p=winner(moves).player;t[p]++;moves=[];}else p=(p+1)%4;
    }
    return moves.length?null:t;
  }
  function teamDelta(bids,taken,bag,i){
    return E.scoreTeam([bids[i]===-1?'blind':bids[i],bids[i+2]===-1?'blind':bids[i+2]],[taken[i],taken[i+2]],bag).delta;
  }
  function utility(taken,p,bids,bags,scores,team){
    if(team){const i=p%2,j=1-i;return teamDelta(bids,taken,bags[i]||0,i)-teamDelta(bids,taken,bags[j]||0,j);}
    const deltas=bids.map((bid,k)=>E.scoreIndividual(bid===-1?'blind':bid,taken[k],bags[k]||0).delta);
    const rivals=deltas.map((d,k)=>k===p?-Infinity:(scores[k]||0)+d);
    // Protect the own score but also account for the most competitive opponent.
    return deltas[p]-.4*(Math.max(...rivals)-Math.max(...scores.filter((_,k)=>k!==p),0));
  }
  function choose(state,p,random=Math.random){
    // Access ONLY this player's real hand. All other hands are simulated.
    const own=state.hands[p],trick=state.trick||[],legal=choices(own,trick,state.broken);
    if(legal.length===1)return legal[0];
    const team=state.mode!=='individual',bids=state.bids,taken=state.taken,bags=state.bags||[],scores=state.scores||[];
    const m=model(own,p,state.history||[],trick);
    const worlds=[];for(let i=0;i<SAMPLES;i++){const h=sample(m,random);if(h)worlds.push(h);}
    if(!worlds.length)return policy(own,p,trick,state.broken,bids,taken,team);
    let best=legal[0],bestValue=-Infinity;
    for(const c of legal){
      let value=0,count=0;
      for(const hands of worlds){const end=playOut(hands,p,trick,!!state.broken,bids,taken,team,c);if(end){value+=utility(end,p,bids,bags,scores,team);count++;}}
      if(count)value=value/count;else value=-Infinity;
      // Deterministic tie-breaker: don't spend more card strength than needed.
      value-=cardPower(c)*.0001;
      if(value>bestValue){bestValue=value;best=c;}
    }
    return best;
  }
  function bid(own,p=0,team=false,leader=0,random=Math.random){
    const m=model(own,p,[],[]),worlds=[];for(let i=0;i<BID_SAMPLES;i++){const h=sample(m,random);if(h)worlds.push(h);}
    if(!worlds.length)return E.bid(own);
    let best=1,bestValue=-Infinity;
    // Estimate a distribution of tricks by playing plausible deals.
    const forecasts=worlds.map(h=>{const bids=h.map(E.bid);return {h,bids,won:playOut(h,leader,[],false,bids,[0,0,0,0],team,null,true)};}).filter(x=>x.won);
    if(!forecasts.length)return E.bid(own);
    for(let b=1;b<=Math.min(13,E.bid(own)+3);b++){
      let value=0;
      for(const f of forecasts){
        const wins=f.won[p],over=Math.max(0,wins-b);
        // Avoid overbidding: a set contract is considerably more costly.
        value+=(wins>=b?10*b+over: -10*b)-Math.max(0,over)*1.7;
      }
      value/=forecasts.length;
      if(value>bestValue){bestValue=value;best=b;}
    }
    // Normal nil is considered only for a plausibly safe hand; never blind nil.
    const trumps=own.filter(c=>c.suit==='♠');
    const nilCandidate=trumps.length<=3&&trumps.every(c=>c.value<=11)&&own.every(c=>c.value!==14)&&own.filter(c=>c.value>=12).length<=2;
    if(nilCandidate){
      let successes=0;
      for(const f of forecasts){const bids=f.bids.slice();bids[p]=0;const won=playOut(f.h,leader,[],false,bids,[0,0,0,0],team,null);if(won&&won[p]===0)successes++;}
      const probability=successes/forecasts.length;
      if(probability>=.8&&200*probability-100>bestValue)return 0;
    }
    return best;
  }
  return {choose,bid,model,sample,policy};
});
