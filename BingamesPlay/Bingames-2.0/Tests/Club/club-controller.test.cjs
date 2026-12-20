// Browser-controller contract test: exercises the lobby using a fake DOM and server.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.resolve(__dirname,'../../Bingames/wwwroot/assets/club.js');
const h=require(file);
assert.equal(h.completed([{score:0},{score:null}]),1);
assert.equal(h.allAnswered([0,1,2,3,0]),true);
assert.equal(h.allAnswered([0,1,2,3,null]),false);
assert.equal(h.allAnswered(Array(5)),false);
assert.equal(h.weekRange('2026-12-14','2026-12-21'),'Dec 14 – Dec 20 UTC');
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.events={};this.style={};this.attrs={};this._text='';this.hidden=false;this.disabled=false;this.checked=false;this.open=false;this.value='';this.classList={toggle:()=>{}}}
 set textContent(v){this._text=String(v);this.children=[]}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}
 append(...elements){this.children.push(...elements)}
 replaceChildren(...elements){this._text='';this.children=elements}
 addEventListener(name,fn){(this.events[name]??=[]).push(fn)}
 async emit(name){for(const fn of this.events[name]||[])await fn({preventDefault(){}})}
 setAttribute(k,v){this.attrs[k]=String(v)}
 focus(){}
 showModal(){this.open=true}
 close(){this.open=false}
 querySelector(sel){return this.walk().find(el=>el.tagName==='input'&&el.name==='avatar'&&el.checked)}
 walk(){return this.children.flatMap(c=>[c,...c.walk()])}
}
const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
const storage=new Map();
let profile=null,score=null,seen=[];
const state=()=>({day:'2026-12-18',weekStart:'2026-12-14',weekEnd:'2026-12-21',profile,myRank:score!==null?1:null,leaders:score!==null?[{rank:1,name:profile.name,avatar:profile.avatar,points:score,me:true}]:[],daily:[{kind:'spades',score,maxPoints:500},{kind:'words',score:null,maxPoints:500}]});
const qs=Array.from({length:5},(_,i)=>({prompt:'Question '+(i+1),detail:'Test detail',choices:['North','East','South','West']}));
const fetch=async(url,opts)=>{
 const body=opts.body&&JSON.parse(opts.body);seen.push([url,opts.method,body]);
 let data;
 if(url==='/api/club'&&opts.method==='GET')data=state();
 else if(url==='/api/club/profile'&&opts.method==='POST'){profile={name:body.name,avatar:body.avatar,tier:'Bronze',points:0,daysPlayed:0,weekPoints:0};data={created:true}}
 else if(url==='/api/club/profile'&&opts.method==='DELETE'){profile=null;score=null;data={deleted:true}}
 else if(url==='/api/club/challenge/spades')data={day:'2026-12-18',kind:'spades',questions:qs,maxPoints:500,completed:score};
 else if(url==='/api/club/submit'){assert.deepEqual(body.answers,[0,0,0,0,0]);score=500;Object.assign(profile,{points:500,weekPoints:500,daysPlayed:1});data={score:500,maxPoints:500,correct:Array(5).fill(true),answerKey:Array(5).fill('North'),dashboard:state()}}
 else throw Error('Unexpected request '+url);
 return {ok:true,json:async()=>data}
};
const document={getElementById:$,createElement:tag=>new Element(tag),createTextNode:text=>{const e=new Element('text');e.textContent=text;return e},querySelectorAll:()=>[]};
const sandbox={window:{},document,fetch,console,localStorage:{setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},confirm:()=>true};
vm.runInNewContext(fs.readFileSync(file,'utf8'),sandbox);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 await tick();assert.equal($('heroName').textContent,'Welcome, guest');assert.equal($('startSpades').disabled,false);
 await $('startSpades').emit('click');assert.ok($('profileDialog').open);
 $('profileName').value='Bing';const choice=$('avatarOptions').walk().find(e=>e.tagName==='input'&&e.value==='♠');
 assert.ok(choice?.checked);
 // The fake form is indexed by ID; emulate dialog's descendant lookup.
 $('profileDialog').querySelector=()=>choice;
 await $('profileForm').emit('submit');assert.equal($('heroName').textContent,'Bing');assert.ok($('challengeDialog').open);assert.equal(storage.get('bingames-club-name'),'Bing');
 for(let i=0;i<5;i++){const input=$('quizBody').walk().find(e=>e.tagName==='input'&&e.value==='0');assert.ok(input);await input.emit('change');await $('quizNext').emit('click')}
 assert.equal($('heroPoints').textContent,'500');assert.equal($('myStanding').textContent,'#1');
 assert.equal($('startSpades').disabled,true);assert.equal($('startSpades').textContent,'Done');assert.equal($('dailyProgress').attrs['aria-valuenow'],'1');assert.match($('leaderboard').textContent,/Bing/);assert.match($('quizBody').textContent,/500 \/ 500/);
 await $('quizNext').emit('click');assert.equal($('challengeDialog').open,false);
 await $('profileButton').emit('click');await $('deleteProfile').emit('click');assert.equal($('heroName').textContent,'Welcome, guest');assert.equal(storage.has('bingames-club-name'),false);
 console.log('PASS: profile creation, challenge entry, all five questions, score display, weekly standing, completion lock, and profile deletion.');
})().catch(e=>{console.error(e);process.exitCode=1});
