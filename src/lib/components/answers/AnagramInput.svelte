<script lang="ts">
	// Anagramme : lettres mélangées en tuiles. Le joueur tape (ou touche les tuiles) ; une tuile s'éteint
	// quand sa lettre est utilisée. Accents, espaces et tirets ignorés, comme côté serveur.
	import { normalizeWord } from '$lib/word';
	let { letters, words, ready = $bindable(false) }: { letters: string; words: number[]; ready?: boolean } = $props();
	let text = $state('');
	const typed = $derived(normalizeWord(text));
	// Tuiles éteintes : pour chaque lettre tapée, la première tuile encore allumée qui la porte.
	const used = $derived.by(() => {
		const off = Array<boolean>(letters.length).fill(false);
		for (const c of typed) {
			const i = [...letters].findIndex((l, k) => l === c && !off[k]);
			if (i >= 0) off[i] = true;
		}
		return off;
	});
	$effect(() => {
		ready = typed.length > 0;
	});
	// Toucher une tuile : sa lettre, et un espace à chaque fin de mot (sauf la dernière).
	function add(c: string) {
		const n = typed.length + 1;
		let end = 0;
		const sep = words.slice(0, -1).some((w) => (end += w) === n);
		text = (text + c + (sep ? ' ' : '')).toUpperCase();
	}
</script>

<div class="field">
	<div class="tiles" aria-label="Lettres mélangées : {letters.split('').join(' ')}">
		{#each letters as c, i (i)}
			<button type="button" class="tile" class:off={used[i]} disabled={used[i]} onclick={() => add(c)} aria-hidden="true" tabindex="-1">{c}</button>
		{/each}
	</div>
	<p class="hand shape">{words.length > 1 ? `${words.length} mots : ` : ''}{words.map((w) => `${w} lettre${w > 1 ? 's' : ''}`).join(' + ')}</p>
	<label for="anagram" class="hand">ta réponse :</label>
	<div class="box">
		<input id="anagram" name="text" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60" bind:value={text} />
		{#if text}<button type="button" class="clear" onclick={() => (text = '')} aria-label="Effacer">✕</button>{/if}
	</div>
	<p class="muted">Une seule tentative. Accents et espaces ne comptent pas.</p>
</div>

<style>
	.field { display: flex; flex-direction: column; gap: 10px; }
	.tiles { display: flex; flex-wrap: wrap; gap: 8px; }
	.tile { width: 48px; height: 52px; border: 3.5px solid var(--ink); border-radius: 12px; background: var(--gold); box-shadow: 3px 3px 0 var(--ink); font: 700 26px var(--font-title); cursor: pointer; padding: 0; }
	.tile:nth-child(odd) { transform: rotate(-3deg); }
	.tile:nth-child(even) { transform: rotate(2deg); }
	.tile.off { background: var(--grey); opacity: 0.45; box-shadow: none; cursor: default; }
	.shape { margin: 0; }
	label { font-size: 22px; }
	.box { display: flex; align-items: center; gap: 10px; min-height: 64px; padding: 0 18px; border: 4px solid var(--ink); border-radius: 18px; background: var(--white); box-shadow: 5px 5px 0 var(--ink); }
	input { flex: 1; min-width: 0; border: 0 !important; background: transparent; font: 600 26px var(--font-title) !important; padding: 12px 0 !important; outline: none; box-shadow: none; text-transform: uppercase; letter-spacing: 0.06em; }
	.clear { width: 36px; height: 36px; border: 0; border-radius: 50%; background: transparent; cursor: pointer; font-weight: 700; }
	.muted { margin: 0; }
	@media (max-width: 500px) {
		.tile { width: 40px; height: 44px; font-size: 22px; }
	}
</style>
