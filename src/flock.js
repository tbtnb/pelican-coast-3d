import * as THREE from 'three';

// Each section is [span, height, leading edge, trailing edge, half thickness].
// The long primaries sweep back from the wrist. The outer wing lags the arm.
const sections=[
 [.040,.009,.112,-.120,.033], [.130,.056,.134,-.135,.033],
 [.247,.100,.143,-.126,.029], [.346,.116,.154,-.104,.025],
 [.462,.128,.172,-.074,.023], [.557,.110,.150,-.064,.020],
 [.666,.059,.092,-.081,.016], [.749,.011,.028,-.116,.014],
 [.811,-.027,-.036,-.130,.009], [.866,-.053,-.125,-.127,.002]
];
const {cos,sin,atan2,hypot,PI}=Math, tau=2*PI;
function makeGull(material){
 const xyz=[],colors=[],index=[],wings=[];
 function loft(rows,cols,point,reverse){
  const base=xyz.length/3;
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
   const [x,y,z,c]=point(i,tau*j/cols);
   xyz.push(x,y,z);colors.push(c.r,c.g,c.b);
   if(i+1<rows){
    const a=base+i*cols+j,b=base+i*cols+(j+1)%cols;
    if(reverse)index.push(a,a+cols,b,b,a+cols,b+cols);
    else index.push(a,b,a+cols,b,b+cols,a+cols);
   }
  }
 }
 const white=new THREE.Color(0xede8da),silver=new THREE.Color(0xb5bbbf);
 const black=new THREE.Color(0x383a41),yellow=new THREE.Color(0xb38744);
 // Facing +Z, a folded fan of tail feathers merges into the breast, neck and bill.
 const body=[
  [-.370,.037,.112,.003,silver],[-.280,.027,.088,.020,silver],
  [-.156,.006,.068,.052,silver],[-.062,-.004,.086,.078,white],
  [.056,-.009,.082,.084,white],[.15,.001,.062,.065,white],
  [.205,.039,.052,.055,white],[.246,.045,.048,.047,white],
  [.274,.038,.024,.025,white],[.354,.028,.001,.002,yellow]
 ];
 loft(body.length,10,(i,a)=>{
  const [z,h,w,d,c]=body[i];return [cos(a)*w,h+sin(a)*d,z,c];
 });
 for(const side of [-1,1]){
  const offset=xyz.length;
  loft(sections.length,10,(i,a)=>{
   const [x,y,lead,tail,thick]=sections[i],f=(1+cos(a))*.5;
   const camber=thick*(sin(a)+.42*sin(a)*sin(a));
   const c=i<6?silver:i===6?new THREE.Color(0x8c939b):i===9?white:black;
   return [x*side,y+camber,tail+f*(lead-tail),c];
  },side>0);
  wings.push({side,offset});
 }
 const geo=new THREE.BufferGeometry(),pos=new THREE.Float32BufferAttribute(xyz,3);
 pos.setUsage(THREE.DynamicDrawUsage);
 geo.setIndex(index);geo.setAttribute('position',pos);
 geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1.1);
 const mesh=new THREE.Mesh(geo,material);
 function flap(angle,power,roll){
  const lift=sin(angle)*power,tip=sin(angle-.94)*power;
  for(const {side,offset} of wings){
   let sx=sections[0][0],sy=sections[0][1];
   for(let i=0;i<sections.length;i++){
    const [x,y,lead,tail]=sections[i],f=i/(sections.length-1);
    const phi=.75*lift+.93*tip*Math.max(0,f-.38)+side*roll*.32;
    const c=cos(phi),s=sin(phi);
    if(i){
     const [px,py]=sections[i-1],dx=x-px,dy=y-py;
     sx+=dx*c-dy*s;sy+=dx*s+dy*c;
    }
    const sweep=.084*f*f*power*(1+cos(angle-.23));
    const twist=.21*f*power*cos(angle);
    for(let j=0,k=offset+30*i;j<10;j++,k+=3){
     const z=xyz[k+2],v=xyz[k+1]-y+twist*(z-(lead+tail)*.5);
     pos.array[k]=side*(sx-v*s);
     pos.array[k+1]=sy+v*c;
     pos.array[k+2]=z-sweep;
    }
   }
  }
  pos.needsUpdate=true;geo.computeVertexNormals();
 }
 return {mesh,flap};
}

export function createFlock(){
 const group=new THREE.Group();
 group.name='Coastal gulls';
 const material=new THREE.ShaderMaterial({
  side:THREE.DoubleSide,vertexColors:true,toneMapped:false,
  vertexShader:`varying vec3 lit;
  void main(){
   vec3 n=normalize(mat3(modelMatrix)*normal);
   float key=max(dot(n,normalize(vec3(-.43,.05,-1.))),0.);
   vec3 ambient=mix(vec3(.115,.099,.107),vec3(.45,.49,.58),n.y*.5+.5);
   vec3 direct=vec3(.69,.397,.172)*key;
   vec4 pt=modelViewMatrix*vec4(position,1.);
   float haze=.09+.0011*length(pt.xyz);
   lit=mix(color*(ambient+direct),vec3(.80,.46,.31),haze);
   gl_Position=projectionMatrix*pt;
  }`,
  fragmentShader:`varying vec3 lit;void main(){gl_FragColor=vec4(lit,1.);
  #include <colorspace_fragment>
  }`
 });
 // Lateral spacing, elevation angle, depth offset, size and wingbeat count.
 const birds=[[-5.1,.151,4,1.03,87],[-1.8,.173,-2,.91,96],
              [1.45,.140,2,.99,91],[4.2,.154,-4,.95,89],
              [6.8,.118,-8,.93,97]].map(([dx,elev,dz,size,beats],i)=>{
  const {mesh,flap}=makeGull(material);
  group.add(mesh);mesh.scale.setScalar(size);
  const seed=i*2.349+.72;
  return u=>{
   const s=u+.044*sin(seed),phase=beats*u+seed;
   // Smooth, tangential changes in heading and bank as the gulls circle.
   const x=9+dx-26*sin(s)+3*sin(2*s-.3)+.78*sin(3*s+seed);
   const z=-72+dz+16*sin(s+.54)+.7*cos(2*u+seed);
   const vx=-26*cos(s)+6*cos(2*s-.3)+2.34*cos(3*s+seed);
   const vz=16*cos(s+.54)-1.4*sin(2*u+seed);
   const h=1.1+(5.4-z)*elev+.52*sin(2*s+seed)+.28*sin(4*s-seed);
   const interval=.5+.5*cos(5*u+.8*seed+.38*sin(4*u));
   const power=THREE.MathUtils.smoothstep(interval,.48,.86);
   const roll=.115*sin(3*u+seed)+.26*sin(s+.4)+.065*cos(7*u);
   mesh.position.set(x,h-.044*power*sin(phase-.55),z);
   mesh.rotation.set(.016*sin(6*s+seed)-.034*power*cos(phase),atan2(vx,vz),roll,'YXZ');
   flap(phase,power,roll);
  };
 });
 function update(time){const u=tau*time/30;for(const move of birds)move(u)}
 update(0);
 return {group,update};
}
