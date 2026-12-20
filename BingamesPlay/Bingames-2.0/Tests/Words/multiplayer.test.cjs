const assert=require('node:assert/strict');
const {createServer}=require('./server.cjs');
const {makeClient}=require('../../Bingames/wwwroot/words/multiplayer.js');
const E=require('../../Bingames/wwwroot/words/engine.js');
const {once}=require('node:events');
global.window={};require('../../Bingames/wwwroot/words/words.js');const dict=new Set(window.WORDS);
(async()=>{
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const api=makeClient((url,init)=>fetch(origin+url,init),()=> 'http:');
 try{
  assert.deepEqual((await api.list()).tables,[]);
  const host=await api.create('Bing');assert.ok(host.roomId);assert.equal(host.code,undefined);assert.equal(host.snapshot.ready,false);assert.equal(host.snapshot.state.board.length,225);assert.equal(host.snapshot.state.players[0].rack.length,7);assert.deepEqual(host.snapshot.state.players[1].rack,[]);
  const lobby=await api.list();assert.deepEqual(lobby.tables,[{roomId:host.roomId,hostName:'Bing',tableType:'classic'}]);
  assert.equal(lobby.tables[0].token,undefined);
  const guest=await api.join(lobby.tables[0].roomId,'Friend');assert.equal(guest.snapshot.ready,true);assert.deepEqual(guest.snapshot.state.players[0].rack,[]);assert.equal(guest.snapshot.state.players[1].rack.length,7);
  assert.notEqual(host.token,guest.token);assert.deepEqual((await api.list()).tables,[]);
  await assert.rejects(api.join(host.roomId,'Third'),e=>e.status===409);
  await assert.rejects(api.get({roomId:host.roomId,token:'invalid'}),e=>e.status===401);
  let a=await api.get(host);assert.equal(a.state.players[1].name,'Friend');assert.equal(a.state.players[1].rack.length,0);
  await assert.rejects(api.turn(guest,{revision:a.revision,kind:'pass'}),e=>e.status===409);
  await assert.rejects(api.turn(host,{revision:a.revision,kind:'play',placements:[{i:0,letter:'Z'}]}),e=>e.status===400);
  const game={board:a.state.board,players:a.state.players,current:0,tableType:a.state.tableType};
  const move=E.getAI(dict)(game);
  if(move){const updated=await api.turn(host,{revision:a.revision,kind:'play',placements:move.placements});assert.ok(updated.state.players[0].score>0);assert.equal(updated.state.current,1);a=updated;}
  else{a=await api.turn(host,{revision:a.revision,kind:'pass'});}
  let b=await api.get(guest);assert.deepEqual(b.state.board,a.state.board);assert.equal(b.state.players[0].score,a.state.players[0].score);assert.equal(b.state.current,1);
  await assert.rejects(api.turn(guest,{revision:b.revision-1,kind:'pass'}),e=>e.status===409);
  b=await api.turn(guest,{revision:b.revision,kind:'shuffle'});assert.equal(b.state.current,1);
  b=await api.turn(guest,{revision:b.revision,kind:'swap',indices:[0]});assert.equal(b.state.current,0);
  const updated=await api.get(host);assert.equal(updated.state.turns,2);assert.deepEqual(updated.state.players[1].rack,[]);
  await api.leave(guest);assert.equal((await api.get(host)).closed,true);
  const waiting=await api.create('Another player');assert.equal((await api.list()).tables.length,1);await api.leave(waiting);assert.deepEqual((await api.list()).tables,[]);
  await assert.rejects(api.create('Invalid','nonexistent'),e=>e.status===400);
  const quick=await api.create('Quick player','quick'),royale=await api.create('Royale player','royale');
  const tables=(await api.list()).tables;assert.equal(tables.find(x=>x.roomId===quick.roomId).tableType,'quick');assert.equal(tables.find(x=>x.roomId===royale.roomId).tableType,'royale');
  assert.equal(quick.snapshot.state.bagCount,53);assert.equal(royale.snapshot.state.bagCount,93);
  const quickGuest=await api.join(quick.roomId,'Guest');
  assert.equal(quickGuest.snapshot.state.tableType,'quick');assert.equal(quickGuest.snapshot.state.board.length,169);assert.equal(quickGuest.snapshot.state.bagCount,46);
  let qs=await api.get(quick);
  for(let i=0;i<4;i++){qs=await api.turn(i%2?quickGuest:quick,{revision:qs.revision,kind:'pass'});}
  assert.equal(qs.state.over,true);
  const royaleGuest=await api.join(royale.roomId,'Royale guest');
  assert.equal(royaleGuest.snapshot.state.tableType,'royale');assert.equal(royaleGuest.snapshot.state.board.length,169);
  await api.leave(royaleGuest);
  const regal=await api.create('Regal host','regal');
  assert.equal(regal.snapshot.state.tableType,'regal');assert.equal(regal.snapshot.state.board.length,225);
  assert.equal((await api.list()).tables.find(t=>t.roomId===regal.roomId).tableType,'regal');
  const regalGuest=await api.join(regal.roomId,'Regal guest');assert.equal(regalGuest.snapshot.state.tableType,'regal');
  const regalState=await api.get(regal);const regalMove=E.getAI(dict)({board:regalState.state.board,players:regalState.state.players,current:0,tableType:'regal'});
  if(regalMove){const played=await api.turn(regal,{revision:regalState.revision,kind:'play',placements:regalMove.placements});assert.equal(played.state.players[0].score,regalMove.score);assert.deepEqual((await api.get(regalGuest)).state.board,played.state.board);}
  await api.leave(regalGuest);
  const html=await fetch(origin+'/');assert.equal(html.status,200);assert.match(await html.text(),/Multiplayer/);
  console.log('Multiplayer HTTP tests passed: public table discovery and joining, rack privacy, authentication, validation, score and board synchronization, swap, leave.');
 }finally{server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
