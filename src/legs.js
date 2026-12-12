// Lengths in metres. Feet and hocks use separate anchors so each foot stays
// horizontal while its ankle traces the orbit of the pedal.
import * as THREE from 'three';

const {sin,cos,sqrt,exp,PI,abs,pow,max,min,floor,hypot} = Math;
const TAU=PI*2, V=THREE.Vector3, C=s=>new THREE.Color(s);
const mix=(a,b,x)=>a+(b-a)*x, sat=x=>max(0,min(1,x));
const bell=x=>exp(-x*x);
const randomizer=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);

function loft() {
  const pos=[],idx=[],col=[],tex=[],seams=[];
  function patch(w,h,fn,flipped=false,wrapped=false) {
    for(let j=0;j<=h;j++) {
      if(wrapped) seams.push([pos.length/3,pos.length/3+w]);
      for(let i=0;i<=w;i++){
        const k=pos.length/3;
        const [x,y,z,c,s,u,v] = fn(i/w,j/h);
        pos.push(x,y,z);
        col.push(c.r*s,c.g*s,c.b*s);
        tex.push(u,v);
        if(j<h&&i<w){
          const l=k+w+1;
          if(flipped) idx.push(k,l,k+1,l,l+1,k+1);
          else idx.push(k,k+1,l,l,k+1,l+1);
        }
      }
    }
  }
  function finish(){
    const g=new THREE.BufferGeometry();
    for(const [key,arr,n] of [['position',pos,3],['color',col,3],['uv',tex,2]])g.setAttribute(key,new THREE.Float32BufferAttribute(arr,n));
    g.setIndex(idx);
    g.computeVertexNormals();
    const attr=g.getAttribute('normal');
    for(const [i,j] of seams) {
      let n=new V().fromBufferAttribute(attr,i).add(new V().fromBufferAttribute(attr,j)).normalize();
      attr.setXYZ(i,n.x,n.y,n.z);attr.setXYZ(j,n.x,n.y,n.z);
    }
    return g;
  }
  return {patch,finish};
}

// Slightly irregular tessellated scales with a tiny raised rim. The tile
// repeats along the leg and each toe independently, following their lengths.
function scales() {
  const n=192,data=new Uint8Array(n*n);
  const rnd=randomizer(291), nx=13, ny=16;
  let jitter=Array.from({length:nx*ny},()=>[rnd()*.48,rnd()*.47,rnd()*.12]);
  for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k++) {
    const u=x*nx/n,v=y*ny/n;
    let edge=10,p=10,shade=0;
    for(let j=floor(v)-1;j<=floor(v)+1;j++)for(let i=floor(u)-1;i<=floor(u)+1;i++){
      const [a,b,c]=jitter[((i+nx)%nx)+((j+ny)%ny)*nx];
      let dx=u-i-a-.48*(j&1),dy=v-j-b-.28;
      let d=dx*dx+dy*dy;
      if(d<p){edge=p;p=d;shade=c}else if(d<edge)edge=d;
    }
    const delta=sqrt(edge)-sqrt(p);
    data[k]=floor(255*(.18+.47*sat(delta*6)+.095*bell((delta-.17)*14)+shade+.08*rnd()-.13*p));
  }
  const t=new THREE.DataTexture(data,n,n,THREE.RedFormat);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}


const upperLength=.30, tibiaLength=.430, tarsusLength=.332;
const ankleX=-.094,ankleY=.049,ankleZ=.021;
const coral=C(0xb65331),apricot=C(0xdf8247);

