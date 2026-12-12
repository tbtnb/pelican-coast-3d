import * as THREE from 'three';
export function createRoad(renderer) {
  const group = new THREE.Group();
  group.name = 'Pacific coast • cliff road';
  let state = 60212;
  function rnd() {
    state = Math.imul(1664525, state) + 1013904223 >>> 0;
    return state / 4294967296;
  }
  const mix = (a,b,t) => a+(b-a)*t;
  const sample = (a,b) => mix(a,b,rnd());
  const sat = x => Math.min(1, Math.max(0, x));
  const { sin, cos, PI } = Math;
  const tile = 24, step = 4, k = 2 * PI / tile;
  // Coordinates are local to a road section. The x lattice closes after
  // exactly 24 metres, also across the end of the 30 second camera loop.
  const drift = {value:0}, breeze = {value:0};
  const strata = `
    varying vec2 lane;
    float mineral(vec2 cell) {
      uvec2 a = uvec2(ivec2(cell));
      uint n = a.x * 0xa511e9b3u + a.y * 0x63d83595u;
      n = (n ^ (n >> 16u)) * 0x7feb352du;
      n = (n ^ (n >> 15u)) * 0x846ca68bu;
      return float(n ^ (n >> 16u)) * 2.32830644e-10;
    }
    float layerAt(vec2 p, float frequency) {
      vec2 ij=p*frequency, f=fract(ij); f=f*f*(3.-2.*f);
      vec4 c = floor(ij).xyxy+vec4(0.,0.,1.,1.);
      c.xz = mod(c.xz,24.*frequency);
      vec2 row=mix(vec2(mineral(c.xy),mineral(c.xw)),vec2(mineral(c.zy),mineral(c.zw)),f.x);
      return mix(row.x,row.y,f.y)-.5;
    }
    float periodicGap(float s) {
      return abs(mod(s+12.,24.)-12.);
    }
  `;
  const aggregate = `
    vec2 p=lane;
    float s=p.x, z=p.y;
    // Skew the fine aggregate in alternate directions. Attenuating the fine
    // layers with the projected sample footprint keeps them stable at grazing angles.
    float dx=max(length(dFdx(p)),.0001);
    float dz=max(length(dFdy(p)),.0001);
    float cameraFootprint=sqrt(dx*dz);
    vec2 a=vec2(s+.47*z,z*1.08), b=vec2(s-.62*z+.27,z*.91+.33);
    float mottling=layerAt(p,1.)+.54*layerAt(b,3.);
    float granules=layerAt(a,9.);
    float chips=layerAt(b,32.)*inversesqrt(1.+pow(40.*cameraFootprint,2.));
    float sand=layerAt(a,85.)*inversesqrt(1.+pow(101.*cameraFootprint,2.));
    float dust=layerAt(b,174.)*inversesqrt(1.+pow(210.*cameraFootprint,2.));
    float grain=chips*.19+sand*.63+dust*.83;
    float quartz=smoothstep(.19,.40,sand*.80+dust*.59);
    float value=max(.34, .97+.185*mottling+.13*granules+grain+.32*quartz);
    vec2 relief=vec2(dust-.6*chips,sand+.32*dust)*.233;
  `;
  function surfacing(onBank) {
    const mat = new THREE.MeshStandardMaterial({vertexColors:onBank,roughness:onBank?.97:.812});
    mat.customProgramCacheKey = ()=>onBank?'foreshore':'roadway';
    mat.onBeforeCompile = shader => {
      shader.uniforms.travel=drift;
      shader.vertexShader = 'varying vec2 lane;\nuniform float travel;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n lane = vec2(position.x, -position.z);'+(onBank?'':'lane.x+=travel;')
      );
      shader.fragmentShader = strata + shader.fragmentShader
        .replace('#include <map_fragment>',aggregate+(onBank?`
          float flecks=layerAt(a,18.);
          diffuseColor.rgb=vec3(.138,.128,.116)*value*(1.+flecks*.61);
          relief*=1.63;
        `:`
          float stain = sin(s*1.57079633 + 1.1*sin(z*9.))*.42 +
                        sin(s*4.712389 + z*3.)*.23 + sin(s*.78539816 + z*13.)*.35;
          float shoulder=smoothstep(1.91,2.37,z+.07*granules+.085*stain+.07*grain);
          float wheel = 2. - smoothstep(.0,.46,abs(z-.25+.06*stain)) -
                         smoothstep(.0,.42,abs(z+1.48+.05*stain));
          vec3 pavement = vec3(.104,.103,.108)*value*(1.+.10*stain-wheel*.11);
          pavement += quartz*vec3(.020,.018,.015);
          pavement = mix(pavement,pavement*vec3(1.76,1.42,1.11)+vec3(.034,.021,.012),shoulder);
          float edge = abs(z - 1.88 + .005*stain + .009*grain+.006*chips);
          float border = max(.002,fwidth(z)*.62);
          float paint = (1.-smoothstep(.048-border,.048+border,edge));
          paint *= smoothstep(.52,.88,value+.32*granules+.20*stain);
          vec3 ivory = vec3(.53,.511,.425)*(.92+.13*grain+.17*stain+.12*chips);
          pavement = mix(pavement,ivory,.82*paint);
          // Randomly eroded transverse fissures turn and branch at several scales.
          float bend = layerAt(a,2.)*.17 + granules*.052 + chips*.016 + sand*.009;
          float line=periodicGap(s-1.67+.32*z+.095*sin(z*4.4)+bend);
          float seam=periodicGap(s-10.29-.74*z+.19*cos(z*2.8)-bend*1.6);
          float fork=periodicGap(s-1.84-.34*z-.09*cos(z*2.4)+bend*.58);
          float lc=min(line,seam);
          float width = max(.003,.008+.009*granules+.006*sand);
          float aa=max(.002,.45*fwidth(lc));
          float lengthMask=smoothstep(-.63,.19,mottling+stain*.48+.29);
          float fracture=(1.-smoothstep(max(0.,width-aa),width+aa,lc))*.75+
                         (1.-smoothstep(.0,.067,lc))*.29;
          fracture+=.67*(1.-smoothstep(.002,.008+aa,fork))*(1.-smoothstep(.1,1.,abs(z-.71)));
          pavement*=1.-min(.69,fracture*lengthMask*.65);
          diffuseColor.rgb=pavement;
        `))
        .replace('#include <normal_fragment_maps>',`
          normal = normalize(normal+mat3(viewMatrix)*vec3(relief.x,0.,relief.y));
        `);
    };
    return mat;
  }
  const asphalt=surfacing(false), soil=surfacing(true);
  const pavement = new THREE.PlaneGeometry(240,8.64);
  pavement.rotateX(-PI/2);
  pavement.translate(0,0,1.68);
  const road = new THREE.Mesh(pavement,asphalt);
  road.receiveShadow = true;
  group.add(road);

  // Interpolate local occlusion on the berm geometry. Each pebble or tussock
  // shades only nearby vertices, including neighbours across the periodic seam.
  const nx=120,nz=40;
  const banks=[], contacts=[];
  function contact(x,d,rx,rz,alpha) {
    if(d+rz<2.19 || rx<.019) return;
    for(const u of [x,x-tile,x+tile]){
      if(u+rx<0||u-rx>tile)continue;
      for(const {geo,start} of banks){
        if(u+rx<start || u-rx>start+step)continue;
        const i0=Math.max(0,Math.ceil((u-rx-start)*nx/step));
        const i1=Math.min(nx,Math.floor((u+rx-start)*nx/step));
        const j0=Math.max(0,Math.floor((d-rz-2.36)*nz/2.39));
        const j1=Math.min(nz,Math.ceil((d+rz-2.20)*nz/2.55));
        const {position,color}=geo.attributes;
        for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
          const v=i+j*(nx+1);
          const norm=((position.getX(v)-u)/rx)**2+((position.getZ(v)+d)/rz)**2;
          if(norm>=1)continue;
          const shade=1-alpha*(1-norm)**2;
          color.setXYZ(v,color.getX(v)*shade,color.getY(v)*shade,color.getZ(v)*shade);
        }
      }
    }
  }
  const stone = new THREE.MeshLambertMaterial({vertexColors:true});
  const meadow = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  // Bent stalks transmit the sun from both sides. Use a stable hemisphere of normals.
  meadow.onBeforeCompile = shader => {
    shader.uniforms.windTime=breeze;
    shader.vertexShader = 'uniform float windTime;\nattribute float flex;\n' + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float nearPhase = position.x*.261799388;
      float sway = sin(nearPhase*4.+position.z*2.83+windTime*7.)*.61+
                   sin(nearPhase*9.+position.z*3.19+windTime*12.)*.32+
                   sin(nearPhase*27.-position.z*7.4+windTime*24.)*.145;
      float force = max(.0,flex)*min(1.,flex*6.7);
      transformed.x += force*(.235*sway-.086);
      transformed.z += force*.078*sin(nearPhase*6.+windTime*11.-position.z*3.3);
      transformed.y -= force*.028*sway*sway;
    `);

    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal = normalize(vNormal);
    `);
  };
  function height(x,d) {
    const u=x*k;
    return .002 + sat((d-2.27)*3)*(
      .042 + .024*sin(u*5+d*4)+.021*cos(u*3-d*6)
      + .008*sin(u*27+d*14)+.007*cos(u*49-d*21)
      + .013*sin(u*12+d*13) + .014*sin(u*7+d*6)
      - .24*sat((d-4.1)*1.7)**2
    );
  }
  function vegetation(x,d) {
    const u=x*k;
    return sat(.54 + .31*sin(u*4+d*.8)+.23*sin(u*7-d*3)+.15*cos(u*15+d*7)
      + .18*cos(u*23+d*1.6)+.09*sin(u*39+d*12));
  }
  function mesh(parent,geo,mat) {
    const m = new THREE.Mesh(geo,mat);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const pieces=[];
  const scratch = new THREE.Color();
  function palette(list) {return list.map(c=>new THREE.Color(c));}
  const rockColors = palette([0x998977,0x93877a,0x645d52,0xc7b096,0xa2917e,0x575249,0x908677]);
  const dry = palette([0xb99950,0xba9e6b,0xc4a154,0x917936,0xddba6e,0x937432,0xb6944f]);
  const fresh = palette([0x727137,0x6b7136,0x82843d,0x76792e,0x847d47,0x84934c]);
  const pollen = palette([0xffc23b,0xf9bc25,0xffdb63,0xe7d796]);
  const choose = list => list[Math.floor(rnd()*list.length)];
  const pebble = new THREE.IcosahedronGeometry(1,0).attributes.position;
  function buffer() {
    let positions=[],colors=[],normals=[],faces=[],flex=[];
    return {
      positions,colors,normals,faces,flex,
      pt(x,y,z,c,f=1) {
        colors.push(c.r*f,c.g*f,c.b*f);
        positions.push(x,y,z);
        return positions.length/3-1;
      },
      finish(parent,mat) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        if (flex.length) geo.setAttribute('flex',new THREE.Float32BufferAttribute(flex,1));
        if (faces.length) geo.setIndex(faces);
        if (normals.length) geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
        else geo.computeVertexNormals();
        return mesh(parent,geo,mat);
      }
    };
  }
  for(let start=0;start<tile;start+=step) {
    const chunk = new THREE.Group();
    const bank=buffer(), rocks=buffer(), herbs=buffer();

    for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++) {
      const x = start + i/nx*step;
      const edge = 2.28 + .031*sin(k*x*8)+.025*cos(k*x*26)+.012*sin(k*x*65);
      const d = mix(edge,4.75,j/nz);
      const y = height(x,d);
      const t = vegetation(x,d)*sat((d-2.33)*2.25);
      const f = (1.16-0.47*t) * (.93+.12*cos(d*17.6-k*x*27)+.06*sin(k*x*51+d*22));
      scratch.setRGB(1.68-.35*t,1.27-.15*t,.87-.34*t);
      const p=bank.pt(x,y,-d,scratch,f);

      if(i>0 && j>0) bank.faces.push(p-nx-2,p-nx-1,p,p-nx-2,p,p-1);
    }
    banks.push({geo:bank.finish(chunk,soil).geometry,start});
    // Angular, partially buried shingle. The dark contact band is baked in.
    for(let n=0;n<255;n++) {
      const x=start+rnd()*step, d=2.02+Math.pow(rnd(),1.6)*2.33;
      const r= d<2.34 ? sample(.003,.012) : .007+Math.pow(rnd(),4)*.074;
      const y=d<2.32 ? 0 : height(x,d);
      const a=sample(.8,1.54)*r, b=sample(.35,.95)*r, c=sample(.51,1.35)*r;
      const t=rnd()*PI*2, sx=cos(t), sz=sin(t), tilt=sample(-.33,.33);
      const tone=choose(rockColors);
      contacts.push([x+r*.34,d-r*.36,r*2.5,r*1.93,.87]);
      for(let i=0;i<pebble.count;i++) {
        const px=pebble.getX(i),py=pebble.getY(i),pz=pebble.getZ(i);
        const f=1+.15*sin(7.6*px+2.8*py+t)*cos(11*pz+t);
        rocks.pt(x+f*(px*sx*a-pz*sz*c),y+f*(py+tilt*px)*b,-d+f*(px*sz*a+pz*sx*c),tone,.51+.52*sat(py+.1));
        rocks.normals.push(px*sx-pz*sz,py+tilt*px,px*sz+pz*sx);
      }
    }
    rocks.finish(chunk,stone);
    function sprig(x,y,z,dx,h,dz,w,tone,f,tip,base=0) {
      const l=1/Math.max(.001,Math.hypot(dx,dz));
      const nx=dz*l*.38, nz=-dx*l*.38;
      const wx=w*(.4+.6*Math.abs(dz*l)),wz=w*dx*l;
      const midx=x+dx*.36,midz=z+dz*.36;
      const scale=tip?.67:1;
      const i=herbs.pt(x-wx,y,z-wz,tone,.19*f*scale);
      herbs.pt(x+wx,y,z+wz,tone,.19*f*scale);
      herbs.pt(midx-.65*wx,y+.65*h,midz-.65*wz,tone,.83*f*scale);
      herbs.pt(midx+.65*wx,y+.65*h,midz+.65*wz,tone,.83*f*scale);
      herbs.pt(x+dx,y+h,z+dz,tone,1.4*f*scale);
      for(let t=0;t<5;t++) herbs.normals.push(nx,.94,nz);
      herbs.flex.push(base,base,base+.65*h,base+.65*h,base+h);
      herbs.faces.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
    }
    for(let n=0;n<450;n++) {
      const x=start+rnd()*step, d=sample(2.42,4.37);
      const abundance=vegetation(x,d);
      if (rnd()>.22+abundance*.91) continue;
      const root = height(x,d);
      const clump = sample(.075,.24)*(.69+abundance*.56)*(.4+.6*sat((d-2.33)*2.7));
      const green = (.31*cos(k*x*7+d*.54)+.18*sin(k*x*14+d*13)+.54) > rnd();
      const tones = green?fresh:dry;
      const count=14+rnd()*10;
      const flowers=green && rnd()<.125;
      const oats=!green && rnd()<.25;
      const plant = choose(tones);
      contacts.push([x+.035,d-.033,.095+clump*.74,.064+clump*.59,.56]);
      for(let j=0;j<count;j++) {
        const t=rnd()*PI*2, radial=rnd();
        const u=cos(t),v=sin(t);
        const h=clump*(1.2-radial*.64)*sample(.65,1.18);
        const reach=clump*radial*sample(.3,.94);
        const dx=u*reach-h*.26,dz=v*reach;
        const xx=x+u*radial*.056,zz=-d+v*radial*.056,y=root-.012;
        const f=sample(.76,1.31);
        const c=rnd()<.74?plant:choose(tones);
        sprig(xx,y,zz,dx,h,dz,sample(.0028,.007),c,f,false);
      }
      if (flowers || oats) {
        const color=flowers?choose(pollen):choose(dry);
        for(let m=0;m<5;m++) {
          const h=sample(1.08,1.71)*clump;
          const dx=sample(-.105,.06)-h*.19,dz=sample(-.084,.084);
          const xx=x+dx, yy=root+h, zz=-d+dz;
          sprig(x,root,-d,dx,h,dz,.0017,plant,1,true);
          if (oats) {
            sprig(xx,yy-.009,zz,-.017,.048,dz*.14,.0042,color,1.21,false,h-.009);
          } else {
            const r=sample(.009,.017);
            const j=herbs.pt(xx,yy,zz,color,.72);
            for(let k=0;k<7;k++)herbs.flex.push(h);
            herbs.normals.push(0,1,0);
            for(let t=0;t<6;t++) {
              const a=PI*t/3;
              herbs.pt(xx+cos(a)*r,yy+.006+sin(a)*r*.6,zz-sin(a)*r*.8,color,1.6);
              herbs.normals.push(0,1,0);
              herbs.faces.push(j,j+1+t,j+1+(t+1)%6);
            }
          }
        }
      }
    }
    herbs.finish(chunk,meadow);
    for(let rep=-2;rep<=2;rep++){
      const obj=rep===0?chunk:chunk.clone();
      const pos=rep*tile;
      obj.position.x=pos;
      pieces.push([obj,pos]);
      group.add(obj);
    }
  }
  for(const c of contacts)contact(...c);
  contacts.length=0;
  function update(distance,time=0) {
    const d = THREE.MathUtils.euclideanModulo(distance,tile);
    drift.value=d;
    breeze.value=(time%30)*PI/15;
    for(const [obj,pos] of pieces) obj.position.x=pos-d;
  }
  update(0);
  return {group,update};
}
