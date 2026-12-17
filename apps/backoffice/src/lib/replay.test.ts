import { describe, expect, test } from 'bun:test'
import { checkMatch, proofsFromLog } from 'contracts/fairness/fairness'
// Real games, logged by the room's own code (apps/server/scripts/match-fixtures.ts).
import fixtures from 'contracts/fixtures/bust-31-matches.json'
import cloudburstFixtures from 'contracts/fixtures/cloudburst-matches.json'
import { type MatchLog, replay, type TableState } from './replay.ts'

interface PlayedGame {
  log: MatchLog
  seats: { seat: number; name: string }[]
  winner: string
  lives: number[]
}

const games = fixtures.matches as PlayedGame[]

/** The table of one game, or a failed test. */
function tableOf<G extends TableState['game']>(state: TableState | null | undefined, game: G) {
  if (state?.game !== game) {
    throw new Error(`expected a ${game} table`)
  }

  return state as Extract<TableState, { game: G }>
}

describe('Bust 31 replay', () => {
  test('a whole game replays without a single mismatch and ends like the real one', () => {
    for (const { log, seats, winner, lives } of games) {
      const steps = replay('bust-31', log, seats)
      expect(steps.filter((step) => step.mismatch)).toEqual([])
      const last = steps.findLast((step) => step.event.type === 'finished')!
      expect(last.text).toBe(`${winner} wins.`)
      expect(steps.at(-1)!.text).toMatch(/^Round \d+ server seed revealed: /)
      expect(tableOf(last.state, 'bust-31').seats.map((seat) => seat.lives)).toEqual(lives)
    }
  })

  test('every round of a played game checks out with its own revealed seed', async () => {
    for (const { log } of games) {
      const proofs = proofsFromLog(fixtures.matchId, log.events)
      const deals = log.events.filter((event) => event.type === 'deal')

      expect(proofs.length).toBe(deals.length)
      expect((await checkMatch(proofs)).ok).toBe(true)
    }
  })

  test('a tampered log is flagged', () => {
    const { log, seats } = games[0]!
    const i = log.events.findIndex((event) => event.type === 'play')
    const tampered = log.events.map((event, j) =>
      j === i ? { ...event, data: { ...event.data, total: 99 } } : event,
    )
    const steps = replay('bust-31', { ...log, events: tampered }, seats)
    expect(steps[i]!.mismatch).toContain('Total: logged 99')

    const broken = log.events.map((event, j) =>
      j === i ? { ...event, data: { ...event.data, total: 'lots' } } : event,
    )
    const step = replay('bust-31', { ...log, events: broken }, seats)[i]!
    expect(step.mismatch).toBe('Unreadable play entry')
    expect(step.text).toStartWith('play ')
  })

  test('describes timeouts and away players', () => {
    const seats = [
      { seat: 0, name: 'Ann' },
      { seat: 1, name: 'Bob' },
    ]
    const steps = replay(
      'bust-31',
      {
        logVersion: 1,
        events: [
          {
            seq: 0,
            t: 0,
            type: 'deal',
            data: { round: 1, starter: 0, hands: { 0: ['n7-0'], 1: ['m-0'] }, deck: ['r-1'] },
          },
          {
            seq: 1,
            t: 20_000,
            type: 'play',
            seat: 0,
            data: { card: 'n7-0', total: 7, drew: 'r-1', by: 'timeout' },
          },
          { seq: 2, t: 21_000, type: 'away', seat: 1 },
        ],
      },
      seats,
    )
    expect(steps.map((step) => step.text)).toEqual([
      'Round 1 dealt. Ann starts.',
      'Ann played 7. Total 7. (time ran out, played for them)',
      'Bob closed the game. Their turns are played for them.',
    ])
    expect(steps[1]!.state!.seats[0]!.hand.map((card) => card.label)).toEqual(['Reverse'])
    expect(steps[2]!.state!.seats[1]!.away).toBe(true)
  })
})

interface CloudburstGame {
  log: MatchLog
  seats: { seat: number; name: string }[]
  winner: string
  points: number[]
}

