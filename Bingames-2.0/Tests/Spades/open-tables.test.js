'use strict';
// Simulate the browser UI and server responses; no .NET server is required.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const web=join(__dirname,'../../Bingames/wwwroot/spades');
const E=require(join(web,'engine.js'));
const html=readFileSync(join(web,'multiplayer.html'),'utf8');
assert.doesNotMatch(html,/joinCode|roomCode|copyCode|gameCode|Room code/i);
const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
class Node {
 constructor(){this._html='';this.textContent='';this.hidden=false;this.style={};this.disabled=false;this.value='';this.attributes={};this.classList={add(){},remove(){}};}
 set innerHTML(v){this._html=v} get innerHTML(){return this._html}
 setAttribute(k,v){this.attributes[k]=v}
 querySelectorAll(){return []}
}
const nodes=Object.fromEntries(ids.map(id=>[id,new Node()]));
const requests=[],timers=new Map();let nextId=0,tableResponse=[];
const waiting={code:'OPEN01',tableName:'Bing’s table',seat:2,host:0,revision:1,phase:'lobby',round:1,trickNumber:1,turn:0,broken:false,winningPlayer:-1,players:['Bing','Mason','Guest','Jade'].map((name,i)=>({name,human:i%2===0,host:i===0,bid:null,taken:0,cards:0})),hand:[],revealed:false,legal:[],trick:[],scores:[0,0],bags:[0,0],logs:[]};
const window={};
const ctx=vm.createContext({window,Engine:E,DealAnimation:{active:false,cancel(){},play({onFinish}){onFinish()}},TrickAnimation:{capture(){return{}},sync(){},cancel(){}},document:{getElementById:id=>nodes[id]||null},sessionStorage:{getItem(){return null},setItem(){},removeItem(){}},setTimeout(fn,ms){let id=++nextId;timers.set(id,{fn,ms});return id},clearTimeout(id){timers.delete(id)},navigator:{},location:{protocol:'http:'},confirm(){return true},alert(){},console,
fetch:async(url,options)=>{
 requests.push({url,options});
 if(url==='/api/rooms/open')return{ok:true,json:async()=>structuredClone(tableResponse)};
 if(url==='/api/rooms/OPEN01/join')return{ok:true,json:async()=>({code:'OPEN01',token:'private-session-token',state:structuredClone(waiting)})};
 if(url==='/api/rooms/OPEN01/leave')return{ok:true,json:async()=>({left:true})};
 throw Error('Unexpected route: '+url);
}});
vm.runInContext(readFileSync(join(web,'render-cache.js'),'utf8'),ctx);
ctx.RenderCache=window.RenderCache;
vm.runInContext(readFileSync(join(web,'multiplayer.js'),'utf8'),ctx);
const evaluate=code=>vm.runInContext(code,ctx);
const drain=()=>new Promise(resolve=>setImmediate(resolve));

(async()=>{
 await drain();
 assert.equal(nodes.joinTable.disabled,true);
 assert.match(nodes.directoryStatus.textContent,/No open tables/);
 tableResponse=[
  {id:'OPEN01',name:'Bing’s table',players:1,capacity:4},
  {id:'FULL01',name:'Full table',players:4,capacity:4}
 ];
 await evaluate('refreshDirectory()');
 assert.match(nodes.joinRoom.innerHTML,/Bing’s table/);
 assert.match(nodes.joinRoom.innerHTML,/1\/4 players/);
 assert.doesNotMatch(nodes.joinRoom.innerHTML,/Full table/);
 assert.equal(nodes.joinRoom.value,'OPEN01');
 assert.equal(nodes.joinTable.disabled,false);
 tableResponse.push({id:'OPEN02',name:'Jade’s table',players:2,capacity:4});
 await evaluate('refreshDirectory()');
 assert.equal(nodes.joinRoom.value,'OPEN01','preserve choice when list refreshes');
 assert.match(nodes.joinRoom.innerHTML,/Jade’s table/);
 nodes.joinName.value='Guest';
 nodes.joinForm.onsubmit({preventDefault(){}});
 await drain();
 const joinRequest=requests.find(r=>r.url.endsWith('/join'));
 assert.deepEqual(JSON.parse(joinRequest.options.body),{name:'Guest'});
 assert.equal(joinRequest.options.headers['X-Room-Token'],undefined);
 assert.equal(nodes.roomView.hidden,false);
 assert.equal(nodes.roomTitle.textContent,'Bing’s table');
 assert.equal(nodes.gameTable.textContent,'Bing’s table');
 assert.equal(nodes.lobby.hidden,true);
 assert.equal(evaluate('session.token'),'private-session-token');
 await evaluate("act('leave')");
 await drain();
 assert.equal(nodes.lobby.hidden,false);
 assert.equal(nodes.roomView.hidden,true);
 assert.equal(evaluate('session'),null);
 const leaveRequest=requests.find(r=>r.url.endsWith('/leave'));
 assert.equal(leaveRequest.options.headers['X-Room-Token'],'private-session-token');
 console.log('PASS: empty directory, named tables, full-table filtering, selection preservation, code-free join, authenticated leave.');
})().catch(e=>{console.error(e);process.exitCode=1});
