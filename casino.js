// MARINE BET wallet-connected original games only. External DemoSlot catalog and iframe launcher removed.
(async function initMarineOriginals(){
 const balanceEl=document.getElementById('originalBalance'); if(!balanceEl)return;
 const resultEls={roulette:document.getElementById('rouletteResult'),crash:document.getElementById('crashResult')};
 const buttons={roulette:document.getElementById('playRoulette'),crash:document.getElementById('playCrash')};
 let client=null; const pendingRequests=new Map();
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
    const requestKey=game+'|'+stake+'|'+JSON.stringify(extra); let requestId=pendingRequests.get(requestKey); if(!requestId){requestId=crypto.randomUUID();pendingRequests.set(requestKey,requestId);} const {data,error}=await client.functions.invoke('virtual-game-play',{body:{request_id:requestId,game,stake,...extra}});
    if(error)throw error;if(!data?.success)throw new Error(data?.error||'تعذر تنفيذ الجولة.'); pendingRequests.delete(requestKey);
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
