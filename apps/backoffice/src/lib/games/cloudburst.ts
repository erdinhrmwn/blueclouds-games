import { must } from 'contracts/must'
import { z } from 'zod'
import {
  type CardView,
  type CloudburstSeat,
  type CloudburstTable,
  fairnessText,
  type LogEvent,
  type MatchLog,
  type ReplaySeat,
  type Step,
} from '../replay.ts'

// Keep in step with apps/server/src/games/cloudburst/rules.ts (rules version 2, log version 1).
const BURST_AT = 10

type Kind = 'number' | 'calm' | 'swirl' | 'gust' | 'downpour' | 'rainbow' | 'tempest'

interface ReplayCard {
  kind: Kind
  /** Null only for a wild card (Rainbow, Tempest). */
  suit: string | null
  value: number
}

// The Cloudburst entries a log holds and their data, as apps/server/src/games/cloudburst/match.ts writes them. Read
// with Zod, so an entry that isn't that shape shows as raw data and is flagged, rather than breaking the replay.
const Card = z.string()
const Seat = z.number()
/** Seat numbers as object keys. */
const BySeat = <T extends z.ZodType>(value: T) => z.record(z.string(), value)

const DealData = z.object({
  round: z.number(),
  starter: Seat,
  /** The card turned up to start the pile. */
  start: Card,
  hands: BySeat(z.array(Card)),
  deck: z.array(Card),
})

/** Who made a move: the player, or the server for them (`bot`, `timeout`, `away`). */
const MoveBy = z.string().optional()

const PlayData = z.object({
  card: Card,
  /** Cards the player holds after the play. */
  left: z.number(),
  by: MoveBy,
  /** A wild card's pick. */
  suit: z.string().optional(),
  /** Downpour or Tempest: who drew and what, in draw order. */
  forced: z.object({ seat: Seat, cards: z.array(Card) }).optional(),
  /** Gust: the card handed to the next player. */
  gave: Card.nullable().optional(),
})

const CloudburstEntry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('deal'), data: DealData }),
  z.object({ type: z.literal('reshuffle'), data: z.object({ deck: z.array(Card) }) }),
  z.object({ type: z.literal('play'), data: PlayData }),
  z.object({ type: z.literal('draw'), data: z.object({ card: Card.nullable(), by: MoveBy }) }),
  z.object({ type: z.literal('pass'), data: z.object({ by: MoveBy }) }),
  z.object({
    type: z.literal('round_end'),
    data: z.object({ out: Seat, left: BySeat(z.number()), points: BySeat(z.number()) }),
  }),
  z.object({ type: z.literal('away') }),
  z.object({ type: z.literal('back') }),
  z.object({
    type: z.literal('finished'),
    data: z.object({ winner: Seat, points: BySeat(z.number()) }),
  }),
  z.object({
    type: z.literal('kicked'),
    data: z.object({ by: z.enum(['host', 'admin']), reason: z.string().optional() }),
  }),
  z.object({ type: z.literal('terminated'), data: z.object({ reason: z.string() }) }),
])

const CLOUDBURST_TYPES = new Set<string>(
  CloudburstEntry.options.map((option) => option.shape.type.value),
)

const ACTIONS = new Map<string, Kind>([
  ['calm', 'calm'],
  ['swirl', 'swirl'],
  ['gust', 'gust'],
  ['downpour', 'downpour'],
])

/** Card ids say what the card is: rain-4-1 is a Rain 4, sun-gust-0 a Sun Gust, tempest-2 a Tempest. */
function cardOf(id: string): ReplayCard {
  const [first = '', second = ''] = id.split('-')

  if (first === 'rainbow' || first === 'tempest') {
    return { kind: first, suit: null, value: 0 }
  }

  const value = Number(second)
  if (Number.isInteger(value)) {
    return { kind: 'number', suit: first, value }
  }

  const kind = ACTIONS.get(second) ?? 'number'
  return { kind, suit: first, value: 0 }
}

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

const LABELS: Record<Exclude<Kind, 'number'>, string> = {
  calm: 'Calm',
  swirl: 'Swirl',
  gust: 'Gust',
  downpour: '+2',
  rainbow: 'Wild',
  tempest: '+4',
}

