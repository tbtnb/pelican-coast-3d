// Generated stereo ambience: filtered surf, slipstream, and a quiet gear train.
export function makeAudio(){
 let ctx,master,breeze,noise,surf,phaseOsc,chain,active=false;
 function init(){
  ctx=new AudioContext();
  master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
  const rate=ctx.sampleRate;
  const data=ctx.createBuffer(2,9*rate,rate);
  for(let c=0;c<2;c++){
   const pcm=data.getChannelData(c);
   for(let i=0;i<pcm.length;i++)pcm[i]=Math.random()*2-1;
  }
  noise=ctx.createBufferSource();noise.buffer=data;noise.loop=true;
  function band(type,hz,q,amp){
   const filter=ctx.createBiquadFilter(),mix=ctx.createGain();
   filter.type=type;filter.frequency.value=hz;filter.Q.value=q;mix.gain.value=amp;
   noise.connect(filter).connect(mix).connect(master);return mix;
  }
  function wave(out,hz,strength,type='sine'){
   const mod=ctx.createOscillator(),gain=ctx.createGain();mod.type=type;mod.frequency.value=hz;gain.gain.value=strength;
   mod.connect(gain).connect(out.gain);mod.start();return mod;
  }
  surf=band('lowpass',560,.12,.13);wave(surf,.154,.052);wave(surf,.087,.035);
  const foam=band('bandpass',1420,.63,.042);wave(foam,.15,.022);wave(foam,.192,.009);
  breeze=band('lowpass',157,.48,.17);wave(breeze,.286,.042);
  const roll=band('bandpass',367,.7,.091);wave(roll,1.8,.015);
  chain=band('bandpass',4300,6,.018);phaseOsc=wave(chain,39.6,.015,'sawtooth');wave(chain,1.8,.0035);
  noise.start();
 }
 return {enable(value){if(!ctx)init();if(ctx.state!=='running')ctx.resume();active=value},
 sync(playing,speed){
  if(!ctx)return;const t=ctx.currentTime;
  master.gain.setTargetAtTime(active&&playing?.59:0,t,.115);
  phaseOsc.frequency.setTargetAtTime(speed*39.6,t,.09);
  noise.playbackRate.setTargetAtTime(.87+.13*speed,t,.14);
 }};
}
