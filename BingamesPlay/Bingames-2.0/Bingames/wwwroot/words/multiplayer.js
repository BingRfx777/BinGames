(function(root){
'use strict';
class RoomError extends Error{
 constructor(message,status=0){super(message);this.name='RoomError';this.status=status;}
}
function makeClient(fetcher=fetch,protocol=()=>typeof location==='undefined'?'http:':location.protocol){
 async function request(path,method='GET',body=null,token=''){
  if(!['http:','https:'].includes(protocol()))throw new RoomError('Multiplayer requires the Visual Studio web server. Open the solution and press Ctrl+F5.');
  const headers={Accept:'application/json'};
  if(body!==null)headers['Content-Type']='application/json';
  if(token)headers.Authorization='Bearer '+token;
  let response;
  try{
   response=await fetcher('/api/words/rooms'+path,{method,headers,cache:'no-store',...(body===null?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
  }catch{throw new RoomError('Could not reach the game server. Check the shared website address and connection.');}
  let data;try{data=await response.json();}catch{throw new RoomError('The multiplayer API is unavailable. Run the ASP.NET project, not a static HTML host.',response.status);}
  if(!response.ok)throw new RoomError(data.error||'The multiplayer request failed.',response.status);
  return data;
 }
 const roomPath=roomId=>'/'+encodeURIComponent(String(roomId));
 return {
  list:()=>request(''),
  create:(name,tableType='classic')=>request('','POST',{name,tableType}),
  join:(roomId,name)=>request(roomPath(roomId)+'/join','POST',{name}),
  get:session=>request(roomPath(session.roomId),'GET',null,session.token),
  turn:(session,action)=>request(roomPath(session.roomId)+'/turn','POST',action,session.token),
  leave:session=>request(roomPath(session.roomId)+'/leave','POST',null,session.token)
 };
}
const api={makeClient,RoomError};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BingMultiplayer=api;
})(typeof window==='undefined'?globalThis:window);
