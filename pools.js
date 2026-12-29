import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const supabase=createClient('https://gujmjxiadqqybrvreqzn.supabase.co','sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix');
const $=id=>document.getElementById(id);
let user=null,profile=null,selectedPool=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(msg,type=''){const n=$('notice');n.textContent=msg;n.className='notice '+type}
function date(v){return v?new Date(v).toLocaleString('ar-TN',{dateStyle:'medium',timeStyle:'short'}):'غير محدد'}
async function init(){
 const {data:{user:u},error}=await supabase.auth.getUser();
 if(error||!u){notice('يجب تسجيل الدخول أولاً للمشاركة في المسابقات.','error');$('createPoolForm').querySelector('button').disabled=true;$('joinPoolForm').querySelector('button').disabled=true;return}
 user=u;
 const p=await supabase.from('profiles').select('username,role,is_active').eq('id',u.id).single();
 if(p.error||!p.data?.is_active){notice('الحساب غير نشط أو تعذر التحقق من الصلاحيات.','error');return}
 profile=p.data;notice('مرحباً '+(profile.username||'بك')+' — نقاط المسابقات منفصلة عن رصيد المحفظة.','success');
 await loadPools();
}
async function loadPools(){
 $('poolList').innerHTML='<div class="empty">جارٍ تحميل المسابقات...</div>';
 const {data,error}=await supabase.from('prediction_pools').select('id,title,description,competition,visibility,status,lock_at,invite_code,owner_id,created_at').order('created_at',{ascending:false}).limit(50);
 if(error){$('poolList').innerHTML='<div class="empty">تعذر تحميل المسابقات: '+esc(error.message)+'</div>';return}
 if(!data?.length){$('poolList').innerHTML='<div class="empty">لا توجد مسابقات بعد. أنشئ أول مسابقة.</div>';return}
 $('poolList').innerHTML=data.map(p=>'<article class="pool-card"><div><h3>'+esc(p.title)+'</h3><div class="meta"><span>'+esc(p.competition||'مسابقة عامة')+'</span><span class="tag">'+(p.visibility==='public'?'عامة':'خاصة')+'</span><span>'+esc(p.status)+'</span><span>الإغلاق: '+date(p.lock_at)+'</span></div></div><button data-open="'+p.id+'">فتح المسابقة</button></article>').join('');
 $('poolList').querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>openPool(b.dataset.open)));
}
async function openPool(id){
 const {data:p,error}=await supabase.from('prediction_pools').select('id,title,description,competition,visibility,status,lock_at,invite_code,owner_id').eq('id',id).single();
 if(error){notice('لا يمكنك فتح هذه المسابقة أو أنها غير متاحة.','error');return}
 selectedPool=p;
 const owner=p.owner_id===user.id;
 const membership=await supabase.from('prediction_pool_members').select('user_id').eq('pool_id',id).eq('user_id',user.id).maybeSingle();
 const isMember=!!membership.data;
 $('poolDetail').classList.remove('hidden');
 $('poolDetail').innerHTML='<div class="section-head"><div><h2>'+esc(p.title)+'</h2><div class="meta"><span>'+esc(p.competition||'بدون بطولة')+'</span><span>'+(p.visibility==='public'?'عامة':'خاصة')+'</span><span>الحالة: '+esc(p.status)+'</span></div></div><button id="closePool" class="secondary">إغلاق</button></div>'+
 (owner?'<p class="meta">رمز الدعوة الخاص: <b>'+esc(p.invite_code)+'</b> — شاركه مع أعضاء المسابقة فقط.</p>':'')+
 (!isMember && p.visibility==='public' && p.status==='open'?'<p><button id="joinPublicPool">انضم إلى المسابقة العامة</button></p>':'')+
 '<div class="detail-grid"><section><h3>توقع نتيجة مباراة</h3><label>المباراة<select id="predictionMatch"><option value="">جارٍ تحميل المباريات...</option></select></label><div class="score-inputs"><label>صاحب الأرض<input id="homeScore" type="number" min="0" max="99" value="1"></label><label>الضيف<input id="awayScore" type="number" min="0" max="99" value="0"></label></div><button id="savePrediction" '+(p.status!=='open'?'disabled':'')+'>حفظ التوقع</button><p class="meta">3 نقاط للنتيجة الدقيقة، ونقطة لتوقع الفائز أو التعادل. تغلق التوقعات عند بداية المباراة أو موعد إغلاق المسابقة.</p></section><section><h3>الترتيب</h3><div id="standingsBox" class="empty">جارٍ تحميل الترتيب...</div></section></div>';
 $('closePool').addEventListener('click',()=>$('poolDetail').classList.add('hidden'));
 if(!isMember && !owner){$('savePrediction').disabled=true;$('predictionMatch').disabled=true;}
 if($('joinPublicPool')) $('joinPublicPool').addEventListener('click',async()=>{const b=$('joinPublicPool');b.disabled=true;const {error}=await supabase.rpc('join_prediction_pool',{p_pool_id:p.id,p_invite_code:null});if(error){b.disabled=false;notice('تعذر الانضمام: '+error.message,'error');return;}notice('انضممت إلى المسابقة.','success');await openPool(p.id);});
 await Promise.all([loadPredictionMatches(),loadStandings()]);
 $('savePrediction').addEventListener('click',savePrediction);
}
async function loadPredictionMatches(){
 const {data,error}=await supabase.from('matches').select('id,competition,starts_at,home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name)').eq('status','upcoming').gte('starts_at',new Date().toISOString()).order('starts_at').limit(100);
 const sel=$('predictionMatch');if(error||!data?.length){sel.innerHTML='<option value="">لا توجد مباريات قادمة متاحة</option>';return}
 sel.innerHTML='<option value="">اختر المباراة</option>'+data.map(m=>'<option value="'+m.id+'">'+esc((m.home?.name||'الفريق الأول')+' - '+(m.away?.name||'الفريق الثاني'))+' • '+date(m.starts_at)+'</option>').join('');
}
async function loadStandings(){
 const {data,error}=await supabase.from('prediction_pool_standings').select('user_id,total_points,scored_matches,rank').eq('pool_id',selectedPool.id).order('rank');
 const box=$('standingsBox');if(error){box.textContent='تعذر تحميل الترتيب.';return}
 if(!data?.length){box.textContent='لا توجد نقاط محسوبة بعد.';return}
 box.innerHTML='<table class="standings"><thead><tr><th>الترتيب</th><th>معرّف اللاعب</th><th>النقاط</th><th>مباريات محسوبة</th></tr></thead><tbody>'+data.map(x=>'<tr><td>'+x.rank+'</td><td>'+esc(x.user_id.slice(0,8))+'…</td><td><b>'+x.total_points+'</b></td><td>'+x.scored_matches+'</td></tr>').join('')+'</tbody></table>';
}
async function savePrediction(){
 const match=Number($('predictionMatch').value),home=Number($('homeScore').value),away=Number($('awayScore').value);
 if(!match){notice('اختر مباراة أولاً.','error');return}
 if(!Number.isInteger(home)||!Number.isInteger(away)||home<0||away<0||home>99||away>99){notice('أدخل نتيجتين صحيحتين بين 0 و99.','error');return}
 const b=$('savePrediction');b.disabled=true;
 const {data,error}=await supabase.rpc('submit_match_prediction',{p_pool_id:selectedPool.id,p_match_id:match,p_home_score:home,p_away_score:away});
 b.disabled=false;
 if(error){notice('لم يُحفظ التوقع: '+error.message,'error');return}
 notice('تم حفظ توقعك بنجاح.','success');
}
$('createPoolForm').addEventListener('submit',async e=>{
 e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;
 const raw=$('poolLockAt').value,lock=raw?new Date(raw).toISOString():null;
 const {data,error}=await supabase.rpc('create_prediction_pool',{p_title:$('poolTitle').value,p_description:$('poolDescription').value||null,p_competition:$('poolCompetition').value||null,p_visibility:$('poolVisibility').value,p_lock_at:lock});
 b.disabled=false;if(error){notice('تعذر إنشاء المسابقة: '+error.message,'error');return}
 notice('تم إنشاء المسابقة. يمكنك نسخ رمز الدعوة من تفاصيلها.','success');e.currentTarget.reset();await loadPools();await openPool(data);
});
$('joinPoolForm').addEventListener('submit',async e=>{
 e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;
 const code=$('joinInviteCode').value.trim()||null;
 const {data,error}=await supabase.rpc('join_prediction_pool',{p_pool_id:$('joinPoolId').value.trim(),p_invite_code:code});
 b.disabled=false;if(error){notice('تعذر الانضمام: '+error.message,'error');return}
 notice('تم الانضمام إلى المسابقة.','success');await loadPools();await openPool($('joinPoolId').value.trim());
});
$('reloadPools').addEventListener('click',loadPools);
init();