// Sweep independent front/back contours through a series of smooth sections.
// Their orientations and widths follow the solved bones, so a folded knee
// keeps its plumage and the hock flows into the foot without a joint seam.
function sweep(out,around,steps) {
  const geometry=out.finish(),p=geometry.attributes.position;
  const raw=p.array.slice(), grid=new Float32Array(257*6);
  geometry.boundingSphere=new THREE.Sphere(new V(-.2,.75,.17),.95);
  p.setUsage(THREE.DynamicDrawUsage);
  const n=geometry.attributes.normal;
  n.setUsage(THREE.DynamicDrawUsage);
  function update(frames){
    const last=frames.length-1;
    for(let k=0,idx=0;k<=256;k++){
      const h=last*k/256,i=min(last-1,floor(h)),s=h-i;
      const a=frames[max(0,i-1)],b=frames[i],c=frames[i+1],d=frames[min(last,i+2)];
      for(let j=0;j<6;j++)grid[idx++]=b[j]+s*.5*(c[j]-a[j]+s*(2*a[j]-5*b[j]+4*c[j]-d[j]+s*(3*(b[j]-c[j])+d[j]-a[j])));
    }
    for(let k=0;k<raw.length;k+=3){
      const h=raw[k]*256,i=min(255,floor(h)),a=6*i,b=a+6,r=h-i,l=1-r,x=raw[k+1],z=raw[k+2];
      p.array[k]=l*(grid[a]+x*grid[a+3])+r*(grid[b]+x*grid[b+3]);
      p.array[k+1]=l*(grid[a+1]+x*grid[a+4])+r*(grid[b+1]+x*grid[b+4]);
      p.array[k+2]=l*(grid[a+2]+z*grid[a+5])+r*(grid[b+2]+z*grid[b+5]);
    }
    p.needsUpdate=true;
    geometry.computeVertexNormals();
    for(let j=0;j<=steps;j++){
      const a=j*(around+1),b=a+around;
      const x=(n.getX(a)+n.getX(b))*.5,y=(n.getY(a)+n.getY(b))*.5,z=(n.getZ(a)+n.getZ(b))*.5;
      n.setXYZ(a,x,y,z);n.setXYZ(b,x,y,z);
    }
  }
  return {geometry,update};
}
function section(a,b,t,r,w=r) {
  const dx=b.x-a.x,dy=b.y-a.y,l=r/hypot(dx,dy);
  return [a.x+t*dx,a.y+t*dy,mix(a.z,b.z,t),-dy*l,dx*l,w];
}
function plumage() {
  const out=loft(),rand=randomizer(178);
  const white=C(0xffffff),warm=C(0xe7d8c6);
  function point(u,t,lift,shade) {
    const a=u*TAU,c=cos(a),s=sin(a);
    const f=1+lift+.018*sin(a*6+t*4)+.009*sin(a*19-t*2);
    const occlusion=.234+.564*sat((t-.27)*4.6)-.09*bell((t-.78)*9);
    const x=940-61*t+70*c+7*sin(t*4+c*3),y=423+217*t-23*c;
    return [sat(t),f*c,f*s,white.clone().lerp(warm,.47*(1-t)),shade*occlusion,x/1419,1-y/1108];
  }
  out.patch(32,40,(u,t)=>point(u,t,0,.96),false,true);
  for(let row=0;row<5;row++){
    const count=row===4?54:36;
    for(let k=0;k<count;k++){
      const u=(k+rand()*.87)/count, width=(.34+rand()*.56)/count;
      const start=.14+row*.147+rand()*.075, len=.114+rand()*.093, tint=.89+.13*rand();
      const drift=(rand()-.58)*.033,raise=.031+.093*rand();
      out.patch(3,4,(s,v)=>{
        const q=s*2-1,t=start+len*v;
        const h=-.058*(1-v)+raise*v+.026*(1-q*q)*sin(PI*v);
        return point(u+drift*v+q*width*sqrt(1-.999*v*v),t,h,tint*(.93+.09*v-.048*abs(q)));
      });
    }
  }
  const part=sweep(out,32,40);
  return {geometry:part.geometry,update(p,k,h){
    // Let the outer feathers slide over the flexing knee, drawing a single
    // taper from the underside of the wing to the bare lower leg.
    const bend=(k.x-p.x)/upperLength;
    const f=(x0,y0,x1,y1,z,r)=>[(x1+x0)*.5,(y1+y0)*.5,z,(x1-x0)*.5,(y1-y0)*.5,r];
    part.update([
      [p.x,p.y+.10,.088,.02,0,.028],
      [p.x+.018,p.y+.035,.084,.102,0,.068],
      f(p.x-.066,mix(p.y,k.y,.30),mix(p.x,k.x,.51)+.085,mix(p.y,k.y,.22),.099,.081),
      f(p.x-.045,mix(p.y,k.y,.63),mix(p.x,k.x,.84)+.067,mix(p.y,k.y,.60),.118,.088),
      f(mix(p.x,k.x,.45)-.097*bend,k.y+.010,k.x+.054,k.y-.004,k.z-.028,.079),
      f(mix(k.x,h.x,.28)-.055,mix(k.y,h.y,.16),k.x+.024,k.y-.056,k.z-.013,.068),
      section(k,h,.295,.070,.056),
      section(k,h,.402,.052,.044),
      section(k,h,.498,.038,.034),
      section(k,h,.570,.026,.026),
      section(k,h,.636,.017,.018)
    ]);
  }};
}

