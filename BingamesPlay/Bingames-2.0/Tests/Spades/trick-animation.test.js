'use strict';
// Simulate DOM and animation completion. This checks motion state and timing,
// but does not benchmark actual browser frame rates.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const source=readFileSync(join(__dirname,'../../Bingames/wwwroot/spades/trick-animation.js'),'utf8');

function fixture(reduced=false){
  const events=new Map(),docEvents=new Map();
  class El{
    constructor({left=0,top=0,width=63,height=88,id='',seat=0,winner=false}={}){
      this.rect={left,top,width,height};this.offsetWidth=width;this.offsetHeight=height;this.dataset={cardId:id,seat:String(seat)};
      this.children=[];this.parent=null;this.classes=new Set(winner?['winner']:[]);this.attrs={};this.listeners={};this.runs=[];
      this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x)};
      this.style={setProperty:(key,val)=>{this.style[key]=val}};
    }
    appendChild(el){el.parent=this;this.children.push(el);return el}
    remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}}
    getBoundingClientRect(){return this.rect}
    setAttribute(k,v){this.attrs[k]=v}
    addEventListener(k,fn){this.listeners[k]=fn}
    fire(k){this.listeners[k]?.()}
    querySelector(s){return s==='.playing-card'?new El():s==='.avatar'?this.avatar:null}
    querySelectorAll(s){return s==='.back-mini'?(this.stack||[]):[]}
    cloneNode(){return new El(this.rect)}
    animate(frames,options){this.runs.push({frames,options})}
  }
  const body=new El(),hand=[],trick=[],seats={};
  ['s','w','n','e'].forEach((name,i)=>{
    const seat=seats[name]=new El();seat.avatar=new El({left:150+i*100,top:150,width:48,height:48});seat.stack=[new El({left:150+i*100,top:180,width:19,height:28})];
  });
  let state={hand,trick};
  const document={body,hidden:false,
    querySelectorAll(sel){return sel.startsWith('#hand')?state.hand:state.trick},
    querySelector(sel){return seats[sel.slice(-1)]},
    createElement(){return new El()},
    addEventListener:(k,v)=>docEvents.set(k,v)};
  const window={matchMedia:()=>({matches:reduced}),addEventListener:(k,v)=>events.set(k,v)};
  vm.runInContext(source,vm.createContext({window,document,setTimeout:()=>1,clearTimeout:()=>{}}));
  return {anim:window.TrickAnimation,body,state,seats,events,El,document,docEvents};
}

let f=fixture(),{anim,body,state,El}=f;
state.hand=[new El({id:'A♠',left:100,top:600,width:80,height:112}),new El({id:'2♣',left:160,top:600,width:80,height:112})];
let before=anim.capture();
state.hand=[new El({id:'2♣',left:130,top:600,width:80,height:112})];
state.trick=[new El({id:'A♠',seat:0,left:400,top:300})];
anim.sync(before);
assert.equal(body.children.length,1);
let flight=body.children[0].children[0];
assert.equal(flight.className,'trick-flying-card throwing-card');
assert.equal(flight.style['--motion-duration'],'210ms');
assert.equal(flight.style['--motion-dx'],'-291.5px');
assert.equal(state.trick[0].classes.has('trick-in-flight'),true);
assert.equal(state.hand[0].runs.length,1);

// The same card is still in flight after a replacement render: no duplicates.
before=anim.capture();const old=state.trick[0];
state.trick=[new El({id:'A♠',seat:0,left:400,top:300})];
anim.sync(before);
assert.equal(body.children[0].children.length,1);
assert.equal(state.trick[0].classes.has('trick-in-flight'),true);
assert.equal(old.classes.has('trick-in-flight'),false);
flight.fire('animationend');
assert.equal(body.children.length,0);
assert.equal(state.trick[0].classes.has('trick-in-flight'),false);

// An opponent's played card starts at that opponent's mini card stack.
before=anim.capture();
state.trick.push(new El({id:'3♠',seat:1,left:310,top:220}));
anim.sync(before);
flight=body.children[0].children[0];
assert.equal(flight.style['--motion-from-sx'],'0.63');
assert.equal(flight.style['--motion-dx'],'-82px');
flight.fire('animationend');

// Full completed trick: four cards go to its winner in a stagger.
state.trick=[
 new El({id:'A♠',seat:0,left:400,top:300,winner:true}),
 new El({id:'3♠',seat:1,left:310,top:220}),
 new El({id:'7♠',seat:2,left:400,top:140}),
 new El({id:'9♠',seat:3,left:490,top:220})];
before=anim.capture();state.trick=[];anim.sync(before);
const collect=body.children[0].children.slice();
assert.equal(collect.length,4);
assert.ok(collect.every(el=>el.className.includes('collecting-card')));
assert.equal(collect[3].style['--motion-delay'],'54ms');
collect.forEach(el=>el.fire('animationend'));
assert.equal(body.children.length,0);

// Cancel for viewport changes; reduced-motion users have no duplicate cards.
before=anim.capture();state.trick=[new El({id:'J♦',seat:2,left:400,top:140})];anim.sync(before);
assert.equal(state.trick[0].classes.has('trick-in-flight'),true);
f.events.get('scroll')();assert.equal(body.children.length,0);assert.equal(state.trick[0].classes.has('trick-in-flight'),false);
f=fixture(true);before=f.anim.capture();f.state.trick=[new f.El({id:'3♦',seat:2,left:400,top:140})];f.anim.sync(before);
assert.equal(f.body.children.length,0);assert.equal(f.state.trick[0].classes.has('trick-in-flight'),false);
console.log('PASS: card origin, throw duration, hand shift, polling/re-render, four-card collection, cleanup and reduced motion.');
