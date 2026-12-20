"use strict";
(() => {
const SYMBOLS = [
  {id:'crown',name:'Crown',glyph:'♛',weight:3,pay:[25,90,375]},
  {id:'seven',name:'Lucky 7',glyph:'7',weight:5,pay:[20,65,250]},
  {id:'diamond',name:'Diamond',glyph:'♦',weight:8,pay:[15,45,160]},
  {id:'star',name:'Gold star',glyph:'★',weight:12,pay:[10,30,100]},
  {id:'heart',name:'Heart',glyph:'♥',weight:17,pay:[8,20,65]},
  {id:'spade',name:'Spade',glyph:'♠',weight:20,pay:[5,15,45]},
  {id:'club',name:'Club',glyph:'♣',weight:22,pay:[5,12,40]},
  {id:'wild',name:'Wild',weight:4,pay:[30,110,500]},
  {id:'scatter',name:'Bonus',weight:4}
];
const BY_ID = Object.fromEntries(SYMBOLS.map(s=>[s.id,s]));
const LINES = [
  [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
  [0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,2]
];
const BETS=[10,20,30,50,100,200,500];
const BASE={grand:50000,major:12500,mini:2500};
const KEY='bingslots-royal-nights-v1';
const MAX=Number.MAX_SAFE_INTEGER;
const format=n=>Math.floor(n).toLocaleString('en-US');
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const $=id=>document.getElementById(id);
const rand=()=>{if(window.crypto?.getRandomValues){const a=new Uint32Array(1);window.crypto.getRandomValues(a);return a[0]/4294967296;}return Math.random();};
const TOTAL_WEIGHT=SYMBOLS.reduce((sum,s)=>sum+s.weight,0);
function randomSymbol(random=rand){let n=random()*TOTAL_WEIGHT;for(const s of SYMBOLS){n-=s.weight;if(n<0)return s.id;}return SYMBOLS[SYMBOLS.length-1].id;}
// Moderate jackpot frequencies for this virtual-credit demo.
// Each tier has its own fixed probability per spin, regardless of bet size.
const JACKPOT_ODDS=[
 {tier:'grand',symbol:'crown',oneIn:5000},
 {tier:'major',symbol:'seven',oneIn:1000},
 {tier:'mini',symbol:'diamond',oneIn:250}
];

function randomSymbolExcept(excluded,random=rand){
 const eligible=SYMBOLS.filter(s=>s.id!==excluded);
 let n=random()*(TOTAL_WEIGHT-BY_ID[excluded].weight);
 for(const s of eligible){n-=s.weight;if(n<0)return s.id;}
 return eligible[eligible.length-1].id;
}

function randomGrid(random=rand){
 // A uniform independent draw selects at most one jackpot per spin.
 const roll=random();
 let threshold=0,selected=null;
 for(const jackpot of JACKPOT_ODDS){
  threshold+=1/jackpot.oneIn;
  if(roll<threshold){selected=jackpot;break;}
 }
 const grid=Array.from({length:5},()=>Array.from({length:3},()=>randomSymbol(random)));
 if(selected){
  // Display five matching symbols on the center row for the selected jackpot.
  grid.forEach(col=>{col[1]=selected.symbol;});
 }else{
  // The regular weighted symbols remain unchanged except for an accidental
  // five-symbol jackpot on a non-jackpot spin. Replace only one center symbol
  // in that extremely rare case so the configured probabilities stay exact.
  const center=grid[0][1];
  if(JACKPOT_ODDS.some(j=>j.symbol===center)&&grid.every(col=>col[1]===center)){
   grid[4][1]=randomSymbolExcept(center,random);
  }
 }
 return grid;
}
function validGrid(g){return Array.isArray(g)&&g.length===5&&g.every(c=>Array.isArray(c)&&c.length===3&&c.every(s=>typeof s==='string'&&Object.hasOwn(BY_ID,s)));}
function initialState(){return {credits:2000,betIndex:1,lastWin:0,free:0,freeBet:null,spins:0,wins:0,best:0,jackpots:{...BASE},history:[],grid:[['crown','star','club'],['diamond','seven','heart'],['star','wild','spade'],['heart','diamond','scatter'],['seven','club','crown']],sound:false,turbo:false};}
function safeInt(v,def=0,min=0,max=MAX){return Number.isSafeInteger(v)?clamp(v,min,max):def;}
function restore(){const s=initialState();try{const raw=JSON.parse(localStorage.getItem(KEY)||'null');if(!raw||typeof raw!=='object')return s;
for(const k of ['credits','lastWin','spins','wins','best','free'])s[k]=safeInt(raw[k],s[k]);
s.betIndex=safeInt(raw.betIndex,1,0,BETS.length-1);s.freeBet=BETS.includes(raw.freeBet)?raw.freeBet:null;
if(s.free&&!s.freeBet)s.freeBet=BETS[s.betIndex];if(!s.free)s.freeBet=null;
s.wins=Math.min(s.wins,s.spins);s.history=Array.isArray(raw.history)?raw.history.filter(h=>h&&Number.isSafeInteger(h.bet)&&h.bet>=0&&Number.isSafeInteger(h.win)&&h.win>=0).slice(0,4).map(h=>({bet:h.bet,win:h.win,free:!!h.free,jackpot:typeof h.jackpot==='string'?h.jackpot.slice(0,10):''})):[];if(validGrid(raw.grid))s.grid=raw.grid;
for(const k of Object.keys(BASE))s.jackpots[k]=safeInt(raw.jackpots?.[k],BASE[k],BASE[k]);s.sound=raw.sound===true;s.turbo=raw.turbo===true;
}catch{}return s;}
let state=restore(),busy=false,activeBet=null,audioContext=null;
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
function safeAdd(a,b){return Math.min(MAX,a+b);}
// Pure evaluation: highest single regular/wild candidate per payline.
function evaluate(grid,bet,jackpots){
 const perLine=bet/LINES.length;let total=0;const winning=new Set(),scatters=[],lineWins=[];
 LINES.forEach((line,lineIndex)=>{
  const seq=line.map((row,col)=>grid[col][row]);let best={amount:0,count:0,symbol:null};
  for(const s of SYMBOLS.filter(s=>s.pay)){
    let count=0;for(const value of seq){if(value===s.id||(value==='wild'&&s.id!=='wild'))count++;else break;}
    if(count>=3){const amount=s.pay[count-3]*perLine;if(amount>best.amount)best={amount,count,symbol:s.id};}
  }
  if(best.amount){total=safeAdd(total,best.amount);lineWins.push({line:lineIndex,...best});for(let c=0;c<best.count;c++)winning.add(c+','+line[c]);}
 });
 for(let c=0;c<5;c++)for(let r=0;r<3;r++)if(grid[c][r]==='scatter')scatters.push(c+','+r);
 let freeAward=0,scatterWin=0;
 if(scatters.length>=3){freeAward=scatters.length===3?8:scatters.length===4?12:20;scatterWin=bet*(scatters.length===3?2:scatters.length===4?5:12);total=safeAdd(total,scatterWin);}

    // FREE PLAY - Luxury sports car
    let carCount = 0;

    for (let c = 0; c < 5; c++) {
        for (let r = 0; r < 3; r++) {
            if (grid[c][r] === 'seven') {
                carCount++;
            }
        }
    }

    if (carCount >= 5) {
        freeAward += 20;
    } else if (carCount === 4) {
        freeAward += 10;
    } else if (carCount === 3) {
        freeAward += 5;
    }
    let jackpot = null, jackpotWin = 0; for (const [k, symbol] of [['grand', 'crown'], ['major', 'seven'], ['mini', 'diamond']]) {
   if(grid.every(c=>c[1]===symbol)){jackpot=k;jackpotWin=jackpots[k];total=safeAdd(total,jackpotWin);for(let c=0;c<5;c++)winning.add(c+',1');break;}
 }
 return {total,winning:[...winning],scatters:freeAward?scatters:[],freeAward,scatterWin,jackpot,jackpotWin,lineWins};
}
const reels=$('reels'),cells=[];
for(let c=0;c<5;c++){const reel=document.createElement('div');reel.className='reel';reel.setAttribute('aria-label','Reel '+(c+1));const col=[];for(let r=0;r<3;r++){const cell=document.createElement('div');cell.className='cell';reel.appendChild(cell);col.push(cell);}reels.appendChild(reel);cells.push(col);}
const SYMBOL_IMAGES = {
  crown: 'Jackpot.png',
  seven: 'FreePlay.png',
  diamond: 'Diamond.png',
  star: 'Necklace.png',
  heart: 'Heart.png',
  spade: 'Ring.png',
  club: 'Purse.png',
  wild: 'Wild.png',
  scatter: 'Bonus.png'
};
// Preload the user's nine original symbol images to prevent flashes on spin.
const symbolImageCache=Object.values(SYMBOL_IMAGES).map(filename=>{
 const image=new Image();
 image.src='Images/'+filename;
 if(typeof image.decode==='function')image.decode().catch(()=>{});
 return image;
});

function drawCell(cell,id){
 if(cell.dataset.symbol===id)return;
 const s=BY_ID[id];
 cell.dataset.symbol=id;
 cell.setAttribute('aria-label',s.name);
 const image=document.createElement('img');
 image.className='reel-image';
 image.src='Images/'+SYMBOL_IMAGES[id];
 image.alt=s.name;
 image.draggable=false;
 cell.replaceChildren(image);
}
function drawGrid(grid){for(let c=0;c<5;c++)for(let r=0;r<3;r++)drawCell(cells[c][r],grid[c][r]);}
function clearHighlights(){cells.flat().forEach(cell=>cell.classList.remove('is-win','is-scatter'));}
function message(title,detail,style=''){$('message').className='game-message '+style;$('message-title').textContent=title;$('message-detail').textContent=detail;}
function displayBet(){return activeBet??(state.free?state.freeBet:BETS[state.betIndex]);}
function render(){
 const bet=displayBet(),inBonus=state.free>0;
 $('credits').textContent=format(state.credits);$('bet').textContent=format(bet);$('lastWin').textContent=format(state.lastWin);$('bet-label').textContent=inBonus?'Bonus bet':'Total bet';
 $('per-line').textContent='10 paylines · '+format(bet/10)+' credits / line';
 for(const k of Object.keys(BASE))$('jackpot-'+k).textContent=format(state.jackpots[k]);
 $('stat-spins').textContent=format(state.spins);$('stat-wins').textContent=format(state.wins);$('stat-best').textContent=format(state.best);$('stat-free').textContent=format(state.free);
 $('spin').disabled=busy||(!inBonus&&state.credits<bet);$('minus').disabled=busy||inBonus||state.betIndex===0;$('plus').disabled=busy||inBonus||state.betIndex===BETS.length-1;
 $('reset').disabled=busy;$('turbo').disabled=busy;$('help').disabled=busy;$('sound').disabled=busy;
 $('spin-label').textContent=busy?'SPINNING':inBonus?'FREE SPIN':'SPIN';
 $('spin-sub').textContent=busy?'PLEASE WAIT':inBonus?format(state.free)+' REMAINING':state.credits<bet?'LOW CREDITS':'PRESS SPACE';
 $('sound').textContent=state.sound?'Sound on':'Sound off';$('sound').setAttribute('aria-pressed',String(state.sound));
 $('turbo').textContent=state.turbo?'Turbo on':'Turbo off';$('turbo').setAttribute('aria-pressed',String(state.turbo));
 const h=$('history');h.replaceChildren();
 if(!state.history.length){const p=document.createElement('p');p.className='empty-history';p.textContent='Your spin results will appear here.';h.append(p);}
 else state.history.forEach(item=>{const row=document.createElement('div');row.className='history-row';const label=document.createElement('span');label.textContent=item.jackpot?item.jackpot.toUpperCase()+' jackpot':item.free?'Free spin':'Bet '+format(item.bet);const win=document.createElement('b');win.className=item.win?'gain':'';win.textContent=item.win?'+'+format(item.win):'0';row.append(label,win);h.append(row);});
}
function audioTone(freq,duration=.10,delay=0,volume=.045){if(!state.sound)return;try{audioContext??=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});const o=audioContext.createOscillator(),g=audioContext.createGain(),t=audioContext.currentTime+delay;o.type='triangle';o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(volume,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+duration);o.connect(g);g.connect(audioContext.destination);o.start(t);o.stop(t+duration+.02);}catch{}}
function winningSound(bonus){(bonus?[523,659,784,1047,1319]:[523,659,784]).forEach((f,i)=>audioTone(f,.18,i*.085,.045));}
function adjustBet(delta){if(busy||state.free)return;const next=clamp(state.betIndex+delta,0,BETS.length-1);if(next===state.betIndex)return;state.betIndex=next;audioTone(330,.07);persist();render();if(state.credits<BETS[next])message('NOT ENOUGH CREDITS','Lower the bet or reset your free demo.');else message('BET UPDATED','10 paylines · '+format(BETS[next]/10)+' credits per line');}
function toggleSound(){if(busy)return;state.sound=!state.sound;persist();render();if(state.sound)audioTone(440,.13);}
// All animation styles live in this file: no companion CSS edits needed.
const smoothReelStyles=document.createElement('style');
smoothReelStyles.id='bingslots-smooth-reel-styles';
smoothReelStyles.textContent=`
#reels .reel.spinning { position:relative; overflow:hidden; }
#reels .reel.spinning > .cell { visibility:hidden; }
#reels .reel-spin-window {
 position:absolute; z-index:1; overflow:hidden; pointer-events:none;
 contain:paint; box-sizing:border-box;
}
#reels .reel-spin-strip {
 position:absolute; inset:0 0 auto; display:flex; flex-direction:column;
 gap:var(--spin-gap); will-change:transform; backface-visibility:hidden;
}
#reels .reel-spin-strip > .cell {
 box-sizing:border-box; flex:0 0 var(--spin-cell-height); width:100%;
 height:var(--spin-cell-height); min-height:0; aspect-ratio:auto;
 animation:none !important; transform:none !important;
}
#reels .reel.spinning .reel-spin-strip .reel-image {
 animation:none !important; transition:none !important;
 transform:none !important; filter:none !important;
}
`;
document.head.appendChild(smoothReelStyles);

// Translate one complete strip per reel, instead of repeatedly replacing
// individual images. The final three symbols are predetermined by spin().
async function animateGrid(grid){
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduced||typeof Element.prototype.animate!=='function'){drawGrid(grid);return;}
 const speed=state.turbo?0.45:1;
 const jobs=cells.map(async(col,c)=>{
  const reel=col[0].parentElement;
  const box=reel.getBoundingClientRect();
  const first=col[0].getBoundingClientRect();
  const second=col[1].getBoundingClientRect();
  const last=col[2].getBoundingClientRect();
  const pitch=second.top-first.top;
  if(pitch<=0||first.width<=0){
   grid[c].forEach((s,r)=>drawCell(col[r],s));
   return;
  }
  const steps=12+c*4;
  const gap=Math.max(0,pitch-first.height);
  const viewport=document.createElement('div');
  viewport.className='reel-spin-window';
  viewport.setAttribute('aria-hidden','true');
  Object.assign(viewport.style,{
   top:(first.top-box.top-reel.clientTop)+'px',
   left:(first.left-box.left-reel.clientLeft)+'px',
   width:first.width+'px',
   height:(last.bottom-first.top)+'px'
  });

  const strip=document.createElement('div');
  strip.className='reel-spin-strip';
  strip.style.setProperty('--spin-gap',gap+'px');
  strip.style.setProperty('--spin-cell-height',first.height+'px');

  // Final result at the top, visual-only filler in the middle,
  // and the currently visible symbols at the bottom.
  const sequence=[
   ...grid[c],
   ...Array.from({length:steps-3},()=>randomSymbol()),
   ...col.map(cell=>cell.dataset.symbol)
  ];
  const fragment=document.createDocumentFragment();
  sequence.forEach(id=>{
   const cell=document.createElement('div');
   cell.className='cell';
   drawCell(cell,id);
   fragment.appendChild(cell);
  });
  strip.appendChild(fragment);
  viewport.appendChild(strip);

  const distance=steps*pitch;
  strip.style.transform='translate3d(0,'+(-distance)+'px,0)';
  reel.classList.remove('stop','stopping');
  reel.appendChild(viewport);
  reel.classList.add('spinning');

  let animation;
  try{
   animation=strip.animate(
    [
     {transform:'translate3d(0,'+(-distance)+'px,0)'},
     {transform:'translate3d(0,0,0)'}
    ],
    {
     duration:Math.round((1000+c*350)*speed),
     easing:'cubic-bezier(.42,0,.25,1)',
     fill:'forwards'
    }
   );
   await animation.finished;
  }catch{
   // An interrupted animation must never affect the resolved result.
  }finally{
   grid[c].forEach((s,r)=>drawCell(col[r],s));
   viewport.remove();
   reel.classList.remove('spinning');
   if(animation)animation.cancel();
   audioTone(220+c*38,.075);
  }
 });
 await Promise.all(jobs);
}
async function spin(){
 if(busy)return;const free=state.free>0,bet=free?state.freeBet:BETS[state.betIndex];
 if(!free&&state.credits<bet){message('NOT ENOUGH CREDITS','Lower the bet or reset the free demo.');return;}
 busy=true;activeBet=bet;clearHighlights();state.lastWin=0;
 // Resolve complete outcome before animation so refreshing cannot erase a loss or repeat a win.
 if(free)state.free--;else{state.credits-=bet;for(const [key,factor] of [['grand',.21],['major',.11],['mini',.05]])state.jackpots[key]=safeAdd(state.jackpots[key],Math.max(1,Math.floor(bet*factor)));}
 const grid=randomGrid(),result=evaluate(grid,bet,state.jackpots);
 state.credits=safeAdd(state.credits,result.total);state.lastWin=result.total;state.spins=safeAdd(state.spins,1);if(result.total){state.wins=safeAdd(state.wins,1);state.best=Math.max(state.best,result.total);}
 if(result.freeAward){state.free=safeAdd(state.free,result.freeAward);state.freeBet=bet;}
 if(!state.free)state.freeBet=null;
 if(result.jackpot)state.jackpots[result.jackpot]=BASE[result.jackpot];
 state.grid=grid;state.history.unshift({bet,win:result.total,free,jackpot:result.jackpot||''});state.history.length=Math.min(4,state.history.length);persist();
 // Delay displaying outcome until reels have finished.
 $('spin').disabled=true;$('minus').disabled=true;$('plus').disabled=true;$('reset').disabled=true;$('turbo').disabled=true;$('help').disabled=true;$('sound').disabled=true;
 $('spin-label').textContent='SPINNING';$('spin-sub').textContent='PLEASE WAIT';$('credits').textContent=format(Math.max(0,state.credits-result.total));$('lastWin').textContent='0';
 message(free?'BONUS SPIN':'REELS SPINNING',free?'No credits deducted':'Good luck!');audioTone(220,.13);
 try{await animateGrid(grid);}finally{
  activeBet=null;busy=false;drawGrid(grid);
  for(const pos of result.winning){const [c,r]=pos.split(',').map(Number);cells[c][r].classList.add('is-win');}
  for(const pos of result.scatters){const [c,r]=pos.split(',').map(Number);cells[c][r].classList.add('is-scatter');}
  render();
  if(result.jackpot){message(result.jackpot.toUpperCase()+' JACKPOT!','Won '+format(result.total)+' credits'+(result.freeAward?' · '+result.freeAward+' free spins!':''),'win');winningSound(true);}
  else if(result.freeAward){message(result.freeAward+' FREE SPINS!','Won '+format(result.total)+' credits · '+state.free+' bonus spins available','bonus');winningSound(true);}
  else if(result.total){message('WIN  '+format(result.total)+' CREDITS',result.lineWins.length+' winning '+(result.lineWins.length===1?'payline':'paylines')+(state.free?' · '+state.free+' free spins left':''),'win');winningSound(false);}
  else if(state.free){message('BONUS SPINS',state.free+' free spins remaining','bonus');}
  else if(state.credits<BETS[state.betIndex])message('OUT OF CREDITS','Lower your bet or reset the demo to start again.');
  else message('TRY AGAIN','No win on this spin · 10 active paylines');
 }
}
function reset(){if(busy)return;const settings={sound:state.sound,turbo:state.turbo};state={...initialState(),...settings};clearHighlights();drawGrid(state.grid);persist();render();message('LET’S PLAY','New demo session · 2,000 virtual credits');$('reset-dialog').close();}
function populateRules(){for(const s of SYMBOLS.filter(s=>s.pay)){const tr=document.createElement('tr');for(const value of [(s.glyph?s.glyph+' ':'')+s.name,...s.pay.map(n=>n+'×')]){const td=document.createElement('td');td.textContent=value;tr.appendChild(td);}$('paytable-body').appendChild(tr);}
LINES.forEach((line,i)=>{const card=document.createElement('div');card.className='line-card';card.textContent='Line '+(i+1);const mini=document.createElement('div');mini.className='line-mini';for(let r=0;r<3;r++)for(let c=0;c<5;c++){const dot=document.createElement('span');dot.className='line-dot'+(line[c]===r?' active':'');mini.appendChild(dot);}card.appendChild(mini);$('line-grid').appendChild(card);});}
$('spin').addEventListener('click',spin);$('minus').addEventListener('click',()=>adjustBet(-1));$('plus').addEventListener('click',()=>adjustBet(1));$('sound').addEventListener('click',toggleSound);$('turbo').addEventListener('click',()=>{if(busy)return;state.turbo=!state.turbo;persist();render();});$('help').addEventListener('click',()=>$('rules').showModal());$('close-rules').addEventListener('click',()=>$('rules').close());$('reset').addEventListener('click',()=>{if(!busy)$('reset-dialog').showModal();});$('cancel-reset').addEventListener('click',()=>$('reset-dialog').close());$('cancel-reset-top').addEventListener('click',()=>$('reset-dialog').close());$('confirm-reset').addEventListener('click',reset);
document.addEventListener('keydown',e=>{if(e.repeat||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey)return;const interactive=e.target instanceof HTMLElement&&['BUTTON','INPUT','SELECT','TEXTAREA','A'].includes(e.target.tagName);if(e.code==='Space'&&!interactive){e.preventDefault();spin();}else if(e.key==='ArrowUp'){e.preventDefault();adjustBet(1);}else if(e.key==='ArrowDown'){e.preventDefault();adjustBet(-1);}else if(e.key.toLowerCase()==='m')toggleSound();});
populateRules();drawGrid(state.grid);render();
if(state.free)message('BONUS SPINS',format(state.free)+' free spins ready','bonus');else if(state.credits<BETS[state.betIndex])message('LOW CREDITS','Lower the bet or reset the free demo.');
})();
