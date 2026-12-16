/* Ground Crew. Requires only the existing page DOM. */
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const root = $('#ground-crew');
  if (!root || root.dataset.ready) return;
  root.dataset.ready='true';

  // Use the real sticky header height even when browser zoom changes.
  const header=$('#masthead'), ads=$('#ads'), bodyStyle=document.documentElement.style;
  let lastWidth=0, lastHeight=0, lastHead=-1;
  function fit() {
    const h=header ? Math.ceil(header.getBoundingClientRect().height) : 0;
    if(lastHead!==h||lastWidth!==innerWidth||lastHeight!==innerHeight){
      lastHead=h; lastWidth=innerWidth; lastHeight=innerHeight;
      bodyStyle.setProperty('--gc-h',h+'px');
      bodyStyle.removeProperty('--gc-ad-cap');
    }
    if(!ads||innerWidth<981)return;
    const rect=ads.getBoundingClientRect(),room=innerHeight-h-52;
    if(rect.height>room+1&&rect.width>807){
      const next=Math.max(806,Math.floor(rect.width*room/rect.height)-2);
      bodyStyle.setProperty('--gc-ad-cap',next+'px');
    }
  }
  fit();
  let pending=0;
  function resize(){cancelAnimationFrame(pending);pending=requestAnimationFrame(fit)}
  window.addEventListener('resize',resize,{passive:true});
  if(window.ResizeObserver){
    const watch=new ResizeObserver(resize);
    [header,ads].filter(Boolean).forEach(el=>watch.observe(el));
  }
  document.fonts?.ready.then(resize);

  // The clipping edge and handle position share one physical X coordinate.
  const art=$('#paint-hangar .gc-art'), track=art.querySelector('.gc-track'),
    original=art.querySelector('.gc-original'), slider=$('#gc-slider');
  let dragId=null;
  function paint(value){
    slider.value=String(Math.round(Math.max(0,Math.min(100,value))));
    const pct=Number(slider.value);
    const rail=track.getBoundingClientRect(), image=original.getBoundingClientRect();
    if(!image.width) return;
    const edge=(rail.left+rail.width*pct/100-image.left)/image.width;
    art.style.setProperty('--gc-cut',pct+'%');
    art.style.setProperty('--gc-edge',100*edge+'%');
    slider.setAttribute('aria-valuetext',pct+'% redesigned, '+(100-pct)+'% original');
  }
  function drag(e) {
    const rail=track.getBoundingClientRect();
    paint(100*(e.clientX-rail.left)/rail.width);
  }
  slider.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary) return;
    e.preventDefault();
    slider.focus({preventScroll:true});
    dragId=e.pointerId;slider.setPointerCapture(dragId);drag(e);
    window.D2CFlightAudio?.paintSpray(+slider.value,true);
  });
  slider.addEventListener('pointermove',e=>{
    if(e.pointerId===dragId){
      drag(e);
      window.D2CFlightAudio?.paintSpray(+slider.value,true);
    }
  });
  slider.addEventListener('lostpointercapture',()=>{dragId=null});
  slider.addEventListener('input',()=>{
    paint(+slider.value);
    if(dragId===null) window.D2CFlightAudio?.paintSpray(+slider.value,true);
  });
  art.querySelectorAll('[data-gc-side]').forEach(b=>b.addEventListener('click',()=>{
    paint(+b.dataset.gcSide);
    window.D2CFlightAudio?.paintSpray(+b.dataset.gcSide,true);
  }));
  if(window.ResizeObserver) new ResizeObserver(()=>paint(+slider.value)).observe(art);
  else window.addEventListener('resize',()=>paint(+slider.value));
  paint(+slider.value);

  // Meniscus, rising bubbles, gauge and mechanical readout.
  const drops=Array.from({length:40},(_,i)=>{
 const g=document.createElementNS('http://www.w3.org/2000/svg','g');
 const r=1.4+(i*7.712%4);
 g.innerHTML='<circle r="'+r+'"/><circle cx="'+(-r*.25)+'" cy="'+(-r*.38)+'" r="'+r*.36+'" fill="white" stroke="none"/>';$('#gc-bubbles').append(g);return g
});
let active=false,frame=0,redirect=0;
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
function draw(p,t=0){
 $('#gc-needle').setAttribute('transform','rotate('+(-72+p*1.44)+' 1061 384)');
 $('#gc-counter').textContent=Math.round(p)+'%';
 $('#gc-liquid').style.opacity=Math.min(1,(p-12)/3);
 const y=603-(p-12)*3.50;
 const d=Array.from({length:92},(_,i)=> (i===0?'M':'L')+(1354+5*i)+' '+(y+Math.sin(t/280+i*.13)*3+Math.sin(t/143+i*.21)*2+Math.sin(t/115+i*.42)*.8)).join(' ');
 $('#gc-waterline').setAttribute('d',d+' V675 H1354Z');$('#gc-foam').setAttribute('d',d);$('#gc-crest').setAttribute('d',d);
 drops.forEach((b,i)=>b.setAttribute('transform','translate('+(1388+((i*178.28)%393)+Math.sin(i+t/350)*5)+' '+(669-((i*93.5+t*(.05+(i%9)*.012))%388))+')'));
}
draw(12);

  const fill=$('#gc-fill'), meter=$('#gc-meter'), note=$('#gc-fuel-note');
  const baseNote=note.textContent;
  const normal=e=>e.button===0&&!e.metaKey&&!e.shiftKey&&!e.ctrlKey&&!e.altKey;
  function resetFuel(){
    cancelAnimationFrame(frame);
    clearTimeout(redirect);
    active=false;
    fill.removeAttribute('aria-disabled');
    note.textContent=baseNote;
    meter.setAttribute('aria-valuenow','12');
    draw(12);
    window.D2CFlightAudio?.stopFuel();
  }
  fill.addEventListener('click',e=>{
    if(!normal(e)) return;
    e.preventDefault();
    if(active) return;
    active=true;
    fill.setAttribute('aria-disabled','true');
    note.textContent='Filling the tank…';
    window.D2CFlightAudio?.fuelFill(reduced.matches?260:4100);
    const started=performance.now();
    function pump(t){
      const u=reduced.matches?1:Math.max(0,Math.min(1,(t-started)/4100));
      const amount=12+88*u*u*(3-2*u);
      draw(amount,t);
      meter.setAttribute('aria-valuenow',String(Math.round(amount)));
      if(u<1){frame=requestAnimationFrame(pump);return}
      window.D2CFlightAudio?.fuelComplete();
      note.textContent='100% full. Opening Hire Now…';
      redirect=setTimeout(()=>{
        window.location.assign($('#header-hire')?.href || fill.href);
      },reduced.matches?160:650);
    }
    frame=requestAnimationFrame(pump);
  });
  window.addEventListener('pagehide',resetFuel);
  window.addEventListener('pageshow',e=>{if(e.persisted)resetFuel()});

  // Stagger the technicians' two poses. A second click opens the brief.
  const service=$('#engine-service'), start=$('#gc-start'), status=$('#gc-engine-note');
  const jobs=['Editing the opening shot…','Checking the code…','Testing Shopify checkout…','Reviewing ad spend…'];
  let stage='idle',tick=0;
  function complete(playAudio=true){
    clearInterval(tick);
    service.classList.remove('gc-running');
    service.removeAttribute('data-step');
    start.removeAttribute('aria-disabled');
    start.querySelector('span').textContent='Hire the crew';
    status.textContent='Tune-up complete. Ready to talk?';
    stage='done';
    if(playAudio) window.D2CFlightAudio?.engineComplete();
  }
  start.addEventListener('click',e=>{
    if(!normal(e)||stage==='done')return;
    e.preventDefault();
    if(stage==='running')return;
    if(reduced.matches){complete(true);return}
    stage='running';
    let step=0;
    start.setAttribute('aria-disabled','true');
    start.querySelector('span').textContent='Servicing';
    service.classList.add('gc-running');
    service.dataset.step='0';status.textContent=jobs[0];
    window.D2CFlightAudio?.engineStart();
    tick=setInterval(()=>{
      step++;
      if(step===jobs.length){complete(true);return}
      service.dataset.step=String(step);
      status.textContent=jobs[step];
      window.D2CFlightAudio?.engineStep(step);
    },1350);
  });
})();
