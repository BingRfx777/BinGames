'use strict';
const E=window.BingsWordGames,D=window.BingDictionary;
let dictionaryInfo;try{dictionaryInfo=D.read(localStorage,window.WORDS);}catch{dictionaryInfo=D.make(window.WORDS,null);}
let dict=dictionaryInfo.words,bot=E.getAI(dict);
const $=id=>document.getElementById(id);
let state, pending=[], selected=null,swapping=false,marked=new Set(),thinking=false,timer=null;
const roomApi=window.BingMultiplayer.makeClient();
let online=null,offlineState=null,offlineDictionary=null,pollTimer=null;
// Retain legacy storage keys so compatible saved games and room sessions survive rebranding on the same origin.
const sessionKey='bingscrabble-public-room-v2';
const defaultMessage=()=>state.over?'Match complete. Start a new match to play again.':state.board.some(Boolean)?'Connect a word to the letters already on the board.':'Place your first word across the center star.';
function save(){if(online)return;state.dictionaryId=dictionaryInfo.id;try{localStorage.setItem('bingscrabble-v1',JSON.stringify(state));}catch{}}
function load(){try{const s=JSON.parse(localStorage.getItem('bingscrabble-v1')||localStorage.getItem('bings-word-royale-v1'));if(s&&s.board?.length===E.tableRules(s.tableType).size**2&&s.players?.length===2&&(s.dictionaryId||'built-in')===dictionaryInfo.id){if(s.mode==='computer'){s.players[1].name='Bing AI';for(const h of s.history||[])if(h.player==='Royale AI')h.player='Bing AI';}return s;}}catch{}return E.newState();}
function message(t,kind=''){ $('status').textContent=t;$('status').className='status '+kind;}
function busy(){return state.over||(online?(!online.ready||!online.connected||online.sending||state.current!==online.playerIndex):thinking||(state.mode==='computer'&&state.current===1));}
function current(){return state.players[online?online.playerIndex:state.current];}
function bagCount(){return online?state.bagCount:state.bag.length;}
function htmlEscape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function tile(l){return '<span class="tile">'+l+'<span class="points">'+E.point(l)+'</span></span>';}
const classicBonusLabels={tw:'3xW',tl:'3xL',dl:'2xL',dw:'2xW'};
function render(){
 const boardType=E.validTableType(state.tableType)?state.tableType:'classic',rules=E.tableRules(boardType),premium=rules.premium;
 ensureBoardGrid(rules.size);$('boardFrame').dataset.board=boardType;$('boardLegend').dataset.board=boardType;
 const usesMultiplierLabels=boardType==='classic'||boardType==='regal';
 for(const [id,code,label] of [['legendDL','dl','Double letter'],['legendTL','tl','Triple letter'],['legendDW','dw','Double word'],['legendTW','tw','Triple word']])$(id).textContent=(usesMultiplierLabels?classicBonusLabels[code]+' · ':'')+label;
 $('boardName').textContent=rules.label+' · '+rules.size+' × '+rules.size;$('boardRule').textContent=rules.fullRackBonus+'-point full rack';
 renderRoomBanner();
 $('dictionaryLabel').textContent=dictionaryInfo.mode==='combined'?'Built-in + '+dictionaryInfo.name:dictionaryInfo.name;
 $('dictionaryCount').textContent=dict.size.toLocaleString()+' words';
 $('modeLabel').textContent=online?'Online multiplayer':state.mode==='computer'?'Player vs. computer':'Local two-player';
 $('players').innerHTML=state.players.map((p,i)=>'<div class="score '+(!state.over&&i===state.current?'active':'')+'"><div class="avatar">'+(i===0?'♛':state.mode==='computer'?'♟':'♚')+'</div><div><div class="playername">'+htmlEscape(p.name)+'</div><div class="playerdesc">'+(state.over?'Final score':online&&!online.ready?'Waiting':i===state.current?'Playing':'Waiting')+'</div></div><span class="scoreval">'+p.score+'</span></div>').join('');
 $('bagCount').textContent=bagCount();$('bestScore').textContent=state.best;$('wordsCount').textContent=state.words;$('turnCount').textContent=state.turns+' turn'+(state.turns===1?'':'s');
 $('turnLabel').textContent=state.over?'Game over':online?(!online.ready?'Waiting for opponent':state.current===online.playerIndex?'Your turn':state.players[state.current].name+'’s turn'):thinking?'Bing AI is thinking…':state.mode==='computer'?'Your turn':current().name+'’s turn';
 $('rackOwner').textContent=online?' ('+current().name+')':state.mode==='computer'?' ('+(busy()?'waiting':'You')+')':' ('+current().name+')';
 $('history').innerHTML=state.history.length?state.history.slice(0,30).map(h=>'<div class="history-row"><div>'+htmlEscape(h.word)+'<small>'+htmlEscape(h.player)+'</small></div><strong>+'+h.score+'</strong></div>').join(''):'<p class="muted">The board is ready.</p>';
 const placed = new Map(pending.map(p=>[p.i,p]));
 for(let i=0;i<rules.size**2;i++){
  const b=$('board').children[i],committed=state.board[i],p=placed.get(i),l=committed||p?.letter,center=i===E.key(rules.mid,rules.mid,rules.size);
  b.className='cell '+(premium[i]||'')+(center?' center':'')+(l?' filled':'')+(p?' pending':'');const bonusLabel=usesMultiplierLabels?(classicBonusLabels[premium[i]]||''):premium[i].toUpperCase();
  b.innerHTML=l?tile(l):center?(usesMultiplierLabels?'<span class="center-bonus"><span>✦</span><small>2xW</small></span>':'✦'):bonusLabel;
  b.setAttribute('aria-label','Row '+(E.row(i,rules.size)+1)+', column '+(E.col(i,rules.size)+1)+(l?', '+l+', '+E.point(l)+' points':center?', center start, double word':premium[i]?', '+bonusLabel:', empty'));
  b.disabled=busy();b.draggable=!!p&&!busy();
 }
 $('rack').innerHTML='';
 const used=new Set(pending.map(p=>p.slot)),rack=current().rack;
 for(let slot=0;slot<7;slot++){
  const b=document.createElement('button'),l=rack[slot],hidden=(!online&&busy())||used.has(slot)||!l;
  b.type='button';b.className='rack-slot'+(selected===slot?' selected':'')+(marked.has(slot)?' marked':'')+(hidden?' empty':'');
  b.innerHTML=hidden?'':tile(l);b.disabled=hidden||busy();
  b.setAttribute('aria-label',hidden?'Empty rack position':l+', '+E.point(l)+' points');
  b.draggable=!hidden&&!swapping&&!busy();b.addEventListener('click',()=>choose(slot));
  b.addEventListener('dragstart',ev=>{selected=slot;ev.dataTransfer.setData('text/plain',String(slot));});
  $('rack').append(b);
 }
 const v=E.assess(state.board,pending,dict,state.tableType);$('potential').textContent=v.ok?'+'+v.score+' pts':'+0 pts';
 const wait=busy();$('play').disabled=wait||swapping||!pending.length;$('recall').disabled=wait||(!pending.length&&!swapping);$('shuffle').disabled=wait||!!pending.length||swapping;$('swap').disabled=wait||!!pending.length||(!swapping&&!bagCount());$('pass').disabled=wait||swapping;$('swap').textContent=swapping?'Confirm swap':'Swap tiles';
}
function choose(slot){
 if(busy()||pending.some(p=>p.slot===slot)||!current().rack[slot])return;
 if(swapping){marked.has(slot)?marked.delete(slot):marked.add(slot);message(marked.size?'Swap '+marked.size+' selected tile'+(marked.size===1?'':'s')+'.':'Tap rack tiles to exchange.');}
 else{selected=selected===slot?null:slot;message(selected===null?defaultMessage():'Choose a square for '+current().rack[slot]+'.');}
 render();
}
function place(i,slot=selected){
 if(busy()||swapping||state.board[i])return;
 const existing=pending.find(p=>p.i===i);
 if(existing){ if(slot===null||slot===existing.slot){pending=pending.filter(p=>p.i!==i);selected=existing.slot;message('Tile returned to your rack.');render();} return; }
 if(slot===null||!current().rack[slot]){message('Choose a letter from your rack first.','error');return;}
 pending=pending.filter(p=>p.slot!==slot);pending.push({i,slot,letter:current().rack[slot]});selected=null;
 const v=E.assess(state.board,pending,dict,state.tableType);
 message(v.ok?v.words.map(w=>w.word).join(' + ')+' • '+v.score+' points'+(v.bonus?' • Full rack bonus!':''):v.message,v.ok?'good':'');
 render();
}
function resetSelection(){pending=[];selected=null;swapping=false;marked.clear();}
function afterTurn(text){resetSelection();save();render();message(text,'good');if(state.over){setTimeout(endDialog,350);return;}scheduleBot();}
function scheduleBot(){if(state.mode!=='computer'||state.current!==1||state.over)return;thinking=true;render();clearTimeout(timer);timer=setTimeout(()=>{
 const move=bot(state,dict);let msg;
 if(move){const v=E.commit(state,move.placements,dict);msg='Bing AI played '+v.words.map(w=>w.word).join(' + ')+' for '+v.score+' points.';}
 else if(state.bag.length>=Math.min(3,current().rack.length)&&current().rack.length){const n=Math.min(3,state.bag.length,current().rack.length);E.exchange(state,Array.from({length:n},(_,i)=>i));msg='Bing AI exchanged '+n+' tiles.';}
 else{E.skip(state);msg='Bing AI passed.';}
 thinking=false;afterTurn(msg);
 },450);}
