// All bicycle dimensions are in metres. Geometry is batched in each moving
// part's local space so the wheels, pedals and crank can move independently.
import * as THREE from 'three';

const V = THREE.Vector3, PI = Math.PI, tau = 2 * PI, sin = Math.sin, cos = Math.cos;
const vec = a => a.isVector3 ? a : new V(...a);
const lerp = (a,b,t) => vec(a).clone().lerp(vec(b),t);
const polar = (c,r,a,z=0) => [c[0]+r*cos(a),c[1]+r*sin(a),(c[2]||0)+z];
const enamel=0x08656a, dark=0x063f46, deep=0x0c3337, brass=0xe8b96e, gold=0xf3cf87,
      steel=0xbcc4c5, chrome=0xe8e7df, iron=0x636966, smoke=0x393c3d, rubber=0x1e2020,
      hide=0x86442b, cordovan=0x522a1d, copper=0xe1a474;

function finishes(){
  const mat = (metalness, roughness,extra={}) => new THREE.MeshStandardMaterial({
    vertexColors:true,metalness,roughness,...extra
  });
  return {
    paint:new THREE.MeshPhysicalMaterial({vertexColors:true,metalness:.45,roughness:.25,clearcoat:.75,
       clearcoatRoughness:.19,side:THREE.DoubleSide}),
    steel:mat(.83,.245), aged:mat(.71,.36), rubber:mat(.045,.71), leather:mat(.07,.46),
    glass:mat(.18,.14,{emissive:0xffbd71,emissiveIntensity:.5}),
    red:mat(.2,.13,{emissive:0xc81302,emissiveIntensity:.17})
  };
}

class Batch {
  constructor(materials){ this.mats=materials; this.parts={}; }
  set(key,hex){
    this.dst = this.parts[key] ||= {v:[],i:[],c:[]};
    this.tint=new THREE.Color(hex);
    return this.dst.v.length/3;
  }
  point(p,k=1){
    const {r,g,b}=this.tint;
    this.dst.v.push(p.x,p.y,p.z); this.dst.c.push(k*r,k*g,k*b);
  }
  // j is the cyclic angular coordinate, i runs the length of each loft.
  strip(start,m,n,closed=true){
    const I=this.dst.i;
    for(let i=0; i<m-1;i++) for(let j=0;j<(closed?n:n-1);j++){
      const a=start+i*n+j,b=start+i*n+(j+1)%n;
      I.push(a,b,a+n,b,b+n,a+n);
    }
  }
  tube(key,color,points,radius,n=10,steps=0,ends=true,aspect=1){
    let pp=points.map(vec);
    if(steps) pp=new THREE.CatmullRomCurve3(pp).getPoints(steps);
    const start=this.set(key,color),last=pp.length-1;
    let u, first,lastRing;
    for(let i=0;i<=last;i++){
      const t=pp[Math.min(i+1,last)].clone().sub(pp[Math.max(i-1,0)]).normalize();
      u ||= Math.abs(t.z)>.9 ? new V(0,1,0):new V(0,0,1);
      u.addScaledVector(t,-u.dot(t)).normalize();
      const w=t.clone().cross(u);
      const r=typeof radius==='function' ? radius(i/last):Array.isArray(radius)?
        radius[0]+(radius[1]-radius[0])*i/last:radius;
      const ring=[];
      for(let j=0;j<n;j++){
        const a=tau*j/n,p=pp[i].clone().addScaledVector(u,r*cos(a)).addScaledVector(w,aspect*r*sin(a));
        this.point(p); ring.push(p);
      }
      if(i===0) first=ring;
      if(i===last) lastRing=ring;
    }
    this.strip(start,last+1,n);
    if(ends){
      for(const [ring,rev] of [[first,true],[lastRing,false]]){
        const q=this.dst.v.length/3;
        for(const p of ring)this.point(p);
        for(let j=1;j<n-1;j++)this.dst.i.push(q,q+j+(rev?1:0),q+j+(rev?0:1));
      }
    }
  }
  bar(key,c,p,q,r,n=12,aspect=1){this.tube(key,c,[p,q],r,n,0,true,aspect)}
  arc(key,c,center,profile,n=96,a=0,b=tau){
    const start=this.set(key,c),closed=b-a>=tau-.00001,N=closed?n:n+1;
    for(const [r,z,l=1] of profile) for(let j=0;j<N;j++){
      this.point(vec(polar(center,r,a+j*(b-a)/n,z)),l);
    }
    this.strip(start,profile.length,N,closed);
  }
  torus(key,c,o,R,r,n=64,m=8,a=0,b=tau){
    const profile=[];
    for(let k=0;k<=m;k++)profile.push([R+r*cos(tau*k/m-PI),r*sin(tau*k/m-PI)]);
    this.arc(key,c,o,profile,n,a,b);
  }
  ball(key,color,p,x,y=x,z=x,n=12,m=8){
    const start=this.set(key,color),o=vec(p);
    for(let i=0;i<=m;i++){
      const a=PI*(i/m-.5);
      for(let j=0;j<n;j++){
        const t=tau*j/n;
        this.point(o.clone().add(new V(x*cos(a)*cos(t),y*cos(a)*sin(t),z*sin(a))));
      }
    }
    this.strip(start,m+1,n);
  }
  block(key,color,p,w,h,d,angle=0){
    const o=vec(p),a=cos(angle),b=sin(angle);
    const corner=i=>{
      const x=(i&1 ? .5 : -.5)*w,y=(i&2 ? .5 : -.5)*h,z=(i&4 ? .5 : -.5)*d;
      return o.clone().add(new V(x*a-y*b,x*b+y*a,z));
    };
    for(const f of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]){
      const q=this.set(key,color);
      for(const i of f)this.point(corner(i));
      this.dst.i.push(q,q+1,q+2,q,q+2,q+3);
    }
  }
  finish(name,parent){
    const g=new THREE.Group(); g.name=name;
    for(const [key,p] of Object.entries(this.parts)){
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(p.v,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(p.c,3));
      geo.setIndex(p.i);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new THREE.Mesh(geo,this.mats[key]);
      mesh.name=name+' / '+key;
      mesh.castShadow=true;mesh.receiveShadow=true;
      g.add(mesh);
    }
    if(parent)parent.add(g);
    return g;
  }
}

