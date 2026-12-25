import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL='https://gujmjxiadqqybrvreqzn.supabase.co';
const SUPABASE_KEY='sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix';
const supabase=createClient(SUPABASE_URL,SUPABASE_KEY);
let activeSport='football',selections=[],expandedMatch=null,matchesCache=[];
const matchesEl=document.getElementById('matches'),slipEl=document.getElementById('slipItems');
let sportCatalog=[];
const sportIcons={football:'⚽',basketball:'🏀',tennis:'🎾',volleyball:'🏐',handball:'🤾','ice-hockey':'🏒',esports:'🎮',baseball:'⚾','american-football':'🏈',rugby:'🏉','table-tennis':'🏓',badminton:'🏸',boxing:'🥊',mma:'🥋',golf:'⛳',snooker:'🎱',pool:'🎱',darts:'🎯',motorsport:'🏎️','formula-1':'🏎️',cycling:'🚴',athletics:'🏃',swimming:'🏊',skiing:'🎿',chess:'♟️'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function connectionState(message,ok=false){const el=document.querySelector('.panel-title span');if(el){el.textContent=message;el.className=ok?'connected-label':'connection-label';}}
function shortName(name){return String(name||'').split(/\\s+/).map(x=>x[0]||'').join('').slice(0,3).toUpperCase();}
async function loadSportsCatalog(){
 const {data,error}=await supabase.from('sports').select('id,name,slug,active').eq('active',true).order('name');
 if(error)throw error; sportCatalog=data||[];
 const tabs=document.getElementById('sportTabs');
 tabs.innerHTML=sportCatalog.map(s=>'<button class="sport-tab" role="tab" data-sport="'+esc(s.slug)+'">'+(sportIcons[s.slug]||'🏅')+' '+esc(s.name)+'</button>').join('');
 if(!sportCatalog.some(s=>s.slug===activeSport))activeSport=sportCatalog[0]?.slug||'football';
 tabs.querySelectorAll('.sport-tab').forEach(b=>b.addEventListener('click',()=>{activeSport=b.dataset.sport;expandedMatch=null;renderMatches();}));
}

async function loadMatches(){
 matchesEl.innerHTML='<div class="slip-empty">جارٍ تحميل المباريات من قاعدة البيانات...</div>';
 await loadSportsCatalog();
 const {data,error}=await supabase.from('matches').select('id,competition,status,home_score,away_score,minute,starts_at,demo_mode,sports(name,slug),home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name),markets(id,name,market_type,active,selections(id,name,odds,active))').eq('demo_mode',true).in('status',['upcoming','live']).order('starts_at',{ascending:true});
 if(error){console.error(error);connectionState('تعذر الاتصال بقاعدة البيانات');matchesEl.innerHTML='<div class="slip-empty">تعذر تحميل المباريات. تحقق من الاتصال ثم أعد المحاولة.</div>';return;}
 matchesCache=(data||[]).filter(m=>m.sports?.slug);
 connectionState('متصل بقاعدة البيانات • '+matchesCache.length+' مباراة',true);
 const available=new Set(sportCatalog.map(s=>s.slug));
 document.querySelectorAll('.sport-tab').forEach(b=>{b.hidden=!available.has(b.dataset.sport);});
 renderMatches();
}
function renderMatches(){
 const list=matchesCache.filter(m=>m.sports?.slug===activeSport);
 if(!list.some(m=>String(m.id)===String(expandedMatch)))expandedMatch=list[0]?String(list[0].id):null;
 document.querySelectorAll('.sport-tab').forEach(b=>b.classList.toggle('active',b.dataset.sport===activeSport));
 if(!list.length){matchesEl.innerHTML='<div class="slip-empty">لا توجد مباريات تجريبية متاحة لهذه الرياضة حالياً.</div>';return;}
 matchesEl.innerHTML=list.map(m=>{
  const markets=(m.markets||[]).filter(g=>g.active&&(g.selections||[]).some(s=>s.active));
  const count=markets.reduce((n,g)=>n+g.selections.filter(s=>s.active).length,0);
  const isLive=m.status==='live';
  return `<article class="match-card match-expanded"><div class="match-summary"><div class="match-meta">${esc(m.competition||sportNames[activeSport]||'مباراة تجريبية')} • ${isLive?'مباشر تجريبي':m.starts_at?new Date(m.starts_at).toLocaleString('ar-TN',{dateStyle:'short',timeStyle:'short'}):'موعد غير محدد'} <span class="demo-market-tag">${isLive?'LIVE DEMO':'تجريبي'}</span></div><div class="teams"><div class="team"><span class="team-badge">${esc(shortName(m.home?.name))}</span>${esc(m.home?.name||'الفريق الأول')}</div><span class="versus">${isLive?esc(m.home_score)+' - '+esc(m.away_score):'VS'}</span><div class="team"><span class="team-badge">${esc(shortName(m.away?.name))}</span>${esc(m.away?.name||'الفريق الثاني')}</div></div><button class="expand-markets" data-expand="${m.id}">${expandedMatch===String(m.id)?'إخفاء الأسواق':'عرض '+count+' احتمالاً'}　⌄</button></div>${expandedMatch===String(m.id)?`<div class="market-groups">${markets.map(g=>`<section class="market-group"><h4>${esc(g.name)}</h4><div class="market-options">${g.selections.filter(s=>s.active).map(s=>{const key=String(s.id),chosen=selections.some(x=>x.key===key);let label=s.name;if(label==='1')label='1 • '+(m.home?.name||'الفريق الأول');if(label==='2')label='2 • '+(m.away?.name||'الفريق الثاني');if(label==='X')label='تعادل';return `<button class="market market-option ${chosen?'selected':''}" data-selection="${key}" data-match="${m.id}" data-market="${esc(g.name)}" data-label="${esc(label)}" data-odd="${esc(s.odds)}"><span>${esc(label)}</span><b>${Number(s.odds).toFixed(2)}</b></button>`}).join('')}</div></section>`).join('')}</div>`:''}</article>`;
 }).join('');
 matchesEl.querySelectorAll('[data-expand]').forEach(b=>b.addEventListener('click',()=>{expandedMatch=expandedMatch===String(b.dataset.expand)?null:String(b.dataset.expand);renderMatches();}));
 matchesEl.querySelectorAll('[data-selection]').forEach(b=>b.addEventListener('click',()=>toggleSelection(b.dataset.selection,b.dataset.match,b.dataset.market,b.dataset.label,b.dataset.odd)));
}
function toggleSelection(key,id,market,label,odd){const i=selections.findIndex(s=>s.key===key);if(i>=0)selections.splice(i,1);else selections.push({key,id,market,label,odd:Number(odd)});renderMatches();renderSlip();}
function renderSlip(){
 document.getElementById('selectionCount').textContent=selections.length+' اختيار';
 document.getElementById('totalOdds').textContent=selections.length?selections.reduce((v,s)=>v*s.odd,1).toFixed(2):'—';
 if(!selections.length){slipEl.className='slip-empty';slipEl.textContent='اختر احتمالاً من أسواق المباراة لإضافته هنا.';}
 else{slipEl.className='';slipEl.innerHTML=selections.map(s=>`<div class="slip-item"><span><b>${esc(s.market)}</b><br>${esc(s.label)}<br><small>معامل تجريبي ${s.odd.toFixed(2)}</small></span><button data-remove="${s.key}" aria-label="حذف">×</button></div>`).join('');slipEl.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',()=>{selections=selections.filter(s=>s.key!==b.dataset.remove);renderMatches();renderSlip();}));}
 document.getElementById('simulateBtn').disabled=true;
}

document.getElementById('simulateBtn').addEventListener('click',()=>{document.getElementById('slipMessage').textContent='المحاكاة غير مفعّلة بعد. القسيمة للعرض فقط ولا تخصم نقاطاً.';});
document.getElementById('refreshMatches')?.addEventListener('click',loadMatches);
renderSlip();loadMatches();
