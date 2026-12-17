// Run node tools/bakeScythe.mjs. Separate rush and hit so fast playback
// can move the transient to the exact contact frame without pitch shifting.
import { writeFileSync } from 'node:fs'
const rate = 48000, tau = 2*Math.PI
let seed = 73991
const noise = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1
const decay = (t,d) => Math.exp(-t/d)
function band() {
  let a=0,b=0
  return (lo,hi) => {
    const n=noise()
    a+=(n-a)*(1-decay(tau*lo,rate))
    b+=(n-b)*(1-decay(tau*hi,rate))
    return b-a
  }
}
function bake(name,seconds,peak,voice) {
  const count=Math.round(seconds*rate)
  const data=Buffer.alloc(44+4*count)
  data.write('RIFF'); data.writeUInt32LE(data.length-8,4); data.write('WAVEfmt ',8)
  for(const [i,n] of [16,1+2*65536,rate,rate*4,4+16*65536].entries()) data.writeUInt32LE(n,16+4*i)
  data.write('data',36); data.writeUInt32LE(count*4,40)
  const channels=[new Float32Array(count),new Float32Array(count)]
  for(let i=0;i<count;i++) {
    const frame=voice(i/rate)
    channels.forEach((c,k)=>{ c[i]=frame[k] })
  }
  channels.forEach((c,k)=>{
    const direct=c.slice()
    for(let j=0;j<28;j++) {
      const lag=Math.round((.013+.123*Math.abs(noise()))*rate)
      const g=noise()*.135*decay(lag,rate*.063)
      let lp=0
      for(let i=lag;i<count;i++) {
        lp+=(direct[i-lag]-lp)*.53
        c[i]+=g*lp
      }
    }
    let low=0,sum=0,max=0,at=0
    c.forEach((v,i)=>{
      low+=(v-low)*.003
      const x=peak*Math.tanh(v-low)*Math.min(1,i/10,(count-1-i)/1400)
      sum+=x*x
      if(Math.abs(x)>max){max=Math.abs(x);at=i}
      data.writeInt16LE(Math.round(x*32767),44+4*i+2*k)
    })
    console.log(name,k,{max,peakMs:at*1000/rate,rms:Math.sqrt(sum/count)})
  })
  writeFileSync(new URL('../src/ui/'+name+'.wav',import.meta.url),data)
}
const wind=band(), edge=band(), sides=band()
bake('scythe-rush',.235,.29,t=>{
  const u=Math.min(1,t/.139), e=u*u*decay(Math.max(0,t-.139),.027)
  const air=wind(100,480+1800*u)*2.1+edge(1400,3000+6200*u)*.46
  const whistle=.18*Math.sin(tau*(185*t+1350*t*t))
  const width=sides(640,4900)*.44
  const pan=.48*Math.tanh((t-.107)*25)
  return [e*((air+whistle)*(1+pan)+width),e*((air+whistle)*(1-pan)-width)]
})
const snap=band(),body=band(),slice=band(),stereo=band()
const modes=[537,922,1477,2263,3171,4933,7181]
bake('scythe-impact',.79,.58,t=>{
  // Short hard edge followed by a descending chest note with audible harmonics.
  const phase=tau*(54*t+154*.018*(1-decay(t,.018))+28*.077*(1-decay(t,.077)))
  const weight=.98*decay(t,.104)*(Math.sin(phase)+.31*Math.sin(2*phase)+.17*Math.sin(3*phase))
  const crack=1.84*snap(950,12800)*decay(t,.016)+3.6*body(95,850)*decay(t,.059)
  const s=Math.max(0,t-.035)
  const shear=slice(1800,7800)*.88*decay(s,.046)*Math.min(1,s/.005)
  const steel=modes.reduce((v,f,j)=>v+(.095-j*.008)*Math.sin(tau*f*(t+.00044*(1-decay(t,.014)))+j)*decay(t,.096+j*.013),0)
  const side=stereo(770,6300)*.36*decay(s,.08)*Math.min(1,s/.007)
  const main=weight+crack+steel+shear
  return [main+side,main-side]
})
