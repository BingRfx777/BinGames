// Optional Node.js host using the same rules engine as the browser.
// The Visual Studio solution uses the separate ASP.NET Core host.
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../Bingames/wwwroot/words');
const E=require(path.join(root,'engine.js'));global.window={};require(path.join(root,'words.js'));
const dictionary=new Set(window.WORDS);delete global.window;
const randomRoomId=()=>crypto.randomBytes(16).toString('hex');
const token=()=>crypto.randomBytes(24).toString('hex');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const allowed=new Set(['index.html','styles.css','words.js','dictionary.js','engine.js','multiplayer.js','app.js','game-rules.json']);
function createServer(){
 const rooms=new Map();
 const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 const err=(res,status,message)=>send(res,status,{error:message});
 function nameOf(name){return typeof name==='string'&&name.trim().length>=1&&name.trim().length<=24&&!/[\x00-\x1f\x7f]/.test(name.trim())?name.trim():null;}
 function touch(room){room.lastSeen=Date.now();}
 function snapshot(room,actor){
  const s=room.state;
  return {roomId:room.roomId,playerIndex:actor,revision:room.revision,ready:room.ready,closed:room.closed,lastMessage:room.lastMessage,state:{mode:'online',tableType:s.tableType,bagCount:s.bag.length,board:s.board.slice(),current:s.current,players:s.players.map((p,i)=>({name:p.name,score:p.score,rackCount:room.ready||i===0?p.rack.length:0,rack:i===actor?p.rack.slice():[]})),history:s.history.slice(0,60),turns:s.turns,quiet:s.quiet,over:s.over,words:s.words,best:s.best}};
 }
 function actor(req,room){const auth=req.headers.authorization||'';if(!auth.startsWith('Bearer '))return -1;return room.tokens.findIndex(t=>t&&t===auth.slice(7));}
 async function readBody(req){
  let bytes=0,chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)throw Object.assign(Error('Request is too large.'),{status:413});chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw Object.assign(Error('Invalid JSON.'),{status:400});}
 }
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method;
   if(p==='/api/words/rooms'&&method==='GET'){
    const tables=[...rooms.values()].filter(room=>!room.closed&&!room.ready&&Date.now()-room.lastSeen<=120000).map(room=>({roomId:room.roomId,hostName:room.state.players[0].name,tableType:room.state.tableType}));
    return send(res,200,{tables});
   }
   if(p==='/api/words/rooms'&&method==='POST'){
    const body=await readBody(req),name=nameOf(body?.name);if(!name)return err(res,400,'Enter a player name, 1–24 characters.');
    for(const [code,r] of rooms)if(Date.now()-r.lastSeen>12*60*60*1000)rooms.delete(code);
    if(rooms.size>=500)return err(res,503,'The server has too many active rooms.');
    let roomId;do{roomId=randomRoomId();}while(rooms.has(roomId));
    const tableType=body?.tableType||'classic';if(!E.validTableType(tableType))return err(res,400,'Choose an available table type.');
    const state=E.newState('local',tableType);state.mode='online';state.players[0].name=name;state.players[1].name='Waiting for player';
    // Return the second rack to the bag until an opponent joins.
    state.bag=E.shuffle([...state.bag,...state.players[1].rack]);state.players[1].rack=[];
    const room={roomId,state,tokens:[token(),null],ready:false,closed:false,revision:1,lastMessage:'Waiting for a second player.',lastSeen:Date.now()};
    rooms.set(roomId,room);return send(res,201,{roomId,token:room.tokens[0],playerIndex:0,snapshot:snapshot(room,0)});
   }
   const match=p.match(/^\/api\/words\/rooms\/([a-fA-F0-9]{32})(?:\/(join|turn|leave))?$/);
   if(match){
    const body=method==='POST'&&match[2]!=='leave'?await readBody(req):null;
    const room=rooms.get(match[1].toLowerCase());if(!room||Date.now()-room.lastSeen>12*60*60*1000)return err(res,404,'Room not found or expired.');
    if(match[2]==='join'&&method==='POST'){
     const name=nameOf(body?.name);if(!name)return err(res,400,'Enter a player name, 1–24 characters.');
     if(room.closed||room.ready||Date.now()-room.lastSeen>120000)return err(res,409,'This table is no longer available. Refresh the lobby.');
     room.state.players[1].name=name;room.state.players[1].rack=room.state.bag.splice(0,7);room.tokens[1]=token();room.ready=true;room.revision++;room.lastMessage=name+' joined. The match is ready.';touch(room);
     return send(res,200,{roomId:room.roomId,token:room.tokens[1],playerIndex:1,snapshot:snapshot(room,1)});
    }
    const index=actor(req,room);if(index<0)return err(res,401,'Your room session is invalid.');touch(room);
    if(!match[2]&&method==='GET')return send(res,200,snapshot(room,index));
    if(match[2]==='leave'&&method==='POST'){
     if(!room.closed){room.closed=true;room.state.over=true;room.revision++;room.lastMessage=room.state.players[index].name+' left the room.';}
     return send(res,200,snapshot(room,index));
    }
    if(match[2]==='turn'&&method==='POST'){
     const s=room.state;if(room.closed||s.over||!room.ready||s.current!==index||body?.revision!==room.revision)return err(res,409,'The room changed or it is not your turn.');
     const player=s.players[index];
     switch(body.kind){
      case 'play':{
       if(!Array.isArray(body.placements)||body.placements.length<1||body.placements.length>7||body.placements.some(t=>!t||typeof t.letter!=='string'||! /^[A-Z]$/.test(t.letter)||!Number.isInteger(t.i)))return err(res,400,'Place between one and seven valid letters.');
       const move=E.commit(s,body.placements,dictionary);if(!move.ok)return err(res,400,move.message);
       room.lastMessage=player.name+' played '+move.words.map(w=>w.word).join(' + ')+' for '+move.score+' points.';break;}
      case 'swap':{
       const a=body.indices;if(!Array.isArray(a)||!a.length||a.length>7||new Set(a).size!==a.length||a.some(i=>!Number.isInteger(i)||i<0||i>=player.rack.length)||!E.exchange(s,a))return err(res,400,'Choose valid tiles with enough tiles left in the bag.');
       room.lastMessage=player.name+' swapped '+a.length+' tile(s).';break;}
      case 'pass':E.skip(s);room.lastMessage=player.name+' passed.';break;
      case 'shuffle':player.rack=E.shuffle(player.rack);break;
      default:return err(res,400,'Unknown move.');
     }
     room.revision++;return send(res,200,snapshot(room,index));
    }
    return err(res,405,'Method not supported.');
   }
   if(method!=='GET'&&method!=='HEAD')return err(res,405,'Method not supported.');
   const file=p==='/'?'index.html':p.slice(1);if(!allowed.has(file))return err(res,404,'Not found.');
   const data=await fs.readFile(path.join(root,file));res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(method==='HEAD'?undefined:data);
  }catch(e){if(!res.headersSent)err(res,e.status||500,e.status?e.message:'Server error.');else res.end();}
 });
}
if(require.main===module){const port=Number(process.env.PORT||5187);createServer().listen(port,'0.0.0.0',()=>console.log('BingsWordGames multiplayer listening on port '+port));}
module.exports={createServer};
