import { previewBytes, subscribePreviewBytes } from './idleImages'
import { useState, useSyncExternalStore } from 'react'
import { useLanguage } from './language'
import { choosePerformance, releaseIdle, usePolicy, type Mode, type Options } from './performancePolicy'
import { clearArtworkRecord } from './onlineArtworkCache'
import './performance.css'

const modes = [
  ['smart','智能','Smart'], ['ultra','极致画质','Ultra'], ['balanced','均衡','Balanced'],
  ['fast','流畅','Performance'], ['eco','省电','Battery saver'],
] as const
const switches = [
  ['cards','后台预加载卡绘','Preload card art'],
  ['effects','预加载战斗特效','Preload effects'],
  ['rehearsal','预演主要动作','Rehearse actions'],
  ['originals','保留最近的高清原画','Keep last full artwork'],
  ['guardians','桌面摆件动画','Table animations'],
  ['lighting','动态光影','Dynamic lighting'],
  ['particles','精细粒子','Detailed particles'],
  ['cleanup','自动释放旧主题素材','Release old theme assets'],
] as const

export function PerformanceSettings() {
  const en = useLanguage() === 'en'
  const text = (cn:string, english:string) => en ? english : cn
  const p = usePolicy()
  const bytes = useSyncExternalStore(subscribePreviewBytes, previewBytes, previewBytes)
  const [notice, setNotice] = useState('')
  function update(value: Mode | Partial<Options>) {
    setNotice('')
    choosePerformance(value)
  }
  return <div className="perf-options">
    <label>{text('性能模式','Performance mode')}
      <select value={p.mode} onChange={e => update(e.target.value as Mode)}>
        {modes.map(([id,zh,eng]) => <option key={id} value={id}>{text(zh,eng)}</option>)}
      </select>
    </label>
    {p.mode === 'smart' && <p role="status">{p.stressed
      ? text('检测到持续掉帧，已减轻后台加载和特效。','Sustained frame drops. Background work and effects reduced.')
      : text('根据设备和帧间隔自动调整，手动修改的项目优先。','Adapts to device and frame times. Manual overrides take priority.')}</p>}
    {p.customized && <button className="lobby-button quiet" type="button" onClick={() => update(p.mode)}>{text('恢复此模式默认值','Reset mode defaults')}</button>}
    <details>
      <summary>{text('自定义性能','Customize performance')}</summary>
      <label>{text('卡绘预览缓存','Card preview cache')}
        <select value={p.memory} onChange={e => update({memory:Number(e.target.value) as Options['memory']})}>
          {[0,8,24,48].map(n => <option key={n} value={n}>{n ? n+' MiB' : text('关闭','Off')}</option>)}
        </select>
      </label>
      <label>{text('特效目标帧率','Effect frame target')}
        <select value={p.fps} onChange={e => update({fps:Number(e.target.value) as Options['fps']})}>
          <option value="60">60 FPS</option><option value="30">30 FPS</option>
        </select>
      </label>
      <label>{text('大厅动态背景','Hall animation')}
        <select value={p.hall} onChange={e => update({hall:Number(e.target.value) as Options['hall']})}>
          {[0,15,30,60].map(n => <option key={n} value={n}>{n ? n+' FPS' : text('静态','Static')}</option>)}
        </select>
      </label>
      <label>{text('渲染分辨率','Render resolution')}
        <select value={p.resolution} onChange={e => update({resolution:e.target.value as Options['resolution']})}>
          <option value="low">{text('降低','Low')}</option><option value="auto">{text('自动','Auto')}</option><option value="high">{text('高清','High')}</option>
        </select>
      </label>
      {switches.map(([id,zh,eng]) => <label key={id}>{text(zh,eng)}
        <input type="checkbox" checked={p[id]} onChange={e => update({[id]:e.target.checked})}/>
      </label>)}
    </details>
    <label>{text('预览缓存估算','Estimated preview cache')}<b>{(bytes / 1048576).toFixed(1)} / {p.memory} MiB</b></label>
    <p>{text('关闭后台预加载后仍优先准备即将显示的卡绘。缓存上限只计算主动保留的预览图。','Upcoming cards keep priority. The cache limit only covers retained previews.')}</p>
    <div className="perf-tools">
      <button type="button" className="lobby-button" onClick={() => {
        releaseIdle()
        setNotice(text('已停止当前预加载并释放闲置引用，实际回收由浏览器决定。','Idle references released. The browser manages reclamation.'))
      }}>{text('释放闲置内存','Release idle memory')}</button>
      <button type="button" className="lobby-button" onClick={() => {
        releaseIdle()
        setNotice(clearArtworkRecord() ? text('已清理游戏管理的素材记录。浏览器网络缓存仍保留。','Game asset records cleared. Browser HTTP cache retained.') : text('无法访问本地存储。','Local storage unavailable.'))
      }}>{text('清理本地素材记录','Clear asset records')}</button>
    </div>
    {notice && <p role="status">{notice}</p>}
  </div>
}
