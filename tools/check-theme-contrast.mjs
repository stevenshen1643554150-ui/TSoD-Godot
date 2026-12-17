import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const themes = [...readFileSync(join(root, 'src/ui/themes/uiTheme.ts'), 'utf8').matchAll(/id: '([^']+)'/g)]
  .map(([, id]) => id)
const styles = [...readFileSync(join(root, 'src/main.tsx'), 'utf8').matchAll(/import '(\.\/[^']+\.css)'/g)]
  .map(([, file]) => '<link rel="stylesheet" href="../src/' + file.slice(2) + '">').join('')
const terms = '<dl class="preview-keywords"><div><dt>休眠</dt><dd>减少一层休眠。</dd></div></dl>'
const card = '<small>次元召唤</small><h3>唐森</h3><p>攻击 7 · 生命 7</p><p>每当此随从唤醒后</p>' + terms
const arcade = (game, content) => `<section class="arcade-dock" data-surface="arcade ${game}">
  <header class="arcade-dock-header"><strong>小游戏</strong><button class="lobby-button quiet">−</button><button class="lobby-button quiet">×</button></header>
  <div class="arcade-dock-body"><section class="arcade" data-arcade-game="${game}">
    <nav class="arcade-tabs"><button class="lobby-button accent">老虎机</button><button class="lobby-button">猜拳大乱斗</button><button class="lobby-button">二十一点</button></nav>
    <div class="arcade-layout">${content}</div>
  </section></div><p class="arcade-dock-error">暂时无法结算。</p>
</section>`
const stake = '<input class="arcade-stake" value="100" data-contrast-text>'
const balance = '<p class="arcade-balance"><strong class="coin-balance">706,184</strong></p>'
const missions = `<aside class="lobby-panel lobby-missions" data-surface="missions">
  <h2>当前任务</h2><p class="muted mission-timing">北京时间 00:00 刷新</p>
  <div class="lobby-mission"><div><small>每日任务 · 400 金币</small><strong>使用 10 张牌</strong>
    <small class="mission-progress">0 / 10</small></div><button class="lobby-button quiet">替换</button></div>
  <p class="muted mission-timing">今天可替换 1 项任务</p><p class="profile-error">替换失败。</p>
  <button class="lobby-button arcade-entry">小游戏</button>
</aside>`
const plazaTable = `<section class="online-walkable-plaza"><article class="lobby-panel plaza-table-panel" data-surface="plaza table">
  <h2>AI桌3 · 对局中</h2><ul class="online-seats"><li>
    <div class="plaza-seat-label"><small>座位一</small><strong>小奈酱（AI）</strong></div>
    <div class="plaza-seat-stats"><span data-contrast-text>生命 38</span><span data-contrast-text>牌堆 16</span></div>
  </li></ul><p>第 5 轮</p><dl class="plaza-wager-teams"><div><dt>A 队</dt><dd>小奈酱</dd></div></dl>
  <button class="lobby-button quiet">走到桌边观战</button>
</article></section>`
const roundTable = `<section class="online-walkable-plaza">
  <article class="lobby-panel online-card plaza-table-panel four-symbol-preparation" data-round-table="true"
    data-surface="round table setup" style="position:static;width:268px;max-height:none">
    <header class="plaza-panel-heading"><h2>阿瓦隆：圆桌密议</h2><button class="lobby-button quiet">起立</button></header>
    <p class="round-table-preparation-info"><strong>已入座 1/5</strong><span data-contrast-text>空位将在开局时由 AI 补齐。</span></p>
    <section class="round-table-setup">
      <label class="round-table-setup-size"><strong>对局人数</strong><select data-contrast-text><option>5 人</option></select></label>
      <dl class="round-table-setup-roster"><div><dt>王庭 · 3</dt><dd>梅林 · 帕西维尔 · 忠臣</dd></div>
        <div><dt>暗盟 · 2</dt><dd>莫甘娜 · 刺客</dd></div></dl>
      <fieldset class="round-table-setup-options"><legend data-contrast-text>可选角色和能力</legend>
        <label><input type="checkbox" disabled><span data-contrast-text>莫德雷德</span></label>
        <label><input type="checkbox" checked><span data-contrast-text>奥伯伦</span></label>
        <label><input type="checkbox"><span data-contrast-text>兰斯洛特</span></label>
        <label><input type="checkbox" disabled><span data-contrast-text>湖中仙女 <small>8 人起</small></span></label>
      </fieldset>
      <details class="round-table-setup-notes" open><summary data-contrast-text>角色说明</summary>
        <ul><li data-contrast-text><strong>忠臣</strong> 通过提名、投票和远征帮助王庭。</li></ul></details>
    </section>
    <div class="online-actions"><button class="lobby-button accent">开局</button></div>
    <ul class="online-seats"><li><div class="plaza-seat-label"><small>1 号座</small><strong>对局玩家</strong></div><strong>已入座</strong></li></ul>
  </article></section>`
