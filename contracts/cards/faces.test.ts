import { describe, expect, test } from 'bun:test'
import { cardFace } from './faces'

/** Whether a game has an art file for this card. */
const hasArt = (game: string, id: string) =>
  Bun.file(new URL(`./${game}/${cardFace(game, id)}.svg`, import.meta.url)).exists()

describe('cardFace', () => {
  test.each([
    ['bust-31', 'n7-2', 'n7'],
    ['bust-31', 'z-0', 'zero'],
    ['bust-31', 'm-1', 'minus'],
    ['bust-31', 'd-0', 'double'],
    ['cloudburst', 'rain-4-1', 'rain-4'],
    ['cloudburst', 'sun-downpour-0', 'sun-draw'],
    ['cloudburst', 'storm-gust-1', 'storm-gust'],
    ['cloudburst', 'tempest-2', 'tempest'],
    ['chess', 'e2', null],
  ])('%s %s is %s', (game, id, face) => {
    expect(cardFace(game, id)).toBe(face)
  })

  test('every card of both decks has an art file', async () => {
    const bustIds = [
      ...Array.from({ length: 9 }, (_, index) => `n${index + 1}-0`),
      ...['z-0', 'm-0', 'r-0', 's-0', 't-0', 'd-0'],
    ]
    for (const id of bustIds) {
      expect(await hasArt('bust-31', id)).toBe(true)
    }

    const kinds = ['1', '2', '3', '4', '5', '6', '7', '8', 'calm', 'swirl', 'gust', 'downpour']
    const cloudIds = ['sun', 'rain', 'wind', 'storm'].flatMap((suit) =>
      kinds.map((kind) => `${suit}-${kind}-0`),
    )
    for (const id of [...cloudIds, 'rainbow-0', 'tempest-0']) {
      expect(await hasArt('cloudburst', id)).toBe(true)
    }
  })
})
