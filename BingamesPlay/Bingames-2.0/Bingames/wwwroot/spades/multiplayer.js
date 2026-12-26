'use strict';
const $=id=>document.getElementById(id), E=Engine;
const seatClass=['s','w','n','e'],suitNames={'♠':'Spades','♥':'Hearts','♣':'Clubs','♦':'Diamonds'};
let session=null,state=null,pending=null,busy=false,polling=false,onlineTimer=null,viewRevision=-1,sessionEpoch=0,dealing=false;
const STORAGE='bingspades-room-v1';
const LIVE_POLL_MS=220,IDLE_POLL_MS=550,DIRECTORY_POLL_MS=2500;
let openTables=[],directoryTimer=null,directoryLoading=false,directoryGeneration=0;
const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const bidLabel=b=>b==null?'—':b===-1?'Blind nil':b===0?'Nil':String(b);
const seatRelative=p=>(p-state.seat+4)%4;
const name=p=>p===state.seat?'You':state.players[p].name;
function error(text){for(const id of ['lobbyError','roomError','gameError'])$(id).textContent='';if(text)$(state?(state.phase==='lobby'?'roomError':'gameError'):'lobbyError').textContent=text}
function status(text){$('netStatus').textContent=text;$('roomConnection').textContent=text}
function getSession(){try{return JSON.parse(sessionStorage.getItem(STORAGE))}catch{return null}}
function setSession(s){session=s;sessionEpoch++;if(s)stopDirectory();try{if(s)sessionStorage.setItem(STORAGE,JSON.stringify(s));else sessionStorage.removeItem(STORAGE)}catch{}}
async function request(path,body,auth=session?.token){
 if(location.protocol==='file:')throw new Error('Run BingSpades in Visual Studio with Ctrl+F5 to use multiplayer.');
 const options={method:body===undefined?'GET':'POST',cache:'no-store',headers:{}};
 if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 if(auth)options.headers['X-Room-Token']=auth;
 let response;try{response=await fetch('/api/rooms'+path,options)}catch{throw new Error('Cannot reach the game server. Check your connection and try again.')}
 let data;try{data=await response.json()}catch{throw new Error('Multiplayer requires the ASP.NET Core BingSpades server. Run the Visual Studio project.')}
 if(!response.ok){const err=new Error(data.error||'The server rejected the request.');err.status=response.status;throw err}
 return data;
}
function setDirectoryStatus(message){
 if($('directoryStatus').textContent!==message)$('directoryStatus').textContent=message;
}
function updateJoinButton(){
 $('joinTable').disabled=busy||!openTables.some(t=>t.id===$('joinRoom').value);
 $('joinRoom').disabled=openTables.length===0||busy;
}
function showDirectory(tables){
 const select=$('joinRoom'),previous=select.value;
 // The internal ID is used only for API routing. Players see a table name and
 // seat availability, never an access code or any other player's session token.
 openTables=Array.isArray(tables)?tables.filter(t=>t&&typeof t.id==='string'&&typeof t.name==='string'&&Number.isInteger(t.players)&&Number.isInteger(t.capacity)&&t.players>0&&t.players<t.capacity):[];
 const options=openTables.length
   ? '<option value="">Choose a table</option>'+openTables.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+' · '+t.players+'/'+t.capacity+' players</option>').join('')
   : '<option value="">No open tables</option>';
 RenderCache.write(select,options);
 select.value=openTables.some(t=>t.id===previous)?previous:openTables.length===1?openTables[0].id:'';
 setDirectoryStatus(openTables.length?openTables.length+(openTables.length===1?' table available.':' tables available.'):'No open tables yet. Create one, or wait for another player.');
 updateJoinButton();
}
async function refreshDirectory(){
 if(session||directoryLoading)return;
 const generation=directoryGeneration;directoryLoading=true;
 $('refreshTables').disabled=true;
 try{
   const tables=await request('/open',undefined,null);
   if(!session&&generation===directoryGeneration)showDirectory(tables);
 }catch(e){
   if(!session&&generation===directoryGeneration){showDirectory([]);setDirectoryStatus(e.message);}
 }finally{
   directoryLoading=false;
   $('refreshTables').disabled=false;
 }
}
function stopDirectory(){directoryGeneration++;clearTimeout(directoryTimer);directoryTimer=null;}
function startDirectory(){
 stopDirectory();showDirectory([]);setDirectoryStatus('Finding open tables…');const generation=directoryGeneration;
 const tick=async()=>{
   if(session||generation!==directoryGeneration)return;
   await refreshDirectory();
   if(!session&&generation===directoryGeneration&&location.protocol!=='file:')directoryTimer=setTimeout(tick,DIRECTORY_POLL_MS);
 };
 tick();
}
function accept(s){
 if(!s||s.code!==session?.code||s.revision<viewRevision)return;
 const changed=s.revision!==viewRevision||!state,oldRound=state?.round,oldPhase=state?.phase;
 // Animate only a fresh hand that the player hasn't revealed or bid on.
 // Network polling updates the state without replaying the visual transition.
 const fresh=s.phase==='bid'&&!s.revealed&&s.players[s.seat].bid==null&&
   (!state||oldPhase==='lobby'||oldPhase==='result'||oldRound!==s.round);
 if(fresh){DealAnimation.cancel();TrickAnimation.cancel();dealing=true}
 state=s;viewRevision=s.revision;
 if(oldRound!==s.round||oldPhase!==s.phase)pending=null;
 if(changed)render();
 if(fresh){
   const epoch=sessionEpoch;
   DealAnimation.play({onFinish:()=>{if(epoch!==sessionEpoch)return;dealing=false;render()}});
 }
 status('Connected');
}
async function enter(path,body){
 if(busy)return;busy=true;error('');updateJoinButton();
 try{const r=await request(path,AvatarProfile.get()==='initial'?body:{...body,avatar:AvatarProfile.get()},null);setSession({code:r.code,token:r.token});viewRevision=-1;busy=false;accept(r.state);startPolling()}
 catch(e){error(e.message);refreshDirectory()}
 finally{busy=false;if(!session)updateJoinButton()}
}
async function refresh(){
 if(!session||polling||busy)return;
 const epoch=sessionEpoch;polling=true;
 try{const s=await request('/'+session.code+'/state');if(epoch!==sessionEpoch||busy)return;accept(s)}
 catch(e){if(epoch!==sessionEpoch)return;if(e.status===401||e.status===404){resetLobby();error(e.message)}else{status('Reconnecting…');error(e.message)}}
 finally{polling=false}
}
function startPolling(){
 clearTimeout(onlineTimer);
 const epoch=sessionEpoch;
 const delay=()=>state&&['play','collect'].includes(state.phase)?LIVE_POLL_MS:IDLE_POLL_MS;
 const tick=async()=>{
   if(!session||epoch!==sessionEpoch)return;
   await refresh();
   if(session&&epoch===sessionEpoch)onlineTimer=setTimeout(tick,delay());
 };
 onlineTimer=setTimeout(tick,delay());
}
async function act(action,body={}){
 if(!session||busy||(dealing&&action!=='leave'))return;
 // Guard double taps, but avoid rebuilding the entire hand before the server
 // acknowledges the move. Its exact on-screen position remains available.
 busy=true;error('');const epoch=sessionEpoch;
 const selected=action==='play'?[...$('hand').querySelectorAll('[data-card]')].find(el=>el.dataset.card===body.cardId):null;
 selected?.classList.add('awaiting-play');
 $('hand').setAttribute('aria-busy','true');$('actions').setAttribute('aria-busy','true');
 try{
   const s=await request('/'+session.code+'/'+action,body);
   if(epoch!==sessionEpoch)return;
   busy=false;
   if(action==='leave'){resetLobby();return;}
   accept(s);
 }catch(e){
   if(epoch!==sessionEpoch)return;
   busy=false;
   if(e.status===401||e.status===404){resetLobby();error(e.message)}else{error(e.message);render()}
 }finally{
   selected?.classList.remove('awaiting-play');
   if(epoch===sessionEpoch){
     busy=false;$('hand').setAttribute('aria-busy','false');$('actions').setAttribute('aria-busy','false');
   }
 }
}
function resetLobby(){
 DealAnimation.cancel();TrickAnimation.cancel();dealing=false;clearTimeout(onlineTimer);busy=false;
 $('hand').setAttribute('aria-busy','false');$('actions').setAttribute('aria-busy','false');
 setSession(null);state=null;pending=null;viewRevision=-1;render();startDirectory();
}
function bind(id,fn){const el=$(id);if(el)el.onclick=fn}
$('createForm').onsubmit=e=>{e.preventDefault();enter('/create',{name:$('hostName').value.trim()})};
$('joinRoom').onchange=updateJoinButton;
$('refreshTables').onclick=()=>refreshDirectory();
$('joinForm').onsubmit=e=>{
 e.preventDefault();
 const selected=openTables.find(t=>t.id===$('joinRoom').value);
 if(!selected){error('Choose an available table.');refreshDirectory();return;}
 enter('/'+encodeURIComponent(selected.id)+'/join',{name:$('joinName').value.trim()});
};
$('startRoom').onclick=()=>act('start');$('leave').onclick=()=>{if(confirm('Leave this table? A computer will take your seat if the match is in progress.'))act('leave')};
$('home').onclick=e=>{if(session){e.preventDefault();if(confirm('Leave this table and return home?')){request('/'+session.code+'/leave',{}).catch(()=>{}).finally(()=>{resetLobby();location.href='index.html'})}}};
function cardHTML(c){return '<div class="playing-card '+(['♥','♦'].includes(c.suit)?'red':'')+'"><div class="corner">'+esc(c.rank)+'<small>'+esc(c.suit)+'</small></div><div class="pip">'+esc(c.suit)+'</div><div class="corner bottom">'+esc(c.rank)+'<small>'+esc(c.suit)+'</small></div></div>'}
function render(){
 if(dealing&&DealAnimation.active)return;
 $('lobby').hidden=!!state;$('leave').hidden=!state;$('roomView').hidden=!state||state.phase!=='lobby';$('onlineGame').hidden=!state||state.phase==='lobby';$('roomBanner').hidden=!state||state.phase==='lobby';
 if(!state){TrickAnimation.cancel();return;}
 const s=state,isHost=s.host===s.seat,me=s.players[s.seat];
 $('roomTitle').textContent=s.tableName||'Open table';$('gameTable').textContent=s.tableName||'Multiplayer table';
 if(s.phase==='lobby'){
   TrickAnimation.cancel();
   RenderCache.write($('roomPlayers'),[0,2,1,3].map(p=>{const u=s.players[p];return '<div class="player-tile">'+AvatarProfile.markup(u.avatar,u.human?u.name.charAt(0).toUpperCase():'♠')+'<div><b>'+(u.human?esc(u.name)+(p===s.seat?' (You)':''):'Open seat')+'</b><small>'+(u.human?(u.host?'Host':'Player'):'Computer if unfilled')+' · Team '+(p%2+1)+'</small></div></div>'}).join(''));
   const count=s.players.filter(p=>p.human).length;
   $('roomInfo').textContent=count+' of 4 players joined. '+(isHost?'Start whenever you are ready; computers fill open seats.':'Waiting for the host to start the match.');
   $('startRoom').hidden=!isHost;$('startRoom').disabled=busy;
   return;
 }
 const trickMarkup=s.trick.map(({player,card})=>'<div class="trick-card pos'+seatRelative(player)+(s.winningPlayer===player?' winner':'')+'" data-card-id="'+esc(card.id)+'" data-seat="'+seatRelative(player)+'">'+cardHTML(card)+'</div>').join('');
 const motionEnabled=!dealing&&s.phase!=='bid';
 const motionBefore=motionEnabled&&RenderCache.changed($('trick'),trickMarkup)?TrickAnimation.capture():null;
 $('roundNo').textContent=s.round;$('trickNo').textContent='Trick '+Math.min(13,s.trickNumber)+' of 13';$('ownBid').textContent=bidLabel(me.bid);$('ownTricks').textContent=me.taken;
 $('broken').textContent=s.broken?'Broken':'Unbroken';$('broken').className=s.broken?'on':'';$('lead').textContent=s.trick.length?s.trick[0].card.suit+' '+suitNames[s.trick[0].card.suit]:'—';
 RenderCache.write($('seats'),s.players.map((u,p)=>{const r=seatRelative(p);return '<div class="seat seat-'+seatClass[r]+(s.phase==='play'&&s.turn===p?' active':'')+'">'+AvatarProfile.markup(u.avatar,u.name.charAt(0).toUpperCase())+'<div><div class="seat-name">'+esc(u.name)+(r===0?' <span>· You</span>':r===2?' <span>· Partner</span>':'')+'</div><div class="seat-stat">Bid '+bidLabel(u.bid)+' · '+u.taken+' won</div></div>'+(r===0?'':'<div class="opponent-cards" aria-label="'+u.cards+' cards">'+Array.from({length:Math.min(u.cards,8)},()=>'<span class="back-mini"></span>').join('')+'</div>')+'</div>'}).join(''));
 const canPlay=s.phase==='play'&&s.turn===s.seat;
 const tableStatus=$('tableStatus');tableStatus.style.display=s.trick.length?'none':'block';
 let title='',sub='';
 if(dealing){title='Dealing cards…';sub='A fresh hand for every player'}
 else if(s.phase==='bid'){title=me.bid!==null?'Bids in':'Place your bid';sub=me.bid!==null?'Waiting for other players':s.revealed?'How many tricks will you take?':'Reveal or bid blind nil'}
 else if(s.phase==='result'){title=s.gameOver?'Match complete':'Round complete';sub='See the round scores below'}
 else{title=canPlay?'Your lead':name(s.turn)+' leads';sub='Trick '+s.trickNumber+' of 13'}
 RenderCache.write(tableStatus,(dealing?'':'<div class="spade">♠</div>')+'<strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small>');
 RenderCache.write($('trick'),trickMarkup);
 $('handCount').textContent=me.cards+' cards';
 RenderCache.write($('hand'),!s.revealed?Array.from({length:me.cards},()=>'<div class="hand-card hidden-card"><div class="playing-card"><div class="pip">♠</div></div></div>').join(''):s.hand.map(c=>'<button class="hand-card '+(s.phase==='bid'?'preview ':s.legal.includes(c.id)?'legal':'')+'" data-card="'+esc(c.id)+'" data-card-id="'+esc(c.id)+'" aria-label="'+esc(c.rank)+' of '+suitNames[c.suit]+'" '+(!busy&&canPlay&&s.legal.includes(c.id)?'':'disabled')+'>'+cardHTML(c)+'</button>').join(''));
 $('hand').querySelectorAll('[data-card]').forEach(el=>el.onclick=()=>act('play',{cardId:el.dataset.card}));
 let controls='';
 if(dealing)controls='<div class="action-text"><strong>Dealing your hand…</strong></div><button class="ghost" id="skipDeal">Skip animation</button>';
 else if(s.phase==='bid'&&me.bid==null&&!s.revealed)controls='<div class="action-text"><strong>Before you look:</strong> Bid blind nil for ±200 points.</div><div class="bid-controls"><button class="ghost" id="blind" '+(busy?'disabled':'')+'>Blind nil</button><button class="gold-btn" id="reveal" '+(busy?'disabled':'')+'>Reveal hand</button></div>';
 else if(s.phase==='bid'&&me.bid==null)controls='<div class="action-text"><strong>Choose your bid</strong> · Suggested: '+E.bid(s.hand)+'</div><div class="bid-controls">'+Array.from({length:13},(_,i)=>'<button class="bid-num '+(pending===i+1?'selected':'')+'" data-bid="'+(i+1)+'">'+(i+1)+'</button>').join('')+'<button class="bid-num bid-nil '+(pending===0?'selected':'')+'" data-bid="0">Nil</button><button class="gold-btn" id="confirmBid" '+(pending===null||busy?'disabled':'')+'>Bid</button></div>';
 else if(s.phase==='bid')controls='<div class="action-text"><strong>Bid: '+bidLabel(me.bid)+'</strong> · Waiting for '+s.players.filter(p=>p.bid==null).length+' other player(s).</div>';
 else if(s.phase==='play')controls='<div class="action-text">'+(canPlay?'<strong>Your turn.</strong> '+(s.trick.length?'Follow '+suitNames[s.trick[0].card.suit]+' if possible.':s.broken?'Choose a card to lead.':'Lead a non-spade unless you only have spades.'):'<strong>'+esc(name(s.turn))+' is playing…</strong>')+'</div>';
 else if(s.phase==='collect')controls='<div class="action-text"><strong>'+esc(name(s.winningPlayer))+(s.winningPlayer===s.seat?' win':' wins')+' the trick.</strong></div>';
 else if(s.phase==='result'){
   const ourTeam=s.seat%2,other=1-ourTeam;
   const result=s.results[ourTeam],op=s.results[other];
   const end=s.gameOver?(s.scores[ourTeam]>s.scores[other]?'Your team wins!':'Opponents win.'):('Round points: '+(result.delta>=0?'+':'')+result.delta+' / '+(op.delta>=0?'+':'')+op.delta);
   controls='<div class="action-text"><strong>'+esc(end)+'</strong> '+(!isHost?'Waiting for host.':'')+'</div><button id="resultInfo" class="ghost">Round details</button>'+(isHost?'<button class="gold-btn" id="nextRound" '+(busy?'disabled':'')+'>'+(s.gameOver?'Play again':'Next round')+'</button>':'')
 }
 RenderCache.write($('actions'),controls);
 bind('skipDeal',()=>DealAnimation.skip());
 bind('blind',()=>{if(confirm('Blind nil earns 200 points if you take no tricks; otherwise it costs 200. Bid before looking?'))act('bid',{bid:-1})});bind('reveal',()=>act('reveal'));
 $('actions').querySelectorAll('[data-bid]').forEach(el=>el.onclick=()=>{if(busy)return;pending=Number(el.dataset.bid);render()});bind('confirmBid',()=>{if(pending!==null)act('bid',{bid:pending})});bind('nextRound',()=>act('next'));
 bind('resultInfo',()=>{const our=s.seat%2,r=s.results;const describe=i=>'Contract '+r[i].contract+', tricks '+r[i].tricks+', nil '+r[i].nilScore+', bag penalty '+r[i].penalty+', points '+r[i].delta;alert('Your team: '+describe(our)+'\nOpponents: '+describe(1-our))});
 RenderCache.write($('scores'),[s.seat%2,1-s.seat%2].map((team,i)=>{const people=[s.players[team],s.players[team+2]],contract=people.every(p=>p.bid===null)?'—':people.reduce((n,p)=>n+Math.max(0,p.bid??0),0),tricks=people.reduce((n,p)=>n+p.taken,0);return '<div class="score-team '+(i===0?'ours':'')+'"><div class="score-row"><div class="team-name">'+(i===0?'Your team':'Opponents')+'<span>'+esc(people.map(p=>p.name).join(' & '))+'</span></div><div class="score-number">'+s.scores[team]+'</div></div><div class="progress"><i style="width:'+Math.max(0,Math.min(100,s.scores[team]/5))+'%"></i></div><div class="score-metrics"><span>Bid<b>'+contract+'</b></span><span>Tricks<b>'+tricks+'</b></span><span>Bags<b>'+s.bags[team]+'</b></span></div></div>'}).join(''));
 RenderCache.write($('log'),s.logs.map(l=>'<li>'+esc(l)+'</li>').join(''));
 if(motionBefore)TrickAnimation.sync(motionBefore);else if(!motionEnabled)TrickAnimation.cancel();
}
// Save an avatar using the authenticated room session, without changing the hand.
AvatarProfile.onSave(async avatar=>{
 if(busy||dealing)throw new Error('Please wait for the current game action to finish.');
 if(!session)return;
 const epoch=sessionEpoch;
 busy=true;
 try{
   const s=await request('/'+session.code+'/avatar',{avatar});
   if(epoch!==sessionEpoch)throw new Error('Your table changed. Please save again.');
   busy=false;accept(s);
 }finally{if(epoch===sessionEpoch)busy=false}
});
const stored=getSession();
if(stored?.code&&stored?.token){setSession(stored);refresh();startPolling()}else {render();startDirectory();}