const crank=[-.155,.345,0], rear=[-.625,.365,0], front=[.625,.365,0];
const cogR = .0127 / (2*sin(PI/18)),ringR=.0127 / (2*sin(PI/44));
const chainZ=.068;

function cog(b,R,n,z){
  const key='aged',start=b.set(key,iron);
  // Outer teeth with a rounded root and a narrow flat crown.
  const tooth=[-.0031,-.0027,.0026,.0026,-.0027];
  for(const [r,offset] of [[-.009,-.00185],[0,-.00185],[0,.00185],[-.009,.00185],[-.009,-.00185]]){
    for(let j=0;j<5*n;j++){
      const a=tau*(j-2.5)/(5*n);
      b.point(vec(polar([0,0,z],R+(r||tooth[j%5]),a,offset)));
    }
  }
  b.strip(start,5,5*n);
  b.arc('steel',steel,[0,0,z],[[R-.015,.0021],[R-.015,-.0021],[R-.008,-.0021],[R-.008,.0021],[R-.015,.0021]],n*2);
}

function wheel(m,back,parent){
  const b=new Batch(m),o=[0,0,0];
  // The tire is swept from an asymmetric radial section, with separate
  // caramel cotton casing, black bead, tread and a fine reflective line.
  b.arc('rubber',rubber,o,[[.318,-.014],[.324,-.018],[.336,-.0216],[.345,-.0208],
    [.351,-.0187],[.356,-.0165],[.361,-.012],[.364,-.006],[.365,0],
    [.364,.006],[.361,.012],[.356,.0165],[.351,.0187],[.345,.0208],[.336,.0216],[.324,.018],[.318,.014]],128);
  for(const s of [-1,1]){
    const profile=[[.325,.0191*s,.65],[.329,.0207*s,.93],[.337,.02194*s,1],
      [.344,.0214*s,1],[.349,.0202*s,.9],[.351,.0192*s,.72]];
    b.arc('rubber',0xcd9a62,o,s<0?profile:profile.reverse(),128);
    b.torus('rubber',0x7d5739,[0,0,.02165*s],.332,.00063,128,5);
    b.torus('rubber',0x343634,[0,0,.0129*s],.360,.0010,128,5);
    b.torus('rubber',0x2d302f,[0,0,.0054*s],.364,.00083,128,5);
    for(let j=0;j<76;j++){
      const a=tau*(j+.37*s)/76;
      b.bar('rubber',0x2b2d2b,polar(o,.363,a,.009*s),polar(o,.3565,a+.016,.0168*s),.00095,4);
    }
  }
  b.arc('steel',steel,o,[[.307,0,.74],[.309,-.008],[.313,-.013],[.321,-.014],[.324,-.013],
    [.324,.013],[.321,.014],[.313,.013],[.309,.008],[.307,0,.74]],112);
  for(const s of [-1,1]){
    b.torus('aged',smoke,[0,0,s*.01375],.3205,.00085,112,6);
    b.torus('steel',chrome,[0,0,s*.0129],.314,.00072,112,6);
    // Double butted spokes, laced two-cross on the hub flanges.
    const z=back?(s>0 ? .025 : -.038):s*.034;
    for(let j=0;j<18;j++){
      const a=tau*(2*j+(s>0?0:1)+.5)/36,k=j%2?1:-1;
      const p=polar(o,.021,a+k*(tau/9),z+k*.0015),q=polar(o,.3105,a,s*.003);
      b.bar('aged',j%3?0xa4a9a7:0x858986,p,q,.00093,5);
      b.bar('steel',chrome,lerp(p,q,.965),q,.00165,6);
      b.ball('steel',steel,p,.0019,.0019,.0023,6,4);
    }
    b.bar('steel',steel,[0,0,z-.002],[0,0,z+.002],.024,28);
    b.bar('aged',iron,[0,0,z],[0,0,z+s*.008],[.017,.012],20);
  }
  b.bar('steel',chrome,[0,0,-.043],[0,0,.042],.0115,20);
  b.bar('steel',brass,[0,.282,0],[0,.31,0],.0026,8);
  b.bar('rubber',rubber,[0,.278,0],[0,.289,0],.00335,8);
  if(back){
    b.bar('aged',smoke,[0,0,.027],[0,0,.068],.0235,28);
    b.bar('steel',steel,[0,0,.059],[0,0,.069],.026,32);
    cog(b,cogR,18,chainZ);
  }
  const g=b.finish(back?'Rear wheel':'Front wheel',parent);
  g.position.set(...(back?rear:front));
  return g;
}

