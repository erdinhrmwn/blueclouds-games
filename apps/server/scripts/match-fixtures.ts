// Writes contracts/fixtures/<game>-matches.json: whole bot games, shuffled and logged the way the room does it
// (fairness events included), for the backoffice's replay tests. Run it again when a move log changes:
//   bun apps/server/scripts/match-fixtures.ts

import type { MatchSeeds } from 'contracts/fairness/fairness'
import { must } from 'contracts/must'
import { toMatchId, toPlayerId } from '../src/core/domain/ids'
import type { LogEntry } from '../src/core/domain/match'
import type { Rng } from '../src/core/domain/table'
import { fairRng, matchSeeds, newCommitment, seedsForRound } from '../src/core/rules/fair-rng'
import { stamp } from '../src/core/rules/match'
import { closedRounds } from '../src/core/rules/rounds'
import { chooseBotCard } from '../src/games/bust-31/bots'
import type { Game as Bust31Game, MatchState } from '../src/games/bust-31/domain'
import { logEvents as bust31Log } from '../src/games/bust-31/match'
import * as bust31 from '../src/games/bust-31/rules'
import { chooseBotMove } from '../src/games/cloudburst/bots'
import type { Game as CloudburstGame } from '../src/games/cloudburst/domain'
import { logEvents as cloudburstLog } from '../src/games/cloudburst/match'
import * as cloudburst from '../src/games/cloudburst/rules'

const GAMES = 3
const BOTS = 4
const HOST = toPlayerId('bot-0')

interface LoggedEvent {
  seq: number
  t: number
  type: string
}

/** What a game needs to be played by bots and logged. */
interface BotGame<G extends { phase: string }> {
  /** A lobby with BOTS bots, the first one hosting. */
  lobby: () => G
  start: (game: G, rng: Rng) => G
  /** The next move by whoever is on turn. */
  move: (game: G, rng: Rng) => G
  logEvents: (before: G, after: G, auto: boolean) => LogEntry[]
}

/** A full bot game, shuffled and logged the way the room does it (fairness events included). */
function playLogged<G extends { phase: string }>(rules: BotGame<G>) {
  let game = rules.lobby()
  let match: MatchState = {
    id: toMatchId('m'),
    startedAt: new Date(0).toISOString(),
    out: [],
    seq: 0,
  }
  let seeds: MatchSeeds = { ...matchSeeds(newCommitment()), matchId: 'm' }
  let pending: LogEntry[] = []
  const rng = fairRng(
    (round) => {
      const result = seedsForRound(seeds, round)
      seeds = result.seeds
      if (result.started) {
        const { roundId, serverSeedHash } = must(seeds.current, 'current seed')
        pending.push({ type: 'fairness', data: { round, roundId, serverSeedHash } })
      }

      return seeds
    },
    (record) => {
      pending.push({ type: 'shuffle', data: { ...record } })
      seeds = { ...seeds, last: record }
    },
  )
  const events: LoggedEvent[] = []
  // As the room does: a closed round reveals its seed after its moves.
  const revealsOf = (moves: LogEntry[], finished: boolean) =>
    closedRounds(moves, seeds.current?.round ?? null, finished).map((round) => {
      const seed = must(
        [seeds.previous, seeds.current].find((held) => held?.round === round),
        'seed of the round',
      )
      return { type: 'reveal', data: { round, serverSeed: seed.serverSeed } }
    })
  const step = (next: G) => {
    const moves = rules.logEvents(game, next, true)
    const entries = [...pending, ...moves, ...revealsOf(moves, next.phase === 'finished')]
    pending = []
    const stamped = stamp(match, entries, events.length * 1000)
    match = stamped.match
    events.push(...stamped.events)
    game = next
  }

  step(rules.start(game, rng))
  while (game.phase === 'playing') {
    step(rules.move(game, rng))
  }

  return { log: { logVersion: 1, events }, game }
}

const botIds = Array.from({ length: BOTS }, (_, index) => index)

function bust31Match() {
  const { log, game } = playLogged<Bust31Game>({
    lobby: () => {
      const seated = botIds.reduce(
        (game, index) => bust31.addPlayer(game, toPlayerId(`bot-${index}`), `Bot ${index}`, true),
        bust31.createGame(),
      )

      return { ...seated, hostId: HOST }
    },
    start: (game, rng) => bust31.startGame(game, HOST, rng),
    move: (game, rng) => {
      const player = must(game.players[game.turn], 'player on turn')
      const card = must(chooseBotCard(player.hand, game.total), 'bot card')

      return bust31.playCard(game, player.id, card.id, rng)
    },
    logEvents: bust31Log,
  })

  const seats = game.players.map((player) => ({ seat: player.seat, name: player.name }))
  const winner = game.players.find((player) => player.id === game.winnerId)?.name ?? null
  const lives = game.players.map((player) => Math.max(0, player.lives))
  return { log, seats, winner, lives }
}

function cloudburstMatch() {
  const { log, game } = playLogged<CloudburstGame>({
    lobby: () => {
      const seated = botIds.reduce(
        (game, index) =>
          cloudburst.addPlayer(game, toPlayerId(`bot-${index}`), `Bot ${index}`, true),
        cloudburst.createGame(),
      )

      return { ...seated, hostId: HOST }
    },
    start: (game, rng) => cloudburst.startGame(game, HOST, rng),
    move: (game, rng) => {
      if (game.phase !== 'playing') {
        return game
      }

      const player = must(game.players[game.turn], 'player on turn')

      return cloudburst.applyAction(game, player.id, chooseBotMove(game), rng)
    },
    logEvents: cloudburstLog,
  })

  const seats = game.players.map((player) => ({ seat: player.seat, name: player.name }))
  const winner = game.players.find((player) => player.id === game.winnerId)?.name ?? null
  const points = game.players.map((player) => player.points)
  return { log, seats, winner, points }
}

/** One event per line: the file stays readable in a diff without growing to a line per card. */
async function writeFixtures(
  slug: string,
  name: string,
  matches: { log: { logVersion: number; events: LoggedEvent[] } }[],
) {
  const out = new URL(`../../../contracts/fixtures/${slug}-matches.json`, import.meta.url)
  const about = `${name} bot games as the room logs them. Generated by apps/server/scripts/match-fixtures.ts.`
  const lines = matches.map(({ log, ...rest }) => {
    const events = log.events.map((event) => `      ${JSON.stringify(event)}`).join(',\n')
    const head = JSON.stringify(rest).slice(1, -1)
    return `  {${head},"log":{"logVersion":${log.logVersion},"events":[\n${events}\n    ]}}`
  })

  await Bun.write(
    out,
    `{"about":${JSON.stringify(about)},"matchId":"m","matches":[\n${lines.join(',\n')}\n]}\n`,
  )
  console.log(`Wrote ${matches.length} matches to ${out.pathname}`)
}

await writeFixtures('bust-31', 'Bust 31', Array.from({ length: GAMES }, bust31Match))
await writeFixtures('cloudburst', 'Cloudburst', Array.from({ length: GAMES }, cloudburstMatch))
