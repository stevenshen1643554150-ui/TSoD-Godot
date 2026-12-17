import { useState } from 'react'

export type CropArtwork = { id: string; name: string; art?: string; pack?: string }

export function ArtCropPicker({ label, items, selected, choose }: {
  label: string; items: readonly CropArtwork[]; selected: string; choose: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLocaleLowerCase()
  const visible = items.filter(item => [item.name, item.id, item.pack].some(value => value?.toLocaleLowerCase().includes(keyword)))
  return <div className="art-crop-picker">
    <label>{label}
      <input type="search" value={query} placeholder="搜索名称" onChange={event => setQuery(event.currentTarget.value)} />
    </label>
    {visible.length ? <ul className="art-crop-thumbnails" aria-label={label + '缩略图'}>
      {visible.map(item => <li key={item.id}>
        <button type="button" className="lobby-button" aria-pressed={item.id === selected}
          title={item.pack ? item.pack + ' · ' + item.name : item.name} onClick={() => choose(item.id)}>
          {item.art ? <img src={item.art} alt="" loading="lazy" decoding="async" draggable={false} />
            : <span className="art-crop-placeholder" aria-hidden="true">◇</span>}
          <span>{item.name}</span>
        </button>
      </li>)}
    </ul> : <p className="muted">没有符合搜索条件的卡绘。</p>}
  </div>
}
