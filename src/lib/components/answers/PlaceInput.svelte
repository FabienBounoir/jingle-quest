<script lang="ts">
	// Placer : des textes à poser sur les zones numérotées d'une image. On touche un texte puis une zone
	// (ou l'inverse) ; toucher une zone remplie la vide. Une zone laissée vide ne coûte rien.
	// Mode `review` : lecture seule (réponse envoyée, ou événement terminé) ; avec `review.answer`, corrigé.
	type Rect = { x: number; y: number; w: number; h: number };
	let {
		src,
		zones,
		texts,
		penalty,
		gain = 0,
		loss = 0,
		ready = $bindable(false),
		review = null
	}: {
		src: string;
		zones: Rect[];
		texts: string[];
		penalty: boolean;
		/** Points d'une bonne place / perdus pour une mauvaise (0 : on ne les affiche pas, ex. entraînement). */
		gain?: number;
		loss?: number;
		ready?: boolean;
		review?: { placed: (number | null)[]; answer: number[] | null } | null;
	} = $props();

	// svelte-ignore state_referenced_locally
	let placed = $state<(number | null)[]>(zones.map(() => null));
	let active = $state<{ chip: number } | { zone: number } | null>(null);
	const shown = $derived(review ? review.placed : placed);
	$effect(() => {
		ready = placed.some((t) => t !== null);
	});

	function put(chip: number, z: number) {
		placed = placed.map((t, i) => (i === z ? chip : t === chip ? null : t));
		active = null;
	}
	function pickChip(i: number) {
		if (active && 'zone' in active) put(i, active.zone);
		else active = active && 'chip' in active && active.chip === i ? null : { chip: i };
	}
	function pickZone(z: number) {
		if (active && 'chip' in active) put(active.chip, z);
		else if (placed[z] !== null) placed = placed.map((t, i) => (i === z ? null : t));
		else active = active && 'zone' in active && active.zone === z ? null : { zone: z };
	}
	const status = (z: number) => {
		if (!review?.answer) return 'plain';
		const t = review.placed[z];
		return t === null ? 'empty' : t === review.answer[z] ? 'ok' : 'ko';
	};
	const nb = $derived(placed.filter((t) => t !== null).length);
</script>

