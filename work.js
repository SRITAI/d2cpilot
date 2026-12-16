const $=s=>document.querySelector(s),dir='assets/work/';
const sites=[
['Har Ghar Khushi','Furniture','hargharkhushi.com','From statement sofas to small-space storage, browse furniture room by room.'],
['Tomber Amoureux','Fashion','tomberamoureux.in','A closer look at the silhouettes, textures and details of the dress collection.'],
['Healthy Lane','Wellness','healthylane.in','Explore a daily wellness range by product, ingredient and routine.']
];
const img=(src,cl='')=>'<img class="'+cl+'" alt="" src="'+dir+src+'">';
function site(i){
 const [name,cat,url,desc]=sites[i];
 $('.show').dataset.site=i;
 $('#category').textContent='0'+(i+1)+' / 03   •   '+cat;
 $('#client').textContent=name;$('#caption').textContent=desc;$('#visit').href='https://'+url+'/';$('#url').textContent=url;
 document.querySelectorAll('.screen').forEach((el,m)=>{
 el.tabIndex=0;
 el.setAttribute('role','region');
 el.setAttribute('aria-label',name+' '+(m?'mobile':'desktop')+' scrollable portfolio walkthrough');
 const hero=i===0?img('hgk-hero-sofa.png','preview-sofa'):i===1?img('dionne-3.jpg'):img('hl-banner-liver-'+(m?'mobile':'desktop-v2')+'.webp');
 const detail=i===0?img('hgk-hero-stage.webp'):i===1?img('dionne-4.jpg'):img('hl-banner-liver-'+(m?'desktop-v2':'mobile')+'.webp');
 const labels=[['Living room furniture','Explore the furniture collection'],['The dress collection','A closer look at the details'],['Daily wellness','Explore the wellness range']][i];
 el.innerHTML=`<article class="walk"><div class="walk-mast">${i===0?img('hgk-logo-dark-gold.png'):name}</div>
 <section class="walk-hero">${hero}</section>
 <section class="walk-detail"><h3>${labels[0]}</h3>${detail}</section>
 <section class="walk-end"><p>${labels[1]}</p><a href="https://${url}/" target="_blank" rel="noopener">Visit live website ↗</a></section></article>`;
 el.scrollTop=0;
 });
}
function group(s,fn){const list=[...document.querySelectorAll(s+' button')];list.forEach((btn,i)=>btn.onclick=()=>{list.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));fn(i)})}
group('.tabs',site);group('.switch',i=>$('.stage').dataset.mode=i);site(0);
const films=[[0,'Ballet Laced','Tomber Amoureux'],[1,'Better Cars','Automotive'],[3,'Healthy Lane','Wellness'],[5,'Midnight Elegance','Tomber Amoureux'],[2,'Office Edition','Fashion'],[4,'MDS Textiles','Textiles'],[6,'Cities in an Outfit','Tomber Amoureux'],[7,'V-Tight Serum','healthySHE']];
const lengths=[16,46,14,52,7,27,10,23],modal=$('dialog'),player=$('video');let active=0;
films.forEach(([id,title,client],i)=>{
 const b=document.createElement('button');
 b.innerHTML='<span class="poster '+(id===7?'wide':'')+'"><img loading="lazy" src="'+dir+id+'.webp" alt=""><i aria-hidden="true">▶</i><time>0:'+String(lengths[id]).padStart(2,'0')+'</time></span><strong>'+title+'</strong><small>'+client+'</small>';
 b.onclick=()=>play(i);$('.grid').append(b);
});
function play(n){
 active=(n+films.length)%films.length;
 const [id,title]=films[active];player.pause();player.poster=dir+id+'.webp';player.src=dir+id+'.mp4';$('#direct').href=player.src;
 $('#filmname').textContent=(active+1)+' / 8 — '+title;
 if(!modal.open)modal.showModal();
 player.play().catch(()=>{});
}
$('#prev').onclick=()=>play(active-1);$('#next').onclick=()=>play(active+1);
$('#close').onclick=()=>modal.close();
modal.onclick=e=>{if(e.target===modal && e.target===e.currentTarget){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
modal.onclose=()=>{player.pause();player.removeAttribute('src');player.load()};
