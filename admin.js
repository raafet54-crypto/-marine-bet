import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
window.__MARINE_ADMIN_MODULE_LOADED__ = true

const $ = (id) => document.getElementById(id)
let supabase = null
let currentAdmin = null
let profiles = []
let targetDistributor = null
let targetPlayer = null

const DEFAULT_SUPABASE_CONFIG = {
  url: 'https://gujmjxiadqqybrvreqzn.supabase.co',
  key: 'sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix'
}
const savedConfig = () => {
  try { return { ...DEFAULT_SUPABASE_CONFIG, ...JSON.parse(localStorage.getItem('marine_admin_config') || '{}') } } catch { return DEFAULT_SUPABASE_CONFIG }
}
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const number = (value) => new Intl.NumberFormat('en-US').format(Number(value || 0))
function notify(message) {
  $('toast').textContent = message
  $('toast').classList.add('show')
  setTimeout(() => $('toast').classList.remove('show'), 2800)
}
function showError(id, message) { $(id).textContent = message || '' }
function connect() {
  const cfg = savedConfig()
  if (!cfg.url || !cfg.key) return false
  supabase = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  return true
}
function showDashboard(show) {
  $('loginPanel').classList.toggle('hidden', show)
  $('dashboard').classList.toggle('hidden', !show)
  $('logoutBtn').classList.toggle('hidden', !show)
}
async function verifyAndLoad(session) {
  const { data, error } = await supabase.from('profiles').select('id,username,role,demo_credits,distributor_id,created_at,is_active').eq('id', session.user.id).single()
  if (error || !data || data.role !== 'admin') {
    await supabase.auth.signOut()
    showDashboard(false)
    throw new Error('هذا الحساب ليس لديه صلاحية ADMIN.')
  }
  currentAdmin = data
  $('adminIdentity').textContent = 'مرحباً، ' + (data.username || 'ADMIN')
  showDashboard(true)
  await refreshData()
}
async function refreshData() {
  $('accountsBody').innerHTML = '<tr><td colspan="6">جارٍ تحميل الحسابات...</td></tr>'
  const { data, error } = await supabase.from('profiles').select('id,username,role,demo_credits,distributor_id,created_at,is_active').order('created_at', { ascending: false })
  if (error) throw error
  profiles = data || []
  renderStats()
  renderAccounts()
  try { await loadTransactions() } catch (error) {
    $('transactionsBody').innerHTML = '<tr><td colspan="5">تعذر تحميل سجل المحفظة.</td></tr>'
    console.error('Wallet history load failed:', error)
  }
  try { await loadAuditLogs() } catch (error) {
    $('auditBody').innerHTML = '<tr><td colspan="5">تعذر تحميل سجل التدقيق.</td></tr>'
    console.error('Audit log load failed:', error)
  }
  try { await loadSportsDashboard() } catch (error) {
    $('sportsBody').innerHTML = '<tr><td colspan="3">تعذر تحميل بيانات الرياضة.</td></tr>'
    console.error('Sports dashboard load failed:', error)
  }
}
function renderStats() {
  const distributors = profiles.filter(p => p.role === 'distributor')
  const players = profiles.filter(p => p.role === 'user')
  $('totalAccounts').textContent = number(profiles.length)
  $('totalDistributors').textContent = number(distributors.length)
  $('totalPlayers').textContent = number(players.length)
  $('totalCredits').textContent = number(distributors.reduce((sum,p) => sum + Number(p.demo_credits || 0), 0))
}
function renderAccounts() {
  const query = $('searchInput').value.trim().toLowerCase()
  const role = $('roleFilter').value
  const filtered = profiles.filter(p => (role === 'all' || p.role === role) && String(p.username || '').toLowerCase().includes(query))
  if (!filtered.length) {
    $('accountsBody').innerHTML = '<tr><td colspan="6">لا توجد حسابات مطابقة.</td></tr>'
    return
  }
  $('accountsBody').innerHTML = filtered.map(p => {
    const distributor = profiles.find(d => d.id === p.distributor_id)
    const roleLabel = p.role === 'admin' ? 'مدير' : p.role === 'distributor' ? 'موزّع' : 'لاعب'
    const grantAction = p.role === 'distributor' ? '<button class="row-action" data-grant="' + escapeHtml(p.id) + '">منح رصيد</button>' : ''
    const assignAction = p.role === 'user' && !p.distributor_id ? '<button class="row-action" data-assign="' + escapeHtml(p.id) + '">ربط أولي</button>' : ''
    const statusAction = p.role !== 'admin' ? '<button class="row-action ' + (p.is_active === false ? 'activate-action' : 'deactivate-action') + '" data-status="' + escapeHtml(p.id) + '" data-active="' + (p.is_active === false ? 'true' : 'false') + '">' + (p.is_active === false ? 'تفعيل' : 'إيقاف') + '</button>' : '—'
    return '<tr><td><b>' + escapeHtml(p.username || 'بدون اسم') + '</b></td><td><span class="role ' + escapeHtml(p.role) + '">' + roleLabel + '</span></td><td><span class="account-state ' + (p.is_active === false ? 'inactive' : 'active') + '">' + (p.is_active === false ? 'موقوف' : 'نشط') + '</span></td><td class="balance">' + number(p.demo_credits) + '</td><td>' + escapeHtml(distributor?.username || (p.role === 'user' ? 'غير مرتبط' : '—')) + '</td><td>' + grantAction + ' ' + assignAction + ' ' + statusAction + '</td></tr>'
  }).join('')
  document.querySelectorAll('[data-grant]').forEach(button => button.addEventListener('click', () => openGrant(button.dataset.grant)))
  document.querySelectorAll('[data-assign]').forEach(button => button.addEventListener('click', () => openAssign(button.dataset.assign)))
  document.querySelectorAll('[data-status]').forEach(button => button.addEventListener('click', () => setAccountStatus(button.dataset.status, button.dataset.active === 'true', button)))
}
function openAssign(playerId) {
  targetPlayer = profiles.find(p => p.id === playerId && p.role === 'user')
  if (!targetPlayer) return
  $('assignPlayerName').textContent = 'اللاعب: ' + targetPlayer.username
  const distributors = profiles.filter(p => p.role === 'distributor' && p.is_active !== false)
  $('assignDistributor').innerHTML = distributors.map(d => '<option value="' + escapeHtml(d.id) + '">' + escapeHtml(d.username) + '</option>').join('')
  $('assignDistributor').value = distributors[0]?.id || ''
  showError('assignError', '')
  $('assignModal').classList.remove('hidden')
}
async function savePlayerAssignment(event) {
  event.preventDefault()
  if (!targetPlayer || targetPlayer.distributor_id) return
  const button = $('assignForm').querySelector('button[type=submit]')
  button.disabled = true
  showError('assignError', '')
  try {
    const { data, error } = await supabase.functions.invoke('admin-assign-player-distributor', {
      body: { player_id: targetPlayer.id, distributor_id: $('assignDistributor').value }
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    $('assignModal').classList.add('hidden')
    notify(data.distributor ? 'تم ربط اللاعب بالموزّع ' + data.distributor : 'تم إلغاء ربط اللاعب بالموزّع.')
    await refreshData()
  } catch (error) {
    showError('assignError', error.message || 'تعذر حفظ الربط.')
  } finally { button.disabled = false }
}
async function setAccountStatus(userId, isActive, button) {
  const action = isActive ? 'تفعيل' : 'إيقاف'
  if (!confirm('هل تريد ' + action + ' هذا الحساب؟')) return
  button.disabled = true
  try {
    const { data, error } = await supabase.functions.invoke('admin-set-account-status', { body: { user_id: userId, is_active: isActive } })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    notify('تم ' + action + ' الحساب ' + (data.username || '') + '.')
    await refreshData()
  } catch (error) {
    notify(error.message || 'تعذر تحديث حالة الحساب.')
    button.disabled = false
  }
}

async function syncProviderOdds() {
  const button = $('syncOddsBtn');
  const message = $('oddsSyncMessage');
  if (!button || !currentAdmin || currentAdmin.role !== 'admin') return;
  button.disabled = true;
  message.textContent = 'جارٍ الاتصال بمزوّد الأسعار...';
  try {
    const { data, error } = await supabase.functions.invoke('sync-odds-api', {
      body: { region: $('oddsRegion').value, sport: $('oddsSport').value }
    });
    if (error) throw error;
    if (data?.error || data?.connected === false) throw new Error(data.error || 'فشل الاتصال بمزوّد الأسعار.');
    $('oddsEventsCount').textContent = number(data.events_received);
    $('oddsQuotesCount').textContent = number(data.quotes_stored);
    $('oddsStaleCount').textContent = number(data.stale_quotes_skipped);
    $('oddsRequestsRemaining').textContent = data.requests_remaining ?? '—';
    message.textContent = 'نجحت المزامنة. تم استقبال ' + number(data.events_received) +
      ' مباراة وحفظ ' + number(data.quotes_stored) + ' سعراً. هذه أسعار مصدر واردة وليست معاملات محاكاة.';
    notify('اكتملت مزامنة معاملات المزود.');
  } catch (error) {
    message.textContent = 'تعذر إكمال المزامنة: ' + (error.message || 'خطأ غير معروف');
    notify('فشلت مزامنة الأسعار. تحقق من المفتاح والخطة.');
  } finally {
    button.disabled = false;
  }
}

async function importSportsApiFixtures() {
  const button = $('importFixturesBtn');
  if (!button || !currentAdmin || currentAdmin.role !== 'admin' || currentAdmin.is_active === false) {
    notify('يلزم تسجيل الدخول بحساب ADMIN نشط.');
    return;
  }
  const supportedSports = ['football','basketball','tennis','cricket','ice-hockey','baseball','american-football','rugby','handball','volleyball','futsal','water-polo','table-tennis','badminton','snooker','darts','beach-volleyball','mma','motorsport','esports','australian-rules','floorball','bandy','minifootball','field-hockey','rugby-league','boxing','golf','beach-soccer','netball','pesapallo','horse-racing','winter-sports','kabaddi'];
  button.disabled = true;
  const original = button.textContent;
  let totalInserted=0,totalUpdated=0,totalFixtures=0,completed=0;
  const failures=[];
  try {
    for (const sport of supportedSports) {
      button.textContent = 'جارٍ جلب ' + sport + ' (' + (completed+1) + '/' + supportedSports.length + ')';
      const {data,error} = await supabase.functions.invoke('sportsapipro-import-all-sports',{body:{days:1,sport,force:true}});
      if(error) {
        let detail=error.message||'فشل الطلب';
        try { if(error.context?.json){const payload=await error.context.json();detail=payload?.error||detail;} } catch {}
        failures.push({sport,error:detail});
        if (error.context?.status === 429 || /429|daily quota|rate limit/i.test(detail)) {
          failures.push({sport:'—',error:'تم إيقاف بقية الدفعات لحماية حصة المزود اليومية.'});
          break;
        }
      } else if(data?.quota_exceeded || /429|daily quota|rate limit/i.test(data?.error||'')) {
        failures.push({sport,error:data.error||'تجاوز حد الطلبات اليومي'});
        failures.push({sport:'—',error:'تم إيقاف بقية الدفعات لحماية حصة المزود اليومية.'});
        break;
      } else if(data?.success && !data?.skipped) {
        totalInserted+=Number(data.inserted||0); totalUpdated+=Number(data.updated||0);
        totalFixtures+=Number(data.fixtures_ready||0); completed++;
      } else if(data?.skipped) {
        failures.push({sport,error:data.reason||'تم تجاوز الدفعة'});
      } else {
        failures.push({sport,error:data?.error||'لم تكتمل الدفعة'});
      }
    }
    const message='اكتمل جلب '+completed+' من '+supportedSports.length+' رياضة؛ '+number(totalFixtures)+' مباراة، '+number(totalInserted)+' جديدة و'+number(totalUpdated)+' محدثة.';
    const detail=$('sportsImportMessage');
    if(detail)detail.textContent=message+(failures.length?' تعذرت '+failures.length+' دفعات: '+failures.slice(0,5).map(x=>x.sport+': '+x.error).join(' | '):'');
    notify(failures.length?'اكتملت بعض دفعات الاستيراد مع وجود أخطاء.':'اكتمل استيراد جميع دفعات الرياضات.');
    await loadSportsDashboard();
  } catch(error) {
    const detail=$('sportsImportMessage');
    if(detail)detail.textContent='توقف الاستيراد: '+(error.message||'خطأ غير معروف');
    notify('توقف استيراد المباريات.');
  } finally {
    button.disabled=false;
    button.textContent=original;
  }
}

async function runLive2sportComparison() {
  const button = $('runLive2sportTestBtn');
  const message = $('live2sportTestMessage');
  if (button) button.disabled = true;
  if (message) message.textContent = 'اختبار Live2Sport متوقف حالياً من جهة الخادم (HTTP 410). لم يتم تشغيل أي مزامنة.';
  notify('اختبار Live2Sport متوقف حالياً؛ لم يتم إرسال طلب للمصدر.');
}

async function loadManagedMatches() {
 const body=$('managedMatchesBody'); if(!body)return;
 body.innerHTML='<tr><td colspan="5">جارٍ تحميل المباريات...</td></tr>';
 const {data,error}=await supabase.from('matches').select('id,status,competition,starts_at,sports(name,slug),home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name),markets(id,name,market_type,active,selections(id,name,odds,active))').eq('demo_mode',true).order('starts_at',{ascending:true}).limit(100);
 if(error)throw error;
 body.innerHTML=(data||[]).length?data.map(m=>'<tr><td>'+escapeHtml(m.home?.name||'—')+' × '+escapeHtml(m.away?.name||'—')+'<small class="match-subtitle">'+escapeHtml(m.competition||'')+'</small></td><td>'+escapeHtml(m.sports?.name||'')+'</td><td>'+escapeHtml(m.status)+'</td><td>'+number((m.markets||[]).length)+'</td><td><button class="row-action" data-odds="'+m.id+'">إدارة الاحتمالات</button> <select data-status="'+m.id+'" class="status-select"><option value="upcoming" '+(m.status==='upcoming'?'selected':'')+'>قادمة</option><option value="live" '+(m.status==='live'?'selected':'')+'>مباشر تجريبي</option><option value="finished" '+(m.status==='finished'?'selected':'')+'>منتهية</option><option value="cancelled" '+(m.status==='cancelled'?'selected':'')+'>ملغاة</option></select></td></tr>').join(''):'<tr><td colspan="5">لا توجد مباريات تجريبية.</td></tr>';
 body.querySelectorAll('[data-odds]').forEach(b=>b.addEventListener('click',()=>showManagedOdds(Number(b.dataset.odds),data)));
 body.querySelectorAll('[data-status]').forEach(s=>s.addEventListener('change',async()=>{s.disabled=true;try{const {error}=await supabase.rpc('admin_set_demo_match_status',{p_match_id:Number(s.dataset.status),p_status:s.value});if(error)throw error;notify('تم تحديث حالة المباراة.');await loadManagedMatches();await loadSportsDashboard();}catch(e){notify(e.message||'تعذر تحديث الحالة.');s.disabled=false;}}));
}
function showManagedOdds(matchId,matches){
 const m=matches.find(x=>x.id===matchId);if(!m)return;
 $('managedOddsPanel').innerHTML='<h4>'+escapeHtml(m.home?.name)+' × '+escapeHtml(m.away?.name)+'</h4>'+(m.markets||[]).map(g=>'<section class="managed-market"><b>'+escapeHtml(g.name)+'</b>'+(g.selections||[]).map(s=>'<div class="managed-selection"><span>'+escapeHtml(s.name)+'</span><input type="number" min="1.01" max="1000" step="0.01" value="'+Number(s.odds).toFixed(2)+'" data-odd-input="'+s.id+'"><label><input type="checkbox" data-odd-active="'+s.id+'" '+(s.active?'checked':'')+'> نشط</label><button class="row-action" data-save-odd="'+s.id+'">حفظ</button></div>').join('')+'</section>').join('');
 $('managedOddsPanel').querySelectorAll('[data-save-odd]').forEach(b=>b.addEventListener('click',async()=>{const id=b.dataset.saveOdd,odds=Number($('managedOddsPanel').querySelector('[data-odd-input="'+id+'"]').value),active=$('managedOddsPanel').querySelector('[data-odd-active="'+id+'"]').checked;b.disabled=true;try{const {error}=await supabase.rpc('admin_update_demo_selection',{p_selection_id:Number(id),p_odds:odds,p_active:active});if(error)throw error;notify('تم حفظ الاحتمال.');await loadManagedMatches();}catch(e){notify(e.message||'تعذر حفظ الاحتمال.');b.disabled=false;}}));
}
$('createMatchForm').addEventListener('submit',async e=>{
 e.preventDefault();const b=$('createMatchForm').querySelector('button[type=submit]');b.disabled=true;$('matchFormMessage').textContent='جارٍ إنشاء المباراة...';
 try{const starts=$('matchStartsAt').value?new Date($('matchStartsAt').value).toISOString():null;const {data,error}=await supabase.rpc('admin_create_demo_match',{p_sport_slug:$('matchSport').value,p_home_team:$('matchHome').value.trim(),p_away_team:$('matchAway').value.trim(),p_competition:$('matchCompetition').value.trim(),p_starts_at:starts});if(error)throw error;$('createMatchForm').reset();$('matchFormMessage').textContent='تم إنشاء المباراة والأسواق التجريبية. رقم المباراة: '+data;notify('تمت إضافة المباراة بنجاح.');await loadManagedMatches();await loadSportsDashboard();}catch(err){$('matchFormMessage').textContent=err.message||'تعذر إنشاء المباراة.';}finally{b.disabled=false;}
});

async function loadSportsDashboard() {
  await loadManagedMatches();
  const [sportsResult, matchesResult] = await Promise.all([
    supabase.from('sports').select('id,name,slug,active').order('id'),
    supabase.from('matches').select('id,sport_id,status')
  ])
  if (sportsResult.error) throw sportsResult.error
  if (matchesResult.error) throw matchesResult.error
  const sports = sportsResult.data || []
  const matches = matchesResult.data || []
  $('matchSport').innerHTML = sports.filter(s => s.active).map(s => '<option value="' + escapeHtml(s.slug) + '">' + escapeHtml(s.name) + '</option>').join('')
  const countFor = (sportId) => matches.filter(m => m.sport_id === sportId).length
  $('sportsActiveCount').textContent = number(sports.filter(s => s.active).length)
  $('sportsMatchCount').textContent = number(matches.length)
  $('sportsUpcomingCount').textContent = number(matches.filter(m => m.status === 'upcoming').length)
  $('sportsLiveCount').textContent = number(matches.filter(m => m.status === 'live').length)
  $('sportsBody').innerHTML = sports.length ? sports.map(s => {
    const names = {football:'كرة القدم',basketball:'كرة السلة',tennis:'التنس',volleyball:'الكرة الطائرة',handball:'كرة اليد','ice-hockey':'هوكي الجليد',esports:'الرياضات الإلكترونية'}
    return '<tr><td>' + escapeHtml(names[s.slug] || s.name) + '</td><td><span class="status-pill ' + (s.active ? 'active' : 'inactive') + '">' + (s.active ? 'نشطة' : 'متوقفة') + '</span></td><td>' + number(countFor(s.id)) + '</td></tr>'
  }).join('') : '<tr><td colspan="3">لا توجد رياضات مسجلة.</td></tr>'
}
async function loadAuditLogs() {
  $('auditBody').innerHTML = '<tr><td colspan="5">جارٍ تحميل سجل التدقيق...</td></tr>'
  const { data, error } = await supabase.from('admin_audit_logs')
    .select('id,actor_id,action,target_user_id,target_username,details,created_at')
    .order('created_at', { ascending: false }).limit(50)
  if (error) {
    $('auditBody').innerHTML = '<tr><td colspan="5">تعذر تحميل السجل: ' + escapeHtml(error.message) + '</td></tr>'
    return
  }
  const names = new Map(profiles.map(p => [p.id, p.username || p.id]))
  const labels = {
    'account.player_created':'إنشاء لاعب',
    'account.distributor_created':'إنشاء موزّع',
    'account.player_assigned':'ربط لاعب بموزّع',
    'account.activated':'تفعيل حساب',
    'account.deactivated':'إيقاف حساب',
    'wallet.admin_grant':'منح نقاط للموزّع'
  }
  $('auditBody').innerHTML = (data || []).length ? data.map(row => {
    const details = row.details || {}
    const summary = details.distributor_username ? 'الموزّع: ' + details.distributor_username
      : details.amount ? 'النقاط: ' + number(details.amount)
      : details.role ? 'الدور: ' + (details.role === 'user' ? 'لاعب' : details.role === 'distributor' ? 'موزّع' : details.role)
      : details.initial_balance === 0 ? 'الرصيد الابتدائي: 0' : '—'
    return '<tr><td>' + escapeHtml(new Date(row.created_at).toLocaleString('ar-TN')) + '</td><td>' + escapeHtml(names.get(row.actor_id) || 'ADMIN') + '</td><td>' + escapeHtml(labels[row.action] || row.action) + '</td><td>' + escapeHtml(row.target_username || '—') + '</td><td>' + escapeHtml(summary) + '</td></tr>'
  }).join('') : '<tr><td colspan="5">لا توجد عمليات تدقيق مسجلة بعد.</td></tr>'
}
async function loadTransactions() {
  const { data, error } = await supabase.from('wallet_transactions').select('id,user_id,actor_id,amount,transaction_type,description,created_at').order('created_at', { ascending: false }).limit(20)
  if (error) {
    $('transactionsBody').innerHTML = '<tr><td colspan="5">تعذر تحميل سجل المحفظة: ' + escapeHtml(error.message) + '</td></tr>'
    return
  }
  const names = new Map(profiles.map(p => [p.id, p.username || p.id]))
  $('transactionsBody').innerHTML = (data || []).length ? data.map(t => '<tr><td>' + escapeHtml(new Date(t.created_at).toLocaleString('ar-TN')) + '</td><td>' + escapeHtml(names.get(t.user_id) || 'حساب') + '</td><td>' + escapeHtml(t.transaction_type) + '</td><td class="balance">' + (Number(t.amount) > 0 ? '+' : '') + number(t.amount) + '</td><td>' + escapeHtml(names.get(t.actor_id) || 'النظام') + '</td></tr>').join('') : '<tr><td colspan="5">لا توجد حركات مسجلة.</td></tr>'
}
function openGrant(id) {
  targetDistributor = profiles.find(p => p.id === id && p.role === 'distributor')
  if (!targetDistributor) return
  $('grantTarget').textContent = 'الموزّع: ' + targetDistributor.username + ' — رصيده الحالي: ' + number(targetDistributor.demo_credits)
  $('grantAmount').value = ''
  showError('grantError', '')
  $('grantModal').classList.remove('hidden')
}
async function handleLogin(event) {
  event.preventDefault()
  showError('loginError', '')
  if (!supabase && !connect()) {
    showError('loginError', 'أدخل إعدادات Supabase أولاً من قسم إعداد الاتصال.')
    return
  }
  const button = $('loginForm').querySelector('button[type=submit]')
  button.disabled = true
  try {
    const { data, error } = await supabase.functions.invoke('marine-username-login', {
      body: { username: $('username').value.trim(), password: $('password').value }
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    const { error: sessionError } = await supabase.auth.setSession(data.session)
    if (sessionError) throw sessionError
    await verifyAndLoad(data.session)
  } catch (error) {
    showError('loginError', error.message || 'تعذر تسجيل الدخول.')
  } finally { button.disabled = false }
}
async function handleGrant(event) {
  event.preventDefault()
  if (!targetDistributor) return
  const amount = Number($('grantAmount').value)
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    showError('grantError', 'أدخل عدداً صحيحاً موجباً.')
    return
  }
  const button = $('grantForm').querySelector('button[type=submit]')
  button.disabled = true
  showError('grantError', '')
  try {
    const { data, error } = await supabase.rpc('admin_grant_distributor_credits', { p_distributor_id: targetDistributor.id, p_amount: amount })
    if (error) throw error
    $('grantModal').classList.add('hidden')
    notify('تم منح ' + number(amount) + ' نقطة افتراضية. الرصيد الجديد: ' + number(data))
    await refreshData()
  } catch (error) {
    showError('grantError', error.message || 'تعذّر تنفيذ العملية.')
  } finally { button.disabled = false }
}
$('saveConfig').addEventListener('click', () => {
  const url = $('projectUrl').value.trim().replace(/\/$/, '')
  const key = $('anonKey').value.trim()
  if (!url.startsWith('https://') || !key) {
    $('setupNotice').textContent = 'تحقق من Project URL والمفتاح العام.'
    $('setupNotice').classList.remove('hidden')
    return
  }
  localStorage.setItem('marine_admin_config', JSON.stringify({ url, key }))
  $('setupNotice').textContent = 'تم حفظ إعداد الاتصال على هذا الجهاز.'
  $('setupNotice').classList.remove('hidden')
  connect()
})
$('loginForm').addEventListener('submit', handleLogin)
$('grantForm').addEventListener('submit', handleGrant)
$('assignForm').addEventListener('submit', savePlayerAssignment)
$('closeAssign').addEventListener('click', () => $('assignModal').classList.add('hidden'))
$('assignModal').addEventListener('click', e => { if (e.target === $('assignModal')) $('assignModal').classList.add('hidden') })
function openCreatePlayer() {
  $('createPlayerForm').reset()
  const distributors = profiles.filter(p => p.role === 'distributor' && p.is_active !== false)
  $('newPlayerDistributor').innerHTML = '<option value="">بدون موزّع</option>' + distributors.map(d => '<option value="' + escapeHtml(d.id) + '">' + escapeHtml(d.username) + '</option>').join('')
  showError('createPlayerError', '')
  $('createPlayerModal').classList.remove('hidden')
}
$('addPlayerBtn').addEventListener('click', openCreatePlayer)
$('closeCreatePlayer').addEventListener('click', () => $('createPlayerModal').classList.add('hidden'))
$('createPlayerModal').addEventListener('click', e => { if (e.target === $('createPlayerModal')) $('createPlayerModal').classList.add('hidden') })
$('createPlayerForm').addEventListener('submit', async event => {
  event.preventDefault()
  showError('createPlayerError', '')
  const button = $('createPlayerForm').querySelector('button[type=submit]')
  button.disabled = true
  try {
    const { data, error } = await supabase.functions.invoke('admin-create-player', {
      body: { username: $('newPlayerUsername').value.trim(), password: $('newPlayerPassword').value, distributor_id: $('newPlayerDistributor').value || null }
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    $('createPlayerModal').classList.add('hidden')
    notify('تم إنشاء اللاعب ' + data.player.username + ' برصيد صفر.')
    await refreshData()
  } catch (error) {
    showError('createPlayerError', error.message || 'تعذر إنشاء حساب اللاعب.')
  } finally { button.disabled = false }
})
$('addDistributorBtn').addEventListener('click', () => {
  $('createDistributorForm').reset()
  showError('createDistributorError', '')
  $('createDistributorModal').classList.remove('hidden')
})
$('closeCreateDistributor').addEventListener('click', () => $('createDistributorModal').classList.add('hidden'))
$('createDistributorModal').addEventListener('click', e => {
  if (e.target === $('createDistributorModal')) $('createDistributorModal').classList.add('hidden')
})
$('createDistributorForm').addEventListener('submit', async (event) => {
  event.preventDefault()
  showError('createDistributorError', '')
  const button = $('createDistributorForm').querySelector('button[type=submit]')
  button.disabled = true
  try {
    const { data, error } = await supabase.functions.invoke('admin-create-distributor', {
      body: {
        username: $('newDistributorUsername').value.trim(),
        password: $('newDistributorPassword').value
      }
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    $('createDistributorModal').classList.add('hidden')
    notify('تم إنشاء الموزّع ' + data.distributor.username + ' برصيد صفر.')
    await refreshData()
  } catch (error) {
    showError('createDistributorError', error.message || 'تعذر إنشاء حساب الموزّع.')
  } finally {
    button.disabled = false
  }
})
$('refreshBtn').addEventListener('click', () => refreshData().then(() => notify('تم تحديث البيانات.')).catch(e => notify(e.message)))
$('refreshAuditBtn').addEventListener('click', () => loadAuditLogs().then(() => notify('تم تحديث سجل التدقيق.')).catch(e => notify(e.message)))
$('refreshSportsBtn').addEventListener('click', () => loadSportsDashboard().then(() => notify('تم تحديث بيانات الرياضة.')).catch(e => notify(e.message)))
const importButton = document.createElement('button');
importButton.id = 'importFixturesBtn';
importButton.type = 'button';
importButton.className = 'gold-btn';
importButton.textContent = '＋ جلب مباريات كل الرياضات';
importButton.addEventListener('click', importSportsApiFixtures);
$('refreshSportsBtn')?.parentElement?.insertBefore(importButton, $('refreshSportsBtn'));
const importMessage = document.createElement('span');
importMessage.id = 'sportsImportMessage';
importMessage.className = 'sports-form-message';
importMessage.setAttribute('aria-live', 'polite');
importMessage.textContent = 'استيراد مستقل من SportsAPI Pro؛ المباريات والأسواق ستظل تجريبية.';
$('refreshSportsBtn')?.parentElement?.appendChild(importMessage);
$('syncOddsBtn')?.addEventListener('click', syncProviderOdds)
$('runLive2sportTestBtn')?.addEventListener('click', runLive2sportComparison)
$('searchInput').addEventListener('input', renderAccounts)
$('roleFilter').addEventListener('change', renderAccounts)
$('closeModal').addEventListener('click', () => $('grantModal').classList.add('hidden'))
$('grantModal').addEventListener('click', e => { if (e.target === $('grantModal')) $('grantModal').classList.add('hidden') })
$('logoutBtn').addEventListener('click', async () => { await supabase?.auth.signOut(); currentAdmin = null; showDashboard(false) })

const cfg = savedConfig()
$('projectUrl').value = cfg.url || 'https://gujmjxiadqqybrvreqzn.supabase.co'
$('anonKey').value = cfg.key || ''
if (connect()) {
  supabase.auth.getSession().then(({ data }) => {
    if (data.session) verifyAndLoad(data.session).catch(e => {
      $('loginError').textContent = 'تعذر تحميل بيانات الإدارة: ' + (e.message || 'خطأ غير معروف')
      console.error('Admin session restore failed:', e)
      showDashboard(false)
    })
  })
} else {
  $('setupNotice').textContent = 'أدخل مفتاح Supabase العام anon/publishable لحساب مشروعك مرة واحدة لحفظ الاتصال على هذا الجهاز.'
  $('setupNotice').classList.remove('hidden')
}