<div class="place">
	{#if !review}<p class="hand label">pose chaque texte au bon endroit :</p>{/if}
	<div class="pic">
		<img {src} alt="Illustration de la question, avec {zones.length} zones numérotées" draggable="false" />
		{#each zones as z, i (i)}
			{@const st = status(i)}
			{@const t = shown[i]}
			{@const style = `left:${z.x * 100}%;top:${z.y * 100}%;width:${z.w * 100}%;height:${z.h * 100}%`}
			{#if review}
				<div class="zone {st}" {style}>
					<span class="num">{i + 1}</span>
					{#if t !== null}<span class="txt">{texts[t]}</span>{/if}
					{#if st === 'ok'}<span class="mk" aria-hidden="true">✓</span>{:else if st === 'ko'}<span class="mk" aria-hidden="true">✗</span>{/if}
				</div>
			{:else}
				<button
					type="button"
					class="zone"
					class:filled={t !== null}
					class:active={active && 'zone' in active && active.zone === i}
					{style}
					onclick={() => pickZone(i)}
					aria-label="Zone {i + 1}, {t !== null ? `contient « ${texts[t]} », toucher pour la vider` : 'vide'}"
				>
					<span class="num">{i + 1}</span>
					{#if t !== null}<span class="txt">{texts[t]}</span>{/if}
				</button>
			{/if}
		{/each}
	</div>

	{#if review}
		<ol class="recap">
			{#each zones as _, i (i)}
				{@const st = status(i)}
				{@const t = review.placed[i]}
				<li class={st}>
					<span class="num">{i + 1}</span>
					<span>
						{#if t === null}<em>laissée vide</em>{:else}{texts[t]}{/if}
						{#if st === 'ko' || st === 'empty'}<span class="good"> → {texts[review.answer![i]]}</span>{/if}
					</span>
				</li>
			{/each}
		</ol>
		{#if review.answer}<p class="muted">Vert : bien placé. Rouge : mal placé, la bonne réponse est après la flèche. Gris : laissé vide.</p>{/if}
	{:else}
		<ul class="chips" aria-label="Textes à placer">
			{#each texts as txt, i (i)}
				{@const at = placed.indexOf(i)}
				<li>
					<button type="button" class="chip" class:placed={at >= 0} class:active={active && 'chip' in active && active.chip === i} onclick={() => pickChip(i)} aria-pressed={active && 'chip' in active && active.chip === i}>
						{#if at >= 0}<span class="num">{at + 1}</span>{/if}{txt}
					</button>
				</li>
			{/each}
		</ul>
		<div class="foot">
			<p class="muted">
				{nb} / {zones.length} placé{nb > 1 ? 's' : ''}. Touche un texte puis une zone ; touche une zone remplie pour la vider.
				<strong>Une zone vide ne rapporte et ne retire rien</strong>{#if penalty}, mais une mauvaise place retire des points{#if loss > 0}{' '}(−{loss} pts){/if}{:else}, et une mauvaise place ne retire rien{/if}{#if gain > 0}{' '}; une bonne place rapporte jusqu’à +{gain} pts{/if}.
			</p>
			{#if nb > 0}<button type="button" class="btn secondary small" onclick={() => ((placed = zones.map(() => null)), (active = null))}>Tout vider</button>{/if}
		</div>
		{#each placed as t, i (i)}<input type="hidden" name="place" value={t ?? ''} />{/each}
	{/if}
</div>

<style>
	.place { display: flex; flex-direction: column; gap: 12px; }
	.label { margin: 0; font-size: 22px; }
	.pic { position: relative; border: 3.5px solid var(--ink); border-radius: 18px; overflow: hidden; background: var(--white); touch-action: manipulation; }
	img { display: block; width: 100%; height: auto; user-select: none; -webkit-user-drag: none; }
	.zone { position: absolute; box-sizing: border-box; display: flex; align-items: center; justify-content: center; padding: 2px; overflow: hidden; border: 3px dashed var(--ink); border-radius: 8px; background: rgba(255, 255, 255, 0.35); color: var(--ink); font: 700 clamp(10px, 2.8vw, 16px) / 1.05 var(--font-title); text-align: center; word-break: break-word; }
	button.zone { cursor: pointer; }
	.zone.filled { border-style: solid; background: rgba(255, 197, 66, 0.85); }
	.zone.active { border-color: var(--red-ink); background: rgba(255, 197, 66, 0.55); box-shadow: 0 0 0 3px var(--white), 0 0 0 6px var(--red-ink); }
	.zone.ok { border-style: solid; border-color: var(--green-dark); background: rgba(127, 209, 166, 0.85); }
	.zone.ko { border-style: solid; border-color: var(--red-ink); background: rgba(255, 190, 190, 0.9); }
	.zone.empty { background: rgba(217, 207, 192, 0.8); }
	.num { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; margin-right: 4px; padding: 0 5px; border: 2.5px solid var(--ink); border-radius: 999px; background: var(--white); font: 700 13px var(--font-title); }
	.zone > .num { position: absolute; left: 2px; top: 2px; margin: 0; }
	.mk { position: absolute; right: 4px; top: 0; font: 700 20px var(--font-title); }
	.txt { padding-top: 14px; }

	.chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
	.chip { display: inline-flex; align-items: center; min-height: 44px; padding: 6px 14px; border: 3.5px solid var(--ink); border-radius: 14px; background: var(--gold); box-shadow: 3px 3px 0 var(--ink); font: 700 17px var(--font-title); color: var(--ink); cursor: pointer; }
	.chip.placed { background: var(--grey); box-shadow: none; }
	.chip.active { background: var(--white); outline: 4px solid var(--red-ink); outline-offset: 2px; transform: translateY(-2px); }
	.foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
	.muted { margin: 0; flex: 1 1 260px; }

	.recap { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
	.recap li { display: flex; align-items: baseline; gap: 6px; padding: 6px 10px; border: 3px solid var(--ink); border-radius: 12px; background: var(--white); font-weight: 700; }
	.recap li.ok { background: var(--green); }
	.recap li.ko { background: #ffd6d6; }
	.recap li.empty { background: var(--grey); }
	.recap .num { align-self: center; }
	.recap em { font-weight: 400; }
	.good { color: var(--green-dark); }
</style>
