// Offline turbulent density fields. Rows share geometry so a hot plume
// can cool to ash without a change of silhouette.
import sharp from 'sharp'
import {fileURLToPath} from 'node:url'
const size=160,frames=12,width=size*frames
const rows=[
  ['7f2142','d93728','ff7f22','ffde69','fffbd4'],
  ['332a3f','5a485c','947479','c9b4a1','ffe3c3'],
  ['044251','107258','7fb831','d7ff70','fffed2'],
  ['273f95','428aca','7be0fc','c8f7ff','ffffff'],
  ['392834','754935','ac7656','d6ac80','fff0c8'],
].map(row=>row.map(hex=>Buffer.from(hex,'hex')))
const data=Buffer.alloc(width*size*rows.length*4)
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,k)=>a+(b-a)*k
function smooth(x){x=clamp(x);return x*x*(3-2*x)}
function hash(x,y){
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)
  h=Math.imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)/4294967296
}
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),k=smooth(x-i)
  return mix(mix(hash(i,j),hash(i+1,j),k),mix(hash(i,j+1),hash(i+1,j+1),k),smooth(y-j))
}
function turbulence(x,y){
  return .54*noise(x,y)+.26*noise(2.1*y,-2.1*x)+.13*noise(4*x,4*y)+.07*noise(9*x,9*y)
}
for(let frame=0;frame<frames;frame++){
  const t=frame/(frames-1)
  for(let i=0;i<size*size;i++){
    const x=(i%size+.5)*2/size-1,y=(Math.floor(i/size)+.5)*2/size-1
    const radius=Math.hypot(x,y)
    if(radius>.99)continue
    const angle=Math.atan2(y,x)+.63*t*(1-radius)
    const u=radius*Math.cos(angle)*3.1+11,v=radius*Math.sin(angle)*3.1+t*1.42
    const curl=turbulence(u-10,v)
    const f=turbulence(u+1.6*curl,v+.55*curl)
    const density=1-radius*1.28+(f-.5)*1.12-.33*t
    const opacity=smooth(density*4.4)*smooth((.99-radius)*9)
    const heat=clamp(.17+.71*density+.33*(curl-.5)-.12*y+.13*smooth((f-.52)*14))
    for(let row=0;row<rows.length;row++){
      const ramp=rows[row],k=heat*3.999,l=Math.floor(k)
      const offset=4*((row*size+Math.floor(i/size))*width+frame*size+i%size)
      for(let j=0;j<3;j++)data[offset+j]=mix(ramp[l][j],ramp[l+1][j],k-l)
      data[offset+3]=255*opacity
    }
  }
}
await sharp(data,{raw:{width,height:size*rows.length,channels:4}}).webp({quality:92,alphaQuality:94})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/thermal.webp',import.meta.url)))
