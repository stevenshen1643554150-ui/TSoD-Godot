import * as T from 'three'
import { materialFor } from './hallMaterials.js'

// The painted limb isn't perfectly circular. Register the sphere to it
// before rotating, so the blue atmosphere and the station stay motionless.
const planetShader = `
  uniform sampler2D painting;
  uniform float cycle;
  uniform vec4 crop;
  varying vec2 coord;
  const vec2 size = vec2(1672.,941.);
  const vec2 centre = vec2(1553.,1642.);
  const float radius = 1184.;
  const vec3 axis = vec3(.4705882353,.8823529412,0.);
  float correction(float x) {
    float a=(x-974.)/218.;
    float b=(x-754.)/142.;
    return 26.*exp(-a*a)+12.*exp(-b*b);
  }
  vec2 uv(vec2 p) {
    return vec2(p.x/size.x,1.-p.y/size.y);
  }
  vec3 surface(vec3 normal, float angle, vec3 illumination, vec2 dx, vec2 dy) {
    // Inverse rotation on the visible hemisphere. Foreshortening comes
    // from the changing depth at each point, not a sliding background.
    float s=sin(angle), c=cos(angle);
    vec3 n=normal*c-cross(axis,normal)*s+axis*dot(axis,normal)*(1.-c);
    vec2 p=centre+radius*n.xy;
    p.y-=correction(p.x);
    vec2 st=uv(p);
    // Adjacent fragments can straddle the phase wrap and sample different
    // turns. Implicit derivatives there select a very blurry mip for one
    // moving row of pixels. Use the continuous painting footprint instead.
    vec3 detail=textureGrad(painting,st,dx,dy).rgb;
    vec3 average=textureLod(painting,st,5.).rgb;
    // Keep broad sunrise / night shading in world space while the detail turns.
    vec3 gain=clamp((illumination+.065)/(average+.065),.44,2.1);
    return detail*gain;
  }
  void main(){
    vec2 p=crop.xy+coord*crop.zw;
    vec2 dx=dFdx(uv(p)), dy=dFdy(uv(p));
    vec2 xy=(p+vec2(0.,correction(p.x))-centre)/radius;
    float depth2=1.-dot(xy,xy);
    if(depth2<=0.) discard;
    vec3 n=vec3(xy,sqrt(depth2));
    float exposure=smoothstep(.018,.11,depth2);
    // Two phase-shifted passes keep a one-way rotation on a finite painting.
    // The blend travels across the disk instead of fading the entire planet.
    float shift=.19*sin(6.*xy.x+4.*xy.y)+.11*sin(13.*xy.y-3.*xy.x);
    float turn=cycle-floor(cycle+shift);
    float t=turn+shift;
    float mixB=smoothstep(.33,.67,t);
    vec3 light=textureLod(painting,uv(p),5.).rgb;
    float speed=.183*exposure;
    vec3 a=surface(n,turn*speed,light,dx,dy);
    vec3 b=surface(n,(turn-1.)*speed,light,dx,dy);
    vec3 color=mix(a,b,mixB);
    gl_FragColor=vec4(color,exposure);
  }
`

export function createHallSurface(canvas, theme, source) {
  const planet=theme==='sci-fi'
  const fragmentShader=planet ? planetShader : materialFor(theme)
  const context=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false})
  if (!context) return null
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true})
  const scene=new T.Scene()
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,2)
  camera.position.z=1
  const painting=new T.TextureLoader().load(source)
  painting.wrapS=painting.wrapT=T.MirroredRepeatWrapping
  const uniforms={
    painting:{value:painting},
    cycle:{value:0},
    crop:{value:new T.Vector4()}
  }
  const material=new T.ShaderMaterial({
    uniforms,fragmentShader,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=vec2(uv.x,1.-uv.y);
        gl_Position=vec4(position.xy,0.,1.);
      }`
  })
  const geometry=new T.PlaneGeometry(2,2)
  scene.add(new T.Mesh(geometry,material))
  function resize(w,h,ox,oy,artW,ratio) {
    const scale=artW/1672
    const left=planet ? Math.max(0, Math.floor(ox+scale*580)) : 0
    const top=planet ? Math.max(0, Math.floor(oy+scale*444)) : 0
    const width=Math.max(1,w-left), height=Math.max(1,h-top)
    Object.assign(canvas.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'})
    uniforms.crop.value.set((left-ox)/scale,(top-oy)/scale,width/scale,height/scale)
    renderer.setSize(Math.ceil(width*ratio),Math.ceil(height*ratio),false)
  }
  function draw(seconds) {
    if (!painting.image || context.isContextLost()) return
    uniforms.cycle.value=seconds/30
    renderer.render(scene,camera)
  }
  function dispose() {
    geometry.dispose()
    painting.dispose()
    material.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return {resize,draw,dispose}
}
