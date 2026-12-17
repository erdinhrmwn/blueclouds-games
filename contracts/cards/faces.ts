// The card art every app shows: SVG faces drawn in FigCraft (design/blueclouds.figcraft) and exported here, one
// folder per game (contracts/cards/<game>/<face>.svg, plus back.svg). Apps load the files through their bundler;
// this module only names them, from a card id.

/** Bust 31 special cards by the id's first letter: z-0 is a zero, m-1 a minus five, and so on. */
const BUST31_SPECIALS: Record<string, string> = {
  z: 'zero',
  m: 'minus',
  r: 'reverse',
  s: 'swap',
  t: 'ten',
  d: 'double',
}

/** Cloudburst action files where they differ from the card's kind. */
const CLOUDBURST_FILES: Record<string, string> = { downpour: 'draw' }

const own = (table: Record<string, string>, key: string): string | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

/**
 * The art file of a card, without folder or extension: Bust 31 "n7-2" is "n7", "z-0" is "zero"; Cloudburst
 * "rain-4-1" is "rain-4", "sun-downpour-0" is "sun-draw", "tempest-2" is "tempest". Null for an unknown game.
 */
export function cardFace(game: string, id: string): string | null {
  const parts = id.split('-')
  const head = parts[0] ?? ''

  if (game === 'bust-31') {
    return head.startsWith('n') ? head : (own(BUST31_SPECIALS, head) ?? head)
  }

  if (game === 'cloudburst') {
    if (head === 'rainbow' || head === 'tempest') {
      return head
    }

    const face = parts[1] ?? ''
    return `${head}-${own(CLOUDBURST_FILES, face) ?? face}`
  }

  return null
}
