import {makeAudio} from './audio.js';
import {createLens} from './lens.js';
import * as T from 'three';
import {createSeascape} from './sky.js';
import {createHeadlands} from './headlands.js';
import {createFlock} from './flock.js';
import {createBird} from './bird.js';
import {createRoad} from './road.js';
import {createBike} from './bike.js';
const {sin,cos,PI,pow,min,max}=Math,TAU=PI*2;
const canvas=document.querySelector('#view'),load=document.querySelector('#load');
const clamp=(v,a=0,b=1)=>max(a,min(b,v));
const params=new URLSearchParams(location.search);
let renderer;
try {
 renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false,depth:true});
} catch(e){
 load.classList.add('fail');load.textContent='当前浏览器未能启动 WebGL 2，请启用硬件加速后重新打开。';
 throw e;
}
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
renderer.outputColorSpace=T.SRGBColorSpace;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(28,1,.08,2300);

const sea=createSeascape(scene,renderer),coast=createHeadlands(),flock=createFlock();
scene.add(coast.group,flock.group);
const hemi=new T.HemisphereLight(0xc4d8f1,0xf7c7af,.72);scene.add(hemi);
const sun=new T.DirectionalLight(0xffc286,4.38);
sun.position.set(-3.75,3.67,-5.75);
sun.target.position.set(0,1,0);
sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-2.48,right:2.48,top:2.27,bottom:-2.27,near:.1,far:18});
sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.0025;sun.shadow.bias=-.00018;
scene.add(sun,sun.target);
const key=new T.DirectionalLight(0xffeddc,.65);key.position.set(2,4,3);scene.add(key);
const rig=new T.Group();scene.add(rig);
const bike=createBike(),bird=createBird(renderer),road=createRoad(renderer);
rig.add(bike.group,bird.group);scene.add(road.group);
const groundSize=27*TAU*.365*(44/18)/144;road.group.scale.x=groundSize;
function contact(x,y,w,h,a){
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{density:{value:a}},
 vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float density;varying vec2 v;void main(){
 float at=length(v);
 gl_FragColor=vec4(.004,.003,.003,density*(1.-smoothstep(.0,1.,at))*(1.-.63*at));
 }`});
 const p=new T.Mesh(new T.PlaneGeometry(w,h),m);p.rotation.x=-PI/2;p.position.set(x,y,0);scene.add(p);
}
contact(.625,.0024,.32,.124,.95);contact(-.625,.0024,.32,.124,.95);contact(0,.0019,2.52,.76,.39);
const lens=createLens(renderer,scene,cam,sea.sunlight);
const duration=30,still=params.has('still'),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const $=id=>document.getElementById(id);
let time=Number(params.get('t')||0),paused=still||reduce,speed=1,ready=false,last=0,mode=0,noticeTimer,hideTimer,scrub=false;
let voice=false,sound=makeAudio(),manual=null,changed=true,prevPointer=0;
let pixels=matchMedia('(pointer: coarse)').matches?1650000:2960000;
const cameraModes=[...document.querySelectorAll('[data-shot]')];
const play=$('play'),seek=$('seek'),volume=$('audio'),options=$('options'),display=$('time'),controls=$('controls');
function resize(){
 const w=innerWidth,h=innerHeight;
 const dpr=min(devicePixelRatio||1,2.1,Math.sqrt(pixels/(w*h)));
 renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);lens.resize();cam.aspect=w/h;cam.updateProjectionMatrix();
 changed=true;
}
function shotAt(t,idx){
 const u=TAU*t/duration,f=sin(u*2-.36),small=cam.aspect<1.35,az=.163+.374*sin(u)+.064*sin(2*u);
 switch(idx){
 case 1:return {az:0,h:1.17,r:5.34,x:.036,y:1.1,z:1};
 case 2:return {az:.777+.073*sin(u),h:1.045+.104*sin(u),r:5.72,x:.035,y:1.04,z:1};
 case 3:return {az:.14+.19*sin(u),h:1.88+.076*sin(u),r:5.52,x:small?.36:.179,y:1.673+.022*sin(u*2),z:small?1.98:2.20};
 case 4:return {az:.28+.14*sin(u+.3),h:.405+.124*sin(u),r:5.45,x:-.081,y:.526+.03*sin(u),z:small?1.8:2.13};
 default:return {az,h:1.233+.209*f-.103*sin(u),r:5.54*(1+.037*cos(u*2+.8)),x:.033,y:1.066+.014*sin(u*2),z:1};
 }
}
let current=shotAt(time,mode),transition=null;
function frameCamera(now){
 let target=manual||shotAt(time,mode);
 if(transition){
  const p=clamp((now-transition.start)/690),f=p*p*(3-2*p);
  current=Object.fromEntries(Object.keys(target).map(k=>[k,transition.startCam[k]*(1-f)+target[k]*f]));
  if(p>=1)transition=null;
 }else current={...target};
 let {az,h,r,x,y,z}=current;
 if(params.has('a'))az=Number(params.get('a'));
 if(params.has('h'))h=Number(params.get('h'));
 if(params.has('z'))z=Number(params.get('z'));
 if(params.has('ty'))y=Number(params.get('ty'));
 cam.fov=360/PI*Math.atan(.24933*max(1,.92/cam.aspect)/z);
 cam.updateProjectionMatrix();
 cam.position.set(sin(az)*r+x,h,cos(az)*r);
 cam.lookAt(x,y,0);
 return cam.position.distanceTo(new T.Vector3(x,y,0));
}
function draw(now=performance.now()){
 const phase=time/duration*27*TAU+.42,distance=phase*(44/18)*.365;
 bike.update(phase,distance);
 bird.update(phase,time);
 road.update(distance/groundSize,time);
 coast.update(time);flock.update(time);
 rig.rotation.x=.016*cos(phase);rig.rotation.y=.009*sin(phase-.3);
 const focus=frameCamera(now);
 sea.update(time,cam);lens.draw(time,paused||scrub?0:speed,focus);
 changed=false;
}
function updateTimeline(){
 const v=time%duration;
 if(!scrub)seek.value=v;
 display.textContent='00:'+String(Math.floor(v)).padStart(2,'0');
 $('elapsed').style.width=(v/duration*100)+'%';
}
let recent=0,measured=0,samples=0;
function tick(now){
 const dt=now-last;last=now;
 if(ready&&!document.hidden){
  const running=!paused&&!scrub;
  if(running){time=(time+clamp(dt/1000,0,.115)*speed)%duration;updateTimeline()}
  if(running||changed||transition)draw(now);
  if(running&&dt>0&&dt<420&&!transition){
   recent++;
   if(recent>18){measured+=dt;samples++}
   if(samples>=48&&pixels>1120000){
    if(measured/samples>38){pixels=max(1100000,Math.floor(pixels*.72));resize()}
    measured=samples=recent=0;
   }
  }
 }
 requestAnimationFrame(tick);
}
function note(text){
 $('notice').textContent=text;$('notice').classList.add('show');
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').classList.remove('show'),1420);
}
function syncSound(){sound.sync(!paused&&!document.hidden&&!scrub,speed)}
function reveal(){
 clearTimeout(hideTimer);document.body.classList.remove('quiet');
 hideTimer=setTimeout(()=>{
  if(!paused&&options.hidden&&!scrub&&!pointers.size&&!controls.querySelector(':focus-visible')&&(!controls.matches(':hover')||matchMedia('(pointer:coarse)').matches))document.body.classList.add('quiet');
 },2600);
}
function togglePaused(force){
 paused=typeof force==='boolean'?force:!paused;
 play.setAttribute('aria-pressed',String(!paused));
 const title=paused?'播放':'暂停';play.setAttribute('aria-label',title);play.title=title+'（空格）';
 last=performance.now();syncSound();reveal();changed=true;
}
function markCamera(){
 for(const b of cameraModes)b.setAttribute('aria-checked',String(+b.dataset.shot===mode));
 $('shotText').textContent=mode<0?'自由视角':cameraModes[mode].textContent;
}
function menu(show){
 options.hidden=!show;$('shot').setAttribute('aria-expanded',String(show));reveal();
}
function setShot(i){
 mode=i;manual=null;transition=reduce?null:{start:performance.now(),startCam:{...current}};
 changed=true;menu(false);markCamera();
}
function beginManual(){
 transition=null;manual={...current};mode=-1;markCamera();changed=true;
}
function setZoom(factor,x=.5,y=.5){
 if(!manual)beginManual();
 let z=manual.z,next=clamp(z*factor,.76,3.45);
 const change=(1/z-1/next)*manual.r*.49866*max(1,.92/cam.aspect);
 manual.x=clamp(manual.x+(x-.5)*change*cam.aspect,-.63,.68);
 manual.y=clamp(manual.y+(.5-y)*change,.37,1.93);
 manual.z=next;changed=true;
}
function toggleVoice(){
 try{
  sound.enable(!voice);voice=!voice;volume.setAttribute('aria-pressed',String(voice));
  let label=voice?'关闭环境音':'开启环境音';volume.title=label+'（M）';volume.setAttribute('aria-label',label);
  syncSound();reveal();
 }catch(e){note('当前浏览器无法播放环境音')}
}
function cycleSpeed(){
 speed=speed===1?1.5:speed===1.5?.5:1;
 $('speed').textContent=speed+'×';$('speed').setAttribute('aria-label','播放速度，当前 '+speed+' 倍');syncSound();reveal();
}
async function full(){
 try{
  if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();
 }catch(e){note('当前浏览器暂不支持全屏')}
}
if(!document.fullscreenEnabled)$('full').hidden=true;
document.addEventListener('fullscreenchange',()=>{const label=document.fullscreenElement?'退出全屏':'全屏';$('full').title=label+'（F）';$('full').setAttribute('aria-label',label);resize();reveal()});
const pointers=new Map();let dragged=false,spread=0;
function gap(){
 const [a,b]=Array.from(pointers.values());return Math.hypot(a.x-b.x,a.y-b.y);
}
canvas.addEventListener('pointerdown',e=>{
 if(e.button!==0)return;
 canvas.setPointerCapture(e.pointerId);
 if(!pointers.size)dragged=false;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===2){spread=gap();dragged=true}
 if(!options.hidden){dragged=true;menu(false)}
 reveal();
});
canvas.addEventListener('pointermove',e=>{
 const p=pointers.get(e.pointerId);if(!p)return;
 const dx=e.clientX-p.x,dy=e.clientY-p.y;
 if(!dragged&&Math.hypot(dx,dy)<3)return;
 if(!manual)beginManual();
 p.x=e.clientX;p.y=e.clientY;dragged=true;
 if(pointers.size===2){
  const d=gap();setZoom(d/max(1,spread));spread=d;
 }else{
  const s=min(innerWidth,innerHeight);
  manual.az=clamp(manual.az-2.14*dx/s,-.985,1.09);
  if(manual.z>1.3)manual.y=clamp(manual.y+1.74*dy/s,.36,1.90);
  else manual.h=clamp(manual.h+3.55*dy/s,.42,2.27);
 }
 changed=true;
});
function finishPointer(e){
 if(!pointers.delete(e.pointerId))return;
 if(!pointers.size&&!dragged&&e.type==='pointerup'){
  if(e.pointerType==='mouse'){togglePaused()}
  else if(performance.now()-prevPointer<330){setShot(0);prevPointer=0}
  else prevPointer=performance.now();
 }
 reveal();
}
for(let event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,finishPointer);
canvas.addEventListener('dblclick',()=>setShot(0));
canvas.addEventListener('wheel',e=>{
 e.preventDefault();setZoom(Math.exp(-clamp(e.deltaY,-100,100)*.002),e.clientX/innerWidth,e.clientY/innerHeight);reveal();
},{passive:false});
play.onclick=()=>togglePaused();
volume.onclick=toggleVoice;$('speed').onclick=cycleSpeed;$('full').onclick=full;
$('shot').onclick=()=>menu(options.hidden);
for(const b of cameraModes)b.onclick=()=>setShot(+b.dataset.shot);
document.addEventListener('pointerdown',e=>{if(!options.hidden&&!$('camera').contains(e.target)&&e.target!==canvas)menu(false)});
seek.addEventListener('pointerdown',e=>{scrub=true;seek.setPointerCapture(e.pointerId);syncSound();reveal()});
seek.addEventListener('input',()=>{time=min(+seek.value,29.999);changed=true;updateTimeline();reveal()});
function stopScrub(){if(scrub){scrub=false;last=performance.now();syncSound();reveal()}}
for(const event of ['pointerup','pointercancel','lostpointercapture'])seek.addEventListener(event,stopScrub);
document.addEventListener('pointermove',reveal);
document.addEventListener('visibilitychange',()=>{last=performance.now();syncSound()});
document.addEventListener('focusin',reveal);
document.addEventListener('keydown',e=>{
 if(e.metaKey||e.ctrlKey||e.altKey)return;
 reveal();
 if(e.key==='Escape'&&!options.hidden){menu(false);$('shot').focus();return}
 if(e.target===seek&&e.key.startsWith('Arrow'))return;
 if(e.target.tagName==='BUTTON'&&(e.code==='Space'||e.code==='Enter')&&e.target.matches(':focus-visible'))return;
 switch(e.code){
  case 'Space':togglePaused();break;
  case 'KeyM':toggleVoice();break;
  case 'KeyF':full();break;
  case 'KeyC':setShot((mode+1)%5);note(cameraModes[mode].textContent);break;
  case 'KeyR':case 'Digit0':setShot(0);break;
  case 'Home':time=0;changed=true;updateTimeline();break;
  case 'ArrowLeft':case 'ArrowRight':time=(time+(e.code==='ArrowLeft'?-2:2)+duration)%duration;changed=true;updateTimeline();break;
  case 'Equal':case 'Minus':setZoom(e.code==='Equal'?1.1:1/1.1);break;
  default:return;
 }
 e.preventDefault();
});
resize();addEventListener('resize',resize);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;load.hidden=false;load.textContent='正在恢复画面'});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
T.DefaultLoadingManager.onError=()=>{load.textContent='场景加载失败，请重新打开文件。'};
T.DefaultLoadingManager.onLoad=()=>{
 if(ready)return;
 ready=true;draw();load.hidden=true;updateTimeline();togglePaused(paused);
 if(still)document.body.classList.add('quiet');
 last=performance.now();requestAnimationFrame(tick);
};
