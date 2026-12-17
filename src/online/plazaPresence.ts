import { plazaEntrance, plazaPosition, plazaSpawn, walkAcrossPlaza, type PlazaActor, type PlazaArea, type PlazaGuest, type PlazaPoint, type PlazaVisitor } from '../data/plazaLayout'
import type { PlayerId } from '../engine/events'
import type { PlazaGuestStatus } from '../data/plazaQueue'

const visitorLifetime = 12_000
const roamingAreas = [.23, .47, .71].flatMap(y => [.14, .5, .86].map(x => ({ x, y })))
const roamDistance = (from: PlazaPoint, to: PlazaPoint) => Math.hypot(to.x - from.x, (to.y - from.y) * .65)
const areaOf = (actor: PlazaActor) => actor.area ?? 'square'
type Visitor = { actor: PlazaActor; clone?: PlazaActor; lastSeen: number }
type Walker = { actor: PlazaActor & PlazaGuest; departure: number; nextWalk: number; games: number; assigned?: boolean; leaving?: boolean
  destination?: PlazaPoint; roamArea?: number; autonomousSeatAfter?: number
  blockedTables: Set<number> }

export function plazaAiSeatAfterGame(seat: PlayerId, winner: PlayerId | null | undefined, canPlayAgain: boolean) {
  if (!canPlayAgain) return 'exit'
  return seat === winner ? 'roam' : 'stay'
}

