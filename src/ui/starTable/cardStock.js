import { T } from './model.js'

// The same physical edge is shared by both sides of the print. No card ID,
// artwork or ownership enters this pass, including for hidden opponents.
function outline(path, inset, corner) {
  const x = 1.5-inset, y = 2-inset
  const cut = Math.max(.035,corner-inset*.43)
  path.moveTo(-x+cut,y)
  path.lineTo(x-cut,y)
  path.lineTo(x,y-cut)
  path.lineTo(x,-y+cut)
  path.lineTo(x-cut,-y)
  path.lineTo(-x+cut,-y)
  path.lineTo(-x,-y+cut)
  path.lineTo(-x,y-cut)
  path.closePath()
  return path
}

export function createCardStock(renderer, finish) {
  const cut = Math.max(.09,Math.min(.24,(finish?.slot ?? .07)*2.3))
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1.5,1.5,2,-2,.1,20)
  const frame = new T.Group()
  scene.add(frame)
  const enamel = finish?.rim ?? 0x37536e
  const metal = finish?.gold ?? 0xb9e8ff
  const base = new T.Color(enamel).multiplyScalar(.24)
  function rim(a,b,depth,z,color,bevel) {
    const shape = outline(new T.Shape(),a,cut)
    shape.holes.push(outline(new T.Path(),b,cut))
    const geo = new T.ExtrudeGeometry(shape,{
      depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,
    })
    const mat = new T.MeshPhongMaterial({color,specular:0x878691,shininess:27})
    const strip = new T.Mesh(geo,mat)
    strip.position.z=z
    frame.add(strip)
  }
  rim(.019,.094,.084,-.12,base,.012)
  rim(.016,.095,.014,-.044,metal,.008)
  rim(.021,.079,.03,-.025,enamel,.014)
  rim(.041,.059,.009,.009,metal,.005)
  const key = new T.DirectionalLight()
  key.position.set(-2,4,3)
  const bounce = new T.DirectionalLight(0x9ec9ff,1.26)
  bounce.position.set(4,-2,1)
  scene.add(key,bounce,new T.AmbientLight(0xffffff,1.15))
  return {
    draw({angle,light}) {
      const tilt = Math.PI*angle/180
      camera.position.set(0,-8*Math.sin(tilt),8*Math.cos(tilt))
      camera.lookAt(0,0,0)
      // The occupied area stays 3:4 regardless of the projection. The rear
      // layers are allowed to come forward inside the lower lip.
      const rise = .14*Math.sin(tilt)
      frame.scale.y = (1-rise/4)/Math.cos(tilt)
      frame.position.y = rise*.5/Math.cos(tilt)
      key.color.set([0xfff8ec,0xffbd83,0x959fff][light])
      key.intensity = [2.4,2.7,1.7][light]
      renderer.render(scene,camera)
    },
    dispose() {
      for (const mesh of frame.children) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
