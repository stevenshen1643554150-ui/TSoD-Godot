import { onRelease } from '../performancePolicy'
import { holdImpactTheme, releaseImpactTheme } from '../themes/uiTheme'
import * as T from 'three'
import { effectFrameClock } from '../presentation/visualBudget'

// Only cache the opaque furniture pass. Card artwork and
// hit targets keep their original resolution and never enter the heat lens.
const lens = `
uniform sampler2D desk;
uniform vec4 hits[4];
uniform vec4 dyes[4];
uniform float aspect;
varying vec2 v;
void main(){
  vec2 stretch=vec2(aspect,1.), shift=vec2(0.);
  vec3 radiance=vec3(0.);
  for(int i=0;i<4;i++){
    vec4 h=hits[i];
    if(h.w<=0.)continue;
    float p=h.z;
    vec2 delta=(v-h.xy)*stretch/h.w;
    float r=length(delta);
    float wave=r-.88*(1.-pow(1.-p,3.));
    float crest=exp(-wave*wave*260.);
    float light=smoothstep(0.,.07,p)*pow(1.-p,2.);
    float power=dyes[i].w*light;
    shift+=power*crest*delta*.023*h.w/stretch;
    radiance+=dyes[i].rgb*(light*.65*exp(-r*r*5.)+.22*crest*power);
  }
  vec4 pixel=texture2D(desk,v+shift);
  gl_FragColor=vec4(pixel.rgb+(1.-pixel.rgb)*radiance*pixel.a,pixel.a);
}`

const flight = `
uniform float progress,radius,density,mode;
varying float alpha,rotation;
void main(){
  float age=clamp((progress-position.z*.16)*(.96+.52*position.y),0.,1.);
  float a=position.x;
  float reach=(1.-pow(1.-age,3.))*(.28+.61*position.y);
  float height=age*(1.-age)*(1.+position.z*2.);
  if(mode<0.){
    reach*=1.-age;
    a+=age*3.5;
    height=age*(.5+position.z);
  }
  vec3 q=vec3(cos(a)*reach,height,sin(a)*reach);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(q*radius,1.);
  gl_PointSize=density*(.38+.66*position.z)*(1.-age*.64);
  alpha=smoothstep(.0,.08,age)*(1.-smoothstep(.38,1.,age));
  rotation=a+age*(position.z*5.-2.);
}`
const mote = `
uniform vec3 tint;
uniform float mode;
varying float alpha,rotation;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float s=sin(rotation),c=cos(rotation);
  p=mat2(c,s,-s,c)*p;
  float d=mode>0. ? length(p*vec2(1.,3.8)) : abs(p.x)+abs(p.y)*1.6;
  float core=1.-smoothstep(.08,.61,d);
  float halo=exp(-dot(p,p)*4.);
  gl_FragColor=vec4(mix(tint,vec3(1.),core*.72),alpha*(core+.28*halo));
}`

