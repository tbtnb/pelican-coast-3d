// Analytic sky, projected cloud layers, and an ocean in world space. All
// heights are metres. Every phase in the weather system repeats after 30 s.
import * as T from 'three';
const tau=2*Math.PI;
const common=`
uniform float phase;
uniform vec3 sunlight;
const float TAU=6.28318530718;
float sq(float x){return x*x;}
float satur(float x){return clamp(x,0.,1.);}
float hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
// Smooth scalar noise and analytic partial derivatives of the same field.
vec3 gradN(vec2 p){
 vec2 i=floor(p),f=fract(p);
 vec2 v=f*f*(3.-2.*f),dv=6.*f*(1.-f);
 float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+1.);
 float k=d-c-b+a;
 return vec3(a+(b-a)*v.x+(c-a)*v.y+k*v.x*v.y,dv*(vec2(b-a,c-a)+k*v.yx));
}
float n(vec2 p){return gradN(p).x;}
float fractal(vec2 p){
 mat2 turn=mat2(1.61,1.27,-1.27,1.61);
 float total=0.,amount=.515;
 for(int j=0;j<5;j++){
  total+=amount*n(p);p=turn*p+vec2(4.51,3.99);amount*=.493;
 }
 return total;
}
vec3 linearize(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
`;
const atmosphere=common+`
varying vec3 vDir;
vec3 air(vec3 d){
 float h=max(d.y,0.);
 float r=length(d-sunlight);
 float glow=exp(-r*2.8);
 float eve=smoothstep(0.,.465,pow(h,.94));
 vec3 nearSky=mix(vec3(.994,.553,.404),vec3(1.,.663,.346),glow*1.02);
 vec3 highSky=mix(vec3(.44,.62,.821),vec3(.154,.343,.606),smoothstep(.28,.9,h));
 vec3 base=mix(nearSky,highSky,eve);
 base+=vec3(.064,.099,.101)*exp(-sq((h-.135)/.114))*(.64+.45*glow);
 base+=vec3(.063,.053,.029)*exp(-r*4.);
 base+=vec3(.045,.025,.008)*exp(-h*24.);
 // Two wind fields at different heights. Horizon clouds are compressed
 // in elevation; high cirrus receives more shear than the lower deck.
 vec2 a=vec2(atan(d.x,-d.z),asin(clamp(h,0.,1.)));
 vec2 airMotion=vec2(sin(phase),cos(phase));
 vec2 cir=a*vec2(5.48,18.8)+vec2(11.221,14.832)-airMotion*vec2(.34,.079);
 float shear=fractal(cir*vec2(.68,.45)+vec2(7.4,11.9));
 cir.y+=shear*1.15-.67*cir.x;
 float w=fractal(cir*vec2(1.08,3.18)+shear*.72);
 float cirrus=smoothstep(.452,.715,w+.51*(shear-.45));
 cirrus*=smoothstep(.021,.205,h)*(1.-smoothstep(.48,.84,h));
 base=mix(base,vec3(1.,.857,.739)+.107*glow,cirrus*.585);
 vec2 p=vec2(a.x*7.44,log(1.+h*11.)*6.42)+vec2(18.991,6.533);
 p-=vec2(.38*airMotion.x,.077*airMotion.y);
 float warp=n(p*vec2(.51,.67)+6.8);
 p+=vec2(.41,.93)*warp+.117*vec2(n(p*1.7),n(p*1.44+7.));
 float g=fractal(p*vec2(.83,1.18));
 float rough=n(p*vec2(6.3,10.4)+airMotion*.13)*.05+n(p*15.)*.027;
 float bank=smoothstep(.462,.748,g+rough);
 float edge=smoothstep(.512,.81,g+rough-.061*n(p*vec2(3.,8.)));
 float density=bank*smoothstep(.005,.071,h)*(1.-smoothstep(.195,.423,h))*(.71-.36*glow);
 vec3 cloud=mix(vec3(1.,.859,.71),vec3(.62,.52,.526),edge);
 cloud+=vec3(.14,.069,.014)*glow;
 base=mix(base,cloud,density);
 // Forward scattering, solar aureole and limb-darkened disk.
 vec3 col=linearize(base);
 col+=vec3(1.,.52,.115)*(.31*exp(-r*9.)+.54*exp(-r*27.)+1.73*exp(-r*92.));
 float disk=1.-smoothstep(.0125,.0136,r);
 col+=vec3(3.,2.44,1.66)*disk;
 return col;
}
void main(){
 vec3 d=normalize(vDir);
 if(d.y<-.009){gl_FragColor=vec4(.121,.195,.263,1.);return;}
 vec3 radiance=air(d);
 float glint=exp(-sq((d.x-sunlight.x)*11.5));
 vec3 horizon=mix(vec3(.19,.253,.309),vec3(1.,.535,.195),glint);
 radiance=mix(horizon,radiance,smoothstep(-.004,.003,d.y));
 gl_FragColor=vec4(radiance,1.);
}`;
// Deep-water swells. The first derivative produces a stable shading normal
// even when the receding mesh covers thousands of metres near the horizon.
const waveField=`
void wave(inout vec3 h,vec2 p,vec2 k,float a,float f,float offset){
 float angle=dot(p,k)+f*phase+offset;
 float s=sin(angle),c=cos(angle);
 h+=a*vec3(s+.16*(s*s-.5),k*c*(1.+.32*s));
}
vec3 swell(vec2 p){
 vec3 h=vec3(0.);
 wave(h,p,vec2(.082,.318),.448,-7.,3.95);
 wave(h,p,vec2(-.22,.381),.332,-8.,6.4);
 wave(h,p,vec2(.305,.533),.221,-9.,.15);
 wave(h,p,vec2(.56,.36),.142,-10.,2.4);
 wave(h,p,vec2(-.314,.92),.134,-12.,5.8);
 wave(h,p,vec2(.17,1.39),.071,-14.,.36);
 return h;
}`;
const oceanVertex=`
uniform float phase;
uniform float heading;
varying vec3 vWorld;
varying float vHeight;
`+waveField+`
void main(){
 float a=heading+position.x;
 vec2 v=vec2(sin(a),-cos(a))*position.z;
 vec2 loc=v+cameraPosition.xz;
 float waveHeight=swell(loc).x;
 vHeight=waveHeight;
 vWorld=vec3(loc.x,-13.+waveHeight,loc.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;
const oceanFragment=common+waveField+`
varying vec3 vWorld;
varying float vHeight;
void main(){
 vec3 D=normalize(vWorld-cameraPosition);
 float dist=distance(cameraPosition,vWorld);
 float vis=smoothstep(.004,.091,-D.y);
 vec2 p=vWorld.xz;
 vec2 flow=vec2(sin(phase),cos(phase));
 vec3 swellAt=swell(p);
 vec2 warp=vec2(n(p*.158+flow*.6),n(p*.182-flow*.63));
 vec2 rip=p*.49+warp*.59+flow*.35;
 vec2 freq=vec2(.77,1.32);
 vec2 slope=swellAt.yz*.537;
 float foamField=0.;
 float amp=.123;
 mat2 turn=mat2(.92,.392,-.392,.92);
 mat2 undo=mat2(1.);
 vec2 current=vec2(cos(3.*phase),sin(3.*phase));
 // Band-limit short waves with distance and collect the sharper crests.
 for(int i=0;i<5;i++){
  float band=1.-smoothstep(78.,335.,dist*freq.x*.20);
  vec3 w=gradN(rip*freq+current*(.28+.13*float(i)));
  slope+=undo*(w.yz*vec2(.74,1.1))*amp*band;
  foamField+=(w.x-.5)*band*amp;
  rip=turn*rip+41.15;
  undo=undo*transpose(turn);
  current=vec2(-current.y,current.x);
  freq*=2.08;amp*=.746;
 }
 float wind=fractal(p*.073+vec2(21.,35.)-flow*.46);
 slope*=.79+.37*wind;
 vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
 vec3 reflected=reflect(D,N);
 float face=satur(-dot(D,N));
 float eye=satur(-D.y*5.);
 float f=pow(1.-face,4.);
 float light=satur(.49+N.z*1.85-N.x*.9+.25*swellAt.x);
 vec3 deep=mix(vec3(.018,.084,.164),vec3(.035,.322,.389),light);
 deep*=.92+.16*wind;
 vec3 skyTint=mix(vec3(.58,.681,.775),vec3(.171,.357,.51),smoothstep(-.028,.35,reflected.y));
 float through=smoothstep(-.12,.16,reflected.y);
 vec3 water=mix(deep,skyTint,(.085+.436*f)*through);
 water+=vec3(.019,.061,.069)*smoothstep(-.6,1.2,swellAt.x+.23);
 water*=1.+foamField*.45+.085*(wind-.5);
 // Wind-blown whitecaps and fine foam on the wave ridges.
 float crest=swellAt.x+foamField*2.85+wind*.34;
 float cap=smoothstep(.81,1.12,crest)*smoothstep(-.12,.21,slope.y);
 water=mix(water,vec3(.849,.864,.85),cap*.83*vis);
 vec3 color=linearize(water);
 vec3 H=normalize(sunlight-D);
 float planeDelta=length(normalize(D.xz)-normalize(sunlight.xz));
 float longGlitter=exp(-sq(planeDelta/(.048+.166*eye)));
 float strip=exp(-sq(planeDelta/(.024+.046*eye)));
 float shininess=max(0.,dot(N,H));
 float sparkle=pow(shininess,680.)*4.8+pow(shininess,134.)*.69;
 float gate=smoothstep(.014,.145,reflected.y);
 float lit=satur(.35+N.z*3.+N.x);
 float glitter=(sparkle*1.73+longGlitter*(.033+.086*gate*lit)+strip*(.095+.30*lit*gate));
 color+=vec3(1.,.495,.119)*glitter;
 color+=vec3(.231,.089,.038)*exp(-planeDelta*4.5)*(.35+.65*gate);
 float fog=1.-exp(-dist*.000616);
 color=mix(color,mix(vec3(.173,.210,.254),vec3(.97,.54,.211),exp(-sq(planeDelta*10.))),fog);
 gl_FragColor=vec4(color,1.);
}`;

// Build the specular reflection field from sky/ground radiance instead of
// loading an HDR file. PMREM filters the analytic dome by material roughness.
function reflections(renderer,sunlight){
 const envScene=new T.Scene();
 const dome=new T.Mesh(new T.SphereGeometry(8,36,18),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{sunlight:{value:sunlight}},
  vertexShader:`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 vDir;uniform vec3 sunlight;
  void main(){
   vec3 d=normalize(vDir);
   float h=clamp(d.y,0.,1.);
   vec3 sky=mix(vec3(.894,.74,.69),vec3(.30,.543,.916),pow(h,.53));
   float v=length(d-sunlight);
   sky+=vec3(1.,.618,.23)*(.85*exp(-v*2.2)+3.5*exp(-v*16.)+22.*exp(-v*v*540.));
   vec3 ground=vec3(.20,.145,.116)*(.8+.36*(1.+d.y));
   float horizon=smoothstep(-.09,.03,d.y);
   vec3 c=mix(ground,sky,horizon);
   c+=vec3(.24,.147,.1)*pow(max(dot(normalize(vec3(.7,.11,.55)),d),.0),24.);
   gl_FragColor=vec4(c,1.);
  }`
 }));
 envScene.add(dome);
 const pmrem=new T.PMREMGenerator(renderer);
 const map=pmrem.fromScene(envScene,.008,.4,32,{size:128});
 pmrem.dispose();dome.geometry.dispose();dome.material.dispose();
 return map.texture;
}
export function createSeascape(scene,renderer){
 const sunlight=new T.Vector3(-.43,.058,-1).normalize();
 const shared={phase:{value:0},sunlight:{value:sunlight},heading:{value:0}};
 const sky=new T.Mesh(new T.SphereGeometry(2160,60,30),new T.ShaderMaterial({
  uniforms:shared,depthWrite:false,depthTest:true,side:T.BackSide,toneMapped:false,
  vertexShader:`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:atmosphere
 }));
 sky.renderOrder=300;sky.frustumCulled=false;scene.add(sky);
 const geo=new T.BufferGeometry(),p=[],ix=[],nx=240,ny=156;
 for(let i=0;i<=ny;i++){
  const u=i/ny,dist=12*Math.pow(177,u);
  for(let j=0;j<=nx;j++){
   p.push((j/nx-.5)*2.5,0,dist);
   let k=i*(nx+1)+j,b=k+nx+1;if(i<ny&&j<nx)ix.push(k,k+1,b,b,k+1,b+1);
  }
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(ix);
 const sea=new T.Mesh(geo,new T.ShaderMaterial({
  uniforms:shared,vertexShader:oceanVertex,fragmentShader:oceanFragment,side:T.DoubleSide,toneMapped:false
 }));
 sea.frustumCulled=false;sea.renderOrder=202;scene.add(sea);
 scene.environment=reflections(renderer,sunlight);scene.environmentIntensity=.84;
 const aim=new T.Vector3();
 return {sunlight,update(time,camera){
  sky.position.copy(camera.position);camera.getWorldDirection(aim);
  shared.heading.value=Math.atan2(aim.x,-aim.z);shared.phase.value=time*tau/30;
 }};
}
