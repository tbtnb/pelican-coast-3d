import * as T from 'three';
import birdURL from './bird.png';
import {createLegs} from './legs.js';

const TAU=2*Math.PI, sin=Math.sin, cos=Math.cos, pow=Math.pow, PI=Math.PI;
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const vec=(x,y,z)=>new T.Vector3(x,-y,z);
let seed=8181;
function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
function mix(a,b,t){return a*(1-t)+b*t}
function spline(nodes,s){
 const i=Math.min(nodes.length-2,Math.floor(s)),t=s-i;
 const a=nodes[Math.max(i-1,0)],b=nodes[i],c=nodes[i+1],d=nodes[Math.min(i+2,nodes.length-1)];
 return b.map((v,j)=>v+0.5*t*((c[j]-a[j])+t*(2*a[j]-5*v+4*c[j]-d[j]+t*(3*(v-c[j])+d[j]-a[j]))));
}
function surface(parent,mat,slices,segs,vertex,reverse=false,closed=false,shadow=true){
 const geo=new T.BufferGeometry(),positions=[],uv=[],colors=[],ids=[];
 for(let k=0;k<=slices;k++){
  for(let j=0;j<=segs;j++){
   let [x,y,z,u=x,v=y,shade=1]=vertex(k/slices,j/segs);
   positions.push(x,-y,z);uv.push(u/1419,1-v/1108);colors.push(shade,shade,shade);
   const a=k*(segs+1)+j,b=a+1,c=a+segs+1,d=c+1;
   if(k<slices&&j<segs) reverse?ids.push(a,c,b,c,d,b):ids.push(a,b,c,c,b,d);
  }
 }
 geo.setIndex(ids);
 for(let [key,arr,len] of [['position',positions,3],['uv',uv,2],['color',colors,3]])geo.setAttribute(key,new T.Float32BufferAttribute(arr,len));
 geo.computeVertexNormals();
 if(closed){
  const n=geo.attributes.normal,va=new T.Vector3(),vb=new T.Vector3();
  for(let k=0;k<=slices;k++){
   const i=k*(segs+1);va.fromBufferAttribute(n,i).add(vb.fromBufferAttribute(n,i+segs)).normalize();
   n.setXYZ(i,...va);n.setXYZ(i+segs,...va);
  }
 }
 const mesh=new T.Mesh(geo,mat);parent.add(mesh);mesh.castShadow=shadow;mesh.receiveShadow=true;return mesh;
}
function group(parent,x=0,y=0,z=0){
 let G=new T.Group();if(parent)parent.add(G);G.position.set(x,-y,z);return G;
}
function ball(parent,x,y,z,rx,ry,rz,mat){
 let mesh=new T.Mesh(new T.SphereGeometry(1,32,22),mat);mesh.scale.set(rx,ry,rz);mesh.position.set(x,-y,z);parent.add(mesh);return mesh;
}
function material(map,kind='plume'){
 const feather=kind==='plume';
 const m=new T.MeshStandardMaterial({map,vertexColors:true,roughness:feather?.84:.54,metalness:0,side:T.DoubleSide,bumpMap:map,bumpScale:feather?.17:.064});
 m.onBeforeCompile=s=>{
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 wn=inverseTransformDirection(normal,viewMatrix);
    vec3 vd=normalize(vViewPosition);
    float fr=pow(1.-abs(dot(normal,vd)),3.);
    float fluff=smoothstep(-.3,.95,dot(wn,normalize(vec3(-.8,.97,-.42))));
    outgoingLight+=vec3(1.,.688,.34)*(fr*1.78+0.066)*fluff*diffuseColor.rgb;
    #include <opaque_fragment>`);
 };
 return m;
}
// The body is a continuous loft, with the section planes turning up through the breast into the neck.
const spine=[
 [52,926,57,930,4],[90,853,123,928,49],[147,741,210,908,93],
 [211,621,323,905,148],[318,526,422,923,199],[461,460,521,908,227],
 [598,430,656,867,232],[705,413,795,819,218],[778,415,925,739,195],
 [830,427,1004,653,160],[864,450,1039,562,111],[889,461,1042,477,83],
 [885,419,1027,402,77],[856,377,997,343,73],[809,344,945,298,66],
 [762,293,898,264,61],[731,241,858,235,57],[721,204,832,206,56],
 [720,168,827,174,66],[727,130,863,173,78],[742,95,918,179,85],
 [765,65,955,162,94],[804,41,974,135,94],[842,28,956,99,80],
 [883,40,937,72,46],[911,53,912,54,2]
];
function bodyAt(p,q){
 const [x,y,X,Y,r]=spline(spine,p),t=.5-.5*cos(q),h=Math.sqrt(4*t*(1-t));
 const xx=mix(x,X,t),yy=mix(y,Y,t);
 const width=r*sin(q)*(1+.063*cos(q));
 const belly=smooth(5,7,p)*(1-smooth(9.5,12,p));
 const uvT=(p>18?.006:.021)*(1-2*t)+t;
 let u=mix(x,X,uvT),v=mix(y,Y,uvT);
 if(u>492&&u<650&&v>858) v=858+(v-858)*.13;
 if(p<4.5&&v>800) v=Math.min(v,880);
 const n=(1-smooth(17,20,p))*(sin(34*p+sin(17*q))*sin(16*q-3*p)*.72 + sin(55*p+13*q)*.6);
 const edge=clamp(1-h)*n;
 return [xx,yy+edge,width+sin(q)*n*.53,u,v,1-.21*belly*smooth(.52,.97,t)-.10*(1-smooth(0,6,p))];
}
function addNeckJoint(mesh,frame){
 // Two-bone linear skinning keeps the skin continuous during independent neck turns.
 const geo=mesh.geometry,pos=geo.attributes.position,bases=pos.array.slice(),norm=geo.attributes.normal,ns=norm.array.slice();
 const p=new T.Vector3(),n=new T.Vector3(),o=frame.position.clone(),a=new T.Vector3(),b=new T.Vector3();
 const weights=Array.from({length:pos.count},(_,i)=>smooth(381,188,-pos.getY(i)));
 const start=weights.findIndex(v=>v>0);
 return ()=>{
  for(let i=start,j=start*3;i<pos.count;i++,j+=3){
   const w=weights[i];if(!w)continue;
   p.fromArray(bases,j);a.copy(p).sub(o).applyQuaternion(frame.quaternion).add(frame.position);
   p.lerp(a,w);pos.setXYZ(i,p.x,p.y,p.z);
   n.fromArray(ns,j);b.copy(n).applyQuaternion(frame.quaternion);n.lerp(b,w).normalize();norm.setXYZ(i,n.x,n.y,n.z);
  }pos.needsUpdate=true;norm.needsUpdate=true;
 };
}
function loft(parent,mat,sections,{res=6,exponent=1,vInset=.022,reverse=false,lift=0}={}){
 return surface(parent,mat,(sections.length-1)*res,48,(t,q)=>{
  const [x,y1,y2,r,z=0]=spline(sections,t*(sections.length-1)),a=TAU*q,h=cos(a),s=sin(a);
  const v=.5-.5*Math.sign(h)*pow(Math.abs(h),exponent);
  return [x,mix(y1,y2,v),z+r*Math.sign(s)*pow(Math.abs(s),exponent),x,mix(y1,y2,vInset+(1-vInset*2)*v)+lift*(1-v)*smooth(948,1020,x)*(1-smooth(1310,1350,x)),1];
 },reverse,true);
}
// Folded wings are eccentric volumes with a scalloped trailing edge, separated at the shoulder.
const wingProfile=[
 [58,855,879,98,14],[100,772,884,109,38],[166,667,861,116,69],
 [233,573,833,124,82],[330,515,835,135,96],[449,464,797,155,102],
 [566,437,757,165,110],[692,416,689,161,103],[784,420,639,155,98],
 [850,459,589,155,80],[870,500,546,158,59],[866,516,524,165,22]
];
function wingPoint(p,a,side){
 const [x,y1,y2,z,w]=spline(wingProfile,p),t=(1-cos(a))*.5;
 const sc=smooth(.78,1,t)*(5.1*sin(x*.121)+2.1*sin(x*.057)+1.4*sin(x*.231));
 const bulge=.91+.09*cos(a*2.7);
 const zz=z+smooth(.68,.975,t)*smooth(1,5,p)*(1-smooth(8,10,p))*39+w*sin(a)*bulge+sin(a)*9*sin(t*PI)+16*pow(sin(a),3)*(smooth(4.2,7,p)-smooth(7,10,p));
 const y=mix(y1,y2,t)+sc;
 return [x,y,side*zz,x,mix(y1,y2,.014+t*.964),.96+.04*sin(a)];
}
function wing(root,mat,side){
 const pivot=group(root,781,521,side*163),g=group(pivot,-781,-521,-side*163);
 surface(g,mat,110,60,(t,q)=>wingPoint(t*11,q*TAU,side),side<0,true);
 // The longest primaries extend beneath the paler secondaries.
 for(let i=0;i<5;i++){
  const endX=70+32*i,endY=922-i*18,baseX=425+21*i;
  surface(g,mat,26,10,(t,q)=>{
   const w=pow(sin(t*PI),.61),v=2*q-1;
   const x=mix(baseX,endX,t)+v*w*8,y=mix(725-i*5,endY,t)+v*w*29+12*sin(t*PI);
   const z=mix(164+i*6,84+i*16,t)+w*(23-5*v*v);
   return [x,y,side*z,159+v*6+42*(1-t),853-12*(1-t)+v*5,.74+.1*i];
  },side>0,false,true);
 }
 // Curved, individually tapered flight feathers continuing the tail rather than a flat fan.
 for(let i=0;i<9;i++){
  const endX=41+20*i+rnd()*9,endY=896-i*12-rnd()*21,startX=329+i*18;
  surface(g,mat,23,8,(t,q)=>{
   const w=pow(sin(PI*t),.54),v=2*q-1;
   const x=mix(startX,endX,t)+v*w*14,y=mix(597+4*i,endY,t)+v*w*26-14*w;
   let z=mix(195+5*i,87+i*13,t)+w*(26-7*v*v)+2*cos(v*3.14);
   const u=clamp(x+45,102,543),vv=Math.min(y-18-i*1.5,801-(i*3));
   return [x,y,side*z,u,clamp(vv,617,815),.94-.055*Math.abs(v)];
  },side>0,false,true);
 }
 return pivot;
}
function eye(head,side){
 const socket=group(head,915,113,side*79);
 // Align the cornea with the local tangent plane of the orbital region.
 let p=22,a=1.9;
 const pt=(p,a)=>{const [x,y,z]=bodyAt(p,a);return vec(x,y,z*side)};
 const corner=vec(915,113,0);
 for(let i=0;i<8;i++){
  const r=pt(p,a),u=pt(p+.001,a).sub(r).multiplyScalar(1000),v=pt(p,a+.001).sub(r).multiplyScalar(1000),d=corner.clone().sub(r);
  const det=u.x*v.y-u.y*v.x;
  p+=(d.x*v.y-d.y*v.x)/det;a+=(d.y*u.x-d.x*u.y)/det;
 }
 const o=pt(p,a),dx=pt(p+.01,a).sub(o),dy=pt(p,a+.01).sub(o);
 const normal=dy.cross(dx).normalize().multiplyScalar(side);
 socket.position.copy(o).addScaledVector(normal,-2.6);
 socket.quaternion.setFromUnitVectors(new T.Vector3(0,0,side),normal);
 const dark=new T.MeshStandardMaterial({color:0x49291b,roughness:.67});
 ball(socket,0,0,0,12.7,11.9,5.7,dark);
 const c=document.createElement('canvas');c.width=c.height=256;
 const x=c.getContext('2d'),gr=x.createRadialGradient(128,128,0,128,128,128);
 for(let [f,v] of [[0,'#080804'],[.55,'#020405'],[.565,'#444334'],[.60,'#99854e'],[.76,'#b8cbba'],[.87,'#93aeb2'],[.945,'#435359'],[1,'#171714']])gr.addColorStop(f,v);
 x.fillStyle=gr;x.fillRect(0,0,256,256);
 for(let i=0;i<410;i++){
  const a=rnd()*TAU,r=70+43*rnd();x.beginPath();x.moveTo(128+cos(a)*r,128+sin(a)*r);x.lineTo(128+cos(a)*(r+9),128+sin(a)*(r+9));
  x.strokeStyle=rnd()>.45?'#ffffff36':'#1b342632';x.lineWidth=1.3;x.stroke();
 }
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
 const iris=new T.MeshPhysicalMaterial({map:tex,roughness:.26,clearcoat:1,clearcoatRoughness:.11,side:T.DoubleSide});
 const globe=group(socket,0,0,side*4);
 const im=surface(globe,iris,14,48,(t,q)=>{
  const a=TAU*q,r=t*11.7;return [r*cos(a),r*sin(a),side*4.7*(1-t*t),1419*(.5+.5*t*cos(a)),1108*(.5+.5*t*sin(a))];
 },side<0);
 im.castShadow=false;
 const gleam=new T.MeshBasicMaterial({color:new T.Color(2,2,1.8)});
 ball(globe,-3.7,-4.9,side*4.1,1.53,1.28,1.26,gleam);
 const lidMat=new T.MeshStandardMaterial({color:0xc4722f,roughness:.76});
 const lid=ball(socket,0,0,side*2,12.2,11.8,8.9,lidMat);
 return (blink)=>{globe.scale.y=Math.max(.02,1-blink);lid.scale.z=.28+.8*blink;lid.position.z=side*(2+blink*1.25);};
}
function headShape(head,plume,keratin){
 const upper=[
  [931,133,152,47],[960,129,156,55],[983,142,169,54],[1037,178,195,48],
  [1153,253,266,38],[1230,304,316,27],[1291,347,359,20],[1338,387,399,14],
  [1353,392,409,12],[1361,405,423,7],[1356,430,434,1.1]
 ];
 const pouch=[
  [827,170,196,19],[838,168,218,41],[868,175,235,66],[908,181,253,74],
  [960,190,287,75],[1035,216,313,70],[1154,280,353,51],[1252,345,385,33],
  [1329,395,407,15],[1347,405,415,8],[1354,411,416,1]
 ];
 const jaw=[
  [913,148,181,53],[947,155,184,58],[979,167,195,59],[1043,200,225,54],
  [1143,258,284,43],[1241,321,344,32],[1329,390,408,18],[1349,403,419,9],[1354,413,417,1]
 ];
 // Corrugation of the elastic gular pouch radiates out of the throat.
 surface(head,keratin,94,62,(p,q)=>{
  const [x,y1,y2,w]=spline(pouch,p*(pouch.length-1)),a=TAU*q,t=.5-.5*cos(a);
  const grooves=(sin(a*27+p*11)+.6*sin(a*49+6*sin(p*2.5)+4*a))*1.25*sin(p*PI);
  const y=mix(y1,y2,t);
  return [x,y,sin(a)*(w+grooves),x,mix(y1,y2,.048+.9*t),.97+.023*grooves];
 },false,true);
 loft(head,keratin,upper,{exponent:.76,vInset:.18,lift:5.6});
 loft(head,keratin,jaw,{exponent:.76,vInset:.04});
 const crease=new T.MeshStandardMaterial({color:0x74240b,roughness:.6});
 for(let side of [-1,1]){
  const rim=[[950,155,56],[987,170,54],[1050,201,50],[1145,256,40],[1246,322,28],[1326,384,16],[1348,403,11]];
  const curve=new T.CatmullRomCurve3(rim.map(([x,y,z])=>vec(x,y,z*side)));
  let m=new T.Mesh(new T.TubeGeometry(curve,52,1.42,7),crease);head.add(m);
 }
}
// Each stroke is an actual tapered ribbon in space; the paired vanes catch low grazing light.
function filaments(parent,strands,crest=false){
 const g=new T.BufferGeometry(),p=[],colors=[],indices=[],n=[];
 for(let [A,B,C,width,shade] of strands){
  const o=p.length/3,normal=new T.Vector3((rnd()-.5)*.6,rnd()*.7+.2,Math.sign(A[2]||1)*(.42+rnd()*.55)).normalize();
  for(let i=0;i<=5;i++){
   const t=i/5,s=1-t;
   const [x,y,z]=A.map((u,j)=>s*s*u+2*s*t*B[j]+C[j]*t*t);
   const dx=(B[0]-A[0])*s+(C[0]-B[0])*t,dy=(B[1]-A[1])*s+(C[1]-B[1])*t;
   const w=width*(1-t*t)*(crest?.39+.61*Math.sin(PI*t):.8)/Math.hypot(dx,dy);
   for(let side of [-1,1]){
    p.push(x+side*dy*w,-y+side*dx*w,z+side*w*dx*.55);n.push(normal.x,normal.y,normal.z);
    const l=shade*(crest?.55+.63*t:.6+.45*t);
    colors.push(l*1.13,l*.98,l*.85,crest?smooth(.06,.58,t)*.91:.34);
   }
   const k=o+i*2;if(i<5)indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
 }
 g.setIndex(indices);
 for(let [k,ar] of [['position',p],['normal',n],['color',colors]])g.setAttribute(k,new T.Float32BufferAttribute(ar,k==="color"?4:3));
 const m=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,transparent:true,depthWrite:true,forceSinglePass:true});
 const mesh=new T.Mesh(g,m);mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function groom(head,root){
 let white=[],neck=[];
 for(let i=0;i<731;i++){
  const t=rnd(),a=t*1.84+.12,side=rnd()<.5?-1:1,angle=rnd(),spread=sin(angle*1.57);
  let x=851-87*sin(a)+13*rnd(),y=112-71*cos(a)+30*spread*spread,z=side*spread*(61+11*rnd());
  const len=(.41+.68*rnd())*(1-.315*spread),dx=-len*(78+41*sin(a)),dy=len*(-36+174*t*t);
  white.push([[x,y,z],[x+dx*(.48+.24*rnd()),y+dy*.19-25*rnd(),z*1.04],[x+dx,y+dy-17*rnd(),z*1.16+17*rnd()-9],.28+2.6*rnd(),.50+.42*rnd()]);
 }
 for(let i=0;i<1200;i++){
  let p=2+rnd()*13.6,a=PI*(rnd()>.5?1:0)+(rnd()-.5)*.60,[x,y,z]=bodyAt(p,a);
  const l=(3+10*rnd())*(p<9?1.24:.7),sign=p>12?1:-1;
  let [xx,yy,zz]=bodyAt(p-l*.016,a);
  let dy=1+rnd()*3+sign*3*cos(a),dz=sin(a)*2;
  neck.push([[x,y,z],[mix(x,xx,.5),mix(y,yy,.5)+dy*.68,(z+zz)*.5+dz],[xx-l*.45,yy+dy,zz+dz],.26+rnd()*.69,(cos(a)<0?.19:.46)+.14*rnd()]);
 }
 const skin=filaments(root,neck);
 const pivot=group(head,807,93,0),un=group(pivot,-807,-93,0);filaments(un,white,true);return {pivot,skin};
}
export function createBird(renderer){
 const G=group(),rider=group(G),body=group(rider),scale=.00135;
 const tex=new T.TextureLoader().load(birdURL);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const white=material(tex),bill=material(tex,'bill');
 const legs=createLegs(tex);G.add(legs.group);
 body.scale.setScalar(scale);
 body.position.set(-.235-580*scale,.972+916*scale,0);
 const pvt=group(body,778,190,0),head=group(pvt,-778,-190,0);
 const torso=surface(body,white,202,72,(t,q)=>bodyAt(t*(spine.length-1),q*TAU),false,true);
 const bend=addNeckJoint(torso,pvt);headShape(head,white,bill);
 const lids=[eye(head,1),eye(head,-1)],wings=[wing(body,white,1),wing(body,white,-1)],{pivot:crest,skin}=groom(head,body),comb=addNeckJoint(skin,pvt);
 return {group:G,update(phase,t){
  const bump=sin(phase*2-.7),breath=sin(t*TAU*13/30),roll=cos(phase+.24);
  rider.position.set(.009*sin(phase*2),.0055*bump+.002*breath,.014*roll);
  const look=pow(.5+.5*cos(TAU*3*t/30+1.6),7),look2=pow(.5+.5*cos(TAU*4*t/30-2.3),12);
  rider.rotation.set(.012*roll,.016*sin(phase),.009*bump+.009*breath);
  pvt.rotation.order='YXZ';pvt.rotation.set(.026*sin(phase+.9),-.057-.145*look+.094*look2+.019*sin(TAU*4*t/30),.17+.026*sin(phase*2+.3)+.018*breath+.06*look-.085*look2);
  pvt.position.y=-190+5*breath-3*bump;
  pvt.position.x=778+6*sin(phase*2+.8)+6*look;
  bend();comb();
  const blink=Math.max(...[2.32,6.15,6.49,10.8,15.74,20.68,24.78,28.33].map(v=>Math.exp(-Math.pow((t%30-v)/.072,2))));
  for(let lid of lids)lid(blink);
  wings.forEach((w,i)=>{const sign=i?-1:1;w.rotation.y=sign*(.008+.013*sin(phase+sign)+.048*look2);w.rotation.z=.019*sin(phase+sign)+.014*breath;});
  crest.rotation.z=-.021*sin(TAU*76*t/30)-.025*sin(TAU*50*t/30)-.031*cos(phase);
  legs.update(phase,1.175+rider.position.y,-.235+rider.position.x);
 }};
}