export function createImpactPass(renderer,scene,camera,desk,quality) {
  const canvas=renderer.domElement
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const hits=Array.from({length:4},()=>new T.Vector4(0,0,0,0))
  const dyes=hits.map(h=>h.clone())
  const layer=new T.Scene()
  const geometry=new T.BufferGeometry()
  const seeds=[]
  for(let i=0;i<(quality==='high'?84:42);i++)seeds.push(i*2.399963,(i*37%83)/83,(i*29%79)/79)
  geometry.setAttribute('position',new T.Float32BufferAttribute(seeds,3))
  const slots=hits.map((hit,index)=>{
    const material=new T.ShaderMaterial({
      vertexShader:flight,fragmentShader:mote,transparent:true,blending:T.AdditiveBlending,
      depthWrite:false,depthTest:false,
      uniforms:{progress:{value:0},radius:{value:0},density:{value:0},mode:{value:0},tint:{value:new T.Color()}}
    })
    const points=new T.Points(geometry,material)
    points.frustumCulled=false
    points.visible=false
    layer.add(points)
    return {hit,dye:dyes[index],points,u:material.uniforms,end:0}
  })
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{hits:{value:hits},dyes:{value:dyes},aspect:{value:1},desk:{value:null}},
    depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:lens
  }))
  surface.frustumCulled=false
  layer.add(surface)
  // Compile before the first hit. Let a sequence of impacts reuse one texture
  // instead of reallocating an entire screen on every card.
  let prime = quality !== 'smooth' && !reduce.matches
  if (prime) renderer.compile(layer,camera)
  // Three resolves uniforms/attributes lazily on the first *draw*. Prime both
  // programs before the desk clears the frame, never over visible furniture.
  function primePrograms(){
    prime=false
    const clip=renderer.getScissor(new T.Vector4())
    const enabled=renderer.getScissorTest()
    const points=slots[0].points
    const visible=points.visible
    try {
      renderer.setScissor(0,0,1,1)
      renderer.setScissorTest(true)
      points.visible=true
      renderer.render(layer,camera)
    } finally {
      points.visible=visible
      renderer.setScissor(clip)
      renderer.setScissorTest(enabled)
    }
  }
  const due = effectFrameClock()
  let frame=0,texture,retire=0,valid=false
  const unsubscribe = onRelease(() => { if (!frame) freeSurface() })
  function freeSurface(){
    valid=false
    texture?.dispose()
    texture=surface.material.uniforms.desk.value=null
  }
  function retireSoon(){
    window.clearTimeout(retire)
    retire=window.setTimeout(freeSurface,3000)
  }
  function cache(){
    if(!texture || texture.image.width!==canvas.width || texture.image.height!==canvas.height){
      texture?.dispose()
      texture=new T.FramebufferTexture(canvas.width,canvas.height)
      texture.magFilter=texture.minFilter=T.LinearFilter
      surface.material.uniforms.desk.value=texture
    }
    renderer.copyFramebufferToTexture(texture)
    valid=true
    surface.material.uniforms.aspect.value=canvas.width/canvas.height
  }
  function sample(now){
    let active=false
    for(const slot of slots){
      const {points,hit,u,end,start}=slot
      if(now>=end || reduce.matches){
        points.visible=false
        hit.w=0
        continue
      }
      active=true
      hit.z=u.progress.value=Math.max(0,(now-start)/(end-start))
    }
    return active
  }
  function tick(){
    frame=0
    const now=performance.now()
    const active=sample(now)
    if(!active){
      // With all hits cleared the lens copies the untouched table, including
      // its transparent corners. Avoid replaying every mesh on the last beat.
      if(valid) renderer.render(layer,camera)
      retireSoon()
      releaseImpactTheme(layer)
      return
    }
    if (due(now)) renderer.render(layer,camera)
    frame=requestAnimationFrame(tick)
  }
  // Match the projected particle origin to the same screen point as the
  // shockwave, including when a new table angle changes the camera.
  const ray=new T.Raycaster()
  const plane=new T.Plane(new T.Vector3(0,1,0),-.1)
  function project(slot,x,y,size){
    ray.setFromCamera({x:x*2-1,y:y*2-1},camera)
    if(!ray.ray.intersectPlane(plane,slot.points.position))return false
    slot.u.radius.value=size*2*camera.position.distanceTo(slot.points.position)/camera.projectionMatrix.elements[5]
    slot.u.density.value=Math.max(5,Math.min(24,size*canvas.height*.049))
    return true
  }
  function contact(event){
    if(globalThis.document?.documentElement?.dataset?.lighting==='false' || reduce.matches || quality==='smooth' || !canvas.width || renderer.getContext().isContextLost())return
    const {cx,cy,radius,color,effect,remaining}=event.detail
    const rect=canvas.getBoundingClientRect()
    if(!rect.height || !rect.width || remaining<45)return
    const x=(cx-rect.left)/rect.width,y=1-(cy-rect.top)/rect.height
    const slot=slots.reduce((a,b)=>a.end<b.end?a:b)
    const size=Math.min(.48,radius*.64/rect.height)
    if(!project(slot,x,y,size))return
    const mode=/heal|buff-up|buff-gold|wake|energy|mark|soul|heart|steal/.test(effect)?-1:
      /blast|quake|hammer|heavy|meteor|fire|destroy|break/.test(effect)?1:0
    slot.hit.set(x,y,0,size)
    const rgb=slot.u.tint.value.set(color).convertLinearToSRGB()
    slot.dye.set(rgb.r,rgb.g,rgb.b,mode===1?1:0)
    slot.u.mode.value=mode
    slot.points.visible=true
    slot.start=performance.now()
    slot.end=slot.start+Math.min(remaining,mode===1?740:580)
    if(!frame){
      prime=false
      holdImpactTheme(layer)
      window.clearTimeout(retire)
      if(!valid || texture.image.width!==canvas.width || texture.image.height!==canvas.height){
        renderer.render(scene,camera)
        cache()
      }
      tick()
    }
    event.preventDefault()
  }
  desk.addEventListener('table-impact',contact)
  return {
    render(){
      valid=false
      if(globalThis.document?.documentElement?.dataset?.lighting!=='false' && prime && !frame && !reduce.matches && canvas.width && canvas.height && !renderer.getContext().isContextLost()) primePrograms()
      renderer.render(scene,camera)
      // The old framebuffer belongs to the previous finish. Resample before
      // drawing so a slow upload cannot replay the pre-switch impact pose.
      if(frame && sample(performance.now())){
        for(const slot of slots)if(slot.points.visible)project(slot,slot.hit.x,slot.hit.y,slot.hit.w)
        cache()
        renderer.render(layer,camera)
      }else if(globalThis.document?.documentElement?.dataset?.lighting!=='false' && !frame && quality==='high' && !reduce.matches && canvas.width && canvas.height &&
        canvas.width*canvas.height<=2097152 && !renderer.getContext().isContextLost()){
        // Reuse a freshly drawn desk for the next hit without replaying its
        // meshes. Cap speculative storage at 8 MiB and skip resize churn.
        if(!texture || (texture.image.width===canvas.width && texture.image.height===canvas.height)){
          cache()
          retireSoon()
        }
      }
    },
    dispose(){
      unsubscribe()
      desk.removeEventListener('table-impact',contact)
      cancelAnimationFrame(frame)
      releaseImpactTheme(layer)
      window.clearTimeout(retire)
      freeSurface()
      geometry.dispose()
      surface.geometry.dispose()
      surface.material.dispose()
      slots.forEach(s=>s.points.material.dispose())
    }
  }
}
