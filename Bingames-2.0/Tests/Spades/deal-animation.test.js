'use strict';
// DOM simulation: validates visual scheduling and cleanup, not browser frame rate.
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=readFileSync(join(__dirname,'../../Bingames/wwwroot/spades/deal-animation.js'),'utf8');

function fixture(reduced=false) {
  const events=new Map();
  class El {
    constructor(rect={left:0,top:0,width:46,height:64}){
      this.rect=rect;this.children=[];this.parent=null;this.classes=new Set();this.attributes={};this.listeners={};
      this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x)};
      this.style={setProperty:(k,v)=>{this.style[k]=v}};
    }
    appendChild(el){el.parent=this;this.children.push(el);return el}
    remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}}
    getBoundingClientRect(){return this.rect}
    setAttribute(k,v){this.attributes[k]=v}
    addEventListener(k,fn){this.listeners[k]=fn}
    fire(k){this.listeners[k]?.()}
  }
  const table=new El({left:100,top:100,width:800,height:440}),hand=new El(),count=new El(),body=new El();
  const seats=Object.fromEntries(['w','n','e','s'].map(seat=>[seat,Array.from({length:seat==='s'?13:8},(_,i)=>new El({left:seat==='s'?180+i*52:300+i*10,top:seat==='s'?650:120,width:seat==='s'?80:19,height:seat==='s'?112:28}))]));
  const document={body,hidden:false,querySelector:()=>table,getElementById:id=>id==='hand'?hand:id==='handCount'?count:null,querySelectorAll:selector=>selector==='#hand .hand-card'?seats.s:seats[selector.match(/seat-([wne])/)[1]],createElement:()=>new El({left:480,top:300,width:46,height:64}),addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:(k)=>events.delete(k)};
  const window={matchMedia:()=>({matches:reduced}),requestAnimationFrame:()=>{},addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:(k)=>events.delete(k)};
  const context=vm.createContext({window,document,setTimeout:()=>1,clearTimeout:()=>{}});
  vm.runInContext(source,context);
  return {anim:window.DealAnimation,table,body,seats,count,events,document};
}

let f=fixture(),finished=0;
f.anim.play({onFinish:()=>finished++});
assert.equal(f.anim.active,true);
assert.equal(f.body.children.length,1);
const layer=f.body.children[0], flights=layer.children.slice();
assert.equal(flights.length,52);
assert.equal(f.seats.s.filter(c=>c.classes.has('deal-pending')).length,13);
assert.equal(f.count.textContent,'0 / 13 cards');
assert.equal(flights[0].style.animationDelay,'0ms');
assert.equal(flights[51].style.animationDelay,'1581ms');
for(let i=0;i<4;i++)flights[i].fire('animationend');
assert.equal(f.count.textContent,'1 / 13 cards');
assert.equal(f.seats.s.filter(c=>c.classes.has('deal-pending')).length,12);
for(const flight of flights.slice(4))flight.fire('animationend');
assert.equal(finished,1);
assert.equal(f.anim.active,false);
assert.equal(f.body.children.length,0);
assert.equal(f.count.textContent,'13 / 13 cards');
assert.equal(f.seats.s.some(c=>c.classes.has('deal-pending')),false);

f.anim.play({onFinish:()=>finished++});f.anim.skip();
assert.equal(finished,2);
assert.equal(f.body.children.length,0);

f.anim.play({onFinish:()=>finished++});const stale=f.body.children[0].children[0];
f.anim.cancel();stale.fire('animationend');
assert.equal(finished,2);assert.equal(f.anim.active,false);
f.anim.play({onFinish:()=>finished++});f.events.get('resize')();
assert.equal(finished,3);assert.equal(f.body.children.length,0);

f=fixture(true);f.anim.play({onFinish:()=>finished++});
assert.equal(finished,4);assert.equal(f.anim.active,false);assert.equal(f.body.children.length,0);
console.log('PASS: 52 staggered deliveries, hand progress, cleanup, skip, cancel, resize and reduced motion.');
