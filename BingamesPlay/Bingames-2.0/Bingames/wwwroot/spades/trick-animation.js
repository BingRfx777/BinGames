/* Purely visual transitions shared by Solo and Multiplayer. No game-state mutations. */
(function (root) {
  'use strict';
  const THROW_MS = 210;
  const COLLECT_MS = 180;
  const COLLECT_STAGGER_MS = 18;
  const HAND_SHIFT_MS = 125;
  const SEATS = ['s','w','n','e'];
  const ANGLES = [-5,-9,3,9];
  const activeThrows = new Map();
  const effects = new Set();
  let layer = null;

  function reduced() {
    return !!(document.hidden || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches));
  }
  function measure(el) {
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
      width: el.offsetWidth || rect.width, height: el.offsetHeight || rect.height
    };
  }
  function capture() {
    const hand = new Map(), trick = new Map(), seats = new Map();
    for (const el of document.querySelectorAll('#hand [data-card-id]')) {
      const rect = measure(el);
      if (rect) hand.set(el.dataset.cardId, {el,rect});
    }
    for (const el of document.querySelectorAll('#trick [data-card-id]')) {
      const rect = measure(el);
      if (!rect) continue;
      const seat = Number(el.dataset.seat);
      const face = el.querySelector('.playing-card');
      trick.set(el.dataset.cardId, {el,rect,seat,face,winner:el.classList.contains('winner')});
    }
    SEATS.forEach((seat,i) => {
      const el = document.querySelector('.seat-'+seat);
      if (!el) return;
      const stack = el.querySelectorAll('.back-mini');
      const source = measure(stack[stack.length-1]) || measure(el.querySelector('.avatar'));
      const collect = measure(el.querySelector('.avatar')) || source;
      if (source) seats.set(i,{source,collect});
    });
    return {hand,trick,seats};
  }

  function ensureLayer() {
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'trick-flight-layer';
      layer.setAttribute('aria-hidden','true');
      document.body.appendChild(layer);
    }
    return layer;
  }

  function finish(effect) {
    if (!effects.has(effect)) return;
    effects.delete(effect);
    clearTimeout(effect.timeout);
    effect.target?.classList.remove('trick-in-flight');
    effect.node.remove();
    if (effect.id && activeThrows.get(effect.id) === effect) activeThrows.delete(effect.id);
    if (!effects.size && layer) {layer.remove(); layer=null;}
  }

  function cancel() {
    for (const effect of [...effects]) finish(effect);
    activeThrows.clear();
  }

  function makeEffect({face,source,dest,size,fromAngle,toAngle,fromScale,toScale,collect=false,delay=0,id=null,target=null}) {
    if (!face || !source || !dest || !size || size.width <= 0 || size.height <= 0) return;
    const node = document.createElement('div');
    node.className = 'trick-flying-card' + (collect?' collecting-card':' throwing-card');
    node.appendChild(face.cloneNode(true));
    node.style.left = dest.x + 'px';
    node.style.top = dest.y + 'px';
    node.style.width = size.width + 'px';
    node.style.height = size.height + 'px';
    const dx = source.x - dest.x, dy = source.y - dest.y;
    const mid = collect ? .38 : .30;
    const props = {
      '--motion-dx':dx+'px','--motion-dy':dy+'px',
      '--motion-mid-x':(dx*mid)+'px',
      '--motion-mid-y':(dy*mid-(collect?3:8))+'px',
      '--motion-from-angle':fromAngle+'deg','--motion-to-angle':toAngle+'deg',
      '--motion-mid-angle':(fromAngle*.36+toAngle*.64)+'deg',
      '--motion-from-sx':fromScale[0],'--motion-from-sy':fromScale[1],
      '--motion-mid-sx':fromScale[0]*mid+toScale[0]*(1-mid),
      '--motion-mid-sy':fromScale[1]*mid+toScale[1]*(1-mid),
      '--motion-to-sx':toScale[0],'--motion-to-sy':toScale[1],
      '--motion-duration':(collect?COLLECT_MS:THROW_MS)+'ms',
      '--motion-delay':delay+'ms'
    };
    Object.entries(props).forEach(([k,v])=>node.style.setProperty(k,String(v)));
    const effect={node,target,id,timeout:null};
    effects.add(effect);
    if (target) target.classList.add('trick-in-flight');
    if (id) activeThrows.set(id,effect);
    node.addEventListener('animationend',()=>finish(effect),{once:true});
    ensureLayer().appendChild(node);
    effect.timeout=setTimeout(()=>finish(effect),(collect?COLLECT_MS:THROW_MS)+delay+160);
  }

  function collectTrick(before,after) {
    if (before.trick.size!==4 || [...before.trick.keys()].some(id=>after.trick.has(id))) return;
    const winner=[...before.trick.values()].find(c=>c.winner);
    if (!winner) return;
    const dest=after.seats.get(winner.seat)?.collect || before.seats.get(winner.seat)?.collect;
    if (!dest) return;
    const cards=[...before.trick.values()].sort((a,b)=>Number(a.winner)-Number(b.winner));
    cards.forEach((card,index)=>{
      makeEffect({face:card.face,source:card.rect,dest,size:card.rect,
        fromAngle:ANGLES[card.seat]||0,toAngle:0,fromScale:[1,1],toScale:[.22,.22],
        collect:true,delay:index*COLLECT_STAGGER_MS});
    });
  }

  function slideRemainingHand(before,after) {
    // A short FLIP animation closes the gap left by the played card.
    if (before.hand.size!==after.hand.size+1 || after.hand.size===0) return;
    for (const [id,card] of after.hand) {
      const old=before.hand.get(id);
      if (!old || typeof card.el.animate!=='function') continue;
      const dx=old.rect.x-card.rect.x;
      if (Math.abs(dx)<1) continue;
      card.el.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0px)'}],
        {duration:HAND_SHIFT_MS,easing:'cubic-bezier(.2,.66,.28,1)'});
    }
  }

  function sync(before,{enabled=true}={}) {
    if (!before || !enabled || reduced()) {cancel();return;}
    const after=capture();
    // A render may replace an active destination node because of multiplayer
    // polling or a button update. Reattach the hidden state, never replay it.
    for (const [id,effect] of [...activeThrows]) {
      const replacement=after.trick.get(id);
      if (!replacement) finish(effect);
      else {
        effect.target?.classList.remove('trick-in-flight');
        effect.target=replacement.el;
        effect.target.classList.add('trick-in-flight');
      }
    }
    collectTrick(before,after);
    for (const [id,card] of after.trick) {
      if (before.trick.has(id) || activeThrows.has(id)) continue;
      const own=card.seat===0?before.hand.get(id)?.rect:null;
      const seat=before.seats.get(card.seat)?.source || after.seats.get(card.seat)?.source;
      const source=own || seat;
      if (!source) continue;
      const fromScale=own
        ? [source.width/card.rect.width,source.height/card.rect.height]
        : [.63,.63];
      makeEffect({face:card.face,source,dest:card.rect,size:card.rect,fromAngle:card.seat===1?-16:card.seat===3?16:0,
        toAngle:ANGLES[card.seat]||0,fromScale,toScale:[1,1],id,target:card.el});
    }
    slideRemainingHand(before,after);
  }

  // Coordinates are captured in viewport space; cancel cosmetic slides when
  // changes in the viewport would make those starting positions inaccurate.
  root.addEventListener('resize',cancel);
  root.addEventListener('scroll',cancel,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  root.TrickAnimation={capture,sync,cancel};
})(window);
