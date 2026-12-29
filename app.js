import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL='https://gujmjxiadqqybrvreqzn.supabase.co';
const SUPABASE_KEY='sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix';
const supabase=createClient(SUPABASE_URL,SUPABASE_KEY);

let activeSport='all',selections=[],expandedMatch=null,matchesCache=[],sportCatalog=[],templatesBySport={},modelOddsByMatch={},activeDay='all',favoritesOnly=false,favorites=new Set(),marketFilter='all',activeView='all',collapsedLeagues=new Set();
let currentUser=null,currentBalance=0,autoSyncStarted=false,syncInProgress=false;
const matchesEl=document.getElementById('matches'),slipEl=document.getElementById('slipItems');
const sportIcons={football:'⚽',basketball:'🏀',tennis:'🎾',volleyball:'🏐',handball:'🤾','ice-hockey':'🏒',esports:'🎮',baseball:'⚾','american-football':'🏈',rugby:'🏉','table-tennis':'🏓',badminton:'🏸',boxing:'🥊',mma:'🥋',golf:'⛳',snooker:'🎱',pool:'🎱',darts:'🎯',motorsport:'🏎️','formula-1':'🏎️',cycling:'🚴',athletics:'🏃',swimming:'🏊',skiing:'🎿',chess:'♟️','horse-racing':'🏇'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function loadWallet(){
 const status=document.getElementById('walletBalance');
 try{
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError)throw authError;
  currentUser=user||null;
  if(!currentUser){
   currentBalance=0;
   if(status)status.innerHTML='المحفظة: <b>سجّل الدخول</b> لاستعمال رصيدك الافتراضي. <a href="login.html">تسجيل الدخول</a>';
  }else{
   const {data,error}=await supabase.from('profiles').select('demo_credits,username,role,is_active').eq('id',currentUser.id).single();
   if(error)throw error;
   currentBalance=Number(data?.demo_credits||0);
    const syncBtn=document.getElementById('syncAllSportsBtn');
    if(syncBtn)syncBtn.hidden=!(data?.role==='admin'&&data?.is_active===true);
    // Sync is operator-triggered from the admin button; do not launch a second
    // import automatically on every admin page load (cron already runs it).
   if(status)status.innerHTML='الرصيد الافتراضي: <b>'+currentBalance.toLocaleString('en-US')+'</b> نقطة';
  }
 }catch(error){
  currentUser=null;currentBalance=0;
  if(status)status.textContent='تعذر تحميل المحفظة. سجّل الدخول من جديد.';
  console.error('Wallet load failed:',error);
 }
 renderSlip();
}
function connectionState(message,ok=false){const el=document.querySelector('.connection-label');if(el){el.textContent=message;el.className=ok?'connected-label':'connection-label';}}
function shortName(name){return String(name||'').trim().split(/\s+/).map(x=>x[0]||'').join('').slice(0,3).toUpperCase();}
function dateLabel(value){if(!value)return 'موعد غير محدد';const d=new Date(value);if(Number.isNaN(d.getTime()))return 'موعد غير محدد';return d.toLocaleString('ar-TN',{dateStyle:'medium',timeStyle:'short'});}
function demoOdds(count){const p=1/Math.max(2,count);return (1/(p*1.05)).toFixed(2);}
async function loadSportsCatalog(){
 const {data,error}=await supabase.from('sports').select('id,name,slug,active').eq('active',true).order('name');
 if(error)throw error;sportCatalog=(data||[]).sort((x,y)=>x.slug==='football'?-1:y.slug==='football'?1:String(x.name||'').localeCompare(String(y.name||''),'ar'));
 const tabs=document.getElementById('sportTabs');
 tabs.innerHTML='<button class="sport-tab" role="tab" data-sport="all">🌐 كل الرياضات</button>'+sportCatalog.map(s=>'<button class="sport-tab" role="tab" data-sport="'+esc(s.slug)+'">'+(sportIcons[s.slug]||'🏅')+' '+esc(s.name)+'</button>').join('');
 if(activeSport!=='all'&&!sportCatalog.some(s=>s.slug===activeSport))activeSport=sportCatalog.find(s=>s.slug==='football')?.slug||sportCatalog[0]?.slug;
 tabs.querySelectorAll('.sport-tab').forEach(b=>b.addEventListener('click',()=>{activeSport=b.dataset.sport;expandedMatch=null;renderMatches();}));
 document.getElementById('sportsStat').textContent=sportCatalog.length+' رياضة';
 const side=document.getElementById('sidebarSports');
 if(side){side.innerHTML=sportCatalog.map(s=>'<button class="sidebar-sport" data-sport="'+esc(s.slug)+'"><span>'+(sportIcons[s.slug]||'🏅')+'</span><b>'+esc(s.name)+'</b><small>›</small></button>').join('');side.querySelectorAll('[data-sport]').forEach(b=>b.addEventListener('click',()=>{activeSport=b.dataset.sport;expandedMatch=null;renderMatches();side.querySelectorAll('.sidebar-sport').forEach(x=>x.classList.toggle('active',x===b));}));}
}
async function loadTemplates(){
 const {data,error}=await supabase.from('sport_market_templates').select('id,sport_id,market_type,name,selections,sort_order,active').eq('active',true).order('sort_order');
 if(error)throw error;templatesBySport={};
 (data||[]).forEach(t=>{(templatesBySport[t.sport_id]??=[]).push(t);});
}
async function loadMatches(silent=false){
 if(!silent) matchesEl.innerHTML='<div class="slip-empty">جارٍ تحميل المباريات والأسواق...</div>';
 if(!silent) connectionState('جارٍ الاتصال...');
 try{
  await loadSportsCatalog();await loadTemplates();
  // Real fixtures are read-only source data; simulated markets are layered from our own templates.
  // Fetch future fixtures and recent live fixtures separately. Old provider rows
  // incorrectly left as "live" must never occupy the first PostgREST page.
  const baseSelect='id,competition,status,home_score,away_score,minute,starts_at,demo_mode,source,sports(id,name,slug),home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name)';
  const nowIso=new Date().toISOString();
  const liveFloor=new Date(Date.now()-10*60*60*1000).toISOString();
  const [upcomingResult,liveResult]=await Promise.all([
   supabase.from('matches').select(baseSelect).in('status',['upcoming','scheduled']).gte('starts_at',nowIso).order('starts_at',{ascending:true}).limit(1000),
   supabase.from('matches').select(baseSelect).eq('status','live').gte('starts_at',liveFloor).lte('starts_at',new Date(Date.now()+30*60*1000).toISOString()).order('starts_at',{ascending:false}).limit(300)
  ]);
  if(upcomingResult.error)throw upcomingResult.error;
  if(liveResult.error)throw liveResult.error;
  const data=[...(liveResult.data||[]),...(upcomingResult.data||[])];

  // Load markets and selections explicitly. This avoids missing nested PostgREST
  // relations on some deployments and guarantees the match card receives its odds.
  const fixtureIds=(data||[]).map(m=>m.id);
  if(fixtureIds.length){
   const {data:marketRows,error:marketError}=await supabase.from('markets')
    .select('id,match_id,name,market_type,active,odds_mode,is_simulated,odds_source')
    .in('match_id',fixtureIds).eq('active',true);
   if(marketError)throw marketError;
   const marketIds=(marketRows||[]).map(m=>m.id);
   let selectionRows=[];
   if(marketIds.length){
    const {data:rows,error:selectionError}=await supabase.from('selections')
     .select('id,market_id,name,odds,active,odds_mode')
     .in('market_id',marketIds).eq('active',true);
    if(selectionError)throw selectionError;
    selectionRows=rows||[];
   }
   const selectionsByMarket=new Map();
   selectionRows.forEach(s=>{
    const odd=Number(s.odds);
    if(!Number.isFinite(odd)||odd<=1)return;
    if(!selectionsByMarket.has(s.market_id))selectionsByMarket.set(s.market_id,[]);
    selectionsByMarket.get(s.market_id).push(s);
   });
   const marketsByMatch=new Map();
   (marketRows||[]).forEach(m=>{
    const validSelections=selectionsByMarket.get(m.id)||[];
    if(!validSelections.length)return;
    if(!marketsByMatch.has(m.match_id))marketsByMatch.set(m.match_id,[]);
    marketsByMatch.get(m.match_id).push({...m,selections:validSelections});
   });
   (data||[]).forEach(m=>{m.markets=marketsByMatch.get(m.id)||[];});
  }
  // Hide stale scheduled/upcoming fixtures: keep live matches, and future fixtures only.
  // A provider can leave an old event marked "scheduled"; its timestamp is authoritative for the public list.
  const nowMs=Date.now();
  matchesCache=(data||[]).filter(m=>{
   if(!m.sports?.slug)return false;
   const startMs=m.starts_at?new Date(m.starts_at).getTime():NaN;
   if(m.status==='live'){
    // Providers can leave old fixtures marked live. Exclude stale events.
    if(!Number.isFinite(startMs)||startMs>nowMs+30*60*1000)return false;
    const maxLiveAgeMs=m.sports.slug==='cricket'?10*60*60*1000:
      m.sports.slug==='tennis'?8*60*60*1000:6*60*60*1000;
    return nowMs-startMs<=maxLiveAgeMs;
   }
   if(!['upcoming','scheduled'].includes(m.status))return false;
   return Number.isFinite(startMs)&&startMs>=nowMs;
  });
  modelOddsByMatch={};
  const modelIds=matchesCache.filter(m=>['upcoming','scheduled'].includes(m.status)).map(m=>m.id);
  if(modelIds.length){
   const {data:modelRows,error:modelError}=await supabase.rpc('get_match_model_odds',{p_match_ids:modelIds});
   if(modelError){console.warn('Model odds unavailable:',modelError.message);}
   else (modelRows||[]).forEach(row=>{(modelOddsByMatch[row.match_id]??={})[row.market_type]??=[];modelOddsByMatch[row.match_id][row.market_type][row.selection_index-1]=row;});
  }
  // Do not show stale provider fixtures that have no usable market or odds.
  // This prevents completed/stale cricket scores being presented as active events.
  matchesCache=matchesCache.filter(m=>getMarkets(m).length>0);
  const leagueBox=document.getElementById('leagueList');
  if(leagueBox){const leagues=[...new Set(matchesCache.map(m=>m.competition).filter(Boolean))].slice(0,18);leagueBox.innerHTML=leagues.length?leagues.map(name=>'<div class="league-item"><span>🏆</span><b>'+esc(name)+'</b></div>').join(''):'<div class="league-empty">لا توجد بطولات متاحة حالياً</div>';}
  document.getElementById('matchesStat').textContent=String(matchesCache.length);
  const liveCount=matchesCache.filter(m=>m.status==='live').length;
  const liveDot=document.querySelector('.league-toolbar .live-dot');
  if(liveDot){liveDot.classList.toggle('is-live',liveCount>0);liveDot.setAttribute('aria-label',liveCount>0?'توجد مباريات مباشرة':'لا توجد مباريات مباشرة');}
  connectionState('متصل • '+matchesCache.length+' مباراة',true);
  renderMatches();
 }catch(error){console.error(error);connectionState('تعذر تحميل البيانات');if(!silent)matchesEl.innerHTML='<div class="slip-empty">تعذر تحميل المباريات أو قوالب الأسواق. أعد المحاولة بعد التحقق من الاتصال والصلاحيات.</div>';}
}
function getMarkets(match){
 const model=modelOddsByMatch[match.id]||{};
 const templates=templatesBySport[match.sports.id]||[];

 // First use every active market already attached to this fixture.
 // Never manufacture prices: only keep active selections with a valid decimal odd.
 const databaseMarkets=(match.markets||[])
  .filter(g=>g&&g.active===true&&Array.isArray(g.selections))
  .map(g=>({
   ...g,
   isTemplate:false,
   modelBased:g.odds_mode==='model',
   selections:g.selections.filter(s=>{
    const odd=Number(s?.odds);
    return s&&s.active===true&&Number.isFinite(odd)&&odd>1;
   }).map(s=>({
    ...s,
    name:String(s.name||'').replace('الفريق الأول',match.home?.name||'الفريق الأول').replace('الفريق الثاني',match.away?.name||'الفريق الثاني'),
    odds:Number(s.odds)
   }))
  }))
  .filter(g=>g.selections.length>0);

 // Add every eligible statistical template for this sport, not just one hard-coded
 // market per sport. A template is shown only when the model returned a complete,
 // sufficiently sampled set of real selections for this fixture.
 const existingTypes=new Set(databaseMarkets.map(g=>g.market_type).filter(Boolean));
 const modeledMarkets=templates
  .filter(t=>!existingTypes.has(t.market_type)&&Array.isArray(t.selections))
  .map(t=>{
   const rows=model[t.market_type];
   if(!Array.isArray(rows)||rows.length!==t.selections.length)return null;
   const validRows=t.selections.map((name,index)=>{
    const row=rows[index];
    const odd=Number(row?.decimal_odds);
    const sampleSize=Number(row?.sample_size);
    if(!row||!Number.isFinite(odd)||odd<=1||!Number.isFinite(sampleSize)||sampleSize<3)return null;
    return {
     id:'model-'+match.id+'-'+t.id+'-'+index,
     name:String(name).replace('الفريق الأول',match.home?.name||'الفريق الأول').replace('الفريق الثاني',match.away?.name||'الفريق الثاني'),
     odds:odd,
     probability:row.probability,
     sample_size:sampleSize,
     confidence:row.confidence,
     active:true,
     odds_mode:'model'
    };
   });
   if(validRows.some(s=>!s))return null;
   return {...t,isTemplate:true,active:true,modelBased:true,selections:validRows};
  })
  .filter(Boolean);

 return [...databaseMarkets,...modeledMarkets];
}
function renderMatches(){
 const list=matchesCache.filter(m=>{
  if(activeSport!=='all'&&m.sports?.slug!==activeSport)return false;
  if(activeView==='live'&&m.status!=='live')return false;
  if(activeView==='upcoming'&&m.status==='live')return false;
  if(favoritesOnly&&!favorites.has(String(m.id)))return false;
  const d=new Date(m.starts_at||0),now=new Date();
  if(activeDay==='today'&&m.starts_at&&d.toDateString()!==now.toDateString())return false;
  if(activeDay==='tomorrow'){const t=new Date(now);t.setDate(t.getDate()+1);if(m.starts_at&&d.toDateString()!==t.toDateString())return false;}
  if(activeDay==='week'&&m.starts_at&&d>new Date(Date.now()+7*86400000))return false;
  return true;
 });
 if(expandedMatch&&!list.some(m=>String(m.id)===String(expandedMatch)))expandedMatch=null;
 document.querySelectorAll('.sport-tab').forEach(b=>b.classList.toggle('active',b.dataset.sport===activeSport));
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===activeView));
 document.querySelectorAll('[data-match-view]').forEach(b=>b.classList.toggle('active',b.dataset.matchView===activeView));
 const toolbar=document.querySelector('.match-toolbar b');
 if(toolbar)toolbar.textContent=activeView==='live'?'المباريات المباشرة':activeView==='upcoming'?'المباريات القادمة':'كل المباريات';
 if(!list.length){matchesEl.innerHTML='<div class="slip-empty">'+(activeView==='live'?'لا توجد مباريات مباشرة متاحة حالياً.':activeView==='upcoming'?'لا توجد مباريات قادمة متاحة حالياً.':'لا توجد مباريات متاحة لهذه الرياضة حالياً.')+'</div>';return;}
 const groups=new Map();
 list.forEach(m=>{const league=m.competition||'بطولة غير محددة',groupKey=activeSport==='all'?`${m.sports.slug}::${league}`:league;if(!groups.has(groupKey))groups.set(groupKey,{sport:m.sports.name,league,items:[]});groups.get(groupKey).items.push(m);});
 const classify=g=>{const n=String((g.market_type||'')+' '+(g.name||'')).toLowerCase();if(/half.?time|first.?half|1st half|الشوط الأول|الشوط الاول|mi.?temps/.test(n))return 'first';if(/second.?half|2nd half|الشوط الثاني|2eme/.test(n))return 'second';if(/total|over|under|goal|أهداف|اهداف|btts|corners|cards/.test(n))return 'goals';if(/1x2|winner|moneyline|double|handicap|result|نتيجة/.test(n))return 'main';return 'other';};
 matchesEl.innerHTML=[...groups.entries()].map(([groupKey,group])=>{
  const {sport,league,items}=group;
  const closed=collapsedLeagues.has(groupKey);
  const cards=items.map(m=>{
   const markets=getMarkets(m),count=markets.reduce((n,g)=>n+g.selections.length,0),live=m.status==='live',show=expandedMatch===String(m.id),visible=markets,filtered=marketFilter==='all'?markets:markets.filter(g=>classify(g)===marketFilter);
   return `<article class="match-card match-expanded">
    <div class="match-summary">
     <div class="match-meta">${live?'<span class="live-match-label">● مباشر من المصدر</span>':dateLabel(m.starts_at)} ${markets.some(g=>g.is_simulated)?'<span class="demo-market-tag">معاملات افتراضية</span>':(m.source==='sportstatsapi'?'':'<span class="demo-market-tag">مباراة تجريبية</span>')}</div>
     <div class="teams"><div class="team"><span class="team-badge">${esc(shortName(m.home?.name))}</span>${esc(m.home?.name||'الفريق الأول')}</div><span class="versus">${live?esc(m.home_score)+' - '+esc(m.away_score):'VS'}</span><div class="team"><span class="team-badge">${esc(shortName(m.away?.name))}</span>${esc(m.away?.name||'الفريق الثاني')}</div></div>
     <button class="favorite-match ${favorites.has(String(m.id))?'saved':''}" data-favorite="${m.id}">☆</button>
     <div class="quick-market-row">${(markets.find(g=>/1x2|winner|moneyline/i.test((g.market_type||'')+' '+g.name))?.selections||[]).slice(0,3).map(s=>`<button class="quick-odd" data-selection="${esc(s.id)}" data-match="${m.id}" data-market="1X2" data-label="${esc(s.name)}" data-odd="${esc(s.odds)}"><span>${esc(s.name)}</span><b>${Number(s.odds).toFixed(2)}</b></button>`).join('')}${markets.length?'<button class="expand-markets" data-expand="'+m.id+'" aria-label="'+(show?'إغلاق جميع الاحتمالات':'عرض جميع احتمالات المباراة')+'" aria-expanded="'+show+'">'+(show?'⌃':'⌄')+'</button>':''}</div>
    </div>
    ${markets.length?`${show?`<div class="market-filter-tabs"><button data-market-filter="all" class="${marketFilter==='all'?'active':''}">الكل</button><button data-market-filter="main" class="${marketFilter==='main'?'active':''}">الرئيسية</button><button data-market-filter="goals" class="${marketFilter==='goals'?'active':''}">الأهداف</button><button data-market-filter="first" class="${marketFilter==='first'?'active':''}">الشوط الأول</button><button data-market-filter="second" class="${marketFilter==='second'?'active':''}">الشوط الثاني</button><button data-market-filter="other" class="${marketFilter==='other'?'active':''}">أخرى</button></div>`:''}<div class="market-groups">${(show?(marketFilter==='all'?visible:filtered):[]).map(g=>`<details class="market-group"><summary><span class="market-group-title">${esc(g.name)}</span><span class="market-source-label">${g.is_simulated?'محاكاة • معاملات افتراضية':g.modelBased?'تقدير إحصائي • '+(g.selections[0]?.sample_size||0)+' مباراة سابقة':g.isTemplate?'سوق محاكاة':'سوق MARINE BET'}</span></summary><div class="market-options">${g.selections.map(s=>{const key=String(s.id),chosen=selections.some(x=>x.key===key);let label=s.name;if(label==='1')label='1 • '+(m.home?.name||'الفريق الأول');if(label==='2')label='2 • '+(m.away?.name||'الفريق الثاني');if(label==='X')label='تعادل';return `<button class="market market-option ${chosen?'selected':''}" data-selection="${esc(key)}" data-match="${m.id}" data-market="${esc(g.name)}" data-label="${esc(label)}" data-odd="${esc(s.odds)}"><span>${esc(label)}</span><b>${Number(s.odds).toFixed(2)}</b></button>`;}).join('')}</div></details>`).join('')}</div>`:'<div class="slip-empty">لا توجد احتمالات صالحة لهذه المباراة حالياً. لن نعرض معاملات تقديرية دون سجل تاريخي كافٍ للفريقين.</div>'}
   </article>`;
  }).join('');
  return `<section class="league-match-group"><button class="league-match-heading" data-league-toggle="${esc(groupKey)}" aria-expanded="${!closed}"><span class="league-heading-name">🏆 ${activeSport==='all'?esc(sport)+' • ':''}${esc(league)}</span><span class="league-heading-count">${items.length} مباراة</span><span class="league-heading-arrow">${closed?'⌄':'⌃'}</span></button>${closed?'':`<div class="league-match-list">${cards}</div>`}</section>`;
 }).join('');
 matchesEl.querySelectorAll('[data-league-toggle]').forEach(b=>b.addEventListener('click',()=>{const n=b.dataset.leagueToggle;collapsedLeagues.has(n)?collapsedLeagues.delete(n):collapsedLeagues.add(n);renderMatches();}));
 matchesEl.querySelectorAll('[data-favorite]').forEach(b=>b.addEventListener('click',()=>{const id=String(b.dataset.favorite);favorites.has(id)?favorites.delete(id):favorites.add(id);renderMatches();}));
 matchesEl.querySelectorAll('[data-expand]').forEach(b=>b.addEventListener('click',()=>{expandedMatch=expandedMatch===String(b.dataset.expand)?null:String(b.dataset.expand);marketFilter='all';renderMatches();}));
 matchesEl.querySelectorAll('[data-market-filter]').forEach(b=>b.addEventListener('click',()=>{marketFilter=b.dataset.marketFilter;renderMatches();}));
 matchesEl.querySelectorAll('[data-selection]').forEach(b=>b.addEventListener('click',()=>toggleSelection(b.dataset.selection,b.dataset.match,b.dataset.market,b.dataset.label,b.dataset.odd)));
}
function toggleSelection(key,id,market,label,odd){
 const i=selections.findIndex(s=>s.key===key);
 if(i>=0)selections.splice(i,1);
 else{
  if(!/^\d+$/.test(String(key))){const msg=document.getElementById('slipMessage');if(msg)msg.textContent='هذا السوق الإحصائي غير مربوط حالياً بتسجيل القسائم؛ اختر سوقاً افتراضياً محفوظاً.';return;}
  if(selections.some(s=>String(s.key)===String(key))){const msg=document.getElementById('slipMessage');if(msg)msg.textContent='هذا الاختيار موجود بالفعل في القسيمة.';return;}
  selections.push({key,id,market,label,odd:Number(odd)});
 }
 renderMatches();renderSlip();
}
function renderSlip(){
 const combined=selections.length?selections.reduce((v,s)=>v*s.odd,1):0;
 document.getElementById('selectionCount').textContent=selections.length+' اختيار';
 document.getElementById('totalOdds').textContent=selections.length?combined.toFixed(2):'—';
 if(!selections.length){slipEl.className='slip-empty';slipEl.textContent='اختر نتيجة لقسيمة فردية أو مركبة. يمكنك إضافة اختيارات مختلفة من المباراة نفسها ومن مباريات متعددة.';}
 else{slipEl.className='';slipEl.innerHTML=selections.map(s=>`<div class="slip-item"><span><b>${esc(s.market)}</b><br>${esc(s.label)}<br><small>معامل افتراضي ${s.odd.toFixed(2)}</small></span><button data-remove="${esc(s.key)}" aria-label="حذف">×</button></div>`).join('');slipEl.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',()=>{selections=selections.filter(s=>s.key!==b.dataset.remove);renderMatches();renderSlip();}));}
 const stake=Number(document.getElementById('stake')?.value||0),btn=document.getElementById('simulateBtn');
 if(btn){btn.disabled=!(currentUser&&selections.length>=1&&Number.isInteger(stake)&&stake>=1&&stake<=10000&&stake<=currentBalance);btn.textContent=currentUser?(selections.length===1?'تأكيد القسيمة الفردية':'تأكيد القسيمة المركبة'):'سجّل الدخول للمتابعة';}
}
async function placeDemoBet(){
 const message=document.getElementById('slipMessage'),btn=document.getElementById('simulateBtn');
 if(!currentUser){if(message)message.innerHTML='يجب تسجيل الدخول أولاً. <a href="login.html">تسجيل الدخول</a>';return;}
 if(selections.length<1){if(message)message.textContent='أضف اختياراً واحداً على الأقل.';return;}
 if(selections.some(s=>!/^\d+$/.test(String(s.key)))){if(message)message.textContent='توجد اختيارات غير مدعومة في القسيمة؛ أزلها واختر أسواقاً محفوظة.';return;}
 const isSingle=selections.length===1;
 const stake=Number(document.getElementById('stake')?.value||0);
 if(!Number.isInteger(stake)||stake<1||stake>10000){if(message)message.textContent='أدخل قيمة افتراضية صحيحة بين 1 و10000.';return;}
 if(stake>currentBalance){if(message)message.textContent='رصيدك الافتراضي غير كافٍ.';return;}
 if(btn){btn.disabled=true;btn.textContent=isSingle?'جارٍ تأكيد القسيمة الفردية...':'جارٍ تأكيد القسيمة المركبة...';}
 const {data,error}=selections.length===1?await supabase.rpc('place_demo_bet',{p_selection_id:Number(selections[0].key),p_stake:stake}):await supabase.rpc('place_demo_accumulator',{p_selection_ids:selections.map(s=>Number(s.key)),p_stake:stake});
 if(error){
  if(message)message.textContent=error.message==='Insufficient demo credits'?'رصيدك الافتراضي غير كافٍ.':error.message;
  await loadWallet();return;
 }
 selections=[];
 if(message)message.textContent=isSingle?'تم تسجيل القسيمة الافتراضية رقم '+data.bet_id+' • العائد الافتراضي المحتمل '+Number(data.potential_payout).toLocaleString('en-US')+' نقطة.':'تم تسجيل القسيمة المركبة • '+data.legs+' اختيارات • المعامل الإجمالي '+Number(data.odds).toFixed(2)+' • العائد الافتراضي المحتمل '+Number(data.potential_payout).toLocaleString('en-US')+' نقطة.';
 await loadWallet();renderMatches();renderSlip();
}
async function syncAllSports(){
 if(syncInProgress)return;
 syncInProgress=true;
 const btn=document.getElementById('syncAllSportsBtn'),status=document.getElementById('syncAllSportsStatus');
 if(btn){btn.disabled=true;btn.textContent='جارٍ تحديث SportScore...';}
 if(status)status.textContent='جارٍ جلب ومعالجة مباريات الرياضات الأربع...';
 try{
  // The server-side sync phase queues SportScore requests, retries until responses
  // are ready, then processes and stores fixtures in one protected operation.
  const result=await supabase.functions.invoke('sportscore-import',{body:{phase:'sync'}});
  if(result.error)throw result.error;
  const data=result.data;
  if(!data?.success||data.status!=='success')throw new Error((data?.errors||[]).map(x=>x.error).join('؛ ')||data?.error||'فشل الاستيراد');
  if(status)status.textContent='SportScore: '+Number(data.events_received||0)+' مباراة مستلمة؛ '+Number(data.inserted||0)+' جديدة و'+Number(data.updated||0)+' محدثة.';
  await loadMatches(true);
 }catch(error){
  console.error('SportScore sync failed:',error);
  if(status)status.textContent='تعذر تحديث SportScore: '+(error?.message||'خطأ اتصال');
 }finally{
  syncInProgress=false;
  if(btn){btn.disabled=false;btn.textContent='تحديث مباريات SportScore';}
 }
}

document.getElementById('simulateBtn').addEventListener('click',placeDemoBet);
document.getElementById('stake')?.addEventListener('input',renderSlip);
supabase.auth.onAuthStateChange(()=>{loadWallet();});
document.getElementById('refreshMatches')?.addEventListener('click',loadMatches);
document.getElementById('syncAllSportsBtn')?.addEventListener('click',syncAllSports);
document.querySelectorAll('[data-day]').forEach(b=>b.addEventListener('click',()=>{activeDay=b.dataset.day;document.querySelectorAll('[data-day]').forEach(x=>x.classList.toggle('active',x===b));renderMatches();}));
document.getElementById('favoritesToggle')?.addEventListener('click',e=>{favoritesOnly=!favoritesOnly;e.currentTarget.setAttribute('aria-expanded',String(favoritesOnly));e.currentTarget.textContent=favoritesOnly?'عرض الكل':'⌄';renderMatches();});
renderSlip();loadWallet();loadMatches();

// Supabase Realtime: refresh only when source rows actually change.
let matchReloadTimer=null;
function scheduleMatchReload(){
 if(document.visibilityState!=='visible')return;
 clearTimeout(matchReloadTimer);
 matchReloadTimer=setTimeout(()=>loadMatches(true),1200);
}
const marineRealtime = supabase.channel('marine-bet-public-live')
 .on('postgres_changes',{event:'*',schema:'public',table:'matches'},scheduleMatchReload)
 .on('postgres_changes',{event:'*',schema:'public',table:'markets'},scheduleMatchReload)
 .on('postgres_changes',{event:'*',schema:'public',table:'selections'},scheduleMatchReload)
 .on('postgres_changes',{event:'*',schema:'public',table:'profiles'},payload=>{
   const changedId=payload.new?.id||payload.old?.id;
   if(currentUser&&changedId===currentUser.id)loadWallet();
 })
 .subscribe((status)=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Marine Realtime connection:',status);});

// Keep a low-frequency recovery refresh in case a device temporarily loses its Realtime connection.
setInterval(()=>{if(document.visibilityState==='visible'&&marineRealtime.state!=='joined')scheduleMatchReload();},60000);

document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();activeView=b.dataset.view;expandedMatch=null;renderMatches();document.getElementById('sports')?.scrollIntoView({behavior:'smooth',block:'start'});}));

document.querySelectorAll('[data-match-view]').forEach(b=>b.addEventListener('click',()=>{activeView=b.dataset.matchView;expandedMatch=null;renderMatches();}));
