/* Decorative elements only; no persistent data and no gameplay hooks. */
(() => {
  const wall = document.createElement('div');
  wall.className='royal-wall'; wall.setAttribute('aria-hidden','true');
  const suits = ['♠','♠','♠','♠'];
  for(let i=0;i<480;i++){const span=document.createElement('span');span.textContent=suits[i%4];wall.append(span)}
  document.body.prepend(wall);
  document.querySelectorAll('.table-area').forEach(table=>{
    const emblem=document.createElement('div');
    emblem.className='table-emblem';emblem.setAttribute('aria-hidden','true');
    emblem.innerHTML='<span class="emblem-suit">♠</span><span class="emblem-type">BingSpades<small>THE ROYAL TABLE</small></span>';
    table.querySelector('.table-felt')?.after(emblem);
  });
})();
