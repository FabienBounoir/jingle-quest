<script lang="ts">
	// Pile à l'heure : un chrono, on appuie sur Stop quand on pense être à `target` secondes.
	// L'essai libre montre le chrono ; la partie notée le cache. Une seule partie notée, le résultat part avec le formulaire.
	import { onMount } from 'svelte';
	let { target, ready = $bindable(false) }: { target: number; ready?: boolean } = $props();
	let live = $state(false);
	let phase = $state<'idle' | 'running' | 'done'>('idle');
	let ms = $state(0);
	let shown = $state(0); // chrono affiché (essai libre seulement)
	let t0 = 0;
	let raf = 0;
	$effect(() => {
		ready = live && phase === 'done';
	});
	const tick = () => {
		shown = performance.now() - t0;
		raf = requestAnimationFrame(tick);
	};
	function start() {
		phase = 'running';
		t0 = performance.now();
		raf = requestAnimationFrame(tick);
	}
	function stop() {
		if (phase !== 'running') return;
		ms = Math.round(performance.now() - t0);
		cancelAnimationFrame(raf);
		phase = 'done';
	}
	function reset(asLive: boolean) {
		cancelAnimationFrame(raf);
		live = asLive;
		phase = 'idle';
		shown = 0;
	}
	onMount(() => () => cancelAnimationFrame(raf)); // onMount : onDestroy tourne aussi côté serveur, où cancelAnimationFrame n'existe pas
	const fmt = (v: number) => (v / 1000).toFixed(2).replace('.', ',');
	const diff = $derived(ms - target * 1000);
</script>

<div class="tm">
	<p class="hand label">
		{#if live}partie pour de vrai : le chrono est caché. Arrête-le à <strong>{target} s pile</strong> !
		{:else}essai libre (rien n'est noté) : arrête le chrono à <strong>{target} s pile</strong>.{/if}
	</p>
	<div class="screen">
		{#if live && phase !== 'done'}<span class="num hide">? , ? ?</span>
		{:else if phase === 'done'}<span class="num">{fmt(ms)} s</span>
		{:else}<span class="num">{fmt(shown)} s</span>{/if}
		<span class="cap">objectif : {target} s{#if phase === 'done'} · écart {diff > 0 ? '+' : ''}{fmt(diff)} s{/if}</span>
	</div>
	{#if phase === 'idle'}
		<button type="button" class="big go" data-silent onclick={start}>▶ Départ</button>
	{:else if phase === 'running'}
		<button type="button" class="big stop" data-silent onpointerdown={stop} onclick={(e) => e.detail === 0 && stop()}>■ Stop</button>
	{/if}
	<div class="row">
		{#if phase === 'done' && live}
			<strong class="end">Terminé : {fmt(ms)} s</strong>
		{:else}
			{#if !live}
				<button type="button" class="btn small secondary" disabled={phase !== 'done'} onclick={() => reset(false)}>Réessayer</button>
				<button type="button" class="btn small" disabled={phase === 'running'} onclick={() => reset(true)}>Jouer pour de vrai</button>
			{:else}<span class="muted">Une seule partie notée.</span>{/if}
		{/if}
	</div>
	{#if live && phase === 'done'}<input type="hidden" name="ms" value={ms} />{/if}
</div>

<style>
	.tm { display: flex; flex-direction: column; gap: 14px; }
	.label { margin: 0; font-size: 22px; }
	.screen { display: flex; flex-direction: column; align-items: center; padding: 14px; border: 4px solid var(--ink); border-radius: 22px; background: var(--ink); color: var(--gold); box-shadow: 5px 5px 0 var(--ink); }
	.num { font: 700 clamp(52px, 16vw, 88px) / 1 var(--font-title); }
	.hide { opacity: 0.5; letter-spacing: 0.1em; }
	.cap { font: 600 15px var(--font-title); color: var(--white); }
	.big { height: clamp(90px, 24vw, 130px); border: 4px solid var(--ink); border-radius: 26px; box-shadow: 0 6px 0 var(--ink); font: 700 clamp(28px, 8vw, 40px) var(--font-title); color: var(--ink); cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
	.go { background: var(--green); }
	.stop { background: #ff7a7a; }
	.big:active { transform: translateY(5px); box-shadow: 0 1px 0 var(--ink); }
	.end { font: 600 17px var(--font-title); }
	.muted { margin: 0; font-size: 14px; }
</style>
