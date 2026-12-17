import type { TeamMode } from '../data/onlineTeam'
export type TeamQueueEntry = {
  accounts: readonly [string] | readonly [string, string]
  joinedAt: number
  aiPartner?: true
  allowComputer?: true
}

type Team = {
  accounts: readonly [string | null, string | null]
  entries: readonly TeamQueueEntry[]
  joinedAt: number
}

type Pairing = readonly [Team, Team]

const mixedTeamWaitMs = 10_000
const computerTeamWaitMs = 20_000

function formTeams(entries: readonly TeamQueueEntry[]): Team[] {
  const teams: Team[] = []
  const singles: TeamQueueEntry[] = []
  for (const entry of [...entries].sort((a, b) => a.joinedAt - b.joinedAt)) {
    if (entry.accounts.length === 2 || entry.aiPartner) {
      teams.push({ accounts: [entry.accounts[0], entry.accounts[1] ?? null], entries: [entry], joinedAt: entry.joinedAt })
    } else {
      singles.push(entry)
    }
  }
  for (let index = 1; index < singles.length; index += 2) {
    const first = singles[index - 1]
    const second = singles[index]
    teams.push({ accounts: [first.accounts[0], second.accounts[0]], entries: [first, second], joinedAt: second.joinedAt })
  }
  return teams.sort((a, b) => a.joinedAt - b.joinedAt)
}

function acceptsMixedOpponent(team: Team, now: number) {
  return team.entries.every(entry => entry.allowComputer === true && now - entry.joinedAt >= mixedTeamWaitMs)
}

// Each pairing consumes complete parties. Match two human teams first, then
// consider mixed teams, and fill remaining eligible entries with two bots.
export function pairTeamQueue(entries: readonly TeamQueueEntry[], mode: TeamMode, now: number): Pairing[] {
  const teams = formTeams(entries)
  const paired = new Set<Team>()
  const result: Pairing[] = []
  const match = (left: Team, right: Team) => {
    paired.add(left)
    paired.add(right)
    result.push([left, right])
  }
  const human = teams.filter(team => team.accounts[1] !== null)
  if (mode === 'ai') return teams.map(team => [team, { accounts: [null, null], entries: [], joinedAt: now }])
  for (let index = 1; index < human.length; index += 2) match(human[index - 1], human[index])
  if (mode !== 'casual') return result
  const mixed = teams.filter(team => team.accounts[1] === null)
  for (const team of mixed) {
    const opponent = human.find(candidate => !paired.has(candidate) && acceptsMixedOpponent(candidate, now))
    if (opponent) match(team, opponent)
  }
  const readyMixed = mixed.filter(team => !paired.has(team) && acceptsMixedOpponent(team, now))
  for (let index = 1; index < readyMixed.length; index += 2) match(readyMixed[index - 1], readyMixed[index])
  for (const team of teams) {
    if (!paired.has(team) && team.entries.every(entry => entry.allowComputer && now - entry.joinedAt >= computerTeamWaitMs)) {
      match(team, { accounts: [null, null], entries: [], joinedAt: now } as Team)
    }
  }
  return result
}