function mudguard(b,back){
  const o=back?rear:front, a=back ? .098 : .615, d=back?PI+.07:PI+.085;
  b.arc('paint',enamel,o,[[.373,-.031],[.378,-.030],[.383,-.026],[.387,-.019],
    [.389,-.011],[.390,0],[.389,.011],[.387,.019],[.383,.026],[.378,.030],[.373,.031]],70,a,d);
  b.arc('paint',dark,o,[[.371,.0305],[.379,.022],[.385,0],[.379,-.022],[.371,-.0305]],70,a,d);
  const ends=[back?PI-.115:PI-.075,back?PI-.84:PI-.60];
  for(const s of [-1,1]){
    b.torus('steel',chrome,[o[0],o[1],.0308*s],.374,.00185,70,6,a,d);
    b.torus('paint',gold,[o[0],o[1],.022*s],.3858,.00125,70,5,a,d);
    for(const t of ends){
      const A=[o[0],o[1],s*(back ? .089 : .057)],B=polar(o,.377,t,s*.031);
      b.bar('steel',steel,A,B,.0024,7);
      b.ball('steel',chrome,B,.005,.005,.003,8,5);
    }
  }
  for(const t of [a,d]){
    const e=[[-.031,.374],[-.025,.383],[0,.39],[.025,.383],[.031,.374]];
    b.tube('steel',steel,e.map(([z,r])=>polar(o,r,t,z)),.0019,7,12);
  }
  if(back){
    const t=PI-.47,start=polar(o,.39,t),mid=polar(o,.405,t),end=polar(o,.415,t);
    b.bar('aged',smoke,start,mid,.022,22);
    b.bar('steel',chrome,mid,end,.020,22);
    b.ball('red',0xae130d,end,.012,.018,.018,16,10);
  }
}

