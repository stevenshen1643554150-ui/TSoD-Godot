import { t } from "./language"
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { battleOnlyPlayerSkins, defaultPlayerSkin, orderPlayerSkins, pendingPlayerSkins, playerSkinArt, type PlayerSkin } from '../data/playerSkins'
import {
  compareSkinNames, matchesSkinGender, maxSkinEnglishNameLength, skinClassification, skinGenders,
  type SkinClassification, type SkinClassifications, type SkinGender,
} from '../data/playerSkinClassification'
import { useGameConfirm } from './GameConfirm'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { requestOnlinePublisher } from './requestOnlinePublisher'

const skinSorts = [['number', '编号'], ['name', '名字（拼音首字母）'], ['gender', '角色性别'], ['sexiness', '尺度（高到低）']] as const
type SkinSort = typeof skinSorts[number][0]

function SkinEnglishNameField({ name, value, edit }: {
  name: string; value: SkinClassification; edit: (next: SkinClassification) => void
}) {
  return <label>英文名
    <input aria-label={name + '的英文名'} type="text" maxLength={maxSkinEnglishNameLength}
      value={value.englishName ?? ''} spellCheck={false}
      onChange={event => edit({ ...value, englishName: event.currentTarget.value })}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
      }} />
  </label>
}

function SkinClassificationFields({ name, value, edit, invalidScore }: {
  name: string; value: SkinClassification; edit: (next: SkinClassification) => void; invalidScore: () => void
}) {
  const [scoreInput, setScoreInput] = useState<string>()
  const scoreBeforeEdit = useRef<number>(undefined)

  return <div className="pending-skin-classification">
    <label>性别
      <select aria-label={name + '的角色性别'} value={value.gender ?? ''}
        onChange={event => edit({ ...value, gender: skinGenders.find(([id]) => id === event.target.value)?.[0] })}>
        <option value="" disabled>待分类</option>
        {skinGenders.map(([gender, label]) => <option value={gender} key={gender}>{label}</option>)}
      </select>
    </label>
    <label>尺度
      <input aria-label={name + '的尺度（1–10）'} data-skin-sexiness
        type="number" min={1} max={10} step={1} required value={scoreInput ?? value.sexiness}
        onFocus={() => { scoreBeforeEdit.current = value.sexiness }}
        onChange={event => {
          const input = event.currentTarget
          setScoreInput(input.value)
          const score = input.validity.valid ? input.valueAsNumber : scoreBeforeEdit.current ?? value.sexiness
          if (score !== value.sexiness) edit({ ...value, sexiness: score })
        }}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          event.currentTarget.blur()
        }}
        onBlur={event => {
          if (!event.currentTarget.validity.valid) invalidScore()
          setScoreInput(undefined)
          scoreBeforeEdit.current = undefined
        }} />
    </label>
  </div>
}

function SkinGrid<T>({ sort, items, artwork, name, classify, renderItem }: {
  sort: SkinSort; items: readonly T[]; artwork: (item: T) => string; name: (item: T) => string
  classify: (artwork: string) => SkinClassification; renderItem: (item: T) => ReactNode
}) {
  const ordered = sort === 'number' ? items : [...items].sort((a, b) =>
    (sort === 'sexiness' ? classify(artwork(b)).sexiness - classify(artwork(a)).sexiness : 0)
    || compareSkinNames(name(a), name(b)))

  if (sort !== 'gender') return <ul className="skin-gallery-grid">{ordered.map(renderItem)}</ul>

  const groups: readonly (readonly [SkinGender | undefined, string])[] = [...skinGenders, [undefined, '待分类']]
  return <>{groups.map(([gender, label]) => {
    const members = ordered.filter(item => matchesSkinGender(classify(artwork(item)).gender, gender))
    if (gender === undefined && !members.length) return null
    return <section className="pending-skin-gender-group" key={label}>
      <h3>{label} · {members.length}</h3>
      {members.length > 0 && <ul className="skin-gallery-grid">{members.map(renderItem)}</ul>}
    </section>
  })}</>
}