function skinSweep(textured) {
  const out=loft();
  const scalesUV=[];
  const white=C(0xffffff),rose=C(0xe4ab94),orange=C(0xd46f38);
  out.patch(28,112,(u,t)=>{
    const a=u*TAU,ca=cos(a),sa=sin(a),q=t*21;
    const joint=bell((q-8)*.51)+bell((q-18)*.55);
    const crease=cos(TAU*(64*t+.055*sin(3*a+11*t)+.05*sin(7*a)));
    const f=1+.03*joint*crease+.027*sin(3*a+5*t)+.019*sin(5*a-t*6);
    const mask=sat((q-2.9)*.63);
    const shade=(.94+.085*joint*crease+.054*ca-.06*joint)*(.42+.58*mask);
    const color=textured?white.clone().lerp(rose,sat(.31*joint+.21*(1-mask))):orange;
    const v=q<8?1-q/8:sat((q-8)/11);
    scalesUV.push(2*u,10*t+.018*sin(a*4));
    return [t,ca*f,sa*f,color,shade,(553+11*v+12*ca)/1419,1-(938+94*v)/1108];
  },false,true);
  const part=sweep(out,28,112);
  part.geometry.setAttribute('uv1',new THREE.Float32BufferAttribute(scalesUV,2));
  return {geometry:part.geometry,update(k,h,a){
    const hi=(t,r,w)=>section(k,h,t,r,w);
    const lo=(t,r,w)=>section(h,a,t,r,w);
    const x=a.x,y=a.y,z=a.z;
    part.update([
      hi(.31,.010),hi(.40,.026),hi(.51,.026),hi(.607,.024),
      hi(.70,.022),hi(.808,.021),hi(.91,.023),hi(.958,.026),
      [h.x+.0025,h.y,h.z,.032,-.004,.0285],
      lo(.053,.027,.028),lo(.117,.024),lo(.207,.022),
      lo(.39,.0205),lo(.58,.020),lo(.72,.0205),lo(.82,.021),
      lo(.91,.0225),lo(.96,.0245),
      [x,y,z,.025,.009,.026],
      [x+.006,y-.016,z,.018,.021,.029],
      [x+.023,y-.025,z,.005,.021,.032],
      [x+.048,y-.032,z,0,.011,.017]
    ]);
  }};
}

function footMesh(){
  const out=loft();
  // Every toe has its own centreline, segmented knuckles, and keratin tip.
  // The webs meet inside the toe bones and curl down between them.
  const toes=[
    [.033,-.037,.002,-.014,.010], [.148,-.033,-.016,-.009,.0105],
    [.180,.042,-.024,.002,.0118],[.139,.119,-.015,.015,.011]];
  const baseX=ankleX+.021;
  function toe(i,t){
    const [px,pz,py,bend,r]=toes[i];
    const s=sin(t*PI),z=mix(ankleZ,pz,t)+bend*s;
    const x=mix(baseX,px,t);
    let h=sat((x-.039)/(px-.039));
    if(i===0)h=0;
    const y=.0121+.018*pow(1-t,5)+(py-.0121)*h*h*(3-2*h)+.0016*pow(sin(t*PI*3),2)-.0036*bell(x/.059)-.0022*bell((x+.031)/.018);
    const radius=r*(1.13-.46*t+.115*cos(t*PI*6)+.14*bell((t-.935)*15)+.59*pow(1-t,4));
    return [x,y,z,radius];
  }
  const nail=C(0x7c462e),tip=C(0xd7a171);
  for(let i=0;i<toes.length;i++){
    const dir=Math.atan2(toes[i][1]-ankleZ,toes[i][0]-baseX),dx=cos(dir),dz=sin(dir);
    out.patch(14,41,(u,t)=>{
      const [x,y,z,rad]=toe(i,t),a=u*TAU,scute=cos(t*PI*36+.52*sin(a));
      const r=rad*(1+.046*scute)*(t>.96?sqrt(sat(1-((t-.96)*24.995)**2)):1);
      const px=x-dz*r*cos(a),py=max(-.56*max(0,px-.05),y+r*sin(a)*.94);
      return [px,py,z+dx*r*cos(a),apricot.clone().lerp(coral,.5+.29*cos(17*t)),.93+.085*scute+.07*sin(a),u,t*3.55];
    },true,true);
    const [x,y,z]=toe(i,.964);
    out.patch(12,10,(u,t)=>{
      const r=(.007+.001*sin(PI*t))*pow(1-t,.67),a=u*TAU;
      const run=.029*t;
      return [x+dx*run-dz*r*cos(a),y+.004+.003*sin(PI*t)-.011*t*t+r*sin(a)*.73,z+dz*run+dx*r*cos(a),nail.clone().lerp(tip,.48*sin(PI*t)+.24*sin(a)),.94,u,t];
    },true,true);
  }
  for(let i=0;i<3;i++){
    const web=(u,t,side)=>{
      const v=t*(.948-(i===0?.18:.12)*pow(max(0,sin(PI*u)),.74));
      const a=toe(i,v),b=toe(i+1,v);
      const x=mix(a[0],b[0],u),z=mix(a[2],b[2],u);
      const arch=sin(PI*u),ripple=sin(PI*t)*cos(PI*(u*7+.22*sin(5*v)));
      const membrane=mix(a[1],b[1],u)-arch*(.004+.009*t*t)+.00175*ripple*arch;
      const halfThickness=.0022+.001*(1-v);
      const y=max(membrane,halfThickness-.53*max(0,x-.049))+side*halfThickness;
      return [x,y,z,coral.clone().lerp(apricot,.42+.48*arch),.86+.11*ripple+.05*arch,x*9,z*9];
    };
    out.patch(13,22,(u,t)=>web(u,t,1));
    out.patch(13,22,(u,t)=>web(u,t,-1),true);
    out.patch(13,1,(u,s)=>web(u,1,1-2*s),true);
  }
  return out.finish();
}