function frame(b){
  const seat=[-.309,.871,0],head=[.403,.888,0],lower=[.455,.752,0];
  function collar(a,z,t,u,r,c=brass,key='steel'){
    b.bar(key,c,lerp(a,z,t),lerp(a,z,u),r,20);
  }
  function tube(a,z,r){
    b.bar('paint',enamel,a,z,r,22);
    const length=vec(a).distanceTo(vec(z));
    for(const [p,q] of [[a,z],[z,a]]){
      collar(p,q,0,.038/length,r+.0021,dark,'paint');
      collar(p,q,.034/length,.038/length,r+.0024);
      collar(p,q,.043/length,.045/length,r+.00055,gold,'paint');
    }
  }
  const top=lerp(lower,head,.84),seatTop=lerp(crank,seat,.98);
  tube(seatTop,top,.0148);
  tube(crank,lerp(lower,head,.11),.0180);
  tube(crank,seat,.0168);
  b.bar('paint',dark,lower,head,.0223,22);
  collar(lower,head,.17,.825,.0226,enamel,'paint');
  for(const t of [.16,.20,.81,.85])collar(lower,head,t,t+.012,.02295);
  for(const t of [-.075,1]){
    collar(lower,head,t,t+.07,.0255,chrome);
    collar(lower,head,t+.027,t+.05,.0263,steel);
  }
  b.bar('paint',dark,[-.155,.345,-.046],[-.155,.345,.046],.028,24);
  b.bar('steel',steel,[-.155,.345,-.053],[-.155,.345,.053],.0218,20);
  for(const s of [-1,1]){
    const dropout=[-.625,.365,s*.085],end=[-.155,.345,s*.032];
    b.tube('paint',enamel,[dropout,[-.46,.358,s*.068],[-.255,.347,s*.053],end],t=>.0088+.002*t,12,8);
    const join=[-.310,.868,s*.014];
    b.tube('paint',enamel,[dropout,[-.48,.595,s*.064],[-.377,.76,s*.040],join],t=>.0069+.0017*t,12,10);
    collar(dropout,join,.85,.865,.0093);
    b.ball('paint',dark,dropout,.022,.018,.005,14,8);
    b.bar('steel',steel,dropout,[-.600,.379,s*.085],.011,8,.8);
    b.bar('steel',steel,[.455,.744,.021*s],[.46,.734,.045*s],.019,16);
    const ar=[.625,.365,s*.049];
    b.tube('paint',enamel,[[.460,.738,s*.045],[.514,.588,s*.050],[.566,.445,s*.05],
       [.590,.395,s*.05],ar],t=>.0148-.0074*t,14,17,true,1.13);
    for(const y of [.701,.694]) b.bar('steel',brass,[.460+(.738-y)*.363,y,s*.0465],
      [.460+(.738-y+.003)*.363,y-.003,s*.0465],.0146,14,1.12);
    b.ball('steel',steel,ar,.015,.014,.005);
    // Fine painted double stripe on the top tube, and a down-tube spear.
    for(const off of [-.0032,.0032]){
      const ends=[.08,.92].map(t=>lerp(seatTop,top,t).add(new V(0,off,s*.01445)));
      b.bar('paint',gold,ends[0],ends[1],.00085,6);
    }
    const d=lerp(lower,head,.11);
    for(const zz of [0,.005]){
      const p=lerp(crank,d,.10).add(new V(-zz*.57,zz*.82,s*(.018-zz*.13)));
      const q=lerp(crank,d,.90).add(new V(-zz*.57,zz*.82,s*(.018-zz*.13)));
      b.bar('paint',brass,p,q,.0009,6);
    }
    for(const [o,z] of [[rear,.092],[front,.057]]){
      b.bar('steel',steel,[o[0],o[1],0],[o[0],o[1],s*z],.0078,12);
      b.bar('aged',iron,[o[0],o[1],s*(z-.003)],[o[0],o[1],s*z],.014,20);
      b.bar('steel',chrome,[o[0],o[1],s*z],[o[0],o[1],s*(z+.009)],.011,6);
      b.ball('steel',chrome,[o[0],o[1],s*(z+.009)],.008,.008,.005);
    }
  }
  // Bottom of the fork crown, brass bicycle badge, front and rear calipers.
  b.bar('steel',steel,[.454,.749,-.049],[.454,.749,.049],.015,16);
  b.ball('steel',brass,[.452,.823,0],.013,.031,.013);
  b.ball('paint',deep,[.46,.823,0],.008,.021,.010);
  for(const s of [-1,1]){
    b.tube('steel',steel,[[.485,.747,0],[.492,.735,s*.039],[.505,.703,s*.055],[.511,.658,s*.025]],
      .005,9,12,true,1.6);
    b.block('rubber',rubber,[.51,.658,s*.019],.041,.008,.008,.37);
    b.tube('steel',steel,[[-.415,.708,0],[-.421,.690,s*.047],[-.434,.648,s*.045],[-.446,.623,s*.022]],
      .0046,8,9,true,1.5);
    b.block('rubber',rubber,[-.446,.622,s*.019],.041,.008,.008,-.60);
  }
  // Seat post and clamp.
  b.bar('steel',steel,seat,[-.331,.949,0],.0132,20);
  b.bar('steel',steel,[-.306,.862,0],[-.311,.882,0],.0207,18);
  b.bar('steel',brass,[-.305,.859,0],[-.306,.863,0],.020,18);
  b.bar('aged',iron,[-.326,.87,-.026],[-.326,.87,.026],.0063,8);
}