export function createPlazaPresence({ counts, dwell, random, avatar, departed }: {
  counts: Record<PlazaArea, number>; dwell: { min: number; max: number }; random: () => number; avatar: (used: ReadonlySet<string>) => PlazaGuest | undefined
  departed: (skin: string) => void
}) {
  const people = new Map<string, Visitor>()
  const walkers = new Map<string, Walker>()
  const controlled = (account: string) => people.get(account)?.clone ?? people.get(account)?.actor
  let sequence = 0
  const nextId = () => 'visitor-' + ++sequence
  const arrivalSpot = () => ({ x: .32 + random() * .36, y: .78 + random() * .08 })
  function chooseArea(area: PlazaArea, from?: PlazaPoint, currentArea?: number) {
    const occupancy = new Map<number, number>()
    for (const other of walkers.values()) {
      if (areaOf(other.actor) === area && other.roamArea !== undefined && !other.assigned && !other.leaving) {
        occupancy.set(other.roamArea, (occupancy.get(other.roamArea) ?? 0) + 1)
      }
    }
    const areas = roamingAreas.map((point, index) => ({ point, index, occupants: occupancy.get(index) ?? 0 }))
      .filter(({ point, index }) => index !== currentArea && (!from || roamDistance(from, point) > .22 && (from.y < .7 || point.y < .7)))
    const minimum = Math.min(...areas.map(area => area.occupants))
    const quiet = areas.filter(area => area.occupants === minimum)
    const { point, index } = quiet[Math.floor(random() * quiet.length)]
    return { index, point: { x: point.x + (random() - .5) * .08, y: point.y + (random() - .5) * .08 } }
  }
  const walk = (actor: PlazaActor, to: PlazaPoint, now: number) => {
    actor.motion = walkAcrossPlaza(plazaPosition(actor.motion, now), to,
      Math.max(now, actor.motion.start), actor.ai ? 'ai' : 'player')
  }
  const lifetime = () => 1000 * (dwell.min + random() * (dwell.max - dwell.min))
  const idleFor = () => 850 + random() * 4400
  function roam(walker: Walker, now: number) {
    const from = plazaPosition(walker.actor.motion, now)
    if (!walker.destination) {
      const { index, point } = chooseArea(areaOf(walker.actor), from, walker.roamArea)
      walker.roamArea = index
      walker.destination = point
    }
    const destination = walker.destination
    const distance = roamDistance(from, destination)
    const step = .085 + random() * .02
    const offset = distance > step ? step / distance : 1
    const to = { x: from.x + (destination.x - from.x) * offset, y: from.y + (destination.y - from.y) * offset }
    const start = now + 100 + random() * 700
    walker.actor.motion = walkAcrossPlaza(from, to, start, 'ai')
    if (offset === 1) delete walker.destination
    walker.nextWalk = walker.actor.motion.end + (offset === 1 ? idleFor() : 350 + random() * 1300)
  }
  function addWalker(start: number, area: PlazaArea) {
    const guest = avatar(new Set([...walkers.values()].map(walker => walker.actor.skin)))
    if (!guest) return
    const spawn = area === 'game-hall' ? chooseArea(area) : undefined
    const motion = spawn ? walkAcrossPlaza(spawn.point, spawn.point, start)
      : walkAcrossPlaza(plazaEntrance, arrivalSpot(), start, 'ai')
    const actor = { ...guest, id: nextId(), ai: true, area, motion }
    const walker = { actor, roamArea: spawn?.index, departure: start + lifetime(), nextWalk: motion.end + idleFor(),
      games: 0, blockedTables: new Set<number>() }
    walkers.set(actor.id, walker)
    return walker
  }
  function leaveWalker(walker: Walker, now: number) {
    walker.assigned = false
    walker.leaving = true
    walker.actor.seated = false
    walk(walker.actor, plazaEntrance, now)
  }
  function removeWalker(id: string, walker: Walker) {
    walkers.delete(id)
    departed(walker.actor.skin)
  }
  return {
    visit(account: string, identity: PlazaVisitor, now: number, spawn = plazaSpawn) {
      const previous = people.get(account)
      if (previous) {
        previous.lastSeen = now
        Object.assign(previous.actor, identity)
        if (previous.clone) Object.assign(previous.clone, identity)
      } else people.set(account, { actor: { ...identity, id: nextId(), motion: walkAcrossPlaza(spawn, spawn, now) }, lastSeen: now })
    },
    actor(account: string) { return people.get(account)?.actor },
    otherVisitor(viewer: string, actorId: string) {
      if (!people.has(viewer)) return
      for (const [account, { actor }] of people) {
        if (account !== viewer && actor.id === actorId) return account
      }
    },
    playerAccounts: () => [...people.keys()],
    controlled,
    split(account: string, now: number, anchor?: PlazaPoint) {
      const person = people.get(account)
      if (!person || person.clone) return
      const point = anchor ?? plazaPosition(person.actor.motion, now)
      if (anchor) person.actor.motion = walkAcrossPlaza(anchor, anchor, now)
      person.clone = { id: nextId(), name: person.actor.name, skin: person.actor.skin, cosmetics: person.actor.cosmetics, clone: true,
        area: person.actor.area, motion: walkAcrossPlaza(point, point, now) }
    },
    recall(account: string) {
      const person = people.get(account)
      if (person) delete person.clone
    },
    touch(account: string, now: number) {
      const person = people.get(account)
      if (person) person.lastSeen = now
    },
    move(account: string, to: PlazaPoint, now: number) {
      const actor = controlled(account)
      if (!actor) return
      walk(actor, to, now)
      return actor.motion.end
    },
    travel(account: string, area: PlazaArea, spawn: PlazaPoint, now: number) {
      const actor = controlled(account)
      if (!actor || actor.seated) return false
      if (areaOf(actor) !== area) {
        actor.area = area
        actor.motion = walkAcrossPlaza(spawn, spawn, now)
      }
      return true
    },
    stop(account: string, now: number, point?: PlazaPoint) {
      const actor = controlled(account)
      if (!actor) return
      const here = point ?? plazaPosition(actor.motion, now)
      actor.motion = walkAcrossPlaza(here, here, now)
    },
    seat(account: string, to: PlazaPoint | undefined, now: number, area?: PlazaArea) {
      const actor = people.get(account)?.actor
      if (!actor) return
      if (to) actor.motion = walkAcrossPlaza(to, to, now)
      if (to && area) actor.area = area
      actor.seated = !!to
    },
    leave(account: string) { people.delete(account) },
    availableWalkers(tableId: number) {
      return [...walkers.values()].filter(item => areaOf(item.actor) === 'square' && !item.assigned && !item.leaving && !item.blockedTables.has(tableId)).length
    },
    invite(to: PlazaPoint, now: number, tableId: number, id?: string, kind: 'invite' | 'autonomous' | 'reassign' = 'invite',
      area: PlazaArea = 'square') {
      const available = [...walkers.values()].filter(item => !item.leaving && !item.blockedTables.has(tableId) &&
        areaOf(item.actor) === area &&
        (kind === 'reassign' ? item.assigned && item.actor.id === id : !item.assigned) &&
        (kind !== 'autonomous' || now >= (item.autonomousSeatAfter ?? 0)))
      const walker = id ? available.find(item => item.actor.id === id) : available
        .sort((a, b) => {
          const distance = (actor: PlazaActor) => {
            const from = plazaPosition(actor.motion, now)
            return walkAcrossPlaza(from, to, 0).end
          }
          return distance(a.actor) - distance(b.actor)
        })[0]
      if (!walker) return
      walk(walker.actor, to, now)
      walker.assigned = true
      walker.actor.seated = false
      walker.actor.motion.end = Math.max(walker.actor.motion.start + 900, walker.actor.motion.end)
      return { actor: walker.actor, arrival: walker.actor.motion.end }
    },
    seatWalker(id: string) {
      const walker = walkers.get(id)
      if (walker) walker.actor.seated = true
    },
    moveSeatedWalker(id: string, to: PlazaPoint, now: number) {
      const walker = walkers.get(id)
      if (walker) walker.actor.motion = walkAcrossPlaza(to, to, now)
    },
    completeGame(id: string) {
      const walker = walkers.get(id)
      return walker ? ++walker.games < 2 : false
    },
    resumeWalking(id: string, now: number, blockedTable?: number, dismissed = false) {
      const walker = walkers.get(id)
      if (!walker) return
      walker.assigned = false
      walker.actor.seated = false
      if (blockedTable !== undefined) walker.blockedTables.add(blockedTable)
      if (dismissed) walker.autonomousSeatAfter = now + 10_000
      walker.departure = Math.max(now + lifetime(), walker.autonomousSeatAfter ?? 0)
      delete walker.destination
      roam(walker, now)
    },
    releaseWalker(id: string, now: number) {
      const walker = walkers.get(id)
      if (walker) leaveWalker(walker, now)
    },
    returnToQueue(id: string) {
      const walker = walkers.get(id)
      if (walker) removeWalker(id, walker)
    },
    tick(now: number, expire: (account: string) => void, open?: boolean, keepVisitor?: (account: string) => boolean) {
      for (const [account, visitor] of people) if (now - visitor.lastSeen > visitorLifetime && !keepVisitor?.(account)) {
        people.delete(account)
        expire(account)
      }
      if (!(open ?? people.size > 0)) {
        for (const [id, walker] of walkers) if (!walker.assigned) removeWalker(id, walker)
        return
      }
      const hallOccupied = [...people.values()].some(({ actor, clone }) =>
        areaOf(actor) === 'game-hall' || clone && areaOf(clone) === 'game-hall')
      for (const [id, walker] of walkers) {
        if (walker.assigned) continue
        if (walker.leaving) {
          if (now >= walker.actor.motion.end) removeWalker(id, walker)
        } else if (now >= walker.departure || areaOf(walker.actor) === 'game-hall' && !hallOccupied) leaveWalker(walker, now)
        else if (now >= walker.nextWalk) roam(walker, now)
      }
      let entranceTime = now
      for (const area of ['square', 'game-hall'] as const) {
        if (area === 'game-hall' && !hallOccupied) continue
        const present = [...walkers.values()].filter(walker => areaOf(walker.actor) === area).length
        for (let n = present; n < counts[area]; n += 1) {
          if (!addWalker(area === 'square' ? entranceTime : now, area)) break
          if (area === 'square') entranceTime += 260 + random() * 440
        }
      }
    },
    hasVisitors() { return people.size > 0 },
    guestStatuses() {
      return new Map<string, PlazaGuestStatus>(Array.from(walkers.values(), walker => [walker.actor.skin,
        walker.leaving ? 'leaving' : walker.actor.seated ? 'seated' : walker.assigned ? 'reserved' : 'walking']))
    },
    view(viewer?: string) {
      const snapshot = (actor: PlazaActor) => ({ ...actor, motion: { ...actor.motion } })
      return [...Array.from(people, ([account, person]) => account === viewer && person.clone
        ? [snapshot(person.actor), snapshot(person.clone)] : [snapshot(person.actor)]).flat(),
        ...Array.from(walkers.values(), walker => ({ ...snapshot(walker.actor), available: !walker.assigned && !walker.leaving }))]
    },
  }
}
