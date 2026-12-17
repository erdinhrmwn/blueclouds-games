<script lang="ts">
  import { cardFace } from '#lib/rounds.ts'
  import CardChip from './CardChip.svelte'

  /** A revealed deck drawn as small cards, top first. */
  interface Props {
    game: string
    deck: string[]
  }

  let { game, deck }: Props = $props()
</script>

<ol class="flex flex-wrap gap-1.5" aria-label="Deck, top first">
  {#each deck as id, index (id)}
    <li>
      <CardChip {game} {id} label="{index + 1}: {cardFace(game, id).spoken}" />
    </li>
  {/each}
</ol>
