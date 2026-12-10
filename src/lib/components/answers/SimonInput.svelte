<script lang="ts">
	// Simon : on regarde une séquence de couleurs, on la répète ; elle s'allonge d'une couleur à chaque manche.
	// Une seule partie, qui s'arrête à la première erreur ou à `goal` manches (le maximum de points).
	import { onDestroy } from 'svelte';
	let { goal, ready = $bindable(false) }: { goal: number; ready?: boolean } = $props();
	const PADS = [
		{ sym: '▲', color: '#ff6b6b' },
		{ sym: '●', color: '#5ad17a' },
		{ sym: '■', color: '#5aa8ff' },
		{ sym: '★', color: '#ffd23f' }
	];
	// Une note par case (accord de do majeur), jouée à l'affichage de la séquence comme au toucher. Web Audio : pas de fichier.
	const FREQ = [262, 330, 392, 523];
	let ctx: AudioContext | undefined;
	function beep(freq: number, ms = 350, type: OscillatorType = 'triangle') {
		try {
			ctx ??= new AudioContext(); // créé au 1er geste (bouton « C'est parti »), sinon le navigateur le bloque
			const o = ctx.createOscillator();
			const g = ctx.createGain();
			o.type = type;
			o.frequency.value = freq;
			g.gain.setValueAtTime(0.25, ctx.currentTime);
			g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
			o.connect(g).connect(ctx.destination);
			o.start();
			o.stop(ctx.currentTime + ms / 1000);
		} catch {
			/* pas d'audio disponible : le jeu reste jouable avec les couleurs et les formes */
		}
	}
	let phase = $state<'idle' | 'show' | 'input' | 'done'>('idle');
	let seq = $state<number[]>([]);
	let pos = $state(0);
	let lit = $state(-1);
	let reached = $state(0); // manches réussies
	let alive = true;
	$effect(() => {
		ready = phase === 'done';
	});
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
	async function show() {
		phase = 'show';
		await sleep(500);
		for (const k of seq) {
			if (!alive) return;
			lit = k;
			beep(FREQ[k]);
			await sleep(450);
			lit = -1;
			await sleep(200);
		}
		pos = 0;
		phase = 'input';
	}
	function start() {
		seq = [Math.floor(Math.random() * 4)];
		reached = 0;
		show();
	}
	async function press(k: number) {
		if (phase !== 'input') return;
		lit = k;
		setTimeout(() => (lit = -1), 150);
		navigator.vibrate?.(8);
		if (k !== seq[pos]) {
			beep(110, 600, 'sawtooth'); // buzzer grave
			phase = 'done';
			return;
		}
		beep(FREQ[k], 200);
		if (++pos < seq.length) return;
		reached = seq.length;
		if (reached >= goal) {
			phase = 'done';
			return;
		}
		phase = 'show'; // pas de clic pendant la pause avant la manche suivante
		await sleep(600);
		if (!alive) return;
		seq = [...seq, Math.floor(Math.random() * 4)];
		show();
	}
	onDestroy(() => {
		alive = false;
		ctx?.close();
	});
</script>

<div class="sm">
	<p class="hand label">
		{#if phase === 'idle'}Regarde la séquence de couleurs, puis répète-la. Elle s'allonge à chaque manche : <strong>{goal}</strong> manches = le maximum de points. Une seule partie, la première erreur l'arrête.
		{:else if phase === 'show'}Regarde bien…
		{:else if phase === 'input'}À toi : {pos} / {seq.length}
		{:else}Terminé : {reached} manche{reached > 1 ? 's' : ''}{reached >= goal ? ' · maximum de points !' : ''}{/if}
	</p>
	<div class="screen"><span class="num">{reached}</span><span class="cap">manche{reached > 1 ? 's' : ''} réussie{reached > 1 ? 's' : ''} sur {goal}</span></div>
	<div class="pads">
		{#each PADS as p, k (k)}
			<button type="button" class="pad" class:lit={lit === k} style:--c={p.color} data-silent onpointerdown={() => press(k)} onclick={(e) => e.detail === 0 && press(k)} disabled={phase !== 'input'} aria-label="Couleur {k + 1}">{p.sym}</button>
		{/each}
	</div>
	{#if phase === 'idle'}<button type="button" class="btn small" onclick={start}>▶ C'est parti</button>{/if}
	{#if phase === 'done'}<input type="hidden" name="count" value={reached} />{/if}
</div>

<style>
	.sm { display: flex; flex-direction: column; gap: 14px; }
	.label { margin: 0; font-size: 22px; }
	.screen { display: flex; justify-content: space-between; align-items: center; padding: 8px 18px; border: 4px solid var(--ink); border-radius: 22px; background: var(--ink); color: var(--gold); box-shadow: 5px 5px 0 var(--ink); }
	.num { font: 700 clamp(44px, 12vw, 64px) / 1 var(--font-title); }
	.cap { font: 600 15px var(--font-title); color: var(--white); }
	.pads { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 420px; margin: 0 auto; width: 100%; }
	.pad { aspect-ratio: 1; border: 4px solid var(--ink); border-radius: 26px; background: color-mix(in srgb, var(--c) 45%, white); box-shadow: 0 6px 0 var(--ink); font-size: clamp(40px, 12vw, 64px); color: var(--ink); cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; transition: background 0.05s; }
	.pad.lit { background: var(--c); transform: translateY(4px) scale(1.03); box-shadow: 0 2px 0 var(--ink); }
	.pad:disabled { cursor: default; }
</style>
