<script lang="ts">
	// Six Seven : jeu de rythme. On alterne ← et → au clavier (PC) ou deux gros boutons au doigt (téléphone),
	// le plus vite possible pendant `seconds` secondes. Seule une alternance compte : deux fois le même côté
	// d'affilée est ignoré. Les points montent jusqu'à `goal` alternances (le maximum).
	// Essais libres d'abord ; ensuite une seule partie notée, dont le résultat part avec le formulaire.
	import { onMount } from 'svelte';
	let { seconds, goal, ready = $bindable(false) }: { seconds: number; goal: number; ready?: boolean } = $props();

	type Side = 'l' | 'r';
	let live = $state(false); // false : essai libre ; true : la partie notée
	let phase = $state<'idle' | 'running' | 'done'>('idle'); // le chrono démarre à la première touche
	let count = $state(0);
	let last = $state<Side | null>(null);
	// svelte-ignore state_referenced_locally
	let left = $state(seconds * 1000);
	let miss = $state(false); // même côté deux fois : petit tremblement
	let t0 = 0;
	let timer: ReturnType<typeof setInterval> | undefined;

	$effect(() => {
		ready = live && phase === 'done';
	});

	function finish() {
		clearInterval(timer);
		left = 0;
		phase = 'done';
	}
	function press(side: Side) {
		if (phase === 'done') return;
		if (side === last) {
			miss = true;
			setTimeout(() => (miss = false), 160);
			return;
		}
		if (phase === 'idle') {
			phase = 'running';
			t0 = performance.now();
			timer = setInterval(() => {
				left = Math.max(0, seconds * 1000 - (performance.now() - t0));
				if (left <= 0) finish();
			}, 40);
		}
		count++;
		last = side;
		navigator.vibrate?.(6);
	}
	function reset(asLive: boolean) {
		clearInterval(timer);
		live = asLive;
		phase = 'idle';
		count = 0;
		last = null;
		left = seconds * 1000;
	}
	onMount(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
			e.preventDefault(); // pas de défilement horizontal pendant la partie
			if (!e.repeat) press(e.key === 'ArrowLeft' ? 'l' : 'r');
		};
		window.addEventListener('keydown', onKey);
		return () => {
			window.removeEventListener('keydown', onKey);
			clearInterval(timer);
		};
	});
	const pct = $derived(Math.min(100, (count / goal) * 100));
</script>

<div class="ss">
	<p class="hand label">
		{#if live}partie pour de vrai : alterne ← → le plus vite possible, <strong>{goal}</strong> alternances = le maximum de points !
		{:else}essai libre (rien n'est noté) : alterne ← → pendant {seconds} s. Le chrono démarre à la première touche.{/if}
	</p>

	<div class="screen" class:miss>
		<span class="num">{count}</span>
		<span class="time">{(left / 1000).toFixed(1)} s</span>
		<div class="goal" role="img" aria-label="{count} alternances sur {goal} pour le maximum"><span style:width="{pct}%"></span></div>
		<span class="cap">objectif : {goal}</span>
	</div>

	<!-- Pointeur (souris, doigt) sur pointerdown pour ne perdre aucun tap ; clavier (Entrée, Espace) via click sans souris. -->
	<div class="pads">
		<button type="button" class="pad" class:hit={last === 'l'} data-silent onpointerdown={() => press('l')} onclick={(e) => e.detail === 0 && press('l')} disabled={phase === 'done'} aria-label="Bouton gauche"><span aria-hidden="true">🫲</span><small>←</small></button>
		<button type="button" class="pad" class:hit={last === 'r'} data-silent onpointerdown={() => press('r')} onclick={(e) => e.detail === 0 && press('r')} disabled={phase === 'done'} aria-label="Bouton droite"><span aria-hidden="true">🫱</span><small>→</small></button>
	</div>

	<div class="row">
		{#if phase === 'done' && live}
			<strong class="end">Terminé : {count} alternance{count > 1 ? 's' : ''}{count >= goal ? ' · maximum de points !' : ''}</strong>
		{:else}
			{#if phase === 'done'}<span class="end">Essai : {count} alternance{count > 1 ? 's' : ''}.</span>{/if}
			{#if !live}
				<button type="button" class="btn small secondary" disabled={phase === 'idle'} onclick={() => reset(false)}>Réessayer</button>
				<button type="button" class="btn small" onclick={() => reset(true)}>Jouer pour de vrai</button>
			{:else}
				<span class="muted">Une seule partie notée : à toi de jouer.</span>
			{/if}
		{/if}
	</div>
	{#if live && phase === 'done'}<input type="hidden" name="count" value={count} />{/if}
</div>

<style>
	.ss { display: flex; flex-direction: column; gap: 14px; }
	.label { margin: 0; font-size: 22px; }
	.screen { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 12px; padding: 10px 16px 12px; border: 4px solid var(--ink); border-radius: 22px; background: var(--ink); color: var(--gold); box-shadow: 5px 5px 0 var(--ink); }
	.screen.miss { animation: shake 0.16s; }
	@keyframes shake { 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
	.num { font: 700 clamp(56px, 16vw, 92px) / 1 var(--font-title); }
	.time { font: 700 clamp(26px, 7vw, 36px) var(--font-title); color: var(--white); }
	.goal { grid-column: 1 / -1; height: 14px; border: 3px solid var(--gold); border-radius: 999px; overflow: hidden; }
	.goal span { display: block; height: 100%; background: var(--gold); }
	.cap { grid-column: 1 / -1; font: 600 14px var(--font-title); color: var(--white); }
	.pads { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
	.pad { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; height: clamp(130px, 34vw, 200px); border: 4px solid var(--ink); border-radius: 26px; background: var(--gold); box-shadow: 0 6px 0 var(--ink); color: var(--ink); cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
	.pad span { font-size: clamp(56px, 16vw, 90px); line-height: 1; }
	.pad small { font: 700 20px var(--font-title); opacity: 0.6; }
	.pad:active, .pad.hit { transform: translateY(5px); box-shadow: 0 1px 0 var(--ink); background: #ffb000; }
	.pad:disabled { opacity: 0.5; cursor: default; }
	.end { font: 600 17px var(--font-title); }
	.muted { margin: 0; font-size: 14px; }
</style>
