const demoMatches={
 football:[
  {id:"f1",league:"دوري تجريبي • الجولة 08",time:"19:30",home:"MARINE FC",away:"BLUE UNITED",h:"MF",a:"BU"},
  {id:"f2",league:"كأس المحيط • نصف النهائي",time:"20:15",home:"OCEAN CITY",away:"HARBOR SC",h:"OC",a:"HS"},
  {id:"f3",league:"الدوري الأزرق • الجولة 11",time:"21:00",home:"NORTH WAVES",away:"STORM ATHLETIC",h:"NW",a:"SA"}
 ],
 basketball:[
  {id:"b1",league:"بطولة السلة التجريبية",time:"18:45",home:"BLUE HOOPS",away:"COAST GIANTS",h:"BH",a:"CG"},
  {id:"b2",league:"كأس المدينة • مباراة 04",time:"20:30",home:"WAVE BASKET",away:"NORTH FIVE",h:"WB",a:"N5"}
 ],
 tennis:[
  {id:"t1",league:"بطولة التنس التجريبية",time:"17:50",home:"A. MARIN",away:"L. BLUE",h:"AM",a:"LB"},
  {id:"t2",league:"كأس الساحل • ربع النهائي",time:"20:10",home:"S. HARBOR",away:"M. WAVE",h:"SH",a:"MW"}
 ]
};
const footballMarkets=(m)=>[
 {name:"نتيجة المباراة 1X2",items:[["فوز "+m.home,"1.85"],["تعادل","3.20"],["فوز "+m.away,"2.45"]]},
 {name:"الفرصة المزدوجة",items:[["1X","1.28"],["12","1.32"],["X2","1.72"]]},
 {name:"الفوز دون تعادل",items:[["فوز "+m.home,"1.42"],["فوز "+m.away,"1.82"]]},
 {name:"مجموع الأهداف",items:[["أكثر من 0.5","1.10"],["أكثر من 1.5","1.35"],["أكثر من 2.5","1.95"],["أكثر من 3.5","3.10"],["أقل من 2.5","1.78"],["أقل من 3.5","1.34"]]},
 {name:"يسجل الفريقان",items:[["نعم","1.78"],["لا","1.92"]]},
 {name:"نتيجة الشوط الأول",items:[["فوز "+m.home,"2.35"],["تعادل","2.05"],["فوز "+m.away,"2.90"]]},
 {name:"أهداف الشوط الأول",items:[["أكثر من 0.5","1.32"],["أكثر من 1.5","2.55"],["أقل من 1.5","1.42"]]},
 {name:"الفريق الذي يسجل أولاً",items:[[m.home,"1.72"],["لا يوجد هدف","8.00"],[m.away,"2.05"]]},
 {name:"مجموع ركنيات المباراة",items:[["أكثر من 7.5","1.70"],["أكثر من 9.5","2.10"],["أقل من 9.5","1.75"]]},
 {name:"البطاقات الصفراء",items:[["أكثر من 2.5","1.68"],["أكثر من 3.5","2.15"],["أقل من 3.5","1.72"]]},
 {name:"النتيجة الصحيحة",items:[["1-0","7.00"],["2-0","8.50"],["2-1","8.00"],["1-1","6.50"],["0-0","8.00"],["0-1","8.50"],["1-2","9.00"]]}
];
const genericMarkets=(m,sport)=>[
 {name:"الفائز بالمباراة",items:[[m.home,"1.72"],[m.away,"2.05"]]},
 {name:"الفائز بالمجموعة / الفترة الأولى",items:[[m.home,"1.85"],[m.away,"1.95"]]},
 {name:"مجموع النقاط / الأشواط",items:[["أكثر من الحد التجريبي","1.90"],["أقل من الحد التجريبي","1.90"]]}
];
let activeSport="football",selections=[],expandedMatch="f1";
const labels=["1","X","2"];
const matchesEl=document.getElementById("matches"),slipEl=document.getElementById("slipItems");
function allMarkets(m){return activeSport==="football"?footballMarkets(m):genericMarkets(m,activeSport)}
function renderMatches(){
 const list=demoMatches[activeSport]||[];
 if(!list.some(m=>m.id===expandedMatch))expandedMatch=list[0]?.id;
 matchesEl.innerHTML=list.map(m=>{
  const markets=allMarkets(m),count=markets.reduce((n,g)=>n+g.items.length,0);
  return `<article class="match-card match-expanded"><div class="match-summary"><div class="match-meta">${m.league} <span> • </span> ${m.time} <span class="demo-market-tag">تجريبي</span></div><div class="teams"><div class="team"><span class="team-badge">${m.h}</span>${m.home}</div><span class="versus">VS</span><div class="team"><span class="team-badge">${m.a}</span>${m.away}</div></div><button class="expand-markets" data-expand="${m.id}">${expandedMatch===m.id?"إخفاء الأسواق":"عرض "+count+" احتمالاً"}　⌄</button></div>
  ${expandedMatch===m.id?`<div class="market-groups">${markets.map((g,gi)=>`<section class="market-group"><h4>${g.name}</h4><div class="market-options">${g.items.map((it,ii)=>{const key=m.id+"_"+gi+"_"+ii,chosen=selections.some(s=>s.key===key);return `<button class="market market-option ${chosen?"selected":""}" data-key="${key}" data-match="${m.id}" data-group="${gi}" data-pick="${ii}"><span>${it[0]}</span><b>${it[1]}</b></button>`}).join("")}</div></section>`).join("")}</div>`:""} </article>`
 }).join("");
 matchesEl.querySelectorAll("[data-expand]").forEach(b=>b.addEventListener("click",()=>{expandedMatch=expandedMatch===b.dataset.expand?"":b.dataset.expand;renderMatches()}));
 matchesEl.querySelectorAll(".market-option").forEach(b=>b.addEventListener("click",()=>toggleSelection(b.dataset.key,b.dataset.match,Number(b.dataset.group),Number(b.dataset.pick))));
}
function toggleSelection(key,id,group,pick){
 const m=Object.values(demoMatches).flat().find(x=>x.id===id),market=allMarkets(m)[group],item=market.items[pick],idx=selections.findIndex(s=>s.key===key);
 if(idx>=0)selections.splice(idx,1);else selections.push({key,id,name:m.home+" × "+m.away,market:market.name,choice:item[0],odd:item[1]});
 renderMatches();renderSlip();
}
function renderSlip(){
 document.getElementById("selectionCount").textContent=selections.length+" اختيار";
 document.getElementById("totalOdds").textContent=selections.length?selections.reduce((v,s)=>v*Number(s.odd),1).toFixed(2):"—";
 if(!selections.length){slipEl.className="slip-empty";slipEl.textContent="اختر احتمالاً من أسواق المباراة لإضافته هنا."}
 else{slipEl.className="";slipEl.innerHTML=selections.map(s=>`<div class="slip-item"><span><b>${s.market}</b><br>${s.name}<br><small>${s.choice} • معامل تجريبي ${s.odd}</small></span><button data-remove="${s.key}" aria-label="حذف">×</button></div>`).join("");slipEl.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{selections=selections.filter(s=>s.key!==b.dataset.remove);renderMatches();renderSlip()}))}
 document.getElementById("simulateBtn").disabled=true;
}
document.querySelectorAll(".sport-tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".sport-tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");activeSport=b.dataset.sport;expandedMatch=demoMatches[activeSport][0].id;renderMatches()}));
document.getElementById("simulateBtn").addEventListener("click",()=>{document.getElementById("slipMessage").textContent="المحاكاة غير مفعّلة بعد. هذه الأسواق للعرض التجريبي فقط، ولا تُنفّذ أي رهانات أو تخصم نقاطاً."});
renderMatches();renderSlip();