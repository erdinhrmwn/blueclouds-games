<script lang="ts">
  import PlayingCard from './PlayingCard.svelte'

  /** A small fan of sample cards: the game's picture on its home page and the landing page. */
  interface Props {
    size?: 'sm' | 'md'
  }

  let { size = 'md' }: Props = $props()

  const SAMPLE = [
    { id: 'n7-0', kind: 'number', value: 7 },
    { id: 'm-0', kind: 'minus', value: -5 },
    { id: 'r-0', kind: 'reverse', value: 0 },
  ] as const
</script>

<div class="flex" aria-hidden="true">
  {#each SAMPLE as card, i (card.id)}
    <div class="-mr-3" style="transform: rotate({(i - 1) * 8}deg) translateY({i === 1 ? -6 : 0}px)">
      <PlayingCard {card} {size} />
    </div>
  {/each}
</div>
