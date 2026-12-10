<script lang="ts">
	// Admin « placer » : glisser sur l'image dessine une zone (souris, stylet ou doigt), puis on saisit le
	// texte qui va dedans. Rectangles en fractions de l'image, comme les clics des joueurs.
	import { PLACE_MAX, PLACE_MIN, PLACE_TEXT_MAX } from '$lib/place';
	type Zone = { x: number; y: number; w: number; h: number; text: string };
	let {
		src,
		zones = $bindable([]),
		penalty = $bindable(true),
		disabled = false
	}: { src: string | null; zones?: Zone[]; penalty?: boolean; disabled?: boolean } = $props();

	let start: { x: number; y: number } | null = null;
	let draft = $state<Omit<Zone, 'text'> | null>(null);
	const clamp = (v: number) => Math.min(1, Math.max(0, v));
	function pos(e: PointerEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
	}
	function down(e: PointerEvent) {
		if (disabled || zones.length >= PLACE_MAX) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		start = pos(e);
		draft = { ...start, w: 0, h: 0 };
	}
	function move(e: PointerEvent) {
		if (!start) return;
		const p = pos(e);
		draft = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
	}
	function up() {
		// Un simple clic (zone minuscule) n'ajoute rien.
		if (draft && draft.w >= 0.02 && draft.h >= 0.02) zones = [...zones, { ...draft, text: '' }];
		start = null;
		draft = null;
	}
	const r4 = (v: number) => String(Math.round(v * 10000) / 10000);
	const remove = (i: number) => (zones = zones.filter((_, k) => k !== i));
</script>

<div class="place-editor">
	{#if src}
		<div class="pic" class:disabled role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
			<img {src} alt="Illustration de la question : glisse dessus pour dessiner une zone" draggable="false" />
			{#each zones as z, i (i)}
				<span class="rect" style:left="{z.x * 100}%" style:top="{z.y * 100}%" style:width="{z.w * 100}%" style:height="{z.h * 100}%"><b>{i + 1}</b></span>
			{/each}
			{#if draft && draft.w > 0 && draft.h > 0}
				<span class="rect draft" style:left="{draft.x * 100}%" style:top="{draft.y * 100}%" style:width="{draft.w * 100}%" style:height="{draft.h * 100}%"></span>
			{/if}
		</div>
		<p class="muted">
			{#if zones.length >= PLACE_MAX}{PLACE_MAX} zones au maximum : supprime-en une pour en dessiner une autre.{:else}Glisse sur l'image pour dessiner une zone ({PLACE_MIN} à {PLACE_MAX}), puis tape le texte qui va dedans.{/if}
		</p>
	{:else}
		<p class="notice error">Ajoute d'abord une image (à gauche) : les zones se dessinent dessus.</p>
	{/if}

	{#each zones as z, i (i)}
		<div class="zrow">
			<span class="n">{i + 1}</span>
			<input type="text" name="ztext" bind:value={z.text} maxlength={PLACE_TEXT_MAX} placeholder="Texte de la zone {i + 1}" aria-label="Texte qui va dans la zone {i + 1}" readonly={disabled} />
			<button type="button" class="x" onclick={() => remove(i)} aria-label="Supprimer la zone {i + 1}" {disabled}>✕</button>
			<input type="hidden" name="zx" value={r4(z.x)} />
			<input type="hidden" name="zy" value={r4(z.y)} />
			<input type="hidden" name="zw" value={r4(z.w)} />
			<input type="hidden" name="zh" value={r4(z.h)} />
		</div>
	{/each}

	<!-- Désactivé (figé, des joueurs ont répondu) : un champ désactivé n'est pas envoyé, d'où le champ caché. -->
	{#if disabled && penalty}<input type="hidden" name="penalty" value="on" />{/if}
	<label class="check"><input type="checkbox" name="penalty" bind:checked={penalty} {disabled} /> une mauvaise place fait perdre des points</label>
	<p class="muted">
		Chaque zone bien remplie rapporte sa part des points ; une zone mal remplie en retire autant (case cochée), sinon elle ne coûte rien. Une zone laissée vide ne rapporte et ne retire rien.
		Le total de la quête peut donc être négatif. Les textes sont mélangés à l'enregistrement.
	</p>
</div>

<style>
	.pic { position: relative; border: 3px solid var(--ink); border-radius: 14px; overflow: hidden; cursor: crosshair; touch-action: none; user-select: none; }
	.pic.disabled { cursor: not-allowed; }
	img { display: block; width: 100%; height: auto; -webkit-user-drag: none; pointer-events: none; }
	.rect { position: absolute; box-sizing: border-box; border: 3px dashed var(--ink); background: rgba(127, 209, 166, 0.45); box-shadow: 0 0 0 2px var(--white); pointer-events: none; }
	.rect.draft { background: rgba(255, 197, 66, 0.45); }
	.rect b { position: absolute; left: 2px; top: 2px; min-width: 22px; height: 22px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border: 2.5px solid var(--ink); border-radius: 999px; background: var(--white); font: 700 13px var(--font-title); }
	.zrow { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
	.zrow input[type='text'] { flex: 1; min-width: 0; }
	.n { flex: none; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border: 3px solid var(--ink); border-radius: 50%; background: var(--gold); font: 700 14px var(--font-title); }
	.x { flex: none; width: 36px; height: 36px; border: 3px solid var(--ink); border-radius: 50%; background: var(--white); cursor: pointer; font-weight: 700; }
	.x:disabled { opacity: 0.4; cursor: not-allowed; }
	.muted { margin: 6px 0 0; }
</style>