const lottery = `<main class="lobby lottery-lobby" data-lobby-screen="lottery">
  <aside class="lottery-dock" data-surface="lottery settings">
    <div class="lottery-dock-body">
      <fieldset class="lottery-ticket"><legend data-contrast-text>新卡券 · 0 张</legend>
        <label data-contrast-text>选择卡包<select data-contrast-text><option>次元召唤</option></select></label>
        <button class="lobby-button accent" disabled>使用 1 张新卡券</button>
      </fieldset>
      <fieldset class="lottery-packs"><legend data-contrast-text>抽奖卡包</legend>
        <div class="lottery-pack-options"><label data-contrast-text><input type="checkbox" checked>次元召唤</label>
          <label data-contrast-text><input type="checkbox">粤朋克</label></div>
      </fieldset>
      <details class="lottery-pack-progress" open><summary data-contrast-text>各卡包持有进度</summary>
        <ul><li><strong>次元召唤</strong><small>持有 20/30 张</small></li></ul></details>
      <details class="lottery-odds" open><summary data-contrast-text>抽取概率</summary><p>牌手皮肤 3%</p></details>
      <details class="lottery-pack-progress lottery-cosmetic-pool"><summary data-contrast-text>抽奖装饰一览</summary></details>
    </div>
    <div class="lottery-actions"><button class="lobby-button">抽取一次</button>
      <button class="lobby-button accent" disabled>十连抽</button></div>
  </aside>
</main>`
const readingPanels = `<main class="lobby lobby-page" data-lobby-screen="dev">
  <section class="lobby-panel dev-panel account-console" data-surface="account console">
    <h2>账户控制台</h2>
    <div class="account-console-command"><form class="deck-buttons">
      <label data-contrast-text>目标账户<select data-contrast-text><option>本地玩家</option></select></label>
      <label data-contrast-text>账户命令<input data-contrast-text value="show" placeholder="grant gold 1000"></label>
      <button class="lobby-button" disabled>执行命令</button>
      <button class="lobby-button quiet">查看账户</button>
    </form></div>
    <p class="muted"><code data-contrast-text>help</code> 查看用法</p>
    <fieldset><legend data-contrast-text>联机对局控制台密码</legend><form class="deck-buttons">
      <label data-contrast-text>更换密码<input type="password"></label>
      <button class="lobby-button" disabled>保存密码</button>
    </form></fieldset>
  </section>
</main><main class="lobby lobby-page settings-page" data-lobby-screen="settings">
  <section class="lobby-panel settings-panel appearance-settings" data-surface="theme picker">
    <div class="appearance-heading"><h2>界面风格</h2><span role="status" data-contrast-text>切换中…</span>
      <button class="appearance-option appearance-random" data-contrast-text>随机</button></div>
    <div class="appearance-options">${themes.map(id => [true, false].map(selected =>
      `<button class="appearance-option" data-ui-theme-option="${id}" aria-pressed="${selected}"><span data-contrast-text>${id}</span></button>`
    ).join('')).join('')}</div>
  </section>
  <section class="lobby-panel settings-panel log-settings" data-surface="log settings">
    <h2>日志显示事件</h2>
    <div class="experiment-controls"><button class="lobby-button quiet">显示全部事件</button>
      <button class="lobby-button accent" disabled>保存日志设置</button></div>
    <details><summary data-contrast-text>回合与胜负 · 1/5</summary></details>
    <details open><summary data-contrast-text>随从与状态 · 7/13</summary>
      <div class="log-settings-types"><label data-contrast-text><input type="checkbox" checked>随从入场</label>
        <label data-contrast-text><input type="checkbox">随从退场</label></div>
    </details>
  </section>
</main>`
const actionPanels = `<main class="game">
  <div class="battle-layout">
    <section class="orders-details" data-surface="unit actions">
      <div class="drawer unit-drawer">
        <button aria-disabled="false"><span data-contrast-text class="unit-action-label">攻击</span>
          <b data-contrast-text>0/1</b><small>1 能量</small></button>
        <button aria-disabled="true"><span data-contrast-text class="unit-action-label">入场</span>
          <small>随从已经在场。</small></button>
      </div>
    </section>
    <section class="orders-details" data-surface="hand actions">
      <div class="drawer card-prompt"><details open>
        <summary><strong>请选择高亮目标</strong><span data-contrast-text>详情</span></summary>
        <p>抽一张牌</p>
      </details></div>
    </section>
  </div>
</main><main class="game team-battle">
  <div class="team-action-details" data-surface="team hand actions">
    <aside class="team-target-hint drawer">
      <header><strong>晨钟</strong><button class="lobby-button quiet">传递</button></header>
      <p class="team-target-instruction">再次点击这张牌，或将牌拖出手牌区以使用。</p>
    </aside>
  </div>
</main>`
const fixture = `${actionPanels}${readingPanels}<main class="lobby lobby-home">${missions}</main>${lottery}<main class="lobby">${plazaTable}${roundTable}
  <section class="card-details lobby-panel" data-surface="collection">
    <h2>军官芙提雅</h2><p>以<button class="related-card-keyword">卫兵</button>替换随从。</p>${terms}
  </section>
  <dialog open class="related-card-dialog" data-surface="derived">
    <div class="related-card-inner">
      <header class="panel-heading"><h2>卫兵</h2></header>
      <ul class="related-card-list"><li class="card-surface card-unit">${card}</li>
        <li class="card-surface card-cipher" data-card-tone="cipher">${card}</li></ul>
    </div>
  </dialog>
  <dialog open class="keyword-dialog lobby-panel" data-surface="glossary">
    <section><header class="panel-heading"><h2>关键词说明</h2></header>${terms}</section>
  </dialog>
  <div class="card-preview card-surface unit-preview" data-card-tone="jade" data-surface="battle preview">
    <div class="preview-label"><small>随从</small><strong>唐森</strong></div>
    <div class="preview-art"></div><p>每当此随从唤醒后</p>${terms}<p class="unit-influences">受影响 · 沉默</p>
  </div>
  <div class="discard-panel"><section class="discard-details" data-surface="discard">
    <h3>听候指示 <small>密文</small></h3><p>每当你受到伤害时</p>${terms}
  </section></div>
  <div class="plaza-toast" data-surface="notification"><div class="plaza-toast-content"><strong>广场下注结算</strong>
    <span>获得 110 金币</span></div><button type="button" class="lobby-button quiet">×</button></div>
  ${arcade('slots', `<div class="arcade-stage"><p class="arcade-result">未中奖 · 返还 0 金币</p></div>
    <form class="arcade-controls">${balance}<label class="arcade-stake-label" data-contrast-text>下注</label>${stake}
      <button class="lobby-button accent">转动</button><dl class="arcade-payouts"><div><dt>幸运七</dt><dd>×139</dd></div>
      <div><dt>普通三同</dt><dd>×25</dd></div><div><dt>恰好两同</dt><dd>×3.1</dd></div><div><dt>返还率</dt><dd>95%</dd></div></dl>
      <p class="reason arcade-action-error">下注金额不足。</p></form>`)}
  ${arcade('race', `<div class="arcade-stage"><div class="arcade-race"><form class="arcade-race-wager">${balance}<div>${stake}
    <button class="lobby-button arcade-race-pick">✊</button></div><button class="lobby-button accent">下注</button>
    <p class="arcade-action-error">比赛已经开始。</p></form></div><div class="arcade-race-status"><p class="arcade-result">比赛进行中</p></div></div>`)}
  ${arcade('blackjack', `<div class="arcade-stage"><div class="arcade-blackjack"><div class="arcade-dealer"><h3>庄家</h3>
    <div class="arcade-dealer-ranks"><span data-red data-contrast-text>J♥</span><span data-contrast-text>?</span></div></div>
    <div class="arcade-hands" data-split><section class="arcade-hand"><h3>手牌 1 · 20 点</h3><div class="arcade-playing-cards">
    <span class="arcade-playing-card" data-red data-contrast-text>Q♥</span><span class="arcade-playing-card" data-contrast-text>J♣</span></div>
    <small>胜利</small></section></div><small>买保险需半注</small><div class="arcade-action-row"><button class="lobby-button" disabled>加倍</button>
    <button class="lobby-button">停牌</button></div><p class="arcade-result">本局返还 200 金币</p></div></div>
    <form class="arcade-controls">${balance}<label class="arcade-stake-label" data-contrast-text>下注</label>${stake}<button class="lobby-button accent">发牌</button></form>`)}
</main><output></output>`

