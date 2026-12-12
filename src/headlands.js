import * as THREE from 'three';

// Distances are metres. Land rises from the water below the coastal road.
// Each headland has its own radial cross section, with gullies cutting into
// the slope and eroded ribs reaching down to its tide line.
const tau=Math.PI*2, {sin,cos,abs,pow,max,min}=Math;
const lim=x=>max(0,min(1,x)), mix=(a,b,t)=>a+t*(b-a);
function fade(u){u=lim(u);return u*u*(3-2*u);}
function hash(x,z){
  let n=Math.imul(x,1732704811)^Math.imul(z,235887371);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/2147483648-1;
}
function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),a=fade(x-i),b=fade(z-j);
  return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);
}
function fbm(x,y){
  return noise(x,y)+.49*noise(2.12*x+.43*y,2.12*y-.43*x)
        +.245*noise(4.29*x-1.33*y,4.29*y+1.33*x)+.122*noise(9.6*x,9.6*y);
}
function profile(points,x){
  for(let i=2;i<points.length;i+=2){
    if(x>points[i]) continue;
    const t=lim((x-points[i-2])/(points[i]-points[i-2]));
    return mix(points[i-1],points[i+1],mix(t,fade(t),.39));
  }
  return points[points.length-1];
}
const coast=[
  [1320, [-.099,-.0111,-.076,-.006,-.052,.012,.026,.042,.124,.062,.214,.087,.3,.114,.39,.167,.48,.146,.66,.179,.87,.128,1.2,.185,1.6,.141,1.87,.16]],
  [900, [-.039,-.015,.028,.010,.096,.033,.188,.062,.284,.081,.38,.111,.50,.120,.597,.144,.735,.119,.96,.16,1.12,.105,1.34,.148,1.86,.11]],
  [574, [.058,-.023,.093,-.003,.147,.025,.21,.041,.26,.071,.39,.094,.475,.073,.55,.123,.65,.109,.76,.139,.86,.093,1.03,.108,1.34,.13,1.69,.117,1.86,.089]],
  [353, [.169,-.038,.204,-.018,.229,.005,.259,.018,.297,.011,.331,.044,.439,.078,.49,.063,.59,.086,.664,.112,.756,.067,.9,.052,1.05,.086,1.21,.058,1.41,.102,1.54,.061,1.84,.053]]
];
const vert=`
  varying vec3 P;
  varying vec3 N;
  varying vec2 strip;
  varying float distanceToEye;
  void main(){
    P=position; N=normal; strip=uv;
    vec4 world=modelMatrix*vec4(position,1.);
    distanceToEye=length(cameraPosition-world.xyz);
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;
const textureMath=`
  varying vec3 P;
  varying vec2 strip;
  varying float distanceToEye;
  uniform float phase;
  float random2(vec2 v){
    vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float n(vec2 v){
    vec2 q=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    return mix(mix(random2(q),random2(q+vec2(1.,0.)),f.x),
               mix(random2(q+vec2(0.,1.)),random2(q+1.),f.x),f.y);
  }
  float rock(vec2 v){
    mat2 m=mat2(1.71,1.31,-1.31,1.71);
    return n(v)*.52+n(m*v)*.27+n(m*m*v)*.14+n(m*m*m*v)*.07;
  }
`;
const terrain=textureMath+`
  varying vec3 N;
  void main(){
    vec3 normal=normalize(N);
    vec2 u=vec2(P.x-.44*P.z-.36*P.y,P.y+.025*P.x+.15*P.z);
    float pattern=rock(u*.478);
    float ledges=rock(vec2(u.x*.193+u.y*.03,u.y*.321+pattern*1.8));
    float gully=rock(vec2(u.x*.11+u.y*.085,u.y*.114-u.x*.073));
    vec3 light=normalize(vec3(-.43,.058,-1.));
    float beam=clamp((dot(normal,light)*.69+.205+(pattern-.5)*.77+(gully-.5)*.52)*1.58,0.,1.);
    float mottled=.59+.54*ledges+.46*pattern;
    float stone=.65+.35*smoothstep(-13.,-5.,P.y)+.30*(strip.y-.5);
    vec3 slate=vec3(.032,.037,.046)*mottled*stone;
    vec3 gold=vec3(.294,.127,.055)*(.18+gully)*mottled;
    vec3 stoneColor=mix(slate,gold,beam*beam*(.21+.69*strip.x)*(.42+.58*smoothstep(.24,.77,ledges)));
    float scrub=smoothstep(.54,.9,normal.y)*smoothstep(.33,.63,gully);
    stoneColor=mix(stoneColor,vec3(.059,.052,.028)*(.84+beam*1.6),scrub*.65);
    float mist=1.-smoothstep(-14.,.048*distanceToEye,P.y);
    float range=distanceToEye;
    float haze=clamp(.169+.65*smoothstep(195.,1380.,range)+.146*mist,.0,.96);
    vec3 horizon=mix(vec3(.12,.145,.21),vec3(.744,.374,.284),smoothstep(165.,1400.,range));
    horizon*=.75+.25*mist;
    horizon=mix(horizon,vec3(.18,.214,.274),.19*(1.-smoothstep(540.,1120.,range)));
    horizon=mix(horizon,vec3(.92,.436,.247),.17*(1.-smoothstep(-.06,.23,P.x/range)));
    vec3 c=mix(stoneColor,horizon,haze);
    float surf=1.-smoothstep(-13.7,-12.58-.23*sin(P.x*1.8+phase*17.),P.y);
    c=mix(c,vec3(.69,.57,.50),surf*pattern*.82);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`;
const breakers=textureMath+`
  void main(){
    float r=strip.y;
    vec2 p=P.xz;
    float grains=n(p*vec2(1.8,3.4)+vec2(sin(phase*11.),cos(phase*11.)));
    float swell=sin(phase*7.+p.y*.19+.88*sin(p.x*.18+phase*2.));
    float spread=(rock(p*.42+vec2(cos(phase*6.),sin(phase*6.)))*.92+.3*swell+.21*grains);
    float roll=abs(sin(r*10.+phase*8.+3.*spread));
    float line=1.-smoothstep(.14,.42,roll);
    float foam=smoothstep(.29,.79,spread+.32*line-.63*r);
    float a=(.70*foam+.34*(1.-smoothstep(.0,.16,r)))*(1.-smoothstep(.42,.95,r));
    a*=1.-.7*smoothstep(470.,980.,distanceToEye);
    gl_FragColor=vec4(vec3(.63,.55,.495)+.18*grains,a);
    #include <colorspace_fragment>
  }
`;
function buffer(){
  const positions=[],uv=[],indices=[];
  return {
    grid(nx,ny,f){
      const base=positions.length/3;
      for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
        const [x,y,z,u,v]=f(i/nx,j/ny);
        positions.push(x,y,z);uv.push(u,v);
        const k=base+i+j*(nx+1),l=k+nx+1;
        if(i<nx&&j<ny)indices.push(k,k+1,l,l,k+1,l+1);
      }
    },
    finish(){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      g.setIndex(indices);g.computeVertexNormals();
      return g;
    }
  };
}
export function createHeadlands(){
  const group=new THREE.Group(),land=buffer(),foam=buffer(),phase={value:0};
  group.name='Basalt headlands';
  coast.forEach(([d,points],layer)=>{
    const seed=layer*34.289+16.27;
    const start=points[0];
    const az=u=>start+(1.79-start)*(.6*u+.4*u*u);
    function at(u,v){
      const a=az(u),crest=profile(points,a),weight=fade((a-start)/.089);
      const x=(a-start)*10.6+seed,fold=fbm(x*1.27+v*.64,seed+v*1.19);
      const ribs=fbm(x*3.9+fold*.79+v*.42,seed+v*1.97);
      const channels=fbm(x*7.8+fold*.59+v*.74,2.9*v+seed);
      const coastZ=d*(.789-.021*fbm(x*1.27,seed)-.003*fbm(x*3.73,seed)-.0013*fbm(x*9.2,seed));
      if(v<0)return [sin(a)*(coastZ+v*14),-13, -cos(a)*(coastZ+v*14),a,-v];
      const r=mix(coastZ,d,v);
      const ramp=pow(v,.786)*(.92+.08*fade(v*3));
      const crestSoftness=.39+.25*layer/3;
      const cuts=1.-.80*fade((v-.4)/.6);
      const erosion=weight*crestSoftness*(.015*fold+cuts*(.010*ribs+.005*channels+.001*fbm(x*10,seed+v*4.5)));
      const h=max(.02,14.8+d*crest+erosion*d)*ramp;
      return [sin(a)*r,-14.8+h,-cos(a)*r,.22+.74*weight*(1-.67*v),lim(.52+.37*ribs)];
    }
    const nx=548+layer*50;
    land.grid(nx,16,at);
    foam.grid(nx,1,(u,t)=>{
      const [x,y,z]=at(u,-.0001-t);
      return [x,y,z,u,t];
    });
  });
  function stack(a,r,w,h,tilt,id,major){
    const x=r*sin(a),z=-r*cos(a),seed=id*35.41+129.714;
    const size=major?33:14,count=major?13:6;
    function at(u,v){
      const b=u*tau,ca=cos(b),sa=sin(b);
      const radial=1+.26*fbm(ca*1.36+seed,sa*1.36+v*.91)+.11*fbm(ca*3.06-v*.7,sa*3.15+seed);
      const f=pow(max(0,1-v),.52)*(.98+.04*cos(v*6.5));
      const profile=f*w*radial*1.19;
      const dx=profile*ca+w*tilt*v;
      const dz=profile*sa*.732;
      const y=-14.8+(.872*h+1.8)*v*(1+.18*f*fbm(ca*4+seed,sa*3.88+v*2.1));
      return [x+dx,y,z+dz,1,radial-.54];
    }
    land.grid(size,count,(u,v)=>at(1-u,v));
    foam.grid(size,1,(u,t)=>{
      const [xx,y,zz]=at(u,0);
      const extra=min(12,.84*w)*t;
      return [xx+extra*cos(u*tau),-12.90,zz+.8*extra*sin(u*tau),u,t];
    });
  }
  let id=0;
  for(const [a,r,w,h,tilt] of [[.098,464,13.8,18.4,-.39],[.104,481,17.2,11.2,-.31],
      [.05,596,5.6,6,.25],[.169,409,8.3,9,-.46],[.258,228,11.3,8,.42],
      [.31,245,13.1,13,.14],[.328,240,10.1,15,-.34],[.511,255,5.8,12,-.21],
      [.704,227,8.2,10,.13],[.91,219,10.7,11,-.63],[1.12,258,14,22,-.41]]){
    stack(a,r,w,h,tilt,++id,true);
    const n=3+id%4;
    for(let j=0;j<n;j++){
      const offset=(1.08+.31*j)*(j%2===1?1:-1);
      const scale=.28+hash(id,j)*.126;
      stack(a+offset*w/r,r+hash(id,j+1)*w*.78,w*scale,h*(.46+.13*hash(j,id))*(1-j/(n+.25)),hash(id+7,j)*.44,++id,false);
    }
  }
  const mat=(shader,transparent)=>new THREE.ShaderMaterial({
    vertexShader:vert,fragmentShader:shader,side:THREE.DoubleSide,uniforms:{phase},
    transparent,depthWrite:!transparent,toneMapped:false,forceSinglePass:true
  });
  const shore=new THREE.Mesh(land.finish(),mat(terrain,false));
  const surf=new THREE.Mesh(foam.finish(),mat(breakers,true));
  group.add(shore,surf);
  return {group,update(time){
    const t=tau*time/30;
    group.position.x=-3.6*sin(t)+.5*sin(t*2);
    phase.value=t;
  }};
}
