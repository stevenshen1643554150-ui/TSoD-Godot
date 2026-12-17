import type { PlayerId } from './events'
import type { Action, GameState } from './model'
import { sameSide } from './teamBattle'

type Estimate = { visits: number; total: number }
type Branch = Estimate & { position: GameState; children: Edge[] }
type Edge = Estimate & { action: Action; branch?: Branch; failed?: true }

// Each tree uses a different hypothetical deal. UCT works within a deal and
// root returns are pooled by action across deals.
export function monteCarloValues(
  roots: readonly Action[], seat: PlayerId, trials: number,
  rules: {
    sample: (index: number) => GameState
    owner: (position: GameState) => PlayerId
    moves: (position: GameState) => Action[]
    step: (position: GameState, action: Action) => GameState | undefined
    value: (position: GameState) => number
  }, maxDepth = 4,
) {
  const edge = (action: Action): Edge => ({ action, visits: 0, total: 0 })
  const estimates = roots.map((): Estimate => ({ visits: 0, total: 0 }))
  const branch = (position: GameState, actions: readonly Action[]): Branch =>
    ({ position, children: actions.map(edge), visits: 0, total: 0 })
  const trees = [branch(rules.sample(0), roots), branch(rules.sample(1), roots)]
  for (let trial = 0; trial < trials; trial++) {
    const root = trees[trial % trees.length]
    let node = root
    const path: { parent: Branch; edge: Edge }[] = []
    for (let depth = 0; depth < maxDepth; depth++) {
      const direction = sameSide(node.position, rules.owner(node.position), seat) ? 1 : -1
      let selected: Edge | undefined
      let best = -Infinity
      for (const candidate of node.children) {
        if (candidate.failed) continue
        const score = candidate.visits ? direction * candidate.total / candidate.visits +
          .65 * Math.sqrt(Math.log(node.visits + 1) / candidate.visits) : Infinity
        if (!selected || score > best) { selected = candidate; best = score }
      }
      if (!selected) break
      path.push({ parent: node, edge: selected })
      if (selected.branch) {
        node = selected.branch
        continue
      }
      const next = rules.step(node.position, selected.action)
      if (next) node = selected.branch = branch(next, rules.moves(next))
      else selected.failed = true
      break
    }
    if (!path.length) continue
    const value = rules.value(node.position)
    const estimate = estimates[root.children.indexOf(path[0].edge)]
    estimate.visits++
    estimate.total += value
    for (const { parent, edge: selected } of path) {
      parent.visits++
      selected.visits++
      selected.total += value
    }
  }
  return estimates.map(estimate => estimate.visits ? estimate.total / estimate.visits : 0)
}