function measure(themeIds) {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  function rgba(color) {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
    return [red, green, blue, alpha / 255]
  }
  function blendOver([red, green, blue, alpha = 1], below) {
    return [red, green, blue].map((value, index) => value * alpha + below[index] * (1 - alpha))
  }
  function background(node) {
    if (!node) return [255, 255, 255]
    const color = rgba(getComputedStyle(node).backgroundColor)
    return (color[3] ?? 1) === 1 ? color : blendOver(color, background(node.parentElement))
  }
  function luminance(color) {
    return color.slice(0, 3).map(value => value / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
  }
  const results = []
  const text = '[data-surface] :is(h2,h3,small,strong,p,dt,dd,.related-card-keyword,.plaza-toast-content > span,.lobby-button,[data-contrast-text])'
  for (const theme of themeIds) {
    document.documentElement.dataset.uiTheme = theme
    for (const node of document.querySelectorAll(text)) {
      const surface = node.closest('[data-surface]').dataset.surface
      const style = getComputedStyle(node)
      // A plain opaque two-stop gradient hides the parent's colour entirely.
      // Test its full ramp, including intermediate shades near the text colour.
      const ramp = style.backgroundImage.match(/^linear-gradient\((?:[\d.]+deg, )?(rgb\([^)]+\)), (rgb\([^)]+\))\)$/)
      const ink = rgba(style.color)
      let backgrounds
      if (ramp) {
        const a = rgba(ramp[1]), b = rgba(ramp[2])
        backgrounds = Array.from({ length: 17 }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / 16))
      } else backgrounds = [background(node)]
      const contrast = Math.min(...backgrounds.map(backdrop => {
        const foreground = blendOver(ink, backdrop)
        const [first, second] = [luminance(foreground), luminance(backdrop)].sort((a, b) => b - a)
        return (first + .05) / (second + .05)
      }))
      results.push({ theme, surface, text: node.value || node.textContent, contrast })
      if (node.matches('input:not([type]),input[type=password],input[type=text],textarea')) {
        for (const pseudo of ['::placeholder', '::selection']) {
          if (pseudo === '::placeholder' && !node.placeholder) continue
          const state = getComputedStyle(node, pseudo)
          const base = blendOver(rgba(state.backgroundColor), background(node))
          const text = rgba(state.color)
          text[3] *= Number(state.opacity)
          const a = luminance(blendOver(text, base)), b = luminance(base)
          results.push({ theme, surface, text: (node.placeholder || node.type) + ' ' + pseudo,
            contrast: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })
        }
      }
    }
  }
  document.querySelector('output').textContent = JSON.stringify(results)
}

