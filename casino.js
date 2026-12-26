const API='https://gujmjxiadqqybrvreqzn.supabase.co/functions/v1/demoslot-catalog';
window.addEventListener('error',e=>{const s=document.getElementById('catalogStatus');if(s)s.textContent='خطأ في تشغيل الكتالوج: '+(e.message||'JavaScript error');});
let games=[],category='all',favorites=new Set(),onlyFavorites=false,nextCursor=null,loading=false,selectedProvider='';
const providerSelect=document.getElementById('providerSelect');
const providerNames=new Map();
function syncProviderOptions(items=[]){items.forEach(item=>{if(item&&typeof item==='object'){const slug=String(item.slug||'').trim(),name=String(item.name||slug).trim();if(slug&&name){const count=Number(item.games_count||0),old=providerNames.get(slug);providerNames.set(slug,{slug,name,count:Math.max(count,old?.count||0)});}}else{const name=String(item||'').trim();if(name)providerNames.set(name,{slug:name,name,count:0});}});const keep=selectedProvider;const list=[...providerNames.values()].sort((a,b)=>a.name.localeCompare(b.name));providerSelect.innerHTML='<option value="">All Game Providers ('+list.length+')</option>'+list.map(p=>'<option value="'+esc(p.slug)+'">'+esc(p.name)+(p.count?' ('+p.count+')':'')+'</option>').join('');providerSelect.value=keep;}
const grid=document.getElementById('gameGrid'),search=document.getElementById('gameSearch'),empty=document.getElementById('emptyState');
const status=document.createElement('p');status.id='catalogStatus';status.className='catalog-status';status.textContent='جارٍ الاتصال بكتالوج DemoSlot…';grid.before(status);
const more=document.createElement('button');more.id='loadMoreGames';more.className='favorite-filter';more.textContent='تحميل المزيد من الألعاب';more.hidden=true;grid.after(more);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function categoryOf(g){const t=String(g.type||'').toLowerCase();if(['roulette','blackjack','baccarat','poker','video-poker','bingo','keno','dice'].includes(t))return'table';if(['crash','instant','scratch'].includes(t))return'crash';return'slots'}
function render(){
 const q=search.value.trim().toLowerCase();
 const list=games.filter(g=>(category==='all'||categoryOf(g)===category)&&(!selectedProvider||String(g.provider_slug||'')===selectedProvider||String(g.provider||'')===selectedProvider)&&(!onlyFavorites||favorites.has(String(g.id)))&&(String(g.name||'').toLowerCase().includes(q)||String(g.provider||'').toLowerCase().includes(q)));
 grid.innerHTML=list.map(g=>'<article class="game-card" data-game="'+esc(g.slug)+'"><span class="game-badge">'+esc(g.provider||'DemoSlot')+'</span><button class="game-fav '+(favorites.has(String(g.id))?'active':'')+'" data-fav="'+esc(g.id)+'" aria-label="إضافة للمفضلة">'+(favorites.has(String(g.id))?'★':'☆')+'</button><div class="game-art '+(g.cover_portrait||g.cover_landscape||g.thumb?'game-image':'art-blue')+'">'+(g.cover_portrait||g.cover_landscape||g.thumb?'<img loading="lazy" src="'+esc(g.cover_portrait||g.cover_landscape||g.thumb)+'" alt="'+esc(g.name)+'">':'🎮')+'</div><h3>'+esc(g.name)+'</h3><span>Demo مجاني • '+esc(g.type||'Game')+'</span><button class="play-demo" data-play="'+esc(g.slug)+'">▶ Play</button></article>').join('');
 empty.hidden=list.length>0;more.hidden=!nextCursor;
 grid.querySelectorAll('[data-fav]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();const id=String(b.dataset.fav);favorites.has(id)?favorites.delete(id):favorites.add(id);render()}));
 grid.querySelectorAll('[data-play]').forEach(b=>b.addEventListener('click',()=>launch(b.dataset.play,b)));
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchCatalogPage(cursor){
 const url=API+(cursor?'?cursor='+encodeURIComponent(cursor):'');
 for(let attempt=0;attempt<4;attempt++){
  const res=await fetch(url),data=await res.json().catch(()=>({}));
  if(res.status===429){
   const wait=Math.max(1000,Math.min(60000,Number(res.headers.get('Retry-After')||2)*1000));
   status.textContent='حدّ الطلبات من DemoSlot؛ سنعيد المحاولة بعد '+Math.ceil(wait/1000)+' ثوانٍ…';
   await sleep(wait);continue;
  }
  if(!res.ok)throw new Error(data.message||data.error||('HTTP '+res.status));
  return data;
 }
 throw new Error('rate_limited');
}
async function loadCatalog(append=false){
 if(loading)return;loading=true;status.textContent='جارٍ تحميل كامل كتالوج DemoSlot…';more.disabled=true;
 try{
  let cursor=append?nextCursor:null,pages=0,total=append?games.length:0;
  if(!append){games=[];nextCursor=null;providerNames.clear();syncProviderOptions([]);render();}
  do{
   const data=await fetchCatalogPage(cursor);
   const incoming=Array.isArray(data.games)?data.games:[];
   const seen=new Set(games.map(g=>String(g.slug||g.id)));
   for(const g of incoming){const key=String(g.slug||g.id);if(!seen.has(key)){games.push(g);seen.add(key);}}
   syncProviderOptions([...(Array.isArray(data.providers)?data.providers:[]),...incoming.map(g=>({slug:g.provider_slug||g.provider,name:g.provider,games_count:0}))]);
   cursor=data.next_cursor||null;nextCursor=cursor;pages++;total=games.length;
   status.textContent='تم تحميل '+total.toLocaleString('en')+' لعبة من '+providerNames.size+' مزوّداً • الصفحة '+pages+'…';
   render();
   if(cursor)await sleep(1100);
  }while(cursor);
  status.textContent='اكتمل تحميل الكتالوج: '+total.toLocaleString('en')+' لعبة من '+providerNames.size+' مزوّداً.';
  more.hidden=true;
 }catch(e){
  status.textContent='تم تحميل '+games.length+' لعبة حتى الآن. تعذّر إكمال الكتالوج: '+e.message+'؛ اضغط تحميل المزيد للمتابعة.';
  more.hidden=!nextCursor;
  grid.innerHTML='';render();
 }finally{loading=false;more.disabled=false;}
}
let activeGameOverlay=null;
function closeGameOverlay(){
 if(!activeGameOverlay)return;
 const old=activeGameOverlay;activeGameOverlay=null;
 if(document.fullscreenElement===old&&document.exitFullscreen){document.exitFullscreen().catch(()=>{});}
 old.remove();document.body.classList.remove('game-open');
 document.removeEventListener('keydown',onGameEscape);
}
function onGameEscape(e){if(e.key==='Escape')closeGameOverlay();}
async function launch(slug,button){
 if(activeGameOverlay)return;
 const overlay=document.createElement('section');overlay.className='game-overlay';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
 const bar=document.createElement('div');bar.className='game-overlay-bar';
 const title=document.createElement('strong');title.textContent='جارٍ تشغيل اللعبة…';
 const close=document.createElement('button');close.type='button';close.className='game-overlay-close';close.textContent='✕ إغلاق';close.addEventListener('click',closeGameOverlay);
 bar.append(title,close);
 const stage=document.createElement('div');stage.className='game-overlay-stage';stage.textContent='جارٍ تحميل اللعبة…';
 const credit=document.createElement('p');credit.className='demoslot-credit';credit.innerHTML='Free demo by <a href="https://www.demoslot.com/" rel="follow">DemoSlot</a>';
 overlay.append(bar,stage,credit);document.body.append(overlay);activeGameOverlay=overlay;document.body.classList.add('game-open');
 document.addEventListener('keydown',onGameEscape);close.focus();
 // Request fullscreen synchronously from the Play click, before any network await.
 if(overlay.requestFullscreen){overlay.requestFullscreen().catch(()=>{});}
 try{
  const res=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug})});
  const data=await res.json();if(!res.ok)throw new Error(data.message||data.error||'تعذر تشغيل اللعبة');
  if(!activeGameOverlay)return;
  title.textContent=data.title||'Free demo';
  const frame=document.createElement('iframe');frame.src=data.launch_url;frame.title=data.title||'Free demo';frame.allow='fullscreen; autoplay';frame.allowFullscreen=true;frame.referrerPolicy='no-referrer-when-downgrade';frame.loading='eager';
  stage.replaceChildren(frame);
 }catch(e){
  if(activeGameOverlay){stage.textContent='تعذر تشغيل اللعبة: '+e.message;const retry=document.createElement('button');retry.className='game-overlay-close';retry.textContent='إغلاق';retry.addEventListener('click',closeGameOverlay);stage.append(retry);}
 }
}
let freeDemoOverlay=null;
function closeFreeDemo(){
 if(!freeDemoOverlay)return;
 const old=freeDemoOverlay;freeDemoOverlay=null;
 if(document.fullscreenElement===old&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});
 old.remove();document.body.classList.remove('game-open');
 document.removeEventListener('keydown',freeDemoEscape);
}
function freeDemoEscape(e){if(e.key==='Escape')closeFreeDemo();}
function launchFreeDemo(){
 if(freeDemoOverlay)return;
 const overlay=document.createElement('section');overlay.className='game-overlay';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
 const bar=document.createElement('div');bar.className='game-overlay-bar';
 const title=document.createElement('strong');title.textContent='Gates of Olympus — FreeDemo.Games';
 const close=document.createElement('button');close.type='button';close.className='game-overlay-close';close.textContent='✕ إغلاق';close.addEventListener('click',closeFreeDemo);
 bar.append(title,close);
 const stage=document.createElement('div');stage.className='game-overlay-stage freedemo-stage';
 const widget=document.createElement('div');widget.className='freedemo-game-widget';widget.dataset.gameSlug='gates-of-olympus';stage.append(widget);
 const credit=document.createElement('p');credit.className='demoslot-credit';credit.innerHTML='Free demo by <a href="https://freedemo.games/" target="_blank" rel="noopener">FreeDemo.Games</a>';
 overlay.append(bar,stage,credit);document.body.append(overlay);freeDemoOverlay=overlay;document.body.classList.add('game-open');
 document.addEventListener('keydown',freeDemoEscape);close.focus();
 if(overlay.requestFullscreen)overlay.requestFullscreen().catch(()=>{});
 const script=document.createElement('script');script.async=true;script.src='https://api.freedemo.games/assets/widget/v1/js/game.widget.js?v=20261006_1';
 script.onerror=()=>{if(freeDemoOverlay)stage.textContent='تعذر تحميل مشغل FreeDemo. تحقق من اتصالك أو من سماح النطاق.';};
 document.body.append(script);
}
document.getElementById('playFreeDemo')?.addEventListener('click',launchFreeDemo);
document.getElementById('categories').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;document.querySelectorAll('#categories button').forEach(x=>x.classList.toggle('active',x===b));render()}));
search.addEventListener('input',render);
providerSelect.addEventListener('change',()=>{selectedProvider=providerSelect.value;render()});
document.getElementById('favoritesOnly').addEventListener('click',e=>{onlyFavorites=!onlyFavorites;e.currentTarget.setAttribute('aria-pressed',String(onlyFavorites));e.currentTarget.textContent=onlyFavorites?'★ المفضلة فقط':'☆ المفضلة';render()});
more.addEventListener('click',()=>loadCatalog(true));
loadCatalog(false);
