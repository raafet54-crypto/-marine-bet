const games=[
 {id:'treasures',name:'MARINE Treasures',category:'originals',label:'تجريبية أصلية',symbol:'✦',art:'art-gold'},
 {id:'ocean',name:'Ocean Fortune',category:'slots',label:'عرض تعريفي',symbol:'⚓',art:'art-blue'},
 {id:'royal',name:'Royal Table',category:'table',label:'قريباً',symbol:'♠',art:'art-purple'},
 {id:'deep',name:'Deep Sea Spin',category:'slots',label:'قريباً',symbol:'◉',art:'art-blue'},
 {id:'crash',name:'Wave Runner',category:'crash',label:'قريباً',symbol:'〰',art:'art-gold'},
 {id:'arcade',name:'Pearl Arcade',category:'crash',label:'قريباً',symbol:'◆',art:'art-purple'}
];
let category='all',favorites=new Set(),onlyFavorites=false;
const grid=document.getElementById('gameGrid'),search=document.getElementById('gameSearch'),empty=document.getElementById('emptyState');
function render(){const q=search.value.trim().toLowerCase();const list=games.filter(g=>(category==='all'||g.category===category)&&( !onlyFavorites||favorites.has(g.id))&&g.name.toLowerCase().includes(q));grid.innerHTML=list.map(g=>'<article class="game-card" data-game="'+g.id+'"><span class="game-badge">'+g.label+'</span><button class="game-fav '+(favorites.has(g.id)?'active':'')+'" data-fav="'+g.id+'" aria-label="إضافة للمفضلة">'+(favorites.has(g.id)?'★':'☆')+'</button><div class="game-art '+g.art+'">'+g.symbol+'</div><h3>'+g.name+'</h3><span>وضع تجريبي • لا يوجد رصيد حقيقي</span></article>').join('');empty.hidden=list.length>0;grid.querySelectorAll('[data-fav]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();const id=b.dataset.fav;favorites.has(id)?favorites.delete(id):favorites.add(id);render()}));grid.querySelectorAll('[data-game]').forEach(c=>c.addEventListener('click',()=>{const g=games.find(x=>x.id===c.dataset.game);alert(g.id==='treasures'?'هذه بطاقة تعريفية فقط. اللعبة غير مفعّلة بعد.':'هذه اللعبة ضمن قائمة العرض وقيد الإعداد، وليست متاحة للعب حالياً.')}));}
document.getElementById('categories').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;document.querySelectorAll('#categories button').forEach(x=>x.classList.toggle('active',x===b));render()}));
search.addEventListener('input',render);
document.getElementById('favoritesOnly').addEventListener('click',e=>{onlyFavorites=!onlyFavorites;e.currentTarget.setAttribute('aria-pressed',String(onlyFavorites));e.currentTarget.textContent=onlyFavorites?'★ المفضلة فقط':'☆ المفضلة';render()});
render();