const dir = mkdtempSync(join(root, '.codex-theme-contrast-'))
try {
  const file = join(dir, 'index.html')
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="../src/ui/plaza.css">' +
    '<link rel="stylesheet" href="../src/ui/arcade.css"><link rel="stylesheet" href="../src/ui/profile.css">' +
    '<link rel="stylesheet" href="../src/ui/plazaMap.css"><link rel="stylesheet" href="../src/ui/online.css">' +
    '<link rel="stylesheet" href="../src/ui/economy.css">' + styles +
    '<link rel="stylesheet" href="../src/ui/four-symbol.css"><link rel="stylesheet" href="../src/ui/round-table.css">' + fixture +
    '<script>addEventListener("load",()=>(' + measure + ')(' + JSON.stringify(themes) + '))</script>')
  const browser = process.env.TSOD_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  const result = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files',
    '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(file).href],
  { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 })
  let output = result.stdout?.match(/<output>([^<]+)<\/output>/)?.[1]
  // Some Windows Edge builds return success without writing --dump-dom to
  // a pipe. Use an available Playwright installation in that case.
  if (!output && result.status === 0) {
    const require = createRequire(import.meta.url)
    let chromium
    try { chromium = require('playwright').chromium }
    catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error }
    if (chromium) {
      const app = await chromium.launch({ executablePath: browser, headless: true,
        args: ['--disable-gpu', '--allow-file-access-from-files'] })
      try {
        const page = await app.newPage()
        await page.goto(pathToFileURL(file).href)
        output = await page.locator('body > output').textContent()
      } finally { await app.close() }
    }
  }
  if (!output) throw new Error(result.error?.message || result.stderr || 'Browser returned no contrast results (status ' + result.status + ', output length ' + result.stdout?.length + ').')
  const samples = JSON.parse(output)
  if (!samples.length || new Set(samples.map(sample => sample.theme)).size !== themes.length) {
    throw new Error('Contrast results did not cover every theme.')
  }
  const failures = samples.filter(sample => sample.contrast < 4.5)
  if (failures.length) {
    for (const { theme, surface, text, contrast } of failures) {
      console.error(`${theme} / ${surface} / ${text}: ${contrast.toFixed(2)}:1`)
    }
    process.exitCode = 1
  } else console.log(`${themes.length} themes, ${samples.length} text samples, minimum contrast ${Math.min(...samples.map(sample => sample.contrast)).toFixed(2)}:1`)
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 })
}
