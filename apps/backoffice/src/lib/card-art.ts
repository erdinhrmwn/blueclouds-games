import { cardFace } from 'contracts/cards/faces'

/** Every card face as a URL the bundler serves, keyed "<game>/<face>". */
const FILES = import.meta.glob<string>('@cards/*/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
})

const URLS = new Map(
  Object.entries(FILES).map(([path, url]) => [
    path
      .split('/')
      .slice(-2)
      .join('/')
      .replace(/\.svg$/, ''),
    url,
  ]),
)

/** The art of a card (contracts/cards), or null for a card without one. */
export function cardArt(game: string, id: string): string | null {
  const face = cardFace(game, id)

  return face ? (URLS.get(`${game}/${face}`) ?? null) : null
}

/** The back of a game's cards. */
export function cardBack(game: string): string | null {
  return URLS.get(`${game}/back`) ?? null
}
