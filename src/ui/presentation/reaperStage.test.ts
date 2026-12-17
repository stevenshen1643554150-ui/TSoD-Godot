import { expect, it } from 'vitest'
import { casterLift, casterScale } from './SpecialDefeatVisual'
import { reaperPose } from './ScytheDefeatVisual'
import { defeatSounds } from './battleAudio'
import { defeatDuration, defeatStage, defeatSlashLine, pacedDefeat } from './defeat'

it('七连斩抬牌为上沿放大预留空间，极窄场景不反向下移', () => {
  for (const height of [64, 130, 320, 480]) {
    const inset = height * (casterScale - 1) / 2
    for (const top of [0, 17, 61, 110, 480]) {
      const lift = casterLift({ top, height })
      expect(lift).toBeGreaterThanOrEqual(0)
      expect(lift).toBeLessThanOrEqual(90)
      if (top < inset + 4) expect(lift).toBe(0)
      else expect(top - lift - inset).toBeGreaterThanOrEqual(3.999)
    }
  }
  expect(casterLift({top:300,height:180})).toBe(90)
})

it('单个斩杀聚焦中央，同时斩杀各占独立位置', () => {
  for (const [width, height] of [[844,390],[390,844],[1024,768],[1440,810],[2560,1080]]) {
    for (const x of [width*.08,width*.54]) for (const y of [height*.12,height*.91]) {
      for (const slash of [false,true]) for (const count of [1,2,3,4]) for(let slot=0;slot<count;slot++) {
        const {style:pose,dx,dy,scale} = defeatStage({x,y},23,{width,height},slot,count,slash)
        const cx = parseFloat(pose['--finish-x'])
        const cy = parseFloat(pose['--finish-y'])
        const size = parseFloat(pose['--portrait-size'])
        expect(cx+dx).toBeCloseTo(x)
        expect(cy+dy).toBeCloseTo(y)
        expect(size*scale).toBeCloseTo(23)
        expect(size).toBeGreaterThanOrEqual(23)
        if (count === 1) expect([cx,cy]).toEqual([width/2,height/2])
        for(let i=0;i<slot;i++) {
          const other = defeatStage({x,y},23,{width,height},i,count,slash)
          expect(Math.max(Math.abs(cx-other.x),Math.abs(cy-other.y))).toBeGreaterThan(size)
        }
        expect(Math.min(cx,cy,width-cx,height-cy)).toBeGreaterThan(size/2)
      }
    }
  }
})

it('蓄力、挥镰和切开的声音按播放速度缩放，关闭动效只播一次命中', () => {
  for (const factor of [.25,.5,1]) {
    const ms = defeatDuration('scythe')*factor
    const audio = defeatSounds('scythe',ms)
    expect(audio.map(sound=>sound.position)).toEqual([0,ms*.54-147,ms*.54])
    expect(audio[1].tone).toBe('scythe-rush')
    expect(audio[2].tone).toBe('scythe-impact')
  }
  expect(defeatSounds('scythe',0)).toEqual([{tone:'scythe-impact',position:0}])
})


it('挥砍由肩部带动，手和刀刃相对前臂保持固定', () => {
  const distance = ([x,y]: number[], [u,v]: number[]) => Math.hypot(u-x,v-y)
  const hit = reaperPose(0)
  const raised = reaperPose(-1)
  expect(raised.grip[1]).toBeLessThan(-85)
  expect(raised.edge[1]).toBeLessThan(-225)
  expect(reaperPose(1).edge[1]).toBeGreaterThan(120)
  expect(raised.angle - reaperPose(1).angle).toBeCloseTo(200)
  expect(reaperPose(-.5).edge[1]).toBeLessThan(raised.edge[1])
  expect(distance(hit.grip, hit.edge)).toBeGreaterThan(300)
  // Only the cutting interval is vertical. The backswing passes above
  // the hood and the follow-through carries on around the shoulder.
  for(let i=-7;i<8;i++) {
    const [x,y] = reaperPose(i/32).edge
    const [nextX,nextY] = reaperPose((i+1)/32).edge
    expect(nextY-y).toBeGreaterThan(Math.abs(nextX-x))
  }
  expect(hit.edge).toEqual([0,0])
  for (let i=-32;i<=32;i++) {
    const { grip, edge } = reaperPose(i/32)
    expect(distance([480,-10],grip)).toBeCloseTo(distance([480,-10],hit.grip))
    expect(distance(grip,edge)).toBeCloseTo(distance(hit.grip,hit.edge))
    expect(distance([480,-10],edge)).toBeCloseTo(distance([480,-10],hit.edge))
  }
  expect(distance(reaperPose(-1).grip,reaperPose(1).grip)).toBeGreaterThan(150)
})

it('常规和加速演出均保留斩杀节奏，关闭动画时不等待', () => {
  const finishes = ['slash','burst','card-beam','skill-beam','scythe','virgo','black-hole','mordred'] as const
  for (const factor of [1,.69,.38]) {
    const times = finishes.map(style=>pacedDefeat(defeatDuration(style),factor))
    expect(times).toEqual([...times].sort((a,b)=>a-b))
    expect(new Set(times).size).toBe(finishes.length)
    expect(Math.min(...times)).toBeGreaterThanOrEqual(2000)
    expect(Math.max(...times)).toBeLessThanOrEqual(5000)
    expect(pacedDefeat(defeatDuration('mordred',true),factor)).toBeGreaterThan(2000)
  }
  expect(pacedDefeat(defeatDuration('scythe'),0)).toBe(0)
})

it('多人斩杀各自从画面分区内穿过头像，不横穿其他分区', () => {
  for (const [width,height] of [[1440,810],[390,844],[568,320],[1600,540]]) {
    for (const count of [2,3,4]) for (let i=0;i<count;i++) {
      const bounds = { width,height }
      const target = defeatStage({ x:0,y:0 },23,bounds,i,count,true)
      const line = defeatSlashLine(target,bounds,count)
      const dx = target.x-line.left, dy = line.top-target.y
      expect(dx).toBeGreaterThan(target.portrait/2)
      expect(dx).toBeLessThan(width/(count === 2 && height > width ? 2 : 4))
      expect(dy).toBeLessThan(height/(count === 2 && height <= width ? 2 : 4))
      expect(2*Math.hypot(dx,dy)).toBeCloseTo(line.width)
    }
  }
})

it('三名牌手同时阵亡，单人一方保留在原来那一排的中央', () => {
  for (const singleTop of [true,false]) {
    const targets = [0,1,2].map(i => defeatStage({ x:0,y:0 },23,{ width:1440,height:810 },i,3,true,singleTop))
    expect(targets.map(({x,y})=>[x,y])).toEqual(singleTop
      ? [[720,202.5],[360,607.5],[1080,607.5]]
      : [[360,202.5],[1080,202.5],[720,607.5]])
  }
})

