<script lang="ts">
	// Blind test : un gros bouton lecture/pause, une barre qu'on peut toucher pour se déplacer, le temps.
	// Pas de lecture automatique (les navigateurs mobiles la refusent) ; on peut réécouter à volonté.
	let { src }: { src: string } = $props();
	let audio: HTMLAudioElement | undefined = $state();
	let paused = $state(true);
	let t = $state(0);
	let d = $state(0);
	let failed = $state(false);
	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
	const known = $derived(Number.isFinite(d) && d > 0);
	function toggle() {
		if (!audio) return;
		failed = false;
		if (audio.paused) audio.play().catch(() => (failed = true));
		else audio.pause();
	}
	function seek(e: MouseEvent) {
		if (!audio || !known) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d;
	}
</script>

<div class="player" class:playing={!paused}>
	<audio bind:this={audio} {src} preload="metadata" bind:paused bind:currentTime={t} bind:duration={d} onerror={() => (failed = true)}></audio>
	<button type="button" class="play" data-silent onclick={toggle} aria-label={paused ? 'Écouter l’extrait' : 'Mettre en pause'}>
		{#if paused}
			<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" /></svg>
		{:else}
			<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5" /><rect x="14" y="4" width="5" height="16" rx="1.5" /></svg>
		{/if}
	</button>
	<div class="body">
		<p class="hand title">{failed ? 'impossible de lire l’extrait' : 'écoute l’extrait'}</p>
		<button type="button" class="bar" data-silent onclick={seek} aria-label="Position dans l’extrait" disabled={!known}>
			<span style:width="{known ? Math.min(100, (t / d) * 100) : 0}%"></span>
		</button>
		<p class="time">{fmt(t)}{known ? ` / ${fmt(d)}` : ''}</p>
	</div>
</div>

<style>
	.player { display: flex; align-items: center; gap: 16px; padding: 14px 18px; border: 3.5px solid var(--ink); border-radius: 22px; background: var(--gold); box-shadow: 5px 5px 0 var(--ink); }
	.play { flex: none; width: 68px; height: 68px; display: flex; align-items: center; justify-content: center; border: 4px solid var(--ink); border-radius: 50%; background: var(--white); color: var(--ink); box-shadow: 0 4px 0 var(--ink); cursor: pointer; }
	.playing .play { background: var(--green); }
	.play:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--ink); }
	.body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
	.title { margin: 0; font-size: 20px; line-height: 1; }
	.bar { display: block; width: 100%; height: 18px; padding: 0; border: 3px solid var(--ink); border-radius: 999px; background: var(--white); overflow: hidden; cursor: pointer; text-align: left; }
	.bar:disabled { cursor: default; }
	.bar span { display: block; height: 100%; background: var(--green-dark); border-right: 3px solid var(--ink); }
	.time { margin: 0; font: 600 14px var(--font-title); }
	@media (max-width: 500px) {
		.play { width: 58px; height: 58px; }
	}
</style>