describe('Cloudburst replay', () => {
  const played = cloudburstFixtures.matches as CloudburstGame[]
  const seats = [
    { seat: 0, name: 'Ann' },
    { seat: 2, name: 'Bob' },
    { seat: 4, name: 'Cal' },
  ]
  const deal = (hands: Record<number, string[]>, deck: string[]) => ({
    seq: 0,
    t: 0,
    type: 'deal',
    data: { round: 1, starter: 0, start: 'rain-4-0', hands, deck },
  })

  test('a whole game replays without a single mismatch and ends like the real one', () => {
    for (const { log, seats, winner, points } of played) {
      const steps = replay('cloudburst', log, seats)
      expect(steps.filter((step) => step.mismatch)).toEqual([])
      const last = steps.findLast((step) => step.event.type === 'finished')!
      expect(last.text).toBe(`${winner} wins with the fewest points.`)
      expect(tableOf(last.state, 'cloudburst').seats.map((seat) => seat.points)).toEqual(points)
    }
  })

  test('a Tempest makes the next seat draw and skips it, then a Gust hands over the last card', () => {
    const steps = replay(
      'cloudburst',
      {
        logVersion: 1,
        events: [
          deal({ 0: ['tempest-0', 'rain-gust-0', 'sun-2-0'], 2: ['sun-1-0'], 4: ['wind-5-0'] }, [
            'storm-1-0',
            'storm-2-0',
            'storm-3-0',
            'storm-4-0',
          ]),
          {
            seq: 1,
            t: 1000,
            type: 'play',
            seat: 0,
            data: {
              card: 'tempest-0',
              left: 2,
              by: 'player',
              suit: 'rain',
              forced: { seat: 2, cards: ['storm-1-0', 'storm-2-0', 'storm-3-0', 'storm-4-0'] },
            },
          },
          { seq: 2, t: 2000, type: 'pass', seat: 4, data: { by: 'bot' } },
          { seq: 3, t: 3000, type: 'play', seat: 0, data: { card: 'rain-gust-0', left: 0 } },
          {
            seq: 4,
            t: 3000,
            type: 'round_end',
            data: { out: 0, left: { 0: 0, 2: 6, 4: 1 }, points: { 0: 0, 2: 6, 4: 1 } },
          },
        ],
      },
      seats,
    )

    expect(steps.filter((step) => step.mismatch)).toEqual([])
    expect(steps.map((step) => step.text)).toEqual([
      'Round 1 dealt. Rain 4 starts the pile, Ann plays first.',
      'Ann played Tempest. Picked Rain. Bob draws 4 cards and is skipped.',
      'Cal passed.',
      'Ann played Rain Gust and went out.',
      'Ann went out. Points: Ann 0, Bob 6, Cal 1.',
    ])

    const afterTempest = tableOf(steps[1]!.state, 'cloudburst')
    expect(afterTempest.turnSeat).toBe(4)
    expect(afterTempest.follow).toBe('rain')
    expect(afterTempest.pileTop).toEqual({ id: 'tempest-0', label: '+4', name: 'Tempest' })
    // The Gust's last card went to the next seat although the log names no card.
    expect(tableOf(steps[3]!.state, 'cloudburst').seats[1]!.hand.map((card) => card.name)).toEqual([
      'Sun 1',
      'Storm 1',
      'Storm 2',
      'Storm 3',
      'Storm 4',
      'Sun 2',
    ])
  })

  test('a tampered log is flagged', () => {
    const { log, seats } = played[0]!
    const i = log.events.findIndex((event) => event.type === 'play')
    const tampered = log.events.map((event, j) =>
      j === i ? { ...event, data: { ...event.data, left: 99 } } : event,
    )
    expect(replay('cloudburst', { ...log, events: tampered }, seats)[i]!.mismatch).toContain(
      'Cards left: logged 99',
    )
  })
})

test('a game without a renderer shows its raw events', () => {
  const steps = replay(
    'chess',
    { logVersion: 1, events: [{ seq: 0, t: 0, type: 'move', seat: 1, data: { from: 'e2' } }] },
    [{ seat: 1, name: 'Bob' }],
  )
  expect(steps).toEqual([
    { event: expect.any(Object), text: 'Bob: move {"from":"e2"}', state: null },
  ])
})
