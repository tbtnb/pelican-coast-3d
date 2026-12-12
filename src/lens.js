import * as T from 'three';
export function createLens(renderer,scene,camera,sunlight){
 const gl=renderer.getContext(),cap=renderer.capabilities.maxSamples;
 const half=renderer.extensions.has('EXT_color_buffer_float');
 const mobile=matchMedia('(pointer:coarse)').matches;
 const msaa=gl.getInternalformatParameter(gl.RENDERBUFFER,half?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);
 const target=new T.WebGLRenderTarget(4,4,{
  type:half?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(4,4,T.UnsignedIntType),
  samples:Math.min(4,cap,msaa[0]||0),depthBuffer:true,stencilBuffer:false
 });
 const post=new T.Scene(),camera2=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const uniforms={frame:{value:target.texture},depths:{value:target.depthTexture},res:{value:new T.Vector2()},sun:{value:new T.Vector2()},focal:{value:5.33},clock:{value:0},fov:{value:.25},shutter:{value:1}};
 const shader=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms,
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`uniform sampler2D frame,depths;
 uniform vec2 res,sun;
 uniform float focal,clock,fov,shutter;
 varying vec2 vUv;
 float depthAt(vec2 uv){return 184./(2300.-texture2D(depths,uv).r*2299.92);}
 float noise(vec2 q){vec3 h=fract(vec3(q.xyx)*.1031);h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);}
 void main(){
  vec2 uv=vUv;
  vec2 dp=1./res;
  float z=depthAt(uv),dz=abs(z-focal);
  float farPlane=smoothstep(24.,53.,z);
  float scale=res.y/900.;
  float coc=scale*clamp(max(0.,abs(1.-focal/z)-.085)*8.1*.25/fov,0.,mix(3.6,2.32,farPlane));
  // An aperture disk for defocus and a short horizontal shutter on the moving road.
  float road=(1.-smoothstep(.14,.37,uv.y))*(1.-farPlane);
  float shutterDiag=clamp(shutter*scale*road*5.*smoothstep(.1,.8,dz),0.,8.);
  vec3 col=texture2D(frame,uv).rgb;
  if(coc+shutterDiag>.38){
    vec3 acc=col;
    float norm=1.;
    vec2 dir=vec2(1.,0.);
    for(int j=0;j<12;j++){
     float f=(float(j)+.55)/12.;
     dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
     vec2 pt=uv+dp*(dir*sqrt(f)*coc+vec2(shutterDiag*(f-.5),0.));
     float d=depthAt(pt);
     float w=smoothstep(.0,.8,abs(d-focal))*.88+.12;
     if(dz<.8)w=(1.-smoothstep(.28,.68,abs(d-z)))*.88+.12;
     acc+=min(texture2D(frame,pt).rgb,vec3(5.))*w;
     norm+=w;
    }
    col=acc/norm;
  }
  float grain=noise(gl_FragCoord.xy+floor(mod(clock,30.)*24.));
  // Short contact shadows from the depth buffer.
  if(z<8.4){
    float occ=0.;
    vec2 dir=vec2(cos(6.283*grain),sin(6.283*grain));
    for(int i=0;i<8;i++){
      float span=1.3+float(i)*1.6;
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      vec2 q=dir*dp*span*scale;
      float d1=z-depthAt(uv+q);
      float d2=z-depthAt(uv-q);
      float edge=d1+d2;
      occ+=smoothstep(.004,.042,edge)*(1.-smoothstep(.065,.35,max(abs(d1),abs(d2))));
    }
    col*=1.-.045*occ;
  }
  vec2 p=uv-.5,ss=(uv-sun)*vec2(res.x/res.y,1.);
  float dist=length(ss);
  vec3 warm=vec3(1.,.59,.265);
  float falloff=1.-.39*dot(p,p)-.55*pow(dot(p,p),2.);
  vec3 hdr=col+warm*(.060*exp(-dist*4.6)+.013*exp(-dist*2.3));
  vec3 grade=toneMapping(hdr*falloff);
  vec3 plate=clamp(col*(1.005-.285*dot(p,p))+warm*.046*exp(-dist*5.),0.,1.);
  vec3 outp=mix(grade,plate,farPlane);
  float lum=dot(outp,vec3(.2126,.7152,.0722));
  outp=mix(vec3(lum),outp,.955);
  outp=outp*vec3(1.022,1.001,.993)+vec3(.002,.005,.010)*(1.-lum);
  gl_FragColor=vec4(outp,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=.012*(grain-.5);
 }`
 });
 const pane=new T.Mesh(new T.PlaneGeometry(2,2),shader);pane.frustumCulled=false;post.add(pane);
 const sky=new T.Vector3();
 return {
  resize(){
   renderer.getDrawingBufferSize(uniforms.res.value);
   target.setSize(uniforms.res.value.x,uniforms.res.value.y);
  },
  draw(t,speed,distance){
   renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
   sky.copy(sunlight).multiplyScalar(100).add(camera.position).project(camera);
   uniforms.sun.value.set(sky.x*.5+.5,sky.y*.5+.5);
   uniforms.clock.value=t;uniforms.shutter.value=speed;
   uniforms.fov.value=Math.tan(camera.fov*Math.PI/360);
   uniforms.focal.value=distance;
   renderer.render(post,camera2);
  }
 };
}
