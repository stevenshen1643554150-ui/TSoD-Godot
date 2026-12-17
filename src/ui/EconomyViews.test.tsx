import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { lotteryPacks, lotteryPool, readEconomy } from '../data/economy'
import { displayCardName, displayPack } from './cardLanguage'
import { BackpackScreen, LotteryScreen } from './EconomyViews'
import { currentLanguage, setLanguage, t } from './language'

it('uses English for every draw pack, collection count, prize name, and validation message', () => {
  const previous = currentLanguage()
  try {
    setLanguage('en')
    const economy = readEconomy(undefined, { getItem: () => null })
    const markup = renderToStaticMarkup(<LotteryScreen economy={economy} draw={async () => []}
      drawWithTicket={async () => []} persistPacks={false} />)
    expect(markup).not.toMatch(/\p{Script=Han}/u)
    expect(markup).toContain('Minions: 0/')
    expect(markup).toContain('Action Cards: 0/')
    expect(markup).toContain('Draw Ten')
    expect(markup).toContain('Use 1 New Card Ticket')
    expect(markup).toContain('player skins 3%, plaza trails 3.5%, avatar frames 3.5%, and cards 90%')
    expect(markup.match(/class="trail-preview"/g)).toHaveLength(18)
    expect(markup.match(/data-avatar-frame=/g)).toHaveLength(18)
    expect(markup.match(/data-avatar-frame="[^"]+"[^>]*><span class="avatar-frame-art"/g)).toHaveLength(18)
    const backpack = renderToStaticMarkup(<BackpackScreen economy={economy} openLottery={() => {}} equip={async () => {}} />)
    expect(backpack).toContain('Go to Card Draw')
    expect(backpack).not.toMatch(/\p{Script=Han}/u)
    expect(backpack.match(/class="trail-preview"/g)).toHaveLength(18)
    expect(backpack.match(/data-avatar-frame=/g)).toHaveLength(18)
    expect(backpack.match(/class="cosmetic-set-label"/g)).toHaveLength(8)
    expect(backpack.indexOf('data-avatar-frame="rainbow"')).toBeLessThan(backpack.indexOf('data-avatar-frame="sun"'))
    for (const pack of lotteryPacks) expect(markup).toContain(displayPack(pack))
    for (const entry of lotteryPool(lotteryPacks)) {
      expect(displayCardName(entry.name, entry.id), entry.id).not.toMatch(/\p{Script=Han}/u)
    }
    expect(displayCardName('茶和歌', 'classic-as')).toBe('Sawaka')
    for (const message of ['只能单抽或十连。', '至少选择三个卡包。', '金币不足。', '奖池信息有误。', '抽奖失败。']) {
      expect(t(message)).not.toMatch(/\p{Script=Han}/u)
    }
  } finally { setLanguage(previous) }
})