function saddle(b){
  // A bicycle saddle is broad under the rider and tapers to a narrow nose.
  const sections=[
    [-.493,.989,.012,.009],[-.485,.993,.057,.016],[-.463,.996,.081,.023],
    [-.427,.996,.09,.023],[-.388,.995,.088,.022],[-.350,.995,.069,.021],
    [-.318,.993,.049,.021],[-.283,.991,.034,.019],[-.254,.992,.026,.017],
    [-.219,.992,.023,.017],[-.205,.989,.018,.015],[-.199,.983,.008,.009],
    [-.197,.978,.002,.002]];
  const start=b.set('leather',hide),n=20;
  for(const [x,y,w,h] of sections){
    for(let j=0;j<n;j++){
      const a=j*tau/n;
      b.point(new V(x,y-h*(1+sin(a)),w*cos(a)),.75-.28*sin(a));
    }
  }
  b.strip(start,sections.length,n);
  b.ball('leather',cordovan,[-.491,.980,0],.004,.011,.013);
  b.bar('aged',iron,[-.338,.936,-.038],[-.338,.936,.038],.012,12);
  for(const s of [-1,1]){
    const welt=sections.map(([x,y,w,h])=>[x,y-h,s*w]);
    b.tube('leather',cordovan,welt,.002,7,22);
    b.tube('steel',steel,[[-.468,.951,.054*s],[-.414,.930,.056*s],[-.360,.936,.031*s],
          [-.29,.939,.026*s],[-.247,.952,.016*s],[-.224,.963,.010*s]],.0043,8,15);
    b.bar('steel',steel,[-.338,.936,s*.034],[-.338,.936,s*.042],.008,6);
    for(const i of [1,2,3,4,8,10]){
      const [x,y,w,h]=sections[i];
      b.ball('steel',copper,[x,y-.65*h,s*w*.94],.0038,.0038,.0022,10,5);
    }
    const spring=[];
    for(let i=0;i<=42;i++){
      const a=i*tau/10.5;
      spring.push([-.428+.015*cos(a),.929+.028*i/42,.052*s+.015*sin(a)]);
    }
    b.tube('aged',iron,spring,.0021,6);
  }
}

