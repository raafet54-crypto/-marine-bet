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
document.getElementById('categories').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;document.querySelectorAll('#categories button').forEach(x=>x.classList.toggle('active',x===b));render()}));
search.addEventListener('input',render);
providerSelect.addEventListener('change',()=>{selectedProvider=providerSelect.value;render()});
document.getElementById('favoritesOnly').addEventListener('click',e=>{onlyFavorites=!onlyFavorites;e.currentTarget.setAttribute('aria-pressed',String(onlyFavorites));e.currentTarget.textContent=onlyFavorites?'★ المفضلة فقط':'☆ المفضلة';render()});
more.addEventListener('click',()=>loadCatalog(true));
loadCatalog(false);

// MARINE Original games: trusted server outcomes and the existing virtual wallet.
(async function initMarineOriginals(){
 const balanceEl=document.getElementById('originalBalance');
 if(!balanceEl)return;
 const resultEls={roulette:document.getElementById('rouletteResult'),crash:document.getElementById('crashResult')};
 const buttons={roulette:document.getElementById('playRoulette'),crash:document.getElementById('playCrash')};
 let client=null;
 const fmt=n=>Number(n||0).toLocaleString('en-US');
 const say=(game,msg)=>{if(resultEls[game])resultEls[game].textContent=msg;};
 try{
  const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2');
  client=createClient('https://gujmjxiadqqybrvreqzn.supabase.co','sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix',{auth:{persistSession:true,autoRefreshToken:true}});
  async function refresh(){
   const {data:{session}}=await client.auth.getSession();
   if(!session){balanceEl.textContent='0 — سجّل الدخول';return null;}
   const {data,error}=await client.from('profiles').select('demo_credits,role,is_active').eq('id',session.user.id).single();
   if(error)throw error;
   balanceEl.textContent=fmt(data.demo_credits);
   return {session,profile:data};
  }
  async function play(game,stake,extra){
   for(const b of Object.values(buttons))b.disabled=true;
   say(game,'جارٍ تنفيذ الجولة والتحقق من الرصيد...');
   try{
    const state=await refresh();
    if(!state){say(game,'سجّل الدخول أولاً لاستخدام المحفظة الافتراضية.');return;}
    if(state.profile.role!=='user'||state.profile.is_active!==true){say(game,'هذه الألعاب متاحة لحساب لاعب نشط فقط.');return;}
    if(!Number.isSafeInteger(stake)||stake<1||stake>10000){say(game,'أدخل قيمة صحيحة بين 1 و10000 نقطة.');return;}
    const {data,error}=await client.functions.invoke('virtual-game-play',{body:{game,stake,...extra}});
    if(error)throw error;
    if(!data?.success)throw new Error(data?.error||'تعذر تنفيذ الجولة.');
    const r=data.result;
    const summary=game==='roulette'
      ? 'الرقم الفائز '+r.winning_number+' • '+(r.won?'فزت!':'لم تفز هذه المرة.')
      : 'نقطة الانهيار ×'+Number(r.crash_point).toFixed(2)+' • '+(r.won?'نجحت عملية السحب!':'انتهت الجولة قبل نقطة السحب.');
    say(game,summary+' العائد: '+fmt(data.payout)+' • الرصيد: '+fmt(data.balance)+' نقطة.');
    balanceEl.textContent=fmt(data.balance);
   }catch(e){say(game,e.message||'حدث خطأ في الجولة.');try{await refresh();}catch{}}
   finally{for(const b of Object.values(buttons))b.disabled=false;}
  }
  buttons.roulette.addEventListener('click',()=>play('roulette',Number(document.getElementById('rouletteStake').value),{pick:Number(document.getElementById('roulettePick').value)}));
  buttons.crash.addEventListener('click',()=>play('crash',Number(document.getElementById('crashStake').value),{cashout_at:Number(document.getElementById('crashTarget').value)}));
  await refresh();
  client.auth.onAuthStateChange(()=>{refresh().catch(()=>{balanceEl.textContent='تعذر تحميل الرصيد';});});
 }catch(e){balanceEl.textContent='تعذر تهيئة المحفظة';for(const g of ['roulette','crash'])say(g,e.message||'خطأ اتصال');}
})();

(async function initMarineOriginals(){
 const balanceEl=document.getElementById('originalBalance'); if(!balanceEl)return;
 const resultEls={roulette:document.getElementById('rouletteResult'),crash:document.getElementById('crashResult')};
 const buttons={roulette:document.getElementById('playRoulette'),crash:document.getElementById('playCrash')};
 let client=null;
 const fmt=n=>Number(n||0).toLocaleString('en-US');
 const say=(g,m)=>{if(resultEls[g])resultEls[g].textContent=m;};
 try{
  const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2');
  client=createClient('https://gujmjxiadqqybrvreqzn.supabase.co','sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix',{auth:{persistSession:true,autoRefreshToken:true}});
  async function refresh(){
   const {data:{session}}=await client.auth.getSession();
   if(!session){balanceEl.textContent='0 — سجّل الدخول';return null;}
   const {data,error}=await client.from('profiles').select('demo_credits,role,is_active').eq('id',session.user.id).single();
   if(error)throw error; balanceEl.textContent=fmt(data.demo_credits); return {session,profile:data};
  }
  async function play(game,stake,extra){
   Object.values(buttons).forEach(b=>b.disabled=true);say(game,'جارٍ تنفيذ الجولة والتحقق من الرصيد...');
   try{
    const state=await refresh();
    if(!state){say(game,'سجّل الدخول أولاً لاستخدام المحفظة الافتراضية.');return;}
    if(state.profile.role!=='user'||state.profile.is_active!==true){say(game,'هذه الألعاب متاحة لحساب لاعب نشط فقط.');return;}
    if(!Number.isSafeInteger(stake)||stake<1||stake>10000){say(game,'أدخل قيمة صحيحة بين 1 و10000 نقطة.');return;}
    const {data,error}=await client.functions.invoke('virtual-game-play',{body:{game,stake,...extra}});
    if(error)throw error;if(!data?.success)throw new Error(data?.error||'تعذر تنفيذ الجولة.');
    const r=data.result,summary=game==='roulette'?'الرقم الفائز '+r.winning_number+' • '+(r.won?'فزت!':'لم تفز هذه المرة.'):'نقطة الانهيار ×'+Number(r.crash_point).toFixed(2)+' • '+(r.won?'نجحت عملية السحب!':'انتهت الجولة قبل نقطة السحب.');
    say(game,summary+' العائد: '+fmt(data.payout)+' • الرصيد: '+fmt(data.balance)+' نقطة.');balanceEl.textContent=fmt(data.balance);
   }catch(e){say(game,e.message||'حدث خطأ في الجولة.');try{await refresh();}catch{}}
   finally{Object.values(buttons).forEach(b=>b.disabled=false);}
  }
  buttons.roulette.addEventListener('click',()=>play('roulette',Number(document.getElementById('rouletteStake').value),{pick:Number(document.getElementById('roulettePick').value)}));
  buttons.crash.addEventListener('click',()=>play('crash',Number(document.getElementById('crashStake').value),{cashout_at:Number(document.getElementById('crashTarget').value)}));
  await refresh();client.auth.onAuthStateChange(()=>refresh().catch(()=>balanceEl.textContent='تعذر تحميل الرصيد'));
 }catch(e){balanceEl.textContent='تعذر تهيئة المحفظة';say('roulette',e.message||'خطأ اتصال');say('crash',e.message||'خطأ اتصال');}
})();