export function createLegs(tex=null) {
  const group=new THREE.Group();group.name='Pelican • pedalling';
  const footMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.61,bumpMap:scales(),bumpScale:.00082,side:THREE.DoubleSide});
  const skin=footMat.clone();skin.bumpMap=scales();skin.bumpMap.channel=1;skin.map=tex;skin.bumpScale=.00085;
  if(tex)skin.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
      vec3 skinColor=texture2D(map, vMapUv).rgb;
      float scaleMask=texture2D(bumpMap, vBumpMapUv).r;
      diffuseColor.rgb*=mix(skinColor,vec3(.605,.142,.044),.49)*(.76+.4*scaleMask);
    `);
  };
  const downMat=new THREE.MeshStandardMaterial({map:tex,bumpMap:tex,bumpScale:.11,vertexColors:true,roughness:.84,side:THREE.DoubleSide});
  const feet=footMesh();
  function attach(geometry,mat,parent,name){
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.name=name;
    mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);
    return mesh;
  }
  const sides=[-1,1].map(side=>{
    const g=new THREE.Group();g.scale.z=side;group.add(g);
    const plume=plumage(),leg=skinSweep(tex);
    attach(plume.geometry,downMat,g,'Leg plumage');
    attach(leg.geometry,skin,g,'Tibiotarsus and tarsometatarsus');
    const foot=attach(feet,footMat,g,'Webbed foot');
    const hip=new V(),knee=new V(),hock=new V(),ankle=new V();
    return (phase,hipY,hipX)=>{
      const c=side*cos(phase),s=side*sin(phase);
      foot.position.set(-.155+.169*c,.357-.169*s,.145);
      ankle.set(ankleX,ankleY,ankleZ).add(foot.position);
      hip.set(hipX,hipY,.167);
      const angle=(45.5-19.5*s+12*c)*PI/180;
      const kz=.179+.008*c;
      const len=sqrt(upperLength**2-(kz-hip.z)**2);
      knee.set(hipX+len*sin(angle),hipY-len*cos(angle),kz);
      // Solve the two distal segments in the sagittal plane at a lateral
      // offset that clears the chain, crank and seat. Pick the rearward hock.
      const hz=.189+.007*c;
      const a2=tibiaLength**2-(kz-hz)**2,b2=tarsusLength**2-(ankle.z-hz)**2;
      const dx=ankle.x-knee.x,dy=ankle.y-knee.y;
      const d=max(.00001,hypot(dx,dy)),mid=(a2-b2+d*d)/(2*d),bow=sqrt(max(0,a2-mid*mid));
      hock.set(knee.x+(mid*dx+bow*dy)/d,knee.y+(mid*dy-bow*dx)/d,hz);
      plume.update(hip,knee,hock);leg.update(knee,hock,ankle);
    };
  });
  function update(phase,hipY=1.19,hipX=-.235){ for(const pose of sides)pose(phase,hipY,hipX); }
  update(0);
  return {group,update};
}
