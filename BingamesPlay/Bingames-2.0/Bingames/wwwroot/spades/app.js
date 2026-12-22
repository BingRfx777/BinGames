const E=Engine,$=id=>document.getElementById(id),names=['Bing','Mason','Violet','Jade'],seatClass=['s','w','n','e'],suitNames={'♠':'Spades','♥':'Hearts','♣':'Clubs','♦':'Diamonds'},state={mode:'individual',round:1,scores:[0,0,0,0],bags:[0,0,0,0],difficulty:'expert',sound:false,phase:'hidden',logs:[],epoch:0};
let timer=null,audio=null,pendingBid=null,modalType=null,lastFocus=null;
const BOT_DELAY_MS=260,TRICK_HOLD_MS=520,RESULT_PAUSE_MS=270;
const bidLabel=b=>b===null?'—':b==='blind'?'Blind nil':b===0?'Nil':String(b);
const name=p=>p===0?'You':names[p];
function log(message){state.logs.unshift(message);state.logs=state.logs.slice(0,30)}
function tone(win=false){if(!state.sound)return;try{audio ||=new (window.AudioContext||window.webkitAudioContext)(); if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=win?660:360;g.gain.setValueAtTime(.035,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.14);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.15)}catch{}}
function later(fn,ms){const epoch=state.epoch;clearTimeout(timer);timer=setTimeout(()=>{if(state.epoch===epoch)fn()},ms)}
function cardHTML(c){return '<div class="playing-card '+(['♥','♦'].includes(c.suit)?'red':'')+'"><div class="corner">'+c.rank+'<small>'+c.suit+'</small></div><div class="pip">'+c.suit+'</div><div class="corner bottom">'+c.rank+'<small>'+c.suit+'</small></div></div>'}
function hiddenHTML(){return '<div class="playing-card"><div class="pip">♠</div></div>'}
function render(){
 // Keep animation destinations in place if the sound setting changes mid-deal.
 if(state.phase==='dealing'&&DealAnimation.active){
   $('sound').textContent=state.sound?'♪ Sound on':'♪ Sound off';
   $('sound').classList.toggle('sound-enabled',state.sound);
   $('sound').setAttribute('aria-pressed',state.sound);
   return;
 }
 const trickMarkup=state.trick.map(({player,card})=>'<div class="trick-card pos'+player+(state.winningPlayer===player?' winner':'')+'" data-card-id="'+card.id+'" data-seat="'+player+'">'+cardHTML(card)+'</div>').join('');
 const motionEnabled=!['dealing','hidden','bid'].includes(state.phase);
 const motionBefore=motionEnabled&&RenderCache.changed($('trick'),trickMarkup)?TrickAnimation.capture():null;
 $('roundNo').textContent=state.round; $('aiLevel').textContent=state.difficulty[0].toUpperCase()+state.difficulty.slice(1);
 $('trickNo').textContent='Trick '+Math.min(13,state.trickNumber)+' of 13';
 $('ownBid').textContent=bidLabel(state.bids[0]);
 $('ownTricks').textContent=state.taken[0];
 $('broken').textContent=state.broken?'Broken':'Unbroken';
 $('broken').className=state.broken?'on':'';
 $('lead').textContent=state.trick.length?state.trick[0].card.suit+' '+suitNames[state.trick[0].card.suit]:'—';
 $('sound').textContent=state.sound?'♪ Sound on':'♪ Sound off';$('sound').classList.toggle('sound-enabled',state.sound);$('sound').setAttribute('aria-pressed',state.sound);
 RenderCache.write($('seats'),names.map((n,p)=>'<div class="seat seat-'+seatClass[p]+(state.phase==='play'&&state.turn===p?' active':'')+'"><div class="avatar">'+(p===0?'B':p===2?'V':p===1?'M':'J')+'</div><div><div class="seat-name">'+(p===0?'Bing <span>· You</span>':n)+'</div><div class="seat-stat">Bid '+bidLabel(state.bids[p])+' · '+state.taken[p]+' won</div></div>'+(p===0?'':'<div class="opponent-cards" aria-label="'+state.hands[p].length+' cards">'+Array.from({length:Math.min(state.hands[p].length,8)},()=>'<span class="back-mini"></span>').join('')+'</div>')+'</div>').join(''));
 const status=$('tableStatus');
 if(state.phase==='dealing'){RenderCache.write(status,'<strong>Dealing cards…</strong><small>A fresh hand for every player</small>');status.style.display='block'}
 else if(state.phase==='hidden'){RenderCache.write(status,'<div class="spade">♠</div><strong>Make your move</strong><small>Reveal your hand or bid blind nil</small>');status.style.display='block'}
 else if(state.phase==='bid'){RenderCache.write(status,'<div class="spade">♠</div><strong>Place your bid</strong><small>How many tricks will you take?</small>');status.style.display='block'}
 else if(state.phase==='result'){RenderCache.write(status,'<div class="spade">♠</div><strong>Round complete</strong><small>Review your score</small>');status.style.display='block'}
 else if(!state.trick.length){RenderCache.write(status,'<div class="spade">♠</div><strong>'+(state.turn===0?'Your lead':name(state.turn)+' leads')+'</strong><small>Trick '+state.trickNumber+' of 13</small>');status.style.display='block'}
 else{status.style.display='none'}
 RenderCache.write($('trick'),trickMarkup);
 $('handCount').textContent=state.hands[0].length+' cards';
 const canPlay=state.phase==='play'&&state.turn===0,valid=canPlay?E.legal(state.hands[0],state.trick,state.broken):[];
 RenderCache.write($('hand'),state.hands[0].map((c,i)=>['hidden','dealing'].includes(state.phase)?'<div class="hand-card hidden-card">'+hiddenHTML()+'</div>':'<button class="hand-card '+(state.phase==='bid'?'preview ':valid.includes(c)?'legal':'')+'" data-card="'+i+'" data-card-id="'+c.id+'" aria-label="'+c.rank+' of '+suitNames[c.suit]+'" '+(valid.includes(c)?'':'disabled')+'>'+cardHTML(c)+'</button>').join(''));
 $('hand').querySelectorAll('[data-card]').forEach(el=>el.onclick=()=>playCard(0,state.hands[0][Number(el.dataset.card)]));
 let a='';
 if(state.phase==='dealing') a='<div class="action-text"><strong>Dealing your hand…</strong></div><button class="ghost" id="skipDeal">Skip animation</button>';
 else if(state.phase==='hidden') a='<div class="action-text"><strong>Before you look:</strong> Blind nil earns 200 if you win no tricks.</div><div class="bid-controls"><button class="ghost" id="blind">Blind nil</button><button class="gold-btn" id="reveal">Reveal hand</button></div>';
 else if(state.phase==='bid'){a='<div class="action-text"><strong>Choose your bid</strong> · Suggested: '+bidLabel(state.suggestedBid??E.bid(state.hands[0]))+'</div><div class="bid-controls">'+Array.from({length:13},(_,i)=>'<button class="bid-num '+(pendingBid===i+1?'selected':'')+'" data-bid="'+(i+1)+'">'+(i+1)+'</button>').join('')+'<button class="bid-num bid-nil '+(pendingBid===0?'selected':'')+'" data-bid="0">Nil</button><button id="confirmBid" class="gold-btn" '+(pendingBid===null?'disabled':'')+'>Bid</button></div>'}
 else if(state.phase==='play'){a='<div class="action-text">'+(canPlay?'<strong>Your turn.</strong> '+(state.trick.length?'Follow '+suitNames[state.trick[0].card.suit]+' if possible.':state.broken?'Choose any card to lead.':'Lead any non-spade unless you only have spades.'):'<strong>'+name(state.turn)+' is playing…</strong>')+'</div>'}
 else if(state.phase==='collect')a='<div class="action-text last-winner"><strong>'+name(state.winningPlayer)+(state.winningPlayer===0?' win':' wins')+' the trick.</strong></div>';
 else if(state.phase==='result')a='<div class="action-text"><strong>Round complete.</strong></div><button id="showResult" class="gold-btn">View round results</button>';
 RenderCache.write($('actions'),a);
 if($('skipDeal'))$('skipDeal').onclick=()=>DealAnimation.skip();
 if($('blind'))$('blind').onclick=()=>{openModal('blind','Bid blind nil?', '<p>Commit to taking zero tricks before looking at your cards. A successful blind nil is worth 200 points; losing even one trick costs 200 points.</p>', '<button class="ghost" data-close>Cancel</button><button class="gold-btn" id="commitBlind">Bid blind nil</button>');$('commitBlind').onclick=()=>{closeModal();submitBid('blind')}};
 if($('reveal'))$('reveal').onclick=()=>{state.phase='bid';state.suggestedBid=state.difficulty==='expert'?ExpertAI.bid(state.hands[0],0,false,state.turn):E.bid(state.hands[0]);render()};
 $('actions').querySelectorAll('[data-bid]').forEach(el=>el.onclick=()=>{pendingBid=Number(el.dataset.bid);render()});
 if($('confirmBid'))$('confirmBid').onclick=()=>{if(pendingBid!==null)submitBid(pendingBid)};
 if($('showResult'))$('showResult').onclick=showResult;
 RenderCache.write($('scores'),names.map((n,p)=>'<div class="score-team solo-score '+(p===0?'ours':'')+'"><div class="score-row"><div class="team-name">'+n+(p===0?'<span>You</span>':'<span>Computer</span>')+'</div><div class="score-number">'+state.scores[p]+'</div></div><div class="progress"><i style="width:'+Math.max(0,Math.min(100,state.scores[p]/5))+'%"></i></div><div class="score-metrics"><span>Bid<b>'+bidLabel(state.bids[p])+'</b></span><span>Tricks<b>'+state.taken[p]+'</b></span><span>Bags<b>'+state.bags[p]+'</b></span></div></div>').join(''));
 RenderCache.write($('log'),state.logs.map(l=>'<li>'+l+'</li>').join(''));
 if(motionBefore)TrickAnimation.sync(motionBefore);else if(!motionEnabled)TrickAnimation.cancel();
}
function startRound(){
 clearTimeout(timer);DealAnimation.cancel();TrickAnimation.cancel();state.epoch++;const epoch=state.epoch;
 state.hands=E.deal();state.bids=[null,null,null,null];state.taken=[0,0,0,0];state.history=[];state.trick=[];state.trickNumber=1;state.broken=false;state.turn=(state.round-1)%4;state.winningPlayer=null;state.phase='dealing';state.result=null;state.suggestedBid=null;pendingBid=null;
 log('Round '+state.round+' — a fresh hand is dealt.');render();
 DealAnimation.play({onFinish:()=>{if(state.epoch!==epoch)return;state.phase='hidden';render()}});
}
function submitBid(b){if(!['bid','hidden'].includes(state.phase))return;state.bids[0]=b;for(let p=1;p<4;p++)state.bids[p]=state.difficulty==='expert'?ExpertAI.bid(state.hands[p],p,false,state.turn):E.bid(state.hands[p]);state.phase='play';log('Bids placed: '+names.map((n,i)=>n+' '+bidLabel(state.bids[i])).join(' · '));tone();render();advance()}
function advance(){if(state.phase!=='play')return;if(state.turn!==0)later(()=>{const p=state.turn;playCard(p,state.difficulty==='expert'?ExpertAI.choose(state,p):E.botPlay(state,p))},BOT_DELAY_MS)}
function playCard(p,c){if(state.phase!=='play'||p!==state.turn||!c||!E.legal(state.hands[p],state.trick,state.broken).includes(c))return;state.hands[p].splice(state.hands[p].indexOf(c),1);state.trick.push({player:p,card:c});if(c.suit==='♠'&&!state.broken){state.broken=true;log('Spades are broken.')}tone();if(state.trick.length===4){state.history.push(state.trick.slice());const w=E.winner(state.trick).player;state.winningPlayer=w;state.taken[w]++;state.phase='collect';log(name(w)+(w===0?' won':' won')+' trick '+state.trickNumber+'.');tone(w===0);render();later(()=>{if(state.trickNumber===13){finishRound();return}state.turn=w;state.trick=[];state.trickNumber++;state.winningPlayer=null;state.phase='play';render();advance()},TRICK_HOLD_MS)}else{state.turn=(p+1)%4;render();advance()}}
function finishRound(){
 const results=names.map((_,p)=>E.scoreIndividual(state.bids[p],state.taken[p],state.bags[p]));
 results.forEach((r,p)=>{state.scores[p]+=r.delta;state.bags[p]=r.bags});
 state.result=results;state.phase='result';state.trick=[];state.winningPlayer=null;
 const fmt=n=>(n>0?'+':'')+n;
 log('Round '+state.round+' scored: '+names.map((n,p)=>n+' '+fmt(results[p].delta)).join(' · ')+'.');
 render();later(()=>{if(!modalType)showResult()},RESULT_PAUSE_MS);
}
function gameOver(){return E.individualWinner(state.scores)!==null}
function showResult(){
 if(!state.result)return;
 const winner=E.individualWinner(state.scores),over=winner!==null;
 const fmt=n=>(n>0?'+':'')+n;
 const rows=state.result.map((r,p)=>{
  const detail=[r.made?'Made':'Set',r.over?r.over+' bag'+(r.over===1?'':'s'):'',r.nilScore?'Nil '+fmt(r.nilScore):'',r.penalty?'Bag penalty −'+r.penalty:''].filter(Boolean).join(' · ');
  return '<tr class="'+(p===0?'your-result':'')+'"><td><strong>'+names[p]+(p===0?' (you)':'')+'</strong><small>'+detail+'</small></td><td>'+bidLabel(state.bids[p])+'</td><td>'+r.tricks+'</td><td>'+fmt(r.delta)+'</td><td><strong>'+state.scores[p]+'</strong></td></tr>';
 }).join('');
 const message=over?(winner===0?'Congratulations, Bing! You win the match.':names[winner]+' wins the match. Try another game!'):'Each player’s individual bid, tricks, bags, and score have been updated.';
 const body='<p>'+message+'</p><div class="solo-result-scroll"><table class="round-result solo-round-result"><thead><tr><th>Player</th><th>Bid</th><th>Won</th><th>Round</th><th>Total</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
 openModal('result',over?'Match complete':'Round '+state.round+' results',body,'<button class="ghost" data-close>Review table</button><button class="gold-btn" id="next">'+(over?'Play again':'Next round')+'</button>');
 $('next').onclick=()=>{closeModal();if(over)resetGame();else{state.round++;startRound()}};
}
function resetGame(){state.round=1;state.scores=[0,0,0,0];state.bags=[0,0,0,0];state.logs=[];startRound()}
function openModal(type,title,body,actions){lastFocus=document.activeElement;modalType=type;$('modalContent').innerHTML='<h2 id="modalTitle">'+title+'</h2>'+body+'<div class="modal-actions">'+actions+'</div>';$('modal').classList.add('show');$('modalContent').querySelectorAll('[data-close]').forEach(b=>b.onclick=closeModal);$('modalContent').querySelector('button')?.focus()}
function closeModal(){$('modal').classList.remove('show');modalType=null; if(lastFocus?.isConnected)lastFocus.focus()}
$('modal').addEventListener('click',e=>{if(e.target===$('modal'))closeModal()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modalType)closeModal();if(e.key==='Tab'&&modalType){const all=Array.from($('modalContent').querySelectorAll('button:not([disabled]),select,a[href]'));if(all.length){const first=all[0],last=all[all.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}});
$('sound').onclick=()=>{state.sound=!state.sound;render();tone()};
$('rules').onclick=()=>openModal('rules','How to play Solo Spades','<p>You compete individually against Mason, Violet and Jade. Every player receives 13 cards; there are no partners.</p><ul><li><strong>Bid:</strong> Predict how many tricks you personally expect to win.</li><li><strong>Play:</strong> Follow the leading suit when possible. If you cannot follow, play any card. The highest spade wins; otherwise the highest card in the leading suit wins.</li><li><strong>Breaking spades:</strong> You cannot lead a spade until one has been played off-suit, unless you hold only spades.</li><li><strong>Scoring:</strong> Meet your own bid to earn 10 points per bid plus 1 per extra trick; miss it and lose 10 points per bid. Extra tricks are bags, and every 10 bags costs 100 points.</li><li><strong>Nil:</strong> Take zero tricks for +100 points or lose 100. Blind nil is +200 or −200, declared before revealing your hand. Tricks won during a failed nil count as your own bags (+1 per trick before bag penalties).</li><li><strong>Win:</strong> The first unique leader to reach 500 points wins. Ties continue until one player leads.</li></ul>','<button class="gold-btn" data-close>Got it</button>');
$('newGame').onclick=()=>{let choice=state.difficulty;openModal('new','Start a new game','<p>Choose computer difficulty. Starting a new match resets the current scores and hand.</p><div class="difficulty"><button class="ghost '+(choice==='casual'?'selected':'')+'" data-level="casual">Casual</button><button class="ghost '+(choice==='standard'?'selected':'')+'" data-level="standard">Standard</button><button class="ghost '+(choice==='expert'?'selected':'')+'" data-level="expert">Expert</button></div>','<button class="ghost" data-close>Cancel</button><button class="gold-btn" id="startNew">Start game</button>');$('modalContent').querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{choice=b.dataset.level;$('modalContent').querySelectorAll('[data-level]').forEach(x=>x.classList.toggle('selected',x.dataset.level===choice))});$('startNew').onclick=()=>{state.difficulty=choice;closeModal();resetGame()}};
startRound();
