<script lang="ts">
	// Tape-taupe : 9 trous, une taupe à la fois, pendant `seconds` s. Taper à côté ne coûte rien.
	// Essai libre d'abord, puis une seule partie notée ; les points montent jusqu'à `goal` taupes.
	import { onDestroy } from 'svelte';
	let { seconds, goal, ready = $bindable(false) }: { seconds: number; goal: number; ready?: boolean } = $props();
	let live = $state(false);
	let phase = $state<'idle' | 'running' | 'done'>('idle');
	let count = $state(0);
	let mole = $state(-1);
	// svelte-ignore state_referenced_locally
	let left = $state(seconds * 1000);
	let t0 = 0;
	let timer: ReturnType<typeof setInterval> | undefined;
	let moleT: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		ready = live && phase === 'done';
	});
	function spawn() {
		let i: number;
		do i = Math.floor(Math.random() * 9);
		while (i === mole);
		mole = i;
		moleT = setTimeout(() => {
			mole = -1;
			moleT = setTimeout(spawn, 120);
		}, 850);
	}
	function start() {
		count = 0;
		phase = 'running';
		t0 = performance.now();
		timer = setInterval(() => {
			left = Math.max(0, seconds * 1000 - (performance.now() - t0));
			if (left <= 0) stop();
		}, 50);
		spawn();
	}
	function stop() {
		clearInterval(timer);
		clearTimeout(moleT);
		mole = -1;
		left = 0;
		phase = 'done';
	}
	function hit(i: number) {
		if (phase !== 'running' || i !== mole) return;
		count++;
		mole = -1;
		clearTimeout(moleT);
		moleT = setTimeout(spawn, 100);
		navigator.vibrate?.(8);
	}
	function reset(asLive: boolean) {
		clearInterval(timer);
		clearTimeout(moleT);
		live = asLive;
		phase = 'idle';
		count = 0;
		mole = -1;
		left = seconds * 1000;
	}
	onDestroy(() => {
		clearInterval(timer);
		clearTimeout(moleT);
	});
</script>

<div class="wk">
	<p class="hand label">
		{#if live}partie pour de vrai : tape un max de taupes en {seconds} s, <strong>{goal}</strong> = le maximum de points !
		{:else}essai libre (rien n'est noté) : tape les taupes pendant {seconds} s. Taper à côté ne coûte rien.{/if}
	</p>
	<div class="screen"><span class="num">{count}</span><span class="time">{(left / 1000).toFixed(1)} s</span></div>
	<div class="holes">
		{#each Array(9) as _, i (i)}
			<button type="button" class="hole" class:up={mole === i} data-silent onpointerdown={() => hit(i)} onclick={(e) => e.detail === 0 && hit(i)} disabled={phase !== 'running'} aria-label={mole === i ? 'Taupe !' : 'Trou vide'}>
				<span aria-hidden="true">{mole === i ? '🐹' : ''}</span>
			</button>
		{/each}
	</div>
	<div class="row">
		{#if phase === 'idle'}
			<button type="button" class="btn small" onclick={start}>▶ Départ</button>
			{#if !live}<button type="button" class="btn small secondary" onclick={() => reset(true)}>Jouer pour de vrai</button>{/if}
		{:else if phase === 'done' && live}
			<strong class="end">Terminé : {count} taupe{count > 1 ? 's' : ''}{count >= goal ? ' · maximum de points !' : ''}</strong>
		{:else if phase === 'done'}
			<span class="end">Essai : {count} taupe{count > 1 ? 's' : ''}.</span>
			<button type="button" class="btn small secondary" onclick={() => reset(false)}>Réessayer</button>
			<button type="button" class="btn small" onclick={() => reset(true)}>Jouer pour de vrai</button>
		{/if}
	</div>
	{#if live && phase === 'done'}<input type="hidden" name="count" value={count} />{/if}
</div>

<style>
	.wk { display: flex; flex-direction: column; gap: 14px; }
	.label { margin: 0; font-size: 22px; }
	.screen { display: flex; justify-content: space-between; align-items: center; padding: 8px 18px; border: 4px solid var(--ink); border-radius: 22px; background: var(--ink); color: var(--gold); box-shadow: 5px 5px 0 var(--ink); }
	.num { font: 700 clamp(44px, 12vw, 64px) / 1 var(--font-title); }
	.time { font: 700 clamp(24px, 6vw, 32px) var(--font-title); color: var(--white); }
	.holes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-width: 420px; margin: 0 auto; width: 100%; }
	.hole { aspect-ratio: 1; border: 4px solid var(--ink); border-radius: 50%; background: #8a5a3a; box-shadow: inset 0 10px 0 #5e3b24; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; font-size: clamp(40px, 14vw, 64px); line-height: 1; }
	.hole.up { background: var(--gold); box-shadow: inset 0 10px 0 #e0a800; }
	.hole:disabled { cursor: default; }
	.end { font: 600 17px var(--font-title); }
</style>
