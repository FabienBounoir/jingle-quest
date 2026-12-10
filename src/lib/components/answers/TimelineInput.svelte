<script lang="ts">
	// Frise chronologique : les événements mélangés sur une ligne du temps verticale, à classer du plus ancien
	// (en haut) au plus récent (en bas) avec les flèches ↑ ↓ (fiables au doigt et au clavier).
	import { flip } from 'svelte/animate';
	let { items, ready = $bindable(false) }: { items: string[]; ready?: boolean } = $props();
	// svelte-ignore state_referenced_locally
	let order = $state(items.map((_, i) => i)); // indices de `items`, dans l'ordre choisi par le joueur
	let touched = $state(false);
	$effect(() => {
		ready = touched; // valider l'ordre affiché par défaut n'a pas de sens : il faut avoir bougé un événement
	});
	function move(pos: number, delta: number) {
		const to = pos + delta;
		if (to < 0 || to >= order.length) return;
		const next = [...order];
		[next[pos], next[to]] = [next[to], next[pos]];
		order = next;
		touched = true;
	}
</script>

<div class="tl">
	<p class="hand label" id="tl-label">remets les événements dans l'ordre du temps :</p>
	<p class="end top" aria-hidden="true">▲ le plus ancien</p>
	<ol aria-labelledby="tl-label">
		{#each order as idx, pos (idx)}
			<li animate:flip={{ duration: 200 }}>
				<span class="dot" aria-hidden="true"></span>
				<span class="card">
					<span class="txt">{items[idx]}</span>
					<button type="button" class="arrow" aria-label="Plus ancien : monter « {items[idx]} »" disabled={pos === 0} onclick={() => move(pos, -1)}>↑</button>
					<button type="button" class="arrow" aria-label="Plus récent : descendre « {items[idx]} »" disabled={pos === order.length - 1} onclick={() => move(pos, 1)}>↓</button>
				</span>
			</li>
		{/each}
	</ol>
	<p class="end" aria-hidden="true">▼ le plus récent</p>
	<input type="hidden" name="order" value={order.join(',')} />
	<p class="muted">Points selon le nombre d'événements à la bonne place. Les années seront dévoilées à la fin.</p>
</div>

<style>
	.label { margin: 0 0 6px; font-size: 22px; }
	.end { margin: 0 0 6px 4px; font: 600 14px var(--font-title); letter-spacing: 0.03em; }
	.end.top { margin-bottom: 4px; }
	ol { list-style: none; margin: 0 0 6px; padding: 0 0 0 20px; display: flex; flex-direction: column; gap: 10px; position: relative; }
	/* La ligne du temps, derrière les points. */
	ol::before { content: ''; position: absolute; left: 7px; top: 4px; bottom: 4px; width: 6px; border: 2.5px solid var(--ink); border-radius: 4px; background: var(--gold); }
	li { position: relative; display: flex; align-items: center; }
	.dot { position: absolute; left: -20px; width: 20px; height: 20px; border: 3.5px solid var(--ink); border-radius: 50%; background: var(--white); z-index: 1; }
	.card { flex: 1; min-width: 0; margin-left: 16px; display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border: 3.5px solid var(--ink); border-radius: 16px; background: var(--white); box-shadow: 4px 4px 0 var(--ink); }
	.txt { flex: 1; min-width: 0; font: 600 18px var(--font-title); }
	.arrow { width: 44px; height: 44px; flex: none; border: 3px solid var(--ink); border-radius: 12px; background: var(--paper); font: 700 20px var(--font-title); cursor: pointer; }
	.arrow:disabled { opacity: 0.3; cursor: default; }
	.muted { margin: 8px 0 0; }
</style>
