import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
const SUPABASE_URL = 'https://gujmjxiadqqybrvreqzn.supabase.co'
const SUPABASE_KEY = 'sb_publishable_wMU2ivuuxmTQN-H1M0xttw_briAWxix'
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{persistSession:true,autoRefreshToken:true}})
const $ = id => document.getElementById(id)
const roleNames = {admin:'مدير',distributor:'موزّع',user:'لاعب'}
async function showAccount(session) {
  const {data,error} = await supabase.from('profiles').select('username,role,demo_credits').eq('id',session.user.id).single()
  if (error || !data) throw new Error('تعذر تحميل بيانات الحساب.')
  $('loginPanel').classList.add('hidden')
  $('accountPanel').classList.remove('hidden')
  $('accountName').textContent = data.username
  $('accountRole').textContent = roleNames[data.role] || data.role
  $('accountBalance').textContent = new Intl.NumberFormat('en-US').format(Number(data.demo_credits || 0))
  $('accountMessage').textContent = data.role === 'distributor'
    ? 'تم تسجيل دخول الموزّع. واجهة توزيع النقاط ستظهر هنا بعد استكمال لوحة الموزّع.'
    : data.role === 'user'
      ? 'تم تسجيل دخول اللاعب. يمكنك متابعة حسابك هنا.'
      : 'تم تسجيل الدخول. انتقل إلى لوحة الإدارة.'
  if (data.role === 'admin') location.href = 'admin.html'
}
$('loginForm').addEventListener('submit', async event => {
  event.preventDefault()
  $('loginError').textContent = ''
  const button = $('loginForm').querySelector('button[type=submit]')
  button.disabled = true
  try {
    const {data,error} = await supabase.functions.invoke('marine-username-login', {
      body:{username:$('username').value.trim(),password:$('password').value}
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    const {error:sessionError} = await supabase.auth.setSession(data.session)
    if (sessionError) throw sessionError
    await showAccount(data.session)
  } catch (error) {
    $('loginError').textContent = error.message || 'تعذر تسجيل الدخول.'
  } finally { button.disabled = false }
})
$('logoutBtn').addEventListener('click', async () => {
  await supabase.auth.signOut()
  $('accountPanel').classList.add('hidden')
  $('loginPanel').classList.remove('hidden')
  $('loginForm').reset()
})
supabase.auth.getSession().then(({data}) => {
  if (data.session) showAccount(data.session).catch(() => {})
})