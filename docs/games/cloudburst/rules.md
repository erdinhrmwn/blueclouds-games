# Cloudburst rules

Slug `cloudburst`.

A race to empty your hand, over several rounds. Play a card that matches the sky on the pile, use weather cards to get in each other's way, and go out first. Every card still in your hand when someone goes out is a drop of rain in your cloud; when a cloud bursts, the match is over and the driest cloud wins.

## Players and table

- 2–6 players, bots allowed. Same table as Bust 31: a dealer at the head, 6 fixed seats, turns go clockwise by seat number at the start.
- In the lobby you pick an empty seat ("Sit here"); the host puts a bot in a seat with its "+" button and starts the game.
- Closing the tab works like Bust 31: in the lobby you leave after 15 seconds (a refresh is fine); mid-game your seat is marked "away" and played for you until you come back.

## The deck (104 cards)

Four suits, each a kind of weather: **Sun**, **Rain**, **Wind** and **Storm**.

| Card | Per suit | Total | What it does |
|---|---|---|---|
| Number 1–8 | 2 of each | 64 | Nothing extra. |
| **Calm** | 2 | 8 | The next player misses their turn. |
| **Swirl** | 2 | 8 | Reverses the turn order. |
| **Gust** | 2 | 8 | You also hand one other card from your hand to the next player. |
| **Downpour** (+2) | 2 | 8 | The next player draws 2 cards and misses their turn. |
| **Rainbow** | (no suit) | 4 | Fits on anything. You choose the suit the next player must follow. |
| **Tempest** (+4) | (no suit) | 4 | Like a Rainbow, and the next player draws 4 cards and misses their turn. |

## A turn

The dealer deals 7 cards to each player and turns one card face up to start the pile (a Rainbow or Tempest stays in the deck; an action card turned up this way has no effect). Then, on your turn, you do one of two things:

1. **Play one card that fits** the top of the pile:
   - the **same suit** (for a Rainbow: the suit its player chose), or
   - a number **exactly one higher or one lower** (a 5 fits on a 4 or a 6, in any suit; there is no wrap from 8 to 1), or
   - the **same action** (Calm on Calm, Swirl on Swirl, Gust on Gust, Downpour on Downpour), or
   - a **Rainbow** or **Tempest**, which fit on anything.
2. **Draw one card.** If it fits, you may play it right away; otherwise (or if you'd rather keep it) press **Pass**. You may draw even when you hold a card that fits.

A same number does **not** fit by itself (a 5 on a 5 needs the same suit). This "one step" rule is what makes Cloudburst its own game: you plan little runs up and down the numbers.

When the deck runs out, everything under the top card is shuffled into a new deck. If there is nothing left to draw, you can only play or pass.

## Action cards in detail

- **Calm**: the player after you is skipped. With 2 players you go again.
- **Swirl**: play now goes the other way. With 2 players it changes nothing (the other player is next either way).
- **Gust**: after the Gust lands, you pick one card from your hand and it goes face down to the next player in the (current) direction. If the Gust was your last card, you went out and nothing is given. Only you and the receiver see which card it was.
- **Downpour**: the next player draws 2 cards and is skipped. Draw cards don't stack: a Downpour played back does not pass the 2 on, it is a new Downpour for the player after.
- **Rainbow**: pick Sun, Rain, Wind or Storm. The next player follows that suit (or plays another wild card). Nothing fits a Rainbow "by number".
- **Tempest**: pick the suit like a Rainbow; the next player also draws 4 cards and is skipped. If the deck runs out mid-draw, everything under the top card is shuffled into a new deck first. Added in rules version 2 with the Downpour (Erdin, 2026-11-13).

## Rounds and points

- A **round** ends the moment one player empties their hand. Everyone else takes **1 point per card** still in their hand (a "drop" in their cloud). The player who went out takes 0. The cards left are then shown face up to the whole table, since they go back into the deck.
- Every round is a fresh deal from the full deck. The first turn moves one seat clockwise each round (round 1: the first seat on the dealer's left), so nobody always starts.
- The **match** ends after the round in which anyone reaches **10 points** (`BURST_AT`). The player with the **fewest points wins**.
- Tie for fewest: one more round is played by everyone, until a single player has the fewest.
- Placement: by points, fewest first. Players with the same points share a place (e.g. 1st, 2nd, 2nd, 4th); 1st is never shared because of the tie round.
- Seats show how many cards each player holds and their points so far. A seat with **1 card** left is marked for everyone; there is no "call" to make.

## Turn timer

- 20 seconds per turn (`TURN_MS`, same as Bust 31). The clock starts once the deal is done.
- When it runs out, the server moves for you using the bot strategy (play a fitting card, or draw, then play or pass). A Gust or Rainbow picked that way also gets its card or suit picked by the bot.
- The draw-then-play choice stays inside the same 20 seconds.

## Bots

Rule-based, like Bust 31 (`bots.ts`, pure functions, decide within 1.5–4 s on the same clock):

1. If the next player has 1 or 2 cards, play a **Calm**, then a **Gust**, then a **Swirl** if any fits (slow down the leader).
2. Otherwise play a fitting number or action card, preferring the suit the bot holds the most of (keeps its next turns easy).
3. Keep **Rainbow** for when nothing else fits. Its suit: the one the bot holds the most of.
4. **Gust** gives away the card the bot is least likely to use: never a Rainbow, otherwise a card of the suit it holds the fewest of.
5. Nothing fits: draw; play the drawn card if it fits, otherwise pass.

## How long a match takes

Simulated with a simpler version of these bots (1,000–2,000 matches per row, 7 cards, points = cards left, match ends at 10):

| Players | Turns per round | Rounds per match (average, 95%) | Turns per match | Rough time |
|---|---|---|---|---|
| 2 | 21 | 5.8, 9 | 120 | 6–8 min |
| 3 | 25 | 4.5, 6 | 110 | 6–8 min |
| 4 | 30 | 3.9, 6 | 116 | 6–9 min |
| 6 | 40 | 3.6, 5 | 143 | 8–11 min |

Tie rounds add 0.1–0.3 rounds per match on average. The deck never ran out, no hand grew past 12 cards, and no final total went past 22.

Choices checked in the same simulation:
- **Matching:** "same number" instead of "one step" made rounds 10–20% longer; "same or one step" made them 10–15% shorter with almost no drawing (about 4 draws per round).
- **Points:** counting card values (numbers at face value, actions 5, Rainbow 10) with a 50-point limit plays about the same length and has fewer tie rounds, but you have to add up your hand. Counting cards keeps it readable: the number on a seat is exactly what that player would take.
- **Limit:** 8 points gives 3–5 rounds, 12 gives 4–7. 10 sits between.

## Match report and move log

- **Report** (`POST /v1/matches`, same as Bust 31): placement as above, and each seat's final points. See "Score in the match report" below for how that number is stored.
- **Move log** ([match log](../../architecture/match-log.md)): events built by `logEvents(before, after, auto)` in `match.ts`.

| Type | Seat | Data |
|---|---|---|
| `deal` | — | `round`, `hands` (seat → card ids), `deck` (top first), `start` (first pile card), `starter` (seat) |
| `play` | player | `card`, `suit` (chosen, wild cards only), `gave` (card id, Gust only), `forced` (`{ seat, cards }`: what a Downpour or Tempest made the next seat draw, in draw order; a `reshuffle` right before the play means the deck ran out mid-draw), `left` (cards in hand after), `by` |
| `draw` | player | `card` (id or null when the deck was empty), `by` |
| `pass` | player | `by` |
| `reshuffle` | — | `deck` (new order, top first) |
| `away` / `back` | player | — |
| `kicked` | player | `by`, `reason` (as in Bust 31) |
| `round_end` | — | `out` (seat that went out), `left` (seat → cards left), `points` (seat → total after this round) |
| `finished` | — | `winner` (seat), `points` (seat → final total) |
| `terminated` | — | `by`, `reason` (as in Bust 31) |

`by` is `player`, `timeout`, `away` or `bot`, as in Bust 31. Card ids say what the card is (`sun-5-1` = Sun 5, copy 1; `rain-calm-0`; `rainbow-2`).

The backoffice replays this log (`apps/backoffice/src/lib/games/cloudburst.ts`) and flags any step where its own count disagrees. A Gust that empties the hand ends the round before `gave` is logged; the replay knows the card from the one left in hand.

## Score in the match report

Each seat's final points go in the report's per-seat `score` (game-defined, see [match-schema.md](../../architecture/match-schema.md)). Rankings always use `placement`; the backoffice labels the column from the game's row in `games` ("Points").

## Where the code lives

Only what both games do the same way is shared, with no generic game engine:

| Shared piece | Where |
|---|---|
| Seats (add, take seat, remove, free seats, next seat in a direction) | `apps/server/src/core/rules/table.ts` |
| Turn clock, bot think time, away autoplay, leave after 15 s, commit + broadcast, match result outbox | `apps/server/src/core/room/` (`create-room.ts`, `turn.ts`, `commit.ts`) |
| Match id, move log stamping, report shape | `apps/server/src/core/rules/match.ts` |
| Room list (one actor per game, `roomList.getOrCreate([slug])`) | `apps/server/src/room-list.ts` |
| Room tokens and room list on the web server, by game slug | `apps/web/src/lib/server/rivet.ts`, `/api/:game/rooms`, `/api/:game/rooms/:code/token` |
| Web: connection, lobby, room frame, felt, seat, dealer, join panel, open tables | `apps/web/src/lib/rivet/room.svelte.ts`, `apps/web/src/lib/components/` |

Cloudburst itself: `apps/server/src/games/cloudburst/{rules,bots,match,schema,actor}.ts` (actor `cloudburstRoom`: `play({ cardId, suit?, giveId? })`, `draw`, `pass`), tests in `rules.test.ts`, the web table in `apps/web/src/lib/games/cloudburst/`, its catalog entry, and its `games` row (`apps/platform/migrations/002_games.sql`).

UI design reasoning: [design.md](design.md).
