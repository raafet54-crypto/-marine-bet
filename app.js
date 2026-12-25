const demoMatches={
 football:[
  {id:"f1",league:"دوري تجريبي • الجولة 08",time:"19:30",home:"MARINE FC",away:"BLUE UNITED",h:"MF",a:"BU",odds:["1.85","3.20","2.45"]},
  {id:"f2",league:"كأس المحيط • نصف النهائي",time:"20:15",home:"OCEAN CITY",away:"HARBOR SC",h:"OC",a:"HS",odds:["2.10","3.00","2.20"]},
  {id:"f3",league:"الدوري الأزرق • الجولة 11",time:"21:00",home:"NORTH WAVES",away:"STORM ATHLETIC",h:"NW",a:"SA",odds:["1.95","3.35","2.30"]}
 ],
 basketball:[
  {id:"b1",league:"بطولة السلة التجريبية",time:"18:45",home:"BLUE HOOPS",away:"COAST GIANTS",h:"BH",a:"CG",odds:["1.72","—","2.05"]},
  {id:"b2",league:"كأس المدينة • مباراة 04",time:"20:30",home:"WAVE BASKET",away:"NORTH FIVE",h:"WB",a:"N5",odds:["1.90","—","1.90"]}
 ],
 tennis:[
  {id:"t1",league:"بطولة التنس التجريبية",time:"17:50",home:"A. MARIN",away:"L. BLUE",h:"AM",a:"LB",odds:["1.80","—","2.00"]},
  {id:"t2",league:"كأس الساحل • ربع النهائي",time:"20:10",home:"S. HARBOR",away:"M. WAVE",h:"SH",a:"MW",odds:["2.15","—","1.68"]}
 ]
};
const labels=["1","X","2"];let activeSport="football";let selections=[];
const matchesEl=document.getElementById("matches"),slipEl=document.getElementById("slipItems");
function renderMatches(){const list=demoMatches[activeSport]||[];matchesEl.innerHTML=list.map(m=>`<article class="match-card"><div><div class="match-meta">${m.league} <span> • </span> ${m.time}</div><div class="teams"><div class="team"><span class="team-badge">${m.h}</span>${m.home}</div><span class="versus">VS</span><div class="team"><span class="team-badge">${m.a}</span>${m.away}</div></div></div><div class="markets">${m.odds.map((o,i)=>`<button class="market ${selections.some(s=>s.id===m.id&&s.pick===i)?"selected":""}" data-match="${m.id}" data-pick="${i}" ${o==="—"?"disabled":""}><small>${labels[i]}</small>${o}</button>`).join("")}</div></article>`).join("");matchesEl.querySelectorAll(".market").forEach(btn=>btn.addEventListener("click",()=>toggleSelection(btn.dataset.match,Number(btn.dataset.pick))));}
function toggleSelection(id,pick){const m=Object.values(demoMatches).flat().find(x=>x.id===id);const idx=selections.findIndex(s=>s.id===id);if(idx>=0&&selections[idx].pick===pick)selections.splice(idx,1);else{if(idx>=0)selections.splice(idx,1);selections.push({id,pick,name:m.home+" × "+m.away,choice:labels[pick],odd:m.odds[pick]});}renderMatches();renderSlip();}
function renderSlip(){document.getElementById("selectionCount").textContent=selections.length+" اختيار";document.getElementById("totalOdds").textContent=selections.length?selections.reduce((v,s)=>v*Number(s.odd),1).toFixed(2):"—";if(!selections.length){slipEl.className="slip-empty";slipEl.textContent="اختر نتيجة من إحدى المباريات لإضافتها هنا.";}else{slipEl.className="";slipEl.innerHTML=selections.map(s=>`<div class="slip-item"><span>${s.name}<br><small>${s.choice} • معامل ${s.odd}</small></span><button data-remove="${s.id}" aria-label="حذف">×</button></div>`).join("");slipEl.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{selections=selections.filter(s=>s.id!==b.dataset.remove);renderMatches();renderSlip();}));}document.getElementById("simulateBtn").disabled=true;}
document.querySelectorAll(".sport-tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".sport-tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");activeSport=b.dataset.sport;renderMatches();}));
document.getElementById("simulateBtn").addEventListener("click",()=>{document.getElementById("slipMessage").textContent="المحاكاة غير متاحة: يلزم رصيد افتراضي يمنحه ADMIN في النسخة المتصلة. لا توجد أموال حقيقية.";});
document.getElementById("loginBtn").addEventListener("click",()=>{alert("واجهة تسجيل الدخول ستُربط لاحقاً بنظام المصادقة في Supabase.");});
renderMatches();renderSlip();