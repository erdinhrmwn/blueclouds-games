import { z } from 'zod'
import { replayBust31 } from './games/bust-31.ts'
import { replayCloudburst } from './games/cloudburst.ts'

/** One event of a match's move log, as the room sent it (docs/architecture/match-log.md). */
export interface LogEvent {
  seq: number
  t: number
  type: string
  seat?: number
  data?: Record<string, unknown>
}

export interface MatchLog {
  logVersion: number
  events: LogEvent[]
}

export interface ReplaySeat {
  seat: number
  name: string | null
}

/**
 * A card on the replay table: its id (for its art, see card-art.ts), a short `label` when there is no art, the full
 * `name` for screen readers ("Rain 4"), and `suit` only in suited games.
 */
export interface CardView {
  id: string
  label: string
  name: string
  suit?: string
}

/** One seat at the table after a step. */
interface SeatBase {
  seat: number
  hand: CardView[]
  away: boolean
}

export interface Bust31Seat extends SeatBase {
  lives: number
}

export interface CloudburstSeat extends SeatBase {
  points: number
}

/** The table after a step, as both games have it. */
interface TableBase {
  round: number
  clockwise: boolean
  turnSeat: number | null
  pileTop: CardView | null
  deckCount: number
}

export interface Bust31Table extends TableBase {
  game: 'bust-31'
  total: number
  limit: number
  seats: Bust31Seat[]
}

export interface CloudburstTable extends TableBase {
  game: 'cloudburst'
  /** The suit the next card must follow (a wild card's pick included). */
  follow: string | null
  /** The match ends after the round in which anyone reaches this many points. */
  burstAt: number
  seats: CloudburstSeat[]
}

export type TableState = Bust31Table | CloudburstTable

/** What the timeline shows for one event. `mismatch` is set when the replay disagrees with what the server logged. */
export interface Step {
  event: LogEvent
  text: string
  state: TableState | null
  mismatch?: string
}

/** Games with their own renderer. Any other game falls back to the raw events. */
const RENDERERS: Record<string, (log: MatchLog, seats: ReplaySeat[]) => Step[]> = {
  'bust-31': replayBust31,
  cloudburst: replayCloudburst,
}

/** A shuffle's deck in the log; anything else counts as no cards. */
const Deck = z.array(z.unknown())

/** The timeline text of a provably fair event (docs/architecture/fairness.md), the same for every game. */
export function fairnessText(event: LogEvent): string | null {
  const data = event.data ?? {}

  switch (event.type) {
    case 'fairness':
      return `Round ${String(data.round)} seed committed. Server seed hash ${String(data.serverSeedHash)}.`
    case 'shuffle': {
      const cards = Deck.safeParse(data.deck).data?.length ?? 0

      return `Shuffle #${String(data.nonce)} of round ${String(data.round)}: ${cards} cards.`
    }

    case 'reveal':
      return `Round ${String(data.round)} server seed revealed: ${String(data.serverSeed)}.`
    default:
      return null
  }
}

export function replay(game: string, log: MatchLog, seats: ReplaySeat[]): Step[] {
  const render = Object.hasOwn(RENDERERS, game) ? RENDERERS[game] : undefined
  if (render && log.logVersion === 1) {
    return render(log, seats)
  }

  /** "Ann: " before a seat's event, nothing before a table event. */
  const prefix = (seat?: number) => {
    if (seat === undefined) {
      return ''
    }

    const name = seats.find((entry) => entry.seat === seat)?.name ?? `Seat ${seat + 1}`
    return `${name}: `
  }

  return log.events.map((event) => ({
    event,
    text:
      fairnessText(event) ??
      `${prefix(event.seat)}${event.type} ${JSON.stringify(event.data ?? {})}`,
    state: null,
  }))
}
