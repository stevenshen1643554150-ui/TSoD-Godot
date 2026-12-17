// Offline modal synthesis. Each shard keeps its own resonances across successive bounces.
import { writeFileSync } from 'node:fs'
const rate = 48000, frames = Math.round(rate * 1.32)
const channels = [new Float64Array(frames),new Float64Array(frames)]
let seed = 121547
const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
function hit(t, pan, gain, freq, decay, noise = false) {
  const pos = Math.round(t * rate)
  const length = Math.min(frames-pos, Math.ceil(decay*7*rate))
  const l = gain*Math.sqrt(1-pan), r = gain*Math.sqrt(1+pan)
  const w = Math.PI*2*freq/rate
  let a = 0, b = 0
  for(let i=0;i<length;i++){
    const u = i/rate
    let x = Math.sin(i*w)
    if(noise){
      a += (rand()*2-1-a)*Math.min(.94,w)
      b += (a-b)*Math.min(.65,w*.24)
      x = (a-b)*2
    }
    const v = x*Math.exp(-u/decay)*Math.min(1,i/6)
    channels[0][pos+i]+=l*v
    channels[1][pos+i]+=r*v
  }
}
// Window frame flex, a brief flexural chord, then fast branching cracks.
hit(0,0,.68,1650,.018,true)
hit(.001,0,.4,93,.049)
for(const f of [171,293,386,657,928,1654,3277]) hit(rand()*.002,0,.22,f,.017+rand()*.015)
for(let i=0;i<85;i++){
  const t=.006+rand()**2*.087
  hit(t,(rand()-.5)*Math.min(1.6,t*26),.17+rand()*.29,2100+rand()*10500,.0015+rand()*.005,true)
}
// Falling sheets break into a cloud of independently scattering splinters.
for(let i=0;i<310;i++){
  const late=i>172
  const t=late?.198+rand()**1.8*.63:.013+rand()**1.7*.183
  const f=780+rand()**1.48*6100+1100*t
  const pan=(rand()-.5)*Math.min(1.76,.36+t*7)
  const power=(.045+rand()**2*.22)*Math.exp(-2.87*t)
  const modes=[1,1.26+rand()*.55,2+rand()*1.25,3.3+rand()*1.3]
  let at=t
  const interval=.036+.115*rand()
  for(let bounce=0;bounce<(late?3:1);bounce++){
    const gain=power*.46**bounce
    hit(at,pan,gain*1.6,3800+rand()*8000,.0027,true)
    for(const ratio of modes){
      if(f*ratio<16800)hit(at,pan,gain/ratio,f*ratio,(.009+rand()*.043)/Math.sqrt(ratio))
    }
    at+=interval*.52**bounce
  }
}
// Short diffuse room response, with less high end in later reflections.
for(const ch of channels){
  const dry=ch.slice()
  for(let j=0;j<39;j++){
    const delay=Math.round((.009+rand()**1.4*.18)*rate)
    const gain=(rand()-.5)*.24*Math.exp(-delay/(rate*.084))
    let low=0
    for(let i=delay;i<frames;i++){
      low+=(dry[i-delay]-low)*.48
      ch[i]+=low*gain
    }
  }
}
const wav=Buffer.alloc(44+frames*4)
wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
for(const [i,n] of [16,1+2*65536,rate,rate*4,4+16*65536].entries()) wav.writeUInt32LE(n,16+4*i)
wav.write('data',36);wav.writeUInt32LE(frames*4,40)
channels.forEach((ch,k)=>ch.forEach((x,i)=>{
  const v=.36*Math.tanh(x*.56)*(.6+.4*Math.exp(-i/(rate*.048)))*Math.min(1,(frames-i)/4800)
  wav.writeInt16LE(Math.round(v*32767),44+4*i+2*k)
}))
writeFileSync(new URL('../src/ui/window-shatter.wav',import.meta.url),wav)

