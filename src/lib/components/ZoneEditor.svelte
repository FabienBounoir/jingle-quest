<script lang="ts">
	// Admin : dessiner les bonnes zones en glissant sur l'image (souris, stylet ou doigt), une ou plusieurs.
	// Chaque rectangle est stocké en fractions de l'image, comme les clics des joueurs ; cliquer dans l'un d'eux suffit.
	type Rect = { x: number; y: number; w: number; h: number };
	const MAX = 6; // = ZONE_MAX côté serveur
	let { src, rects = $bindable([]), disabled = false }: { src: string | null; rects?: Rect[]; disabled?: boolean } = $props();

	let start: { x: number; y: number } | null = null;
	const clamp = (v: number) => Math.min(1, Math.max(0, v));
	function pos(e: PointerEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
	}
	function down(e: PointerEvent) {
		if (disabled || rects.length >= MAX) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		start = pos(e);
		rects = [...rects, { ...start, w: 0, h: 0 }];
	}
	function move(e: PointerEvent) {
		if (!start) return;
		const p = pos(e);
		rects[rects.length - 1] = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
	}
	function up() {
		if (!start) return;
		start = null;
		const l = rects[rects.length - 1];
		if (l.w < 0.01 || l.h < 0.01) rects = rects.slice(0, -1); // simple clic : pas une zone
	}
	const r4 = (v: number) => String(Math.round(v * 10000) / 10000);
</script>

<div class="zone-editor">
	{#if src}
		<div class="pic" class:disabled role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
			<img {src} alt="Illustration de la question : glisse dessus pour dessiner une bonne zone" draggable="false" />
			{#each rects as r, i (i)}
				{#if r.w > 0 && r.h > 0}
					<span class="rect" style:left="{r.x * 100}%" style:top="{r.y * 100}%" style:width="{r.w * 100}%" style:height="{r.h * 100}%"><b>{i + 1}</b></span>
				{/if}
			{/each}
		</div>
		<p class="muted">
			{#if rects.length === 0}Glisse sur l'image pour dessiner une bonne zone. Tu peux en dessiner plusieurs (jusqu'à {MAX}) : cliquer dans l'une d'elles suffit.
			{:else if rects.length >= MAX}{MAX} zones : c'est le maximum.
			{:else}Glisse à nouveau pour ajouter une autre bonne zone.{/if}
		</p>
		{#if rects.length}
			<div class="row chips">
				{#each rects as r, i (i)}
					<span class="chip">
						Zone {i + 1} · {Math.round(r.w * 100)} % × {Math.round(r.h * 100)} %
						<button type="button" aria-label="Retirer la zone {i + 1}" {disabled} onclick={() => (rects = rects.filter((_, j) => j !== i))}>✕</button>
					</span>
				{/each}
			</div>
		{/if}
	{:else}
		<p class="notice error">Ajoute d'abord une image (à gauche) : les zones se dessinent dessus.</p>
	{/if}
	{#each rects as r, i (i)}
		<input type="hidden" name="zx" value={r4(r.x)} />
		<input type="hidden" name="zy" value={r4(r.y)} />
		<input type="hidden" name="zw" value={r4(r.w)} />
		<input type="hidden" name="zh" value={r4(r.h)} />
	{/each}
</div>

<style>
	.pic { position: relative; border: 3px solid var(--ink); border-radius: 14px; overflow: hidden; cursor: crosshair; touch-action: none; user-select: none; }
	.pic.disabled { cursor: not-allowed; }
	img { display: block; width: 100%; height: auto; -webkit-user-drag: none; pointer-events: none; }
	.rect { position: absolute; border: 3px dashed var(--ink); background: rgba(127, 209, 166, 0.45); box-shadow: 0 0 0 2px var(--white); display: flex; align-items: flex-start; justify-content: flex-start; }
	.rect b { background: var(--ink); color: var(--white); font: 700 12px var(--font-title); padding: 0 5px; border-radius: 0 0 6px 0; }
	.muted { margin: 6px 0 0; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
	.chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border: 3px solid var(--ink); border-radius: 999px; background: var(--green); font: 600 14px var(--font-body); }
	.chip button { border: 0; background: none; cursor: pointer; font-size: 14px; padding: 0 2px; }
</style>