function showDialog(title,body){$('modalTitle').textContent=title;$('modalBody').innerHTML=body;if(!$('modal').open)$('modal').showModal();}
function endDialog(){if(!state.over||online||$('modal').open)return;let [a,b]=state.players;let winner=a.score===b.score?'It’s a tie!':(a.score>b.score?a.name:b.name)+' wins!';showDialog(winner,'<p>Final scores: '+htmlEscape(a.name)+' '+a.score+' • '+htmlEscape(b.name)+' '+b.score+'.</p><div class="dialog-buttons"><button class="primary" id="again">Play again</button></div>');$('again').onclick=()=>start(state.mode);}
function start(mode,boardType=state.tableType||'classic'){clearTimeout(timer);thinking=false;state=E.newState(mode,boardType);resetSelection();save();$('modal').close();render();message(defaultMessage());}
function boardPicker(group,selected='classic'){
 return '<fieldset class="board-picker"><legend>Choose a board</legend><div class="board-choices">'+Object.entries(E.TABLE_TYPES).map(([id,rule])=>'<label class="board-choice"><input type="radio" name="'+group+'" value="'+id+'" '+(id===selected?'checked':'')+'><span class="board-choice-content"><span class="preview-board" data-board="'+id+'" style="--board-size:'+rule.size+'" aria-hidden="true">'+rule.premium.map((p,i)=>'<i class="preview-cell '+(i===E.key(rule.mid,rule.mid,rule.size)?'center':p)+'"></i>').join('')+'</span><strong>'+rule.label+'</strong><span class="board-choice-desc">'+rule.description+'</span></span></label>').join('')+'</div></fieldset>';
}
function selectedBoard(group){return document.querySelector('input[name="'+group+'"]:checked')?.value||'classic';}
function newDialog(){
 if(online){showDialog('Online match','<p>Leave the multiplayer room before starting a new local match.</p><div class="dialog-buttons"><button class="secondary" id="leaveAndReturn">Leave multiplayer</button></div>');$('leaveAndReturn').onclick=leaveOnline;return;}
 showDialog('Start a new match',boardPicker('local-board',state.tableType||'classic')+'<div class="dialog-buttons"><button class="primary" id="computerMode">Play against Bing AI<span>Single-player • computer opponent</span></button><button class="secondary" id="localMode">Two players<span>Share this device and take turns</span></button></div>');
 $('computerMode').onclick=()=>start('computer',selectedBoard('local-board'));$('localMode').onclick=()=>start('local',selectedBoard('local-board'));
}
function activateDictionary(info){
 if(online)return;
 let saved=false;try{saved=D.persist(localStorage,info);}catch{}
 clearTimeout(timer);thinking=false;dictionaryInfo=info;dict=info.words;bot=E.getAI(dict);
 state=E.newState(state.mode,state.tableType);resetSelection();save();$('modal').close();render();
 message(saved?'Dictionary updated. A new match is ready.':'Dictionary updated for this session. Browser storage is unavailable; the list may need importing again.','good');
}
function dictionaryDialog(){
 showDialog('Dictionary','<div class="dict-section"><span class="eyebrow">ACTIVE WORD LIST</span><h3 id="dictName"></h3><p id="dictSize"></p><form id="lookupForm"><label for="lookupWord">Check a word</label><div class="lookup-row"><input id="lookupWord" maxlength="15" placeholder="Type a word" autocomplete="off" spellcheck="false" required><button class="secondary" type="submit">Check</button></div><p id="lookupResult" class="dict-feedback" role="status"></p></form></div><div class="dict-section"><h3>Import a word list</h3><p>Choose a TXT or CSV file, one word per line or comma-separated in CSV. Words must be 2–15 letters. Use only lists you have permission to use.</p><label for="dictFile" class="file-label">Choose dictionary file</label><input id="dictFile" type="file" accept=".txt,.csv,text/plain,text/csv"><p id="importStatus" class="dict-feedback" role="status">No file selected.</p><label for="dictMode">How to use the imported list</label><select id="dictMode"><option value="custom">Use imported list only</option><option value="combined">Add to built-in dictionary</option></select><p class="dict-note">Changing dictionaries starts a new match so both players use the same word rules.</p><div class="dialog-buttons"><button id="applyDict" class="primary" type="button" disabled>Apply and start new match</button><button id="restoreDict" class="secondary" type="button">Restore built-in and start new match</button></div></div>');
 $('dictName').textContent=dictionaryInfo.mode==='combined'?'Built-in + '+dictionaryInfo.name:dictionaryInfo.name;
 $('dictSize').textContent=dict.size.toLocaleString()+' playable words';
 $('restoreDict').disabled=dictionaryInfo.mode==='built-in';
 $('lookupForm').onsubmit=ev=>{
  ev.preventDefault();const word=D.normalize($('lookupWord').value),output=$('lookupResult');
  const ok=word&&dict.has(word);output.className='dict-feedback '+(ok?'valid':'invalid');
  output.textContent=!word?'Enter a word containing 2–15 letters.':word+(ok?' is valid in this dictionary.':' is not in this dictionary.');
 };
 if(online){const section=$('dictFile').closest('.dict-section');section.innerHTML='<p>Online matches use the shared built-in dictionary. Leave the room to import a custom list for offline play.</p>';return;}
 const fileInput=$('dictFile'),feedback=$('importStatus'),apply=$('applyDict'),mode=$('dictMode');
 let imported=null,revision=0;
 fileInput.onchange=async ()=>{
  const rev=++revision;imported=null;apply.disabled=true;feedback.className='dict-feedback';
  const file=fileInput.files[0];if(!file){feedback.textContent='No file selected.';return;}
  if(!/\.(txt|csv)$/i.test(file.name)||file.size>4*1024*1024){feedback.textContent='Choose a TXT or CSV file smaller than 4 MB.';feedback.className='dict-feedback invalid';return;}
  feedback.textContent='Reading word list…';
  try{
   const words=D.parse(await file.text(),/\.csv$/i.test(file.name));
   if(rev!==revision||!fileInput.isConnected)return;
   if(!words.length){feedback.textContent='No playable words found. Use plain text with one word per line.';feedback.className='dict-feedback invalid';return;}
   imported={name:file.name,words};
   feedback.textContent=words.length.toLocaleString()+' unique playable words ready to import.';feedback.className='dict-feedback valid';apply.disabled=false;
  }catch{if(rev===revision&&fileInput.isConnected){feedback.textContent='This file could not be read.';feedback.className='dict-feedback invalid';}}
 };
 apply.onclick=()=>{if(imported)activateDictionary(D.make(window.WORDS,{mode:mode.value,...imported}));};
 $('restoreDict').onclick=()=>activateDictionary(D.make(window.WORDS,null));
}