export function PendingPlayerSkins({ classifications, classificationChanges, editClassification, saveClassifications }: {
  classifications: SkinClassifications; classificationChanges: SkinClassifications
  editClassification: (artwork: string, next: SkinClassification) => void; saveClassifications: () => void | Promise<void>
}) {
  const { registry, skinOrder, register, unregister, reorder, registrationStatus, sync } = usePlayerSkinRegistry()
  const { confirm } = useGameConfirm()
  const pending = pendingPlayerSkins(registry)
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState<readonly string[]>()
  const [artworkRevisions, setArtworkRevisions] = useState<Record<string, string>>({})
  const [sort, setSort] = useState<SkinSort>('number')
  const dragged = useRef<string>(undefined)
  const displayed = orderPlayerSkins(registry, draft ?? skinOrder)
  const orderChanged = displayed.some((skin, index) => skin.id !== skinOrder[index])
  const classificationChangeCount = Object.keys(classificationChanges).length
  const positions = new Map(displayed.map((skin, index) => [skin.id, index]))

  useEffect(() => {
    let closed = false
    let busy = false
    async function refreshArtwork() {
      if (busy || document.hidden) return
      busy = true
      try {
        const { revisions } = await requestOnlinePublisher<{ revisions: Record<string, string> }>({ command: 'skin-artwork-revisions' })
        if (!closed) setArtworkRevisions(current => JSON.stringify(current) === JSON.stringify(revisions) ? current : revisions)
      } catch { /* The original URLs remain usable while the local service is unavailable. */ }
      finally { busy = false }
    }
    void refreshArtwork()
    const timer = window.setInterval(refreshArtwork, 2500)
    document.addEventListener('visibilitychange', refreshArtwork)
    return () => {
      closed = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshArtwork)
    }
  }, [])

  function currentArtwork(url: string) {
    const path = url.split(/[?#]/, 1)[0]
    const filename = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1))
    const revision = artworkRevisions[filename]
    return revision ? url + (url.includes('?') ? '&' : '?') + 'tsod-art=' + encodeURIComponent(revision) : url
  }

  function move(id: string, destination: number) {
    if (destination < 0 || destination >= displayed.length || displayed[destination]?.id === id) return
    const next = displayed.map(skin => skin.id).filter(item => item !== id)
    next.splice(destination, 0, id)
    setDraft(next.some((item, index) => item !== skinOrder[index]) ? next : undefined)
    setNotice('')
  }

  async function saveOrder() {
    if (!orderChanged) return
    try {
      await reorder(displayed.map(skin => skin.id))
      setDraft(undefined)
      setNotice('已保存牌手皮肤的图鉴顺序。')
    } catch (error) { setNotice(error instanceof Error ? error.message : '无法保存图鉴顺序。') }
  }

  async function remove(skin: PlayerSkin) {
    if (!await confirm({ title: '删除「' + skin.name + '」的登记？',
      description: '原画文件会保留。目录中还有原画时，可以在待登记列表重新登记。', confirmLabel: '删除登记' })) return
    try {
      await unregister(skin.id)
      setNotice('已删除「' + skin.name + '」的登记。')
    } catch (error) { setNotice(error instanceof Error ? error.message : '删除登记失败。') }
  }

  const classify = (artwork: string) => skinClassification(artwork, classifications)
  const fieldProps = (name: string, artwork: string) => ({
    name,
    value: Object.hasOwn(classificationChanges, artwork) ? classificationChanges[artwork] : classify(artwork),
    edit: (next: SkinClassification) => { editClassification(artwork, next); setNotice('') },
  })
  const fields = (name: string, artwork: string) => {
    const props = fieldProps(name, artwork)
    return <>
      <SkinEnglishNameField {...props} />
      <SkinClassificationFields {...props} invalidScore={() => setNotice('「' + name + '」的尺度需填写 1 到 10 的整数。')} />
    </>
  }

  if (registrationStatus !== 'ready') return <section className="lobby-panel pending-skins" aria-label={t("皮肤登记")}>
    <p role="status">{registrationStatus === 'checking' ? '正在读取皮肤登记…' : '无法读取皮肤登记。'}</p>
    {registrationStatus === 'unavailable' && <button type="button" className="lobby-button quiet"
      onClick={() => void sync()}>重试读取</button>}
  </section>

  return <section className="lobby-panel pending-skins" aria-label={t("皮肤登记")}>
    <label className="pending-skin-sort">排列方式
      <select value={sort} onChange={event => {
        const next = skinSorts.find(([id]) => id === event.target.value)
        if (next) setSort(next[0])
      }}>
        {skinSorts.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {notice && <p role="status">{notice}</p>}
    <section aria-labelledby="registered-skins-heading">
    <h2 id="registered-skins-heading">已登记皮肤 · {registry.length}</h2>
    <SkinGrid sort={sort} items={displayed} artwork={skin => skin.artwork} name={skin => skin.name} classify={classify}
      renderItem={skin => {
        const index = positions.get(skin.id)!
        const art = playerSkinArt(skin.id, registry)
        return <li className="pending-skin-card" key={skin.id} draggable={sort === 'number'}
          onDragStart={event => {
            if (sort !== 'number' || event.target !== event.currentTarget) return
            dragged.current = skin.id
            event.dataTransfer.setData('text/plain', skin.id)
            event.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => { dragged.current = undefined }}
          onDragOver={event => { if (dragged.current) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' } }}
          onDrop={event => { if (dragged.current) { event.preventDefault(); move(dragged.current, index); dragged.current = undefined } }}>
          {art ? <img src={currentArtwork(art)} alt={skin.name + '原画'} loading="lazy" draggable={false} /> : <span className="missing-skin-art">原画缺失</span>}
          <strong>#{index + 1} · {skin.name}</strong><small>{skin.artwork}</small>
          {fields(skin.name, skin.artwork)}
          <div className="item-actions pending-skin-actions">
            {sort === 'number' && <><button type="button" className="lobby-button quiet" disabled={index === 0} title="向前移动"
              aria-label={skin.name + '向前移动'} onClick={() => move(skin.id, index - 1)}>←</button>
            <button type="button" className="lobby-button quiet" disabled={index === displayed.length - 1} title="向后移动"
              aria-label={skin.name + '向后移动'} onClick={() => move(skin.id, index + 1)}>→</button></>}
          {skin.id === defaultPlayerSkin ? <small>默认皮肤</small> :
            <button type="button" className="lobby-button quiet" aria-label={'删除 ' + skin.name + ' 的登记'}
              onClick={() => void remove(skin)}>删除登记</button>}
          </div>
        </li>
      }} />
    </section>
    <section aria-labelledby="pending-skins-heading">
    <h2 id="pending-skins-heading">待登记皮肤 · {pending.length}</h2>
    {pending.length ? <SkinGrid sort={sort} items={pending} artwork={skin => skin.filename}
      name={skin => skin.filename} classify={classify}
      renderItem={({ filename, url }) => <li key={filename}>
        <form className="pending-skin-card" onSubmit={async event => {
          event.preventDefault()
          const name = String(new FormData(event.currentTarget).get('name') ?? '')
          try {
            await register(filename, name)
            setNotice('已登记 ' + name.trim() + '，可在「皮肤解锁」中解锁。')
          } catch (error) { setNotice(error instanceof Error ? error.message : '登记失败。') }
        }}>
          <img src={currentArtwork(url)} alt={filename + '待登记原画'} loading="lazy" />
          <small>{filename}</small>
          <label>牌手名称<input name="name" defaultValue={filename} aria-label={filename + '牌手名称'} required maxLength={60} /></label>
          {fields(filename, filename)}
          <button type="submit" className="lobby-button accent" aria-label={'登记 ' + filename}>确认登记</button>
        </form>
      </li>} /> : <p className="muted">没有待登记的图片。</p>}
    </section>
    {battleOnlyPlayerSkins.length > 0 && <section aria-labelledby="battle-only-skins-heading">
      <h2 id="battle-only-skins-heading">对局专用皮肤</h2>
      <ul className="skin-gallery-grid">
        {battleOnlyPlayerSkins.map(skin => {
          const art = playerSkinArt(skin.id, registry)
          return <li className="pending-skin-card" key={skin.id}>
            {art && <img src={currentArtwork(art)} alt={skin.name + '原画'} loading="lazy" />}
            <strong>{skin.name}</strong>
            <SkinEnglishNameField {...fieldProps(skin.name, skin.artwork)} />
          </li>
        })}
      </ul>
    </section>}
    {(orderChanged || classificationChangeCount > 0) && <footer className="pending-skin-save">
      {orderChanged && <button type="button" className="lobby-button accent" onClick={() => void saveOrder()}>保存图鉴顺序</button>}
      {classificationChangeCount > 0 && <button type="button" className="lobby-button accent" onClick={async () => {
        try {
          await saveClassifications()
          setNotice('已保存皮肤资料。')
        } catch { setNotice('无法保存皮肤资料，修改仍保留。') }
      }}>保存皮肤资料（{classificationChangeCount}）</button>}
    </footer>}
  </section>
}
