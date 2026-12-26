/* Bingames club: same-origin profile, daily skill puzzles and weekly leaderboard. */
(function(root){
'use strict';
const AVATARS=['♠','♥','♦','♣','♛','★','✦','✿'];
const names={spades:'Spades strategy',words:'Word scramble'};
const points=n=>Number(n||0).toLocaleString('en-US');
function humanDate(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return 'Today';return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))}
function weekRange(start,end){if(!start||!end)return 'This week';let last=new Date(end+'T00:00:00Z');last.setUTCDate(last.getUTCDate()-1);return humanDate(start)+' – '+humanDate(last.toISOString().slice(0,10))+' UTC'}
function completed(daily){return daily.filter(x=>x.score!==null&&x.score!==undefined).length}
function allAnswered(answers){return answers.length===5&&Array.from(answers).every(n=>Number.isInteger(n)&&n>=0&&n<=3)}
// Pure helpers remain usable in tests without a DOM.
const helpers={humanDate,weekRange,completed,allAnswered,points};
if(typeof module!=='undefined'&&module.exports){module.exports=helpers;return}
const $=id=>document.getElementById(id);
let dashboard=null,quiz=null,index=0,answers=[],pendingChallenge=null,quizBusy=false,profileBusy=false,loading=false,resultView=false;
const profileDialog=$('profileDialog'),challengeDialog=$('challengeDialog');
function make(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node}
async function api(path,options={}){
 const config={method:options.method||'GET',credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json'}};
 if(options.body!==undefined){config.headers['Content-Type']='application/json';config.body=JSON.stringify(options.body)}
 let response;
 try{response=await fetch('/api/club'+path,config)}catch{throw Error('The club server is unavailable. Check your connection.')}
 let data;try{data=await response.json()}catch{throw Error('Run Bingames in Visual Studio using Ctrl+F5 to use club profiles and challenges.')}
 if(!response.ok)throw Object.assign(new Error(data?.error||'Something went wrong. Please try again.'),{status:response.status});
 return data;
}
function status(message=''){const el=$('clubStatus');el.textContent=message;el.hidden=!message}
function rememberName(name){try{if(name)localStorage.setItem('bingames-club-name',name);else localStorage.removeItem('bingames-club-name')}catch{}}
function render(state){
 dashboard=state;
 const p=state.profile;
 $('navAvatar').textContent=p?.avatar||'♠';$('navName').textContent=p?.name||'Create profile';
 $('heroAvatar').textContent=p?.avatar||'♠';$('heroName').textContent=p?.name||'Welcome, guest';$('heroTier').textContent=p?.tier||'Not ranked yet';
 $('heroPoints').textContent=p?points(p.points):'—';$('heroDays').textContent=p?points(p.daysPlayed):'—';
 $('heroProfile').replaceChildren(document.createTextNode(p?'Edit profile ':'Create free profile '),make('span','','→'));
 rememberName(p?.name);
 $('dailyDate').textContent=humanDate(state.day);
 $('weekRange').textContent=weekRange(state.weekStart,state.weekEnd);
 $('myStanding').textContent=state.myRank?'#'+state.myRank:'—';$('myWeekScore').textContent=points(p?.weekPoints)+' points';
 const entries=state.daily||[];
 for(const kind of ['spades','words']){
  const d=entries.find(x=>x.kind===kind),btn=$(kind==='spades'?'startSpades':'startWords'),label=$(kind+'Score');
  const done=d?.score!==null&&d?.score!==undefined;
  btn.disabled=!d||done;
  btn.textContent=done?'Done':'Play';
  label.textContent=done?points(d.score)+' / '+points(d.maxPoints)+' points':'Up to '+points(d?.maxPoints||500)+' points';
 }
 const count=completed(entries);
 $('dailyProgressLabel').textContent=count+' of 2 completed';
 $('dailyProgress').setAttribute('aria-valuenow',String(count));$('dailyBar').style.width=(count*50)+'%';
 const board=$('leaderboard');board.replaceChildren();
 if(!state.leaders?.length){const empty=make('div','empty-board');empty.append(make('span','','♛'),make('p','','No results yet. Earn points in a daily challenge to join this week’s ranking.'));board.append(empty)}
 else for(const leader of state.leaders){
  const row=make('div','leader-row'+(leader.me?' me':''));
  row.append(make('span','leader-rank','#'+leader.rank),make('span','leader-avatar',leader.avatar),make('span','leader-name',leader.name+(leader.me?' (you)':'')),make('span','leader-points',points(leader.points)+' pts'));board.append(row);
 }
 status();
}
async function load(){
 if(loading)return;loading=true;$('refreshLeaderboard').disabled=true;
 try{render(await api(''))}
 catch(e){status(e.message+' You can still launch the games.');if(!dashboard){$('dailyDate').textContent='Unavailable';$('leaderboard').replaceChildren(make('div','empty-board','Weekly rankings unavailable. Run the project server to connect.'))}}
 finally{loading=false;$('refreshLeaderboard').disabled=false}
}
function openProfile(next=null){
 if(profileBusy)return;
 pendingChallenge=next;
 const p=dashboard?.profile;
 $('profileTitle').textContent=p?'Edit player profile':'Create your profile';$('profileName').value=p?.name||'';
 $('profileError').textContent='';$('deleteProfile').hidden=!p;
 const opts=$('avatarOptions');opts.replaceChildren();
 for(const avatar of AVATARS){
  const label=make('label','avatar-option'),input=make('input');input.type='radio';input.name='avatar';input.value=avatar;input.checked=avatar===(p?.avatar||'♠');input.setAttribute('aria-label','Avatar '+avatar);label.append(input,make('span','',avatar));opts.append(label)
 }
 if(!profileDialog.open)profileDialog.showModal();
 $('profileName').focus();
}
function closeProfile(){if(profileBusy)return;pendingChallenge=null;profileDialog.close()}
async function saveProfile(event){
 event.preventDefault();if(profileBusy)return;
 const name=$('profileName').value.trim(),avatar=profileDialog.querySelector('input[name=avatar]:checked')?.value;
 if(name.length<2||name.length>24){$('profileError').textContent='Enter a display name from 2 to 24 characters.';return}
 if(!avatar)return;
 profileBusy=true;$('saveProfile').disabled=true;$('profileError').textContent='';
 try{
  await api('/profile',{method:'POST',body:{name,avatar}});
  const next=pendingChallenge;pendingChallenge=null;profileDialog.close();render(await api(''));
  if(next)await startChallenge(next);
 }catch(e){$('profileError').textContent=e.message;if(!profileDialog.open)status(e.message)}
 finally{profileBusy=false;$('saveProfile').disabled=false}
}
async function deleteProfile(){
 if(profileBusy||!confirm('Delete your profile, challenge history and leaderboard scores? This cannot be undone.'))return;
 profileBusy=true;$('saveProfile').disabled=true;$('deleteProfile').disabled=true;$('profileError').textContent='';
 try{await api('/profile',{method:'DELETE'});pendingChallenge=null;profileDialog.close();render(await api(''))}
 catch(e){$('profileError').textContent=e.message}
 finally{profileBusy=false;$('saveProfile').disabled=false;$('deleteProfile').disabled=false}
}
function renderQuiz(){
 const q=quiz.questions[index],wrap=$('quizBody');wrap.replaceChildren();
 const step=make('p','quiz-status','Question '+(index+1)+' of '+quiz.questions.length);
 const prompt=make('h3','quiz-prompt',q.prompt),detail=make('p','quiz-detail',q.detail),choices=make('fieldset','quiz-choices');
 const legend=make('legend','', 'Choose one answer');legend.style.position='absolute';legend.style.width='1px';legend.style.height='1px';legend.style.overflow='hidden';choices.append(legend);
 q.choices.forEach((choice,n)=>{
  const label=make('label','quiz-option'),input=make('input');
  input.type='radio';input.name='quiz-choice';input.value=String(n);input.checked=answers[index]===n;
  input.addEventListener('change',()=>{answers[index]=n;$('quizNext').disabled=false;$('challengeError').textContent=''});
  label.append(input,make('span','',choice));choices.append(label);
 });
 wrap.append(step,prompt,detail,choices);
 $('quizBack').hidden=false;$('quizBack').textContent=index===0?'Cancel':'Back';$('quizBack').disabled=false;
 $('quizNext').textContent=index===quiz.questions.length-1?'Submit answers':'Next';$('quizNext').disabled=answers[index]===null;
}
async function startChallenge(kind){
 if(quizBusy||!dashboard)return;
 if(!dashboard.profile){openProfile(kind);return}
 if(!names[kind])return;
 quizBusy=true;const btn=$(kind==='spades'?'startSpades':'startWords');btn.disabled=true;
 try{
  quiz=await api('/challenge/'+kind);
  if(quiz.completed!==null&&quiz.completed!==undefined){await load();return}
  index=0;answers=Array(quiz.questions.length).fill(null);resultView=false;
  $('challengeTitle').textContent=names[kind];$('challengeType').textContent='DAILY CHALLENGE · '+humanDate(quiz.day);$('challengeError').textContent='';
  renderQuiz();challengeDialog.showModal();
 }catch(e){status(e.message)}
 finally{quizBusy=false;if(dashboard?.daily?.find(x=>x.kind===kind)?.score==null)btn.disabled=false}
}
function closeChallenge(){if(quizBusy)return;challengeDialog.close();quiz=null;answers=[];resultView=false}
function showQuizResult(r){
 resultView=true;const wrap=$('quizBody');wrap.replaceChildren();
 wrap.append(make('div','quiz-result',points(r.score)+' / '+points(r.maxPoints)),make('p','quiz-result-note','Challenge completed. Your points have been added to the weekly ranking.'));
 const list=make('ol','quiz-answer-list');
 r.correct.forEach((correct,i)=>{const item=make('li',correct?'correct':'');item.append(make('strong','',(correct?'Correct':'Incorrect')+' · Question '+(i+1)),make('span','', 'Answer: '+r.answerKey[i]));list.append(item)});
 wrap.append(list);$('quizBack').hidden=true;$('quizNext').textContent='Done';$('quizNext').disabled=false;$('challengeError').textContent='';
}
async function advanceQuiz(){
 if(quizBusy||!quiz)return;
 if(resultView){closeChallenge();return}
 if(answers[index]===null)return;
 if(index<quiz.questions.length-1){index++;renderQuiz();return}
 if(!allAnswered(answers)){$('challengeError').textContent='Answer all five questions first.';return}
 quizBusy=true;$('quizNext').disabled=true;$('quizBack').disabled=true;$('challengeError').textContent='';
 try{const r=await api('/submit',{method:'POST',body:{day:quiz.day,kind:quiz.kind,answers}});render(r.dashboard);showQuizResult(r)}
 catch(e){if(e.status===409){$('challengeError').textContent=e.message;await load();resultView=true;$('quizNext').textContent='Close';$('quizBack').hidden=true}else $('challengeError').textContent=e.message;$('quizNext').disabled=false;$('quizBack').disabled=false}
 finally{quizBusy=false}
}
$('profileButton').addEventListener('click',()=>openProfile());$('heroProfile').addEventListener('click',()=>openProfile());
$('profileForm').addEventListener('submit',saveProfile);$('profileClose').addEventListener('click',closeProfile);$('deleteProfile').addEventListener('click',deleteProfile);
profileDialog.addEventListener('cancel',e=>{e.preventDefault();closeProfile()});
$('startSpades').addEventListener('click',()=>startChallenge('spades'));$('startWords').addEventListener('click',()=>startChallenge('words'));$('refreshLeaderboard').addEventListener('click',load);
$('challengeClose').addEventListener('click',closeChallenge);$('quizNext').addEventListener('click',advanceQuiz);$('quizBack').addEventListener('click',()=>{if(!quizBusy){if(index===0)closeChallenge();else{index--;renderQuiz()}}});
challengeDialog.addEventListener('cancel',e=>{e.preventDefault();closeChallenge()});
document.querySelectorAll('.club-nav a').forEach(a=>a.addEventListener('click',()=>{document.querySelectorAll('.club-nav a').forEach(b=>b.classList.toggle('nav-active',b===a))}));
load();
})(typeof window!=='undefined'?window:globalThis);
