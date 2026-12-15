<script lang="ts">
	// Puzzle : l'image est découpée en cols × rows pièces mélangées ; on les remet à leur place en glissant une
	// pièce sur une autre (souris, doigt) ou en touchant deux pièces (échange, aussi au clavier : Entrée / Espace).
	// Une pièce porte pour numéro sa bonne place : le serveur compte celles dont le numéro est leur place.
	// La grille en cours est gardée dans le navigateur (localStorage) : recharger la page ne fait rien perdre.
	import { onMount } from 'svelte';
	let {
		src,
		cols,
		rows,
		start,
		preview,
		hint,
		ready = $bindable(false)
	}: { src: string; cols: number; rows: number; start: number[]; preview: boolean; hint: boolean; ready?: boolean } = $props();

	// svelte-ignore state_referenced_locally
	let grid = $state([...start]); // grid[place] = numéro de la pièce posée là
	let selected = $state<number | null>(null); // 1re pièce touchée, en attente de la 2e
	let ratio = $state(4 / 3); // largeur / hauteur de l'image, lue au chargement
	let press: { slot: number; x: number; y: number; w: number; h: number; dragging: boolean } | null = null;
	let ghost = $state<{ piece: number; x: number; y: number; w: number; h: number; from: number } | null>(null);
	let restored = false;
	let root = $state<HTMLElement>();

	const key = $derived(`jq-puzzle:${src}:${cols}x${rows}:${start.join('.')}`);
	const placed = $derived(grid.filter((p, i) => p === i).length);
	$effect(() => {
		ready = grid.some((p, i) => p !== start[i]); // valider le puzzle tel que mélangé n'a pas de sens
	});

	onMount(() => {
		try {
			const saved = localStorage.getItem(key)?.split(',').map(Number);
			// Valide seulement une vraie permutation : un stockage altéré ne casse rien.
			if (saved && saved.length === start.length && new Set(saved).size === start.length && saved.every((v) => Number.isInteger(v) && v >= 0 && v < start.length)) grid = saved;
		} catch {
			/* stockage indisponible (navigation privée) : on joue sans sauvegarde */
		}
		restored = true;
		// Validé : la sauvegarde ne sert plus (et « Rejouer » en entraînement repart d'un puzzle mélangé).
		root?.closest('form')?.addEventListener('submit', () => {
			try {
				localStorage.removeItem(key);
			} catch {
				/* idem */
			}
		});
		const img = new Image();
		img.onload = () => img.naturalHeight && (ratio = img.naturalWidth / img.naturalHeight);
		img.src = src;
	});
	$effect(() => {
		const v = grid.join(',');
		if (!restored) return; // sinon la grille de départ écraserait la sauvegarde avant sa lecture
		try {
			localStorage.setItem(key, v);
		} catch {
			/* idem */
		}
	});

	const pieceStyle = (piece: number) =>
		`background-image:url(${src});background-size:${cols * 100}% ${rows * 100}%;background-position:${((piece % cols) / (cols - 1)) * 100}% ${(Math.floor(piece / cols) / (rows - 1)) * 100}%`;

	function swap(a: number, b: number) {
		const next = [...grid];
		[next[a], next[b]] = [next[b], next[a]];
		grid = next;
	}
	/** Toucher : 1re pièce = sélection, 2e = échange, même pièce = désélection. */
	function activate(slot: number) {
		if (selected === null) selected = slot;
		else if (selected === slot) selected = null;
		else {
			swap(selected, slot);
			selected = null;
		}
	}

	function down(e: PointerEvent, slot: number) {
		if (e.button > 0) return;
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const r = el.getBoundingClientRect();
		press = { slot, x: e.clientX, y: e.clientY, w: r.width, h: r.height, dragging: false };
	}
	function move(e: PointerEvent) {
		if (!press) return;
		if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.dragging = true;
		if (press.dragging) ghost = { piece: grid[press.slot], x: e.clientX, y: e.clientY, w: press.w, h: press.h, from: press.slot };
	}
	function up(e: PointerEvent) {
		const p = press;
		press = null;
		ghost = null;
		if (!p) return;
		if (!p.dragging) return activate(p.slot);
		// Le fantôme ne capte pas la souris (pointer-events: none) : on lit la pièce sous le pointeur.
		const to = (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]') as HTMLElement | null)?.dataset.slot;
		selected = null;
		if (to !== undefined && Number(to) !== p.slot) swap(p.slot, Number(to));
	}
	function cancel() {
		press = null;
		ghost = null;
	}
	function key_(e: KeyboardEvent, slot: number) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			activate(slot);
		}
	}
</script>

<div class="pz" bind:this={root}>
	<p class="hand label">remets les pièces à leur place : glisse-les, ou touches-en deux pour les échanger</p>
	{#if preview}
		<div class="prev">
			<img src={src} alt="Modèle à reconstituer" />
			<span class="muted">le modèle</span>
		</div>
	{/if}
	<div class="board" style:width="min(100%, {70 * ratio}vh)" style:aspect-ratio={ratio} style:grid-template-columns="repeat({cols}, 1fr)" style:grid-template-rows="repeat({rows}, 1fr)" role="group" aria-label="Puzzle de {cols} sur {rows} pièces">
		{#each grid as piece, slot (slot)}
			<div
				class="piece"
				class:sel={selected === slot}
				class:lifted={ghost?.from === slot}
				class:ok={hint && piece === slot}
				role="button"
				tabindex="0"
				data-slot={slot}
				aria-label="Pièce à la place {slot + 1}, ligne {Math.floor(slot / cols) + 1}, colonne {(slot % cols) + 1}{selected === slot ? ', sélectionnée' : ''}"
				aria-pressed={selected === slot}
				style={pieceStyle(piece)}
				onpointerdown={(e) => down(e, slot)}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={cancel}
				onkeydown={(e) => key_(e, slot)}
			></div>
		{/each}
	</div>
	{#if ghost}
		<div class="piece ghost" style={pieceStyle(ghost.piece)} style:width="{ghost.w}px" style:height="{ghost.h}px" style:left="{ghost.x - ghost.w / 2}px" style:top="{ghost.y - ghost.h / 2}px" aria-hidden="true"></div>
	{/if}
	<input type="hidden" name="grid" value={grid.join(',')} />
	<p class="muted">
		{#if hint}{placed} / {grid.length} pièces bien placées (cadre vert).{:else}Points selon le nombre de pièces bien placées.{/if}
	</p>
</div>

<style>
	.label { margin: 0 0 8px; font-size: 22px; }
	.prev { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; }
	.prev img { height: 70px; width: auto; max-width: 40%; border: 3px solid var(--ink); border-radius: 8px; object-fit: contain; background: var(--white); }
	.board { display: grid; margin: 0 auto 8px; border: 4px solid var(--ink); border-radius: 10px; overflow: hidden; background: var(--paper); box-shadow: 5px 5px 0 var(--ink); }
	.piece { position: relative; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.3); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
	.piece:focus-visible { outline: 3px solid var(--gold); outline-offset: -3px; z-index: 2; }
	.piece.sel { outline: 4px solid var(--red, #c62f3b); outline-offset: -4px; z-index: 2; }
	.piece.ok { box-shadow: inset 0 0 0 3px var(--green-dark, #2e9d57); }
	.piece.lifted { opacity: 0.35; }
	.ghost { position: fixed; z-index: 100; pointer-events: none; opacity: 0.9; border-radius: 4px; box-shadow: 4px 6px 0 rgb(0 0 0 / 0.4), inset 0 0 0 2px var(--ink); }
	.muted { margin: 4px 0 0; }
</style>
