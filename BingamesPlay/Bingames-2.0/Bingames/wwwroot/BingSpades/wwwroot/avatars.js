/* Original BingSpades avatar picker. All choices are local until you join
   a multiplayer table, where the server shares them only with room members. */
(function(root){
  'use strict';
  const KEY='bingspades.avatar.v1';
  const icons={initial:['A','Initial'],spade:['♠','Spade'],crown:['♛','Crown'],diamond:['♦','Diamond'],star:['★','Star'],heart:['♥','Heart'],fox:['🦊','Fox'],cat:['🐱','Cat'],lion:['🦁','Lion'],butterfly:['🦋','Butterfly'],sunglasses:['😎','Sunglasses'],rose:['🌹','Rose']};
  const colors={royal:'Royal purple',gold:'Gold',emerald:'Emerald',sapphire:'Sapphire',ruby:'Ruby',onyx:'Onyx'};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function validate(value){
    if(typeof value!=='string'||value.length>20000)return 'initial';
    if(/^photo:[A-Za-z0-9+/]+={0,2}$/.test(value))return value;
    const [format,icon,color,...rest]=value.split(':');
    return format==='icon'&&!rest.length&&own(icons,icon)&&own(colors,color)?value:'initial';
  }
  let selected='initial',draft='initial',saveHook=async()=>{},changeHook=()=>{};
  try{selected=validate(root.localStorage.getItem(KEY))}catch{}
  function markup(value,fallback='B'){
    value=validate(value);
    if(value==='initial')return '<div class="avatar">'+esc(fallback)+'</div>';
    if(value.startsWith('photo:'))return '<div class="avatar avatar-custom avatar-photo"><img alt="" src="data:image/jpeg;base64,'+value.slice(6)+'"></div>';
    const [,icon,color]=value.split(':');
    return '<div class="avatar avatar-custom avatar-'+color+'"><span>'+esc(icon==='initial'?fallback:icons[icon][0])+'</span></div>';
  }
  function setSelected(value){
    selected=validate(value);
    try{root.localStorage.setItem(KEY,selected)}catch{}
  }
  function encodePhoto(file){
    if(!file||!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type))return Promise.reject(new Error('Choose a JPG, PNG, WebP or GIF photo.'));
    if(file.size>12000000)return Promise.reject(new Error('Choose a photo under 12 MB.'));
    return new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(file), img=new Image();
      img.onload=()=>{
        try{
          if(!img.naturalWidth||!img.naturalHeight)throw new Error('This photo could not be read.');
          const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
          const ctx=canvas.getContext('2d');ctx.fillStyle='#221b32';ctx.fillRect(0,0,128,128);
          const size=Math.min(img.naturalWidth,img.naturalHeight);
          ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,128,128);
          for(const quality of [.82,.66,.48,.3]){
            const data=canvas.toDataURL('image/jpeg',quality);
            if(data.startsWith('data:image/jpeg;base64,')&&data.length<18680){resolve('photo:'+data.split(',')[1]);return;}
          }
          throw new Error('The photo could not be compressed. Try a smaller image.');
        }catch(e){reject(e)}finally{URL.revokeObjectURL(url)}
      };
      img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('This photo could not be opened.'))};
      img.src=url;
    });
  }
  function init(){
    const header=document.querySelector('.shell > .topbar');
    if(!header||document.querySelector('.avatar-profile-button'))return;
    let actions=header.querySelector('.top-actions');
    if(!actions){actions=document.createElement('div');actions.className='top-actions';header.appendChild(actions)}
    const trigger=document.createElement('button');trigger.type='button';trigger.className='ghost avatar-profile-button';
    trigger.setAttribute('aria-label','Customize my avatar');actions.prepend(trigger);
    const dialog=document.createElement('dialog');dialog.className='avatar-profile-dialog';dialog.setAttribute('aria-labelledby','avatar-profile-title');
    dialog.innerHTML='<h2 id="avatar-profile-title">My avatar</h2><div class="avatar-profile-preview" id="avatar-preview"></div>'
      +'<h3>Choose an icon</h3><div class="avatar-profile-icons" role="group" aria-label="Avatar icons"></div>'
      +'<h3>Choose a color</h3><div class="avatar-profile-colors" role="group" aria-label="Avatar colors"></div>'
      +'<h3>Or upload your own photo</h3><input class="avatar-profile-upload" type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Upload avatar photo">'
      +'<p class="avatar-profile-note">Photos are cropped square and saved in this browser. When you join a multiplayer table, your avatar is visible to the other players there.</p>'
      +'<div class="avatar-profile-error" role="alert"></div><div class="avatar-profile-actions"><button type="button" class="ghost" data-reset>Default</button><button type="button" class="ghost" data-cancel>Cancel</button><button type="button" class="gold-btn" data-save>Save avatar</button></div>';
    document.body.appendChild(dialog);
    const preview=dialog.querySelector('#avatar-preview'), iconList=dialog.querySelector('.avatar-profile-icons'), colorList=dialog.querySelector('.avatar-profile-colors'), input=dialog.querySelector('input'), msg=dialog.querySelector('.avatar-profile-error'), save=dialog.querySelector('[data-save]');
    let saving=false,processing=false,photoEpoch=0,currentInitial='B';
    function updateButton(){trigger.innerHTML=markup(selected,currentInitial)+'<span>My avatar</span>'}
    function setDraft(v){draft=validate(v);const parts=draft.split(':');preview.innerHTML=markup(draft,currentInitial);iconList.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(parts[0]==='icon'&&parts[1]===b.dataset.icon||draft==='initial'&&b.dataset.icon==='initial')));colorList.querySelectorAll('button').forEach(b=>{b.disabled=draft.startsWith('photo:')||saving;b.setAttribute('aria-pressed',String(parts[2]===b.dataset.color))});save.disabled=saving||processing}
    Object.entries(icons).forEach(([id,[symbol,name]])=>{const b=document.createElement('button');b.type='button';b.dataset.icon=id;b.textContent=symbol;b.title=name;b.setAttribute('aria-label',name);b.onclick=()=>{photoEpoch++;processing=false;msg.textContent='';setDraft('icon:'+id+':'+(draft.split(':')[2]||'royal'))};iconList.appendChild(b)});
    Object.entries(colors).forEach(([id,name])=>{const b=document.createElement('button');b.type='button';b.dataset.color=id;b.textContent=name;b.onclick=()=>{const icon=draft.split(':')[1]||'initial';setDraft('icon:'+icon+':'+id)};colorList.appendChild(b)});
    input.onchange=async()=>{const epoch=++photoEpoch;processing=true;save.disabled=true;msg.textContent='';try{const v=await encodePhoto(input.files[0]);if(epoch===photoEpoch)setDraft(v)}catch(e){if(epoch===photoEpoch)msg.textContent=e.message}finally{if(epoch===photoEpoch){processing=false;save.disabled=saving}input.value=''}};
    const close=()=>{if(!saving){++photoEpoch;processing=false;dialog.close()}};
    dialog.querySelector('[data-cancel]').onclick=close;
    dialog.querySelector('[data-reset]').onclick=()=>{photoEpoch++;processing=false;msg.textContent='';setDraft('initial')};
    dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
    trigger.onclick=()=>{msg.textContent='';const name=document.getElementById('hostName')?.value||document.getElementById('joinName')?.value;currentInitial=name?.trim().charAt(0).toUpperCase()||'B';setDraft(selected);dialog.showModal()};
    save.onclick=async()=>{
      if(saving||processing)return;
      saving=true;msg.textContent='';
      const value=draft,controls=[...dialog.querySelectorAll('button,input')];controls.forEach(el=>el.disabled=true);
      try{await saveHook(value);setSelected(value);updateButton();dialog.close();changeHook()}
      catch(e){msg.textContent=e.message||'Unable to save avatar. Try again.'}
      finally{saving=false;controls.forEach(el=>el.disabled=false);setDraft(draft)}
    };
    updateButton();
  }
  root.AvatarProfile={get:()=>selected,markup,validate,onSave:fn=>{saveHook=fn},onChange:fn=>{changeHook=fn}};
  if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else if(document.readyState)init()}
})(typeof window!=='undefined'?window:globalThis);