/** A card as the replay table shows it: "4", "Calm", "+2" or "Wild" on the card, "Rain 4" for screen readers. */
function viewOf(id: string): CardView {
  const card = cardOf(id)
  const label = card.kind === 'number' ? String(card.value) : LABELS[card.kind]

  if (card.suit === null) {
    return { id, label, name: capitalize(card.kind) }
  }

  const word = card.kind === 'number' ? label : capitalize(card.kind)

  return { id, label, name: `${capitalize(card.suit)} ${word}`, suit: card.suit }
}

const BY = new Map([
  ['timeout', ' (time ran out, played for them)'],
  ['away', ' (away, played for them)'],
])

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/**
 * Folds a Cloudburst log into one table state per event. The server's own numbers in the log (cards left,
 * cards drawn, points) are compared with the replay; any difference is flagged.
 */
export function replayCloudburst(log: MatchLog, seats: ReplaySeat[]): Step[] {
  const order = [...seats].sort((a, b) => a.seat - b.seat).map((seat) => seat.seat)
  const name = (seat: number | undefined) =>
    seats.find((entry) => entry.seat === seat)?.name ?? `Seat ${(seat ?? 0) + 1}`

  const table = new Map<number, { points: number; hand: string[]; away: boolean }>(
    order.map((seat) => [seat, { points: 0, hand: [], away: false }]),
  )

  let round = 0
  let direction = 1
  let turn: number | null = null
  let follow: string | null = null
  let deck: string[] = []
  let pileTop: string | null = null

  const stateOf = (seat: number) => must(table.get(seat), `seat ${seat}`)

  /** The seat `steps` places on from `from` in the current direction. Nobody is ever out of a round. */
  const seatAfter = (from: number, steps = 1) => {
    const count = order.length
    const start = order.indexOf(from)
    // Wraps around both ways: ((x % n) + n) % n is never negative.
    const index = (((start + steps * direction) % count) + count) % count

    return must(order[index], 'seat')
  }

  const snapshot = (): CloudburstTable => ({
    game: 'cloudburst',
    round,
    clockwise: direction === 1,
    turnSeat: turn,
    pileTop: pileTop ? viewOf(pileTop) : null,
    follow,
    burstAt: BURST_AT,
    deckCount: deck.length,
    seats: order.map((seat): CloudburstSeat => {
      const state = stateOf(seat)

      return { seat, points: state.points, hand: state.hand.map(viewOf), away: state.away }
    }),
  })

  return log.events.map((event: LogEvent): Step => {
    const parsed = CloudburstEntry.safeParse(event)
    const entry = parsed.success ? parsed.data : null
    const who = name(event.seat)
    const player = event.seat === undefined ? undefined : table.get(event.seat)

    const mismatches: string[] = []
    const expect = (what: string, logged: unknown, replayed: unknown) => {
      if (logged !== replayed) {
        mismatches.push(`${what}: logged ${String(logged)}, replay ${String(replayed)}`)
      }
    }

    /** Takes a card from the top of the deck and checks it is the one the server logged. */
    const drawInto = (hand: string[], logged: string | null) => {
      const drawn = deck.shift() ?? null
      expect('Card drawn', logged, drawn)

      if (drawn) {
        hand.push(drawn)
      }
    }

    if (!entry && CLOUDBURST_TYPES.has(event.type)) {
      mismatches.push(`Unreadable ${event.type} entry`)
    }

    let text: string

    switch (entry?.type) {
      case 'deal': {
        round = entry.data.round
        deck = [...entry.data.deck]
        pileTop = entry.data.start
        follow = cardOf(entry.data.start).suit
        direction = 1
        turn = entry.data.starter

        for (const [seat, state] of table) {
          state.hand = [...(entry.data.hands[String(seat)] ?? [])]
        }

        text = `Round ${round} dealt. ${viewOf(entry.data.start).name} starts the pile, ${name(entry.data.starter)} plays first.`
        break
      }

      case 'reshuffle':
        // A forced draw can empty the deck halfway: the cards still in it come first, then the new deck.
        deck = [...deck, ...entry.data.deck]
        text = 'The deck ran out. The pile under the top card was shuffled into a new deck.'
        break
      case 'play': {
        const mover = must(event.seat, 'seat of the play')
        const card = cardOf(entry.data.card)
        const view = viewOf(entry.data.card)
        const playedBy = BY.get(entry.data.by ?? '') ?? ''
        const hand = player?.hand ?? []

        if (!hand.includes(entry.data.card)) {
          mismatches.push(`${entry.data.card} was not in ${who}'s hand`)
        }

        expect('Turn', mover, turn)

        const kept = hand.filter((id) => id !== entry.data.card)
        if (player) {
          player.hand = kept
        }

        pileTop = entry.data.card
        follow = card.suit ?? entry.data.suit ?? null
        const extras: string[] = []

        if (card.suit === null) {
          extras.push(`Picked ${capitalize(follow ?? 'no suit')}.`)
        }

        // A Gust hands a card to the next player; when it was the only card left, the round ends with it
        // and the log names no card, so it is the one left in hand.
        const receiver = seatAfter(mover)
        const endsRound = entry.data.left === 0
        const given = entry.data.gave ?? (card.kind === 'gust' && endsRound ? kept[0] : undefined)
        if (card.kind === 'gust' && given && player) {
          player.hand = player.hand.filter((id) => id !== given)
          stateOf(receiver).hand.push(given)
          extras.push(`Handed ${name(receiver)} a card.`)
        }

        expect('Cards left', entry.data.left, player?.hand.length)

        if (endsRound) {
          turn = null
          text = `${who} played ${view.name} and went out.${playedBy}`
          break
        }

        if (card.kind === 'swirl') {
          direction = -direction
          extras.push('Play now goes the other way.')
        }

        let skips = 1
        const forced = entry.data.forced
        if (forced) {
          const victim = seatAfter(mover)
          expect('Drew the cards', forced.seat, victim)

          const victimHand = stateOf(victim).hand
          for (const drawn of forced.cards) {
            drawInto(victimHand, drawn)
          }

          extras.push(
            `${name(victim)} draws ${plural(forced.cards.length, 'card')} and is skipped.`,
          )
          skips = 2
        }

        if (card.kind === 'calm') {
          extras.push(`${name(seatAfter(mover))} is skipped.`)
          skips = 2
        }

        turn = seatAfter(mover, skips)
        text = [`${who} played ${view.name}.`, ...extras].join(' ') + playedBy
        break
      }

      case 'draw': {
        const playedBy = BY.get(entry.data.by ?? '') ?? ''
        expect('Turn', event.seat, turn)

        if (player) {
          drawInto(player.hand, entry.data.card)
        }

        text = entry.data.card
          ? `${who} drew a card.${playedBy}`
          : `${who} found no card to draw.${playedBy}`
        break
      }

      case 'pass': {
        const playedBy = BY.get(entry.data.by ?? '') ?? ''
        expect('Turn', event.seat, turn)
        turn = seatAfter(must(event.seat, 'seat of the pass'))
        text = `${who} passed.${playedBy}`
        break
      }

      case 'round_end': {
        for (const [seat, state] of table) {
          const left = state.hand.length
          expect(`${name(seat)}'s cards left`, entry.data.left[String(seat)] ?? 0, left)
          state.points += left
          expect(`${name(seat)}'s points`, entry.data.points[String(seat)], state.points)
        }

        turn = null
        const scores = order.map((seat) => `${name(seat)} ${stateOf(seat).points}`).join(', ')
        text = `${name(entry.data.out)} went out. Points: ${scores}.`
        break
      }

      case 'away':
        if (player) {
          player.away = true
        }

        text = `${who} closed the game. Their turns are played for them.`
        break
      case 'back':
        if (player) {
          player.away = false
        }

        text = `${who} came back.`
        break
      case 'finished':
        turn = null

        for (const [seat, state] of table) {
          expect(`${name(seat)}'s points`, entry.data.points[String(seat)], state.points)
        }

        text = `${name(entry.data.winner)} wins with the fewest points.`
        break
      case 'kicked': {
        const by = entry.data.by === 'host' ? 'the host' : 'an admin'
        const reason = entry.data.reason ? ` Reason: ${entry.data.reason}` : ''
        text = `${who} was kicked by ${by}. Their turns are played for them.${reason}`
        break
      }

      case 'terminated':
        turn = null
        text = `An admin terminated the table. Reason: ${entry.data.reason}`
        break
      default:
        text = fairnessText(event) ?? `${event.type} ${JSON.stringify(event.data ?? {})}`
    }

    return {
      event,
      text,
      state: snapshot(),
      ...(mismatches.length ? { mismatch: mismatches.join('; ') } : {}),
    }
  })
}