function bars(b){
  const stem=[.368,.994,0],bar=[.415,1.056,0];
  b.bar('steel',chrome,[.399,.894,0],stem,.0128,18);
  b.tube('steel',steel,[[.376,.972,0],stem,[.387,1.028,0],bar],.014,16,10);
  b.bar('steel',chrome,[.415,1.056,-.025],[.415,1.056,.025],.0194,20);
  b.bar('aged',iron,[.363,.994,0],[.358,1.006,0],.0074,6);
  for(const s of [-1,1]){
    const a=[.331,1.078,.236*s],z=[.214,1.076,.283*s];
    b.tube('steel',chrome,[[.415,1.056,0],[.415,1.056,.107*s],[.407,1.062,.164*s],
      [.384,1.075,.205*s],a,z],.0112,14,22);
    b.bar('steel',brass,[.415,1.056,.022*s],[.415,1.056,.026*s],.017,18);
    b.bar('leather',hide,a,z,.0178,20);
    for(const t of [0,.95]){
      b.bar('steel',chrome,lerp(a,z,t),lerp(a,z,t+.055),.0188,20);
    }
    for(let i=1;i<13;i++){
      const t=i/13;
      b.bar('leather',cordovan,lerp(a,z,t),lerp(a,z,t+.009),.018,16);
    }
    b.ball('steel',steel,z,.008,.016,.016);
    const lever=[.35,1.061,.232*s];
    b.bar('aged',iron,[.358,1.076,.220*s],lever,.014,12);
    b.tube('steel',chrome,[lever,[.358,1.040,.245*s],[.307,1.018,.268*s],[.259,1.022,.288*s]],t=>.006-.0023*t,9,9,true,1.34);
    b.ball('steel',chrome,[.259,1.022,.288*s],.006,.006,.006,9,5);
    b.bar('steel',steel,lever,[.377,1.054,s*.211],.006,8);
  }
  b.tube('rubber',rubber,[[.377,1.054,.211],[.455,1.028,.189],[.561,.954,.13],
    [.537,.864,.087],[.503,.79,.056],[.492,.732,.040]],.00265,8,28);
  b.tube('rubber',rubber,[[.377,1.054,-.211],[.495,1.007,-.150],[.524,.930,-.076],
    [.447,.88,-.034],[.33,.883,-.011],[-.226,.871,-.01],[-.365,.829,-.035],[-.421,.69,-.047]],.0026,8,40);
  for(const x of [-.189,.236]){
    const h=.861+.004*(x+.3);
    b.bar('steel',brass,[x-.003,h,0],[x+.003,h,0],.018,16);
  }
  // Bullet-shaped chrome headlamp, bezel, ribbed glass and support struts.
  const root=[.505,.825,0],tip=[.616,.818,0];
  b.tube('steel',chrome,[[.463,.739,.018],[.519,.751,.018],[.553,.78,.012]],.0054,8,8);
  b.ball('aged',iron,[.555,.776,0],.017,.008,.020);
  const pos=t=>lerp(root,tip,t);
  const rings=[[0,.006],[.04,.019],[.15,.031],[.33,.041],[.57,.048],[.82,.049],[.89,.048]];
  for(let i=1;i<rings.length;i++){
    const [a,r]=rings[i-1],[z,R]=rings[i];
    b.tube('steel',steel,[pos(a),pos(z)],[r,R],32,0,false);
  }
  b.bar('aged',iron,pos(.88),pos(.92),.048,32);
  b.bar('steel',chrome,pos(.91),pos(.991),.0498,32);
  b.bar('steel',brass,pos(.99),pos(1),.0476,32);
  b.ball('glass',0xffecbf,tip,.010,.0425,.0425,28,16);
  for(let j=-4;j<=4;j++){
    const z=.0087*j,h=Math.sqrt(.041**2-z*z);
    b.tube('glass',0xfff4da,[[.616,.818-h,z],[.616+.010*Math.sqrt(1-z*z/.041**2),.818,z],[.616,.818+h,z]],.00078,5,8);
  }
}

