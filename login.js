import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
const SUPABASE_URL = 'https://gujmjxiadqqybrvreqzn.supabase.co'
const SUPABASE_KEY = 'sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix'
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{persistSession:true,autoRefreshToken:true}})
const $ = id => document.getElementById(id)
const roleNames = {admin:'مدير',distributor:'موزّع',user:'لاعب'}
let activeSession = null
let selectedPlayer = null
const number = value => new Intl.NumberFormat('en-US').format(Number(value || 0))
function toast(message){$('accountToast').textContent=message;$('accountToast').classList.add('show');setTimeout(()=>$('accountToast').classList.remove('show'),2800)}
function showError(message){$('playerGrantError').textContent=message||''}
async function loadPlayers(){
  if(!activeSession)return
  $('playersBody').innerHTML='<tr><td colspan="3">جارٍ تحميل اللاعبين...</td></tr>'
  const {data,error}=await supabase.from('profiles').select('id,username,demo_credits').eq('role','user').eq('distributor_id',activeSession.user.id).order('created_at',{ascending:false})
  if(error)throw error
  const players=data||[]
  $('playerCount').textContent=number(players.length)
  $('playersCredits').textContent=number(players.reduce((sum,p)=>sum+Number(p.demo_credits||0),0))
  $('playersBody').innerHTML=players.length?players.map(p=>'<tr><td><b>'+String(p.username||'لاعب').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</b></td><td class="balance">'+number(p.demo_credits)+'</td><td><button class="row-action" data-player="'+p.id+'">منح نقاط</button></td></tr>').join(''):'<tr><td colspan="3">لا يوجد لاعبون مرتبطون بك حالياً.</td></tr>'
  document.querySelectorAll('[data-player]').forEach(btn=>btn.addEventListener('click',()=>openGrant(players.find(p=>p.id===btn.dataset.player))))
  await loadTransferHistory(players)
}
async function loadPlayerHistory(){
  if(!activeSession)return
  $('playerHistoryBody').innerHTML='<tr><td colspan="3">جارٍ تحميل السجل...</td></tr>'
  const {data,error}=await supabase.from('wallet_transactions').select('id,amount,description,created_at').eq('user_id',activeSession.user.id).eq('transaction_type','distributor_transfer_in').order('created_at',{ascending:false}).limit(30)
  if(error)throw error
  const rows=data||[]
  $('playerHistoryBody').innerHTML=rows.length?rows.map(t=>'<tr><td>'+new Date(t.created_at).toLocaleString('ar-TN')+'</td><td class="incoming">+'+number(Math.abs(Number(t.amount)))+'</td><td>'+escapeText(t.description||'نقاط افتراضية مستلمة')+'</td></tr>').join(''):'<tr><td colspan="3">لا توجد نقاط مستلمة مسجلة بعد.</td></tr>'
}
async function loadTransferHistory(players=[]){
  if(!activeSession)return
  $('historyBody').innerHTML='<tr><td colspan="4">جارٍ تحميل السجل...</td></tr>'
  const {data,error}=await supabase.from('wallet_transactions')
    .select('id,user_id,amount,description,created_at')
    .eq('actor_id',activeSession.user.id)
    .eq('transaction_type','distributor_transfer_out')
    .order('created_at',{ascending:false}).limit(30)
  if(error)throw error
  const names=new Map(players.map(p=>[p.id,p.username||'لاعب']))
  const rows=data||[]
  $('historyBody').innerHTML=rows.length?rows.map(t=>'<tr><td>'+new Date(t.created_at).toLocaleString('ar-TN')+'</td><td>'+escapeText(names.get(t.user_id)||'لاعب')+'</td><td class="balance">'+number(Math.abs(Number(t.amount)))+'</td><td>'+escapeText(t.description||'تحويل نقاط افتراضية')+'</td></tr>').join(''):'<tr><td colspan="4">لا توجد تحويلات مسجلة بعد.</td></tr>'
}
function escapeText(value){return String(value??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function openGrant(player){selectedPlayer=player;if(!player)return;$('grantPlayerName').textContent='اللاعب: '+player.username+' — الرصيد الحالي: '+number(player.demo_credits);$('playerGrantAmount').value='';showError('');$('grantPlayerModal').classList.remove('hidden')}
async function showAccount(session) {
  activeSession=session
  const {data,error}=await supabase.from('profiles').select('username,role,demo_credits').eq('id',session.user.id).single()
  if(error||!data)throw new Error('تعذر تحميل بيانات الحساب.')
  $('loginPanel').classList.add('hidden')
  $('accountPanel').classList.remove('hidden')
  $('accountName').textContent=data.username
  $('accountRole').textContent=roleNames[data.role]||data.role
  $('accountBalance').textContent=number(data.demo_credits)
  $('accountMessage').textContent=data.role==='distributor'?'هذه لوحة الموزّع. يمكنك متابعة لاعبيك وتحويل النقاط الافتراضية لهم.':data.role==='user'?'حساب لاعب: يمكنك استقبال النقاط ومتابعة رصيدك.':'تم تسجيل الدخول. انتقل إلى لوحة الإدارة.'
  $('distributorDashboard').classList.toggle('hidden',data.role!=='distributor')
  $('playerDashboard').classList.toggle('hidden',data.role!=='user')
  $('playerBalance').textContent=number(data.demo_credits)
  if(data.role==='distributor')await loadPlayers()
  if(data.role==='user')await loadPlayerHistory()
  if(data.role==='admin')location.href='admin.html'
}
$('loginForm').addEventListener('submit', async event => {
  event.preventDefault()
  $('loginError').textContent = ''
  const button = $('loginForm').querySelector('button[type=submit]')
  button.disabled = true
  try {
    const {data,error}=await supabase.functions.invoke('marine-username-login',{body:{username:$('username').value.trim(),password:$('password').value}})
    if(error)throw error
    if(data?.error)throw new Error(data.error)
    const {error:sessionError}=await supabase.auth.setSession(data.session)
    if(sessionError)throw sessionError
    await showAccount(data.session)
  } catch(error){$('loginError').textContent=error.message||'تعذر تسجيل الدخول.'}
  finally{button.disabled=false}
})
$('grantPlayerForm').addEventListener('submit',async event=>{
  event.preventDefault()
  if(!selectedPlayer)return
  const amount=Number($('playerGrantAmount').value)
  if(!Number.isSafeInteger(amount)||amount<=0){showError('أدخل عدداً صحيحاً موجباً.');return}
  const button=$('grantPlayerForm').querySelector('button[type=submit]')
  button.disabled=true;showError('')
  try{
    const {data,error}=await supabase.rpc('distributor_grant_user_credits',{p_user_id:selectedPlayer.id,p_amount:amount})
    if(error)throw error
    $('grantPlayerModal').classList.add('hidden')
    toast('تم تحويل النقاط. رصيد اللاعب الجديد: '+number(data))
    await showAccount(activeSession)
  }catch(error){showError(error.message||'تعذر تنفيذ التحويل.')}
  finally{button.disabled=false}
})
$('refreshPlayers').addEventListener('click',()=>loadPlayers().catch(e=>toast(e.message||'تعذر التحديث')))
$('refreshHistory').addEventListener('click',()=>loadTransferHistory().catch(e=>toast(e.message||'تعذر تحديث السجل')))
$('refreshPlayerHistory').addEventListener('click',()=>loadPlayerHistory().catch(e=>toast(e.message||'تعذر تحديث سجل اللاعب')))
$('closePlayerGrant').addEventListener('click',()=>$('grantPlayerModal').classList.add('hidden'))
$('grantPlayerModal').addEventListener('click',e=>{if(e.target===$('grantPlayerModal'))$('grantPlayerModal').classList.add('hidden')})
$('logoutBtn').addEventListener('click', async () => {
  await supabase.auth.signOut()
  activeSession=null
  $('accountPanel').classList.add('hidden')
  $('distributorDashboard').classList.add('hidden')
  $('playerDashboard').classList.add('hidden')
  $('loginPanel').classList.remove('hidden')
  $('loginForm').reset()
})
supabase.auth.getSession().then(({data})=>{if(data.session)showAccount(data.session).catch(()=>{})})
