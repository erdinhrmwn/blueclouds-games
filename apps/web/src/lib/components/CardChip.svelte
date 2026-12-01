<script lang="ts">
  import { cardArt } from '#lib/card-art.ts'
  import { cardFace } from '#lib/rounds.ts'

  /**
   * One card in the match history, drawn with the game's own art (contracts/cards). A card without art
   * falls back to its text mark.
   */
  interface Props {
    game: string
    id: string
    /** What a screen reader says; the card's spoken name when left out. */
    label?: string
    /** `sm`: deck, hands and moves. `lg`: the card a round ended on. */
    size?: 'sm' | 'lg'
  }

  let { game, id, label, size = 'sm' }: Props = $props()

  const SIZE = {
    sm: 'h-9 w-[1.625rem] rounded text-[13px]',
    lg: 'h-14 w-10 rounded-md text-2xl',
  } as const

  const art = $derived(cardArt(game, id))
  const face = $derived(cardFace(game, id))
</script>

<span
  class="flex shrink-0 items-center justify-center overflow-hidden shadow-chip {SIZE[size]} {art
    ? ''
    : `bg-paper font-display font-black ${face.ink}`}"
  role="img"
  aria-label={label ?? face.spoken}
>
  {#if art}
    <img class="size-full" src={art} alt="" draggable="false" />
  {:else}
    {face.mark}
  {/if}
</span>