function drivetrain(m,parent){
  const b=new Batch(m);
  cog(b,ringR,44,chainZ);
  for(let j=0;j<5;j++){
    const angle=tau*j/5+PI/5;
    const o=[0,0,chainZ-.0016];
    b.bar('steel',steel,polar(o,.013,angle),polar(o,ringR-.010,angle),[.0049,.0034],10,2);
    b.bar('steel',chrome,polar(o,ringR-.016,angle),polar(o,ringR-.016,angle,.006),.0058,10);
    b.bar('aged',iron,polar(o,ringR-.016,angle,.006),polar(o,ringR-.016,angle,.007),.0024,6);
  }
  b.bar('steel',steel,[0,0,-.077],[0,0,.078],.014,20);
  b.bar('steel',steel,[0,0,.059],[0,0,.074],.022,26);
  b.torus('steel',chrome,[0,0,chainZ+.0031],ringR-.010,.0016,70,6);
  const pedals=[];
  for(const s of [1,-1]){
    const p=new Batch(m);
    b.tube('steel',chrome,[[0,0,.070*s],[.025*s,0,.078*s],[.093*s,0,.081*s],[.169*s,0,.081*s]],
      t=>.0088-.0025*t,12,10,true,1.5);
    b.bar('steel',steel,[0,0,.064*s],[0,0,.084*s],.017,20);
    b.bar('aged',iron,[0,0,.084*s],[0,0,.086*s],.010,16);
    b.bar('steel',chrome,[0,0,.086*s],[0,0,.088*s],.007,6);
    b.bar('steel',steel,[.169*s,0,.073*s],[.169*s,0,.089*s],.011,16);
    b.bar('steel',chrome,[.169*s,0,.089*s],[.169*s,0,.102*s],.007,8);
    p.bar('aged',iron,[0,0,-.049],[0,0,.049],.007,10);
    for(const k of [-1,1]){
      p.block('steel',steel,[0,0,k*.047],.082,.015,.004);
      p.block('rubber',rubber,[k*.031,0,0],.022,.021,.092);
      for(let j=-1;j<=1;j++)p.block('rubber',smoke,[k*.031+j*.006,.010,0],.003,.004,.091);
      p.block('paint',0xdc7715,[k*.042,0,0],.0018,.012,.064);
      p.ball('steel',chrome,[0,0,k*.05],.006,.006,.0024,8,5);
    }
    const pedal=p.finish(s>0?'Drive pedal':'Left pedal',parent);
    pedals.push({pedal,s});
  }
  const arm=b.finish('Chainring and cranks',parent);
  arm.position.set(...crank);

  // A closed chain belt with common external tangents to the two sprockets.
  // Each link is an instance on the moving belt. The upper run travels forward.
  const dx=crank[0]-rear[0],dy=crank[1]-rear[1],dist=Math.hypot(dx,dy);
  const tilt=Math.atan2(dy,dx),phi=Math.acos((cogR-ringR)/dist);
  const angleA=tilt+phi,angleB=tilt-phi;
  const a=vec(polar(rear,cogR,angleA,chainZ)),b1=vec(polar(crank,ringR,angleA,chainZ));
  const c=vec(polar(crank,ringR,angleB,chainZ)),d=vec(polar(rear,cogR,angleB,chainZ));
  const line=a.distanceTo(b1),arc=2*phi*ringR,loop=2*line+arc+(tau-2*phi)*cogR;
  const count=Math.round(loop/.0127),pitch=loop/count;
  function chainAt(t,point){
    if(t<line) return point.lerpVectors(a,b1,t/line);
    if(t<line+arc){
      const angle=angleA-(t-line)/ringR;
      return point.set(crank[0]+ringR*cos(angle),crank[1]+ringR*sin(angle),chainZ);
    }
    if(t<2*line+arc)return point.lerpVectors(c,d,(t-line-arc)/line);
    const angle=angleB-(t-2*line-arc)/cogR;
    return point.set(rear[0]+cogR*cos(angle),rear[1]+cogR*sin(angle),chainZ);
  }
  const link=new Batch(m);
  for(const s of [-1,1]){
    link.block('aged',smoke,[0,0,.0039*s],pitch,.006,.0017);
    link.ball('aged',steel,[-pitch/2,0,.0049*s],.0021,.0021,.0011,6,3);
  }
  link.bar('aged',iron,[-pitch/2,0,-.004],[-pitch/2,0,.004],.0036,7);
  const geo=link.finish('Link').children[0].geometry;
  const chain=new THREE.InstancedMesh(geo,m.aged,count);
  chain.name='Roller chain';chain.castShadow=true;chain.receiveShadow=true;
  chain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chain.boundingSphere=new THREE.Sphere(new V(-.39,.35,chainZ),.36);
  parent.add(chain);
  const dummy=new THREE.Object3D(),left=new V(),right=new V();
  return function(phase){
    arm.rotation.z=-phase;
    for(const {pedal,s} of pedals){
      pedal.position.set(crank[0]+s*.169*cos(phase),crank[1]-s*.169*sin(phase),s*.145);
    }
    const offset=((phase*44/tau)%1+1)%1*pitch;
    chainAt(offset,left);
    for(let k=0;k<count;k++){
      chainAt((offset+(k+1)*pitch)%loop,right);
      dummy.position.lerpVectors(left,right,.5);
      dummy.rotation.z=Math.atan2(right.y-left.y,right.x-left.x);
      dummy.updateMatrix();chain.setMatrixAt(k,dummy.matrix);
      left.copy(right);
    }
    chain.instanceMatrix.needsUpdate=true;
  };
}

export function createBike(){
  const group=new THREE.Group(),m=finishes(),fixed=new Batch(m);
  group.name='Seaside roadster';
  frame(fixed);saddle(fixed);bars(fixed);mudguard(fixed,true);mudguard(fixed,false);
  fixed.finish('Roadster frame',group);
  const frontWheel=wheel(m,false,group),rearWheel=wheel(m,true,group);
  const turn=drivetrain(m,group);
  function update(phase,distance){
    frontWheel.rotation.z=rearWheel.rotation.z=-distance/.365;
    turn(phase);
  }
  update(0,0);
  return {group,update};
}