function renderRoomBanner(){
 const banner=$('roomBanner');banner.hidden=!online;
 if(!online)return;
 $('roomTitle').textContent=state.players[0].name+'’s table · '+E.tableRules(state.tableType).label;
 $('connectionLabel').textContent=online.unavailable?'Room unavailable':!online.connected?'Reconnecting…':online.closed?'Room closed':online.ready?'Connected • 2 players':'Connected • waiting for player';
 $('connectionLabel').className='connection-label'+(online.connected&&!online.closed?' connected':'');
}
function storeSession(session){try{sessionStorage.setItem(sessionKey,JSON.stringify({roomId:session.roomId,token:session.token,playerIndex:session.playerIndex}));}catch{}}
function clearSession(){try{sessionStorage.removeItem(sessionKey);}catch{}}
function enterOnline(session,snapshot){
 clearTimeout(timer);thinking=false;
 if(!online){offlineState=state;offlineDictionary=dictionaryInfo;}
 dictionaryInfo=D.make(window.WORDS,null);dict=dictionaryInfo.words;
 online={roomId:session.roomId,token:session.token,playerIndex:session.playerIndex,connected:true,ready:snapshot.ready,closed:snapshot.closed,revision:snapshot.revision,sending:false,polling:false,unavailable:false};
 state=snapshot.state;resetSelection();storeSession(online);
 if($('modal').open)$('modal').close();
 render();message(snapshot.lastMessage||'Connected to the room.','good');
 clearInterval(pollTimer);pollTimer=setInterval(syncRoom,1000);
}
function syncSnapshot(snapshot){
 const changed=online.revision!==snapshot.revision,reconnected=!online.connected;
 online.connected=true;online.ready=snapshot.ready;online.closed=snapshot.closed;online.revision=snapshot.revision;
 if(changed){state=snapshot.state;resetSelection();}
 if(changed||reconnected)render();else renderRoomBanner();
 if(changed){let text=snapshot.lastMessage||'The room was updated.';if(state.over&&!online.closed){const [a,b]=state.players;text+=' '+(a.score===b.score?'The match is a tie.':(a.score>b.score?a.name:b.name)+' wins!');}message(text,'good');}
}
async function syncRoom(){
 const session=online;if(!session||session.polling||session.sending||session.unavailable)return;
 session.polling=true;
 try{const snapshot=await roomApi.get(session);if(online!==session||session.sending)return;if(snapshot.revision>=session.revision)syncSnapshot(snapshot);}
 catch(e){if(online!==session)return;session.connected=false;if(e.status===401||e.status===404){session.unavailable=true;clearSession();}render();message(e.message,'error');}
 finally{session.polling=false;}
}
async function sendOnline(kind,extra={}){
 if(!online||busy())return;
 const session=online;session.sending=true;render();
 try{
  const snapshot=await roomApi.turn(session,{kind,revision:session.revision,...extra});
  if(online!==session)return;session.sending=false;syncSnapshot(snapshot);if(kind==='shuffle')message('Letters shuffled.','good');
 }catch(e){
  if(online!==session)return;session.sending=false;
  if(!e.status)session.connected=false;
  render();message(e.message,'error');if(e.status===409||!e.status)syncRoom();
 }finally{if(online===session){session.sending=false;renderRoomBanner();}}
}
async function leaveOnline(){
 const session=online;if(!session)return;
 clearInterval(pollTimer);online=null;clearSession();
 roomApi.leave(session).catch(()=>{});
 dictionaryInfo=offlineDictionary||D.make(window.WORDS,null);dict=dictionaryInfo.words;bot=E.getAI(dict);
 state=offlineState||load();offlineDictionary=null;offlineState=null;resetSelection();
 if($('modal').open)$('modal').close();render();message('Returned to your local game.');scheduleBot();
}
async function restoreOnline(){
 let session;try{session=JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch{}
 if(!session?.roomId||!session?.token)return;
 try{const snapshot=await roomApi.get(session);if(!online)enterOnline(session,snapshot);}
 catch(e){if(e.status===401||e.status===404)clearSession();}
}
function multiplayerDialog(){
 if(online){showDialog('Multiplayer table','<p id="currentTableStatus"></p><div class="dialog-buttons"><button class="secondary" id="leaveInDialog">Leave table</button></div>');$('currentTableStatus').textContent=state.players[0].name+'’s '+E.tableRules(state.tableType).label+' table • '+(online.ready?'Two players':'Waiting for a player');$('leaveInDialog').onclick=leaveOnline;return;}
 showDialog('Multiplayer lobby','<p>Choose a public table or open one for another player to join.</p><div id="lobbyForm" class="room-form"><label for="onlineName">Your display name</label><input id="onlineName" required maxlength="24" placeholder="Your name" autocomplete="nickname"><p class="muted">Your display name is visible to other players in the lobby.</p>'+boardPicker('online-board','classic')+'<button id="createRoom" class="primary" type="button">Create public table</button><div class="lobby-heading"><h3>Available tables</h3><button id="refreshTables" type="button" class="ghost small">Refresh</button></div><label for="boardFilter">Filter by board</label><select id="boardFilter"><option value="all">All boards</option>'+Object.entries(E.TABLE_TYPES).map(([id,rule])=>'<option value="'+id+'">'+rule.label+'</option>').join('')+'</select><div id="tableList" class="table-list" aria-live="polite"><p class="muted">Loading tables…</p></div><p id="roomError" class="dict-feedback" role="status"></p></div>');
 try { const clubName=localStorage.getItem('bingames-club-name'),field=$('onlineName');if(clubName&&field&&!field.value)field.value=clubName; } catch {}
 const form=$('lobbyForm'),name=$('onlineName'),error=$('roomError'),create=$('createRoom'),list=$('tableList'),refresh=$('refreshTables');
 let connecting=false,loading=false,openTables=[];const filter=$('boardFilter');
 const isOpen=()=>form.isConnected&&$('modal').open;
 function setBusy(value){connecting=value;create.disabled=value;refresh.disabled=value;for(const button of list.querySelectorAll('button'))button.disabled=value;}
 async function connect(roomId=null){
  if(connecting||!name.reportValidity())return;
  setBusy(true);error.textContent=roomId?'Joining table…':'Creating table…';error.className='dict-feedback';
  try{const result=roomId?await roomApi.join(roomId,name.value.trim()):await roomApi.create(name.value.trim(),selectedBoard('online-board'));enterOnline(result,result.snapshot);}
  catch(e){if(form.isConnected){error.textContent=e.message;error.className='dict-feedback invalid';}}
  finally{setBusy(false);if(isOpen())loadTables();}
 }
 function drawTables(){
  if(!isOpen())return;
  list.replaceChildren();
  const shown=openTables.filter(table=>filter.value==='all'||table.tableType===filter.value);
  if(!shown.length){const empty=document.createElement('p');empty.className='muted lobby-empty';empty.textContent='No open tables for this board. Create one to invite another player.';list.append(empty);}
  for(const table of shown){
   const row=document.createElement('div');row.className='lobby-table';
   const info=document.createElement('div');info.className='lobby-table-info';
   const title=document.createElement('strong');title.textContent=table.hostName+'’s table';
   const detail=document.createElement('span');detail.textContent=E.tableRules(table.tableType).label+' · 1 of 2 players';
   info.append(title,detail);const join=document.createElement('button');join.type='button';join.className='secondary';join.textContent='Join';join.disabled=connecting;join.setAttribute('aria-label','Join '+table.hostName+'’s '+E.tableRules(table.tableType).label+' table');join.onclick=()=>connect(table.roomId);
   row.append(info,join);list.append(row);
  }
 }
 filter.onchange=drawTables;
 async function loadTables(){
  if(loading||connecting||!isOpen())return;loading=true;refresh.disabled=true;
  try{
   const result=await roomApi.list();if(!isOpen()||connecting)return;
   openTables=result.tables||[];drawTables();
  }catch(e){if(isOpen()&&!connecting){list.replaceChildren();const item=document.createElement('p');item.className='dict-feedback invalid';item.textContent=e.message;list.append(item);}}
  finally{loading=false;refresh.disabled=connecting;}
 }
 async function autoRefresh(){if(!isOpen())return;await loadTables();if(isOpen())setTimeout(autoRefresh,2500);}
 create.onclick=()=>connect();refresh.onclick=loadTables;autoRefresh();
}
$('multiplayer').onclick=multiplayerDialog;$('leaveRoom').onclick=leaveOnline;

function ensureBoardGrid(size){
 const board=$('board');
 board.style.setProperty('--board-size',size);
 board.setAttribute('aria-label',size+' by '+size+' word game board');
 if(board.children.length===size*size)return;
 board.replaceChildren();resetSelection();
 for(let i=0;i<size**2;i++){
 const b=document.createElement('button');b.type='button';b.setAttribute('role','gridcell');b.className='cell';b.addEventListener('click',()=>place(i));b.addEventListener('dragover',ev=>{if(!state.board[i])ev.preventDefault();});b.addEventListener('drop',ev=>{ev.preventDefault();const raw=ev.dataTransfer.getData('text/plain');if(/^\d+$/.test(raw))place(i,Number(raw));});b.addEventListener('dragstart',ev=>{const p=pending.find(x=>x.i===i);if(p)ev.dataTransfer.setData('text/plain',String(p.slot));});$('board').append(b);
}
}

$('play').onclick=()=>{if(busy())return;if(online){const check=E.assess(state.board,pending,dict,state.tableType);if(!check.ok){message(check.message,'error');return;}sendOnline('play',{placements:pending.map(({i,letter})=>({i,letter}))});return;}const v=E.commit(state,pending,dict);if(!v.ok){message(v.message,'error');return;}afterTurn('Played '+v.words.map(w=>w.word).join(' + ')+' for '+v.score+' points.');};
$('recall').onclick=()=>{resetSelection();render();message(defaultMessage());};
$('shuffle').onclick=()=>{if(busy())return;if(online){sendOnline('shuffle');return;}current().rack=E.shuffle(current().rack);selected=null;save();render();message('Letters shuffled.');};
$('swap').onclick=()=>{if(busy())return;if(!swapping){swapping=true;selected=null;marked.clear();render();message('Tap the rack tiles you want to exchange, then confirm.');return;}if(!marked.size||marked.size>bagCount()){message('Choose at least one tile, with enough tiles remaining in the bag.','error');return;}if(online){sendOnline('swap',{indices:[...marked]});return;}if(E.exchange(state,[...marked]))afterTurn('Tiles exchanged; turn passed.');};
$('pass').onclick=()=>{if(busy())return;if(pending.length){message('Recall your unplayed tiles before passing.','error');return;}if(online){sendOnline('pass');return;}E.skip(state);afterTurn('Turn passed.');};
$('dictionary').onclick=dictionaryDialog;
$('newGame').onclick=newDialog;$('closeModal').onclick=()=>$('modal').close();
$('how').onclick=()=>showDialog('How to play','<ul><li>Use your seven letters to build a word. The first word must cross the center star.</li><li>Later plays must connect to letters already on the board. Every new word must be valid.</li><li>Colored squares multiply new letter or word scores. Use all seven letters for a 40-point bonus, or 60 points on Royale.</li><li>Recall undelivered tiles, shuffle, exchange tiles (costs a turn), or pass.</li><li>The match ends when a rack is emptied after the bag runs out, or after six scoreless turns (four on Quick Play). Highest score wins.</li></ul><p>Use Dictionary to look up a word, import an authorized word list, or restore the built-in casual dictionary.</p>');
state=load();render();message(defaultMessage());scheduleBot();restoreOnline();
