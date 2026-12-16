(()=>{
const root=document.querySelector('#ads .case');
if(!root)return;
const get=s=>root.querySelector(s),slider=get('input'),flip=get('#flip');
function update(){
 const weak=flip.getAttribute('aria-pressed')==='true',name=get('.studio').dataset.platform;
 const angles=weak?[-80,-90,88]:({Meta:[50,26,-28],Google:[27,61,-39],Amazon:[39,46,-52]})[name];
 root.classList.toggle('alert',weak);
 root.querySelectorAll('.dial').forEach((el,i)=>el.style.setProperty('--deg',(angles[i]+(i===2?-1:1)*(slider.value-50)*.35)+'deg'));
 root.style.setProperty('--zoom',.92+slider.value*.0016);
 flip.textContent=weak?'Fix this mess':'Show bad ad';
 get('.status').textContent=weak?'BUDGET BURN DETECTED':'D2C–01 / DEMO GAUGES';
}
root.addEventListener('click',e=>{
  const ch=e.target.closest('[data-channel]'),fl=e.target.closest('#flip');
  if(!ch&&!fl)return;
  update();
  if(ch)window.D2CFlightAudio?.toggleSwitch();
  else if(fl)(flip.getAttribute('aria-pressed')==='true'?window.D2CFlightAudio?.alarmBlip:window.D2CFlightAudio?.clearChime)?.();
});
let lastKnob=0;
slider.addEventListener('input',()=>{
  update();
  const now=performance.now();
  if(now-lastKnob>70){lastKnob=now;window.D2CFlightAudio?.toggleSwitch();}
});
update();
})();
