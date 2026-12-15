<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Notice from '$lib/components/Notice.svelte';
	import ZoneEditor from '$lib/components/ZoneEditor.svelte';
	import PointEditor from '$lib/components/PointEditor.svelte';
	import PlaceEditor from '$lib/components/PlaceEditor.svelte';
	import { ANAGRAM_MAX, ANAGRAM_MIN, WORD_MAX, WORD_MIN, WORD_POINTS } from '$lib/word';
	import { dayLabel } from '$lib/dates';
	import { ZOOM_CROPS, ZOOM_STEPS_MAX, ZOOM_STEPS_MIN, stagePoints } from '$lib/blur';
	let { data, form } = $props();

	// `group` : famille d'affichage ; `short` : une ligne sous le nom sur la tuile ; `hint` : explication complète.
	const GROUPS = [
		{ id: 'answer', name: 'Répondre' },
		{ id: 'fun', name: 'Défis' },
		{ id: 'sort', name: 'Classer et associer' },
		{ id: 'image', name: 'Avec une image' }
	] as const;
	const TYPES = [
		{ id: 'whack', group: 'fun', icon: '🐹', label: 'Tape-taupe', short: 'taper les taupes qui sortent', hint: 'tape-taupe : 9 trous, une taupe à la fois, le joueur en tape un maximum en temps limité ; les points montent jusqu’à un objectif' },
		{ id: 'simon', group: 'fun', icon: '🎨', label: 'Simon', short: 'répéter la séquence', hint: 'Simon : répéter une séquence de couleurs qui s’allonge ; les points montent avec les manches réussies, la première erreur arrête' },
		{ id: 'timing', group: 'fun', icon: '⏱️', label: 'Pile à l’heure', short: 'arrêter un chrono caché', hint: 'un chrono caché à arrêter le plus près possible de la durée visée ; les points baissent avec l’écart (plus rien au-delà d’une seconde)' },
		{ id: 'sixseven', group: 'fun', icon: '🙌', label: 'Six Seven', short: 'alterner ← → à fond', hint: 'jeu de rythme : alterner ← et → (deux boutons sur téléphone) le plus vite possible pendant un temps limité ; les points montent jusqu’à un objectif d’alternances' },
		{ id: 'list', group: 'answer', icon: '📋', label: 'Liste', short: 'cherche dans une liste', hint: 'autocomplétion dans une liste (collaborateurs, projets…)' },
		{ id: 'choice', group: 'answer', icon: '✅', label: 'QCM', short: '2 à 6 propositions', hint: '2 à 6 propositions à cliquer' },
		{ id: 'number', group: 'answer', icon: '⚖️', label: 'Estimation', short: 'un nombre, au plus près', hint: 'un nombre, points selon la proximité' },
		{ id: 'word', group: 'answer', icon: '🟩', label: 'Mot mystère', short: 'façon Wordle, 6 essais', hint: 'deviner un mot en 6 essais, façon Wordle ; moins de points à chaque essai' },
		{ id: 'anagram', group: 'answer', icon: '🔀', label: 'Anagramme', short: 'lettres à remettre', hint: 'remettre des lettres mélangées dans l’ordre pour retrouver un mot ou une expression' },
		{ id: 'order', group: 'sort', icon: '🔢', label: 'Ordre', short: '3 à 5 éléments', hint: '3 à 5 éléments à remettre dans l’ordre' },
		{ id: 'timeline', group: 'sort', icon: '🕰️', label: 'Frise', short: 'événements datés', hint: '3 à 6 événements datés que les joueurs remettent dans l’ordre chronologique' },
		{ id: 'match', group: 'sort', icon: '🔗', label: 'Associer', short: '3 à 5 paires', hint: '3 à 5 paires à relier' },
		{ id: 'zone', group: 'image', icon: '🖱️', label: 'Zone', short: 'cliquer au bon endroit', hint: 'cliquer au bon endroit sur l’image' },
		{ id: 'pin', group: 'image', icon: '🎯', label: 'Viser juste', short: 'au plus près d’un point', hint: 'cliquer le plus près possible d’un point de l’image (carte, plan…), points selon la distance' },
		{ id: 'place', group: 'image', icon: '🏷️', label: 'Placer', short: 'textes sur des zones', hint: 'poser des textes sur les bonnes zones d’une image ; une erreur peut retirer des points, une zone vide ne coûte rien' },
		{ id: 'puzzle', group: 'image', icon: '🧩', label: 'Puzzle', short: 'remettre les pièces en place', hint: 'l’image est découpée en pièces mélangées (jusqu’à 12 × 11) que le joueur remet à leur place ; points selon les pièces bien placées' },
		{ id: 'blur', group: 'image', icon: '🌫️', label: 'Photo floue', short: 'se défloute, coûte des points', hint: 'une photo pixellisée que le joueur défloute en perdant des points ; réponse dans une liste, ou un clic sur la 2e image' },
		{ id: 'zoom', group: 'image', icon: '🔍', label: 'Zoom mystère', short: 'on dézoome, coûte des points', hint: 'un détail de la photo en très gros plan, le joueur dézoome en perdant des points ; réponse dans une liste, ou un clic sur la 2e image' }
	] as const;

	const q = $derived(data.question);
	// État du formulaire initialisé une fois depuis le load : il ne doit pas se réinitialiser après un
	// save. (Aucun lien ne mène directement d'une question à une autre, donc pas de réutilisation du
	// composant avec une autre question.)
	// svelte-ignore state_referenced_locally
	let listId = $state(data.question?.listId ?? data.lists[0]?.id ?? 0);
	// svelte-ignore state_referenced_locally
	let selected = $state<number[]>(data.question?.correct ?? []);
	let filter = $state('');

	// Autres types : état initialisé depuis la config et la solution enregistrées.
	type Cfg = { cols?: number; rows?: number; preview?: boolean; hint?: boolean; options?: string[]; unit?: string; items?: string[]; left?: string[]; right?: string[]; answer?: 'zone' | 'pin'; zoomSteps?: number[]; zones?: { x: number; y: number; w: number; h: number }[]; texts?: string[]; penalty?: boolean; seconds?: number; goal?: number; target?: number };
	type Sol = { correct?: number; value?: number; order?: number[]; pairs?: number[]; x?: number; y?: number; w?: number; h?: number; word?: string; display?: string; target?: Sol; answer?: number[]; years?: number[]; zones?: { x: number; y: number; w: number; h: number }[] };
	// svelte-ignore state_referenced_locally
	const cfg0 = (data.question?.config ?? {}) as Cfg;
	// svelte-ignore state_referenced_locally
	const sol0 = (data.question?.solution ?? {}) as Sol;
	// svelte-ignore state_referenced_locally
	let type = $state(data.question?.type ?? 'list');
	const pad = (a: string[], n: number) => [...a, ...Array(Math.max(0, n - a.length)).fill('')];
	let options = $state(pad(cfg0.options ?? [], 6));
	let correctChoice = $state<number | null>(sol0.correct ?? null);
	let numberValue = $state(sol0.value !== undefined ? String(sol0.value) : '');
	let unit = $state(cfg0.unit ?? '');
	// Les éléments sont saisis dans le BON ordre ; le serveur les mélange pour l'affichage joueur.
	let orderItems = $state(pad(sol0.order && cfg0.items ? sol0.order.map((i) => cfg0.items![i]) : [], 5));
	// Associer : saisi par paires (gauche → droite), le serveur mélange la colonne de droite.
	let matchLeft = $state(pad(cfg0.left ?? [], 5));
	let matchRight = $state(pad(cfg0.left && cfg0.right && sol0.pairs ? cfg0.left.map((_, i) => cfg0.right![sol0.pairs![i]]) : [], 5));
	// Photo floue, zoom : réponse dans une liste, ou clic sur la 2e image (cible rangée dans solution.target).
	let answer = $state<'list' | 'zone' | 'pin'>(cfg0.answer ?? 'list');
	// Zoom : part de la largeur visible à chaque cran, en % (le dernier, l'image entière, n'est pas réglable).
	let zoomSteps = $state((cfg0.zoomSteps ?? ZOOM_CROPS).slice(0, -1).map((v) => Math.round(v * 1000) / 10));
	// Points de chaque niveau avec ce nombre de crans (+1 : l'image entière).
	const zoomPts = $derived(stagePoints({ zoomSteps: [...zoomSteps, 100] }));
	const pts = (i: number) => Math.round(zoomPts[i] * 100);
	const zsol = sol0.target ?? sol0;
	// Zone : une ou plusieurs bonnes zones (les anciennes questions n'ont qu'un rectangle {x,y,w,h}).
	let zones = $state<{ x: number; y: number; w: number; h: number }[]>(zsol.zones ?? (zsol.x !== undefined && zsol.w !== undefined ? [{ x: zsol.x, y: zsol.y!, w: zsol.w!, h: zsol.h! }] : []));
	// Zoom (point de départ) et viser juste (cible) : un point sur l'image.
	let point = $state(sol0.x !== undefined && sol0.w === undefined ? { x: sol0.x, y: sol0.y! } : null);
	// Photo floue, zoom en « viser juste » : la cible, sur la 2e image.
	let target = $state(sol0.target?.x !== undefined && sol0.target.w === undefined ? { x: sol0.target.x, y: sol0.target.y! } : null);
	let word = $state(sol0.display ?? sol0.word ?? '');
	// Six Seven : durée de la partie et nombre d'alternances qui donne le maximum de points.
	let sevenSeconds = $state(String(cfg0.seconds ?? 10));
	let sevenGoal = $state(String(cfg0.goal ?? 67));
	// Tape-taupe, Simon, Pile à l'heure.
	let whackSeconds = $state(String(cfg0.seconds ?? 15));
	let whackGoal = $state(String(cfg0.goal ?? 15));
	let simonGoal = $state(String(cfg0.goal ?? 8));
	let timingTarget = $state(String(cfg0.target ?? 7));
	// Frise : événements et années, dans l'ordre chronologique (le serveur les trie, on peut les saisir en vrac).
	let tlRows = $state(
		pad(
			sol0.order && cfg0.items ? sol0.order.map((i) => cfg0.items![i]) : [],
			6
		).map((item, i) => ({ item, year: item && sol0.years?.[i] !== undefined ? String(sol0.years[i]) : '' }))
	);
	// Placer : chaque zone avec son texte juste (la config stocke les textes mélangés, la solution dit lequel va où).
	let placeZones = $state((cfg0.zones ?? []).map((z, i) => ({ ...z, text: cfg0.texts?.[sol0.answer?.[i] ?? -1] ?? '' })));
	let placePenalty = $state(cfg0.penalty ?? true);
	// Puzzle : taille de la grille, aperçu du modèle, pièces bien placées visibles.
	let puzzleCols = $state(String(cfg0.cols ?? 3));
	let puzzleRows = $state(String(cfg0.rows ?? 3));
	let puzzlePreview = $state(cfg0.preview ?? true);
	let puzzleHint = $state(cfg0.hint ?? true);
	let newImage = $state<string | null>(null);
	let newImage2 = $state<string | null>(null);
	const image2Src = $derived(newImage2 ?? (data.question?.hasImage2 ? `/img/q/${data.question.id}?n=2` : null));
	function pickImage2(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (newImage2) URL.revokeObjectURL(newImage2);
		newImage2 = f ? URL.createObjectURL(f) : null;
		if (f && onImage2) [zones, target] = [[], null]; // nouvelle 2e image : la cible est à replacer
	}
	const imageSrc = $derived(newImage ?? (data.question?.hasImage ? `/img/q/${data.question.id}` : null));
	function pickImage(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (newImage) URL.revokeObjectURL(newImage);
		newImage = f ? URL.createObjectURL(f) : null;
		if (f) [zones, point, placeZones] = [onImage2 ? zones : [], null, []]; // nouvelle image : zones et points sont à replacer
	}
	const staged = $derived(type === 'blur' || type === 'zoom');
	const onImage2 = $derived(staged && answer !== 'list');
	const listLike = $derived(type === 'list' || (staged && answer === 'list'));
	const needsImage = $derived(type === 'zone' || type === 'blur' || type === 'zoom' || type === 'pin' || type === 'place' || type === 'puzzle');
	const drawnOn = $derived(type === 'zone' || type === 'zoom' || type === 'pin' || type === 'place' || type === 'puzzle'); // l'image s'affiche dans l'éditeur
	const canSave = $derived(!listLike || selected.length > 0);


	const list = $derived(data.lists.find((l) => l.id === listId));
	const labelOf = $derived(new Map(list?.items.map((i) => [i.id, i.label]) ?? []));
	const hits = $derived.by(() => {
		const f = filter.trim().toLocaleLowerCase('fr');
		const items = list?.items ?? [];
		return f ? items.filter((i) => i.label.toLocaleLowerCase('fr').includes(f)) : items;
	});
	const shown = $derived(hits.slice(0, 150));

	function changeList(id: number) {
		listId = id;
		// Revenir sur la liste d'origine restaure ses bonnes réponses ; une autre liste repart de zéro.
		selected = id === data.question?.listId ? [...data.question.correct] : [];
	}
	const toggle = (id: number) => (selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
	const locked = $derived((q?.answered ?? 0) > 0);
</script>

<div class="row">
	<a href="/admin/questions" class="back">← Questions</a>
</div>
<h1 class="title-on-bg">{q ? 'Préparer le cadeau' : 'Nouvelle quête'}</h1>

<!-- Collant : après « Enregistrer » on est en bas de page, le message doit rester visible. -->
<div class="flash">
	{#if page.url.searchParams.has('created') && !form}<p class="notice ok" role="status">Quête créée !</p>{/if}
	<Notice {form} />
</div>

<form method="POST" action="?/save" enctype="multipart/form-data" use:enhance={() => ({ update }) => update({ reset: false })} class="wizard">
		{#if locked}
			<p class="notice error">{q?.answered} joueur(s) ont déjà répondu : le type et la solution sont figés.</p>
		{/if}

		<section class="card step" aria-labelledby="s1">
			<h2 class="step-title" id="s1"><span class="n">1</span> Quel type de quête ?</h2>
			{#each GROUPS as g (g.id)}
				<div class="grp">
					<p class="hand grp-name">{g.name}</p>
					<div class="tiles">
						{#each TYPES.filter((t) => t.group === g.id) as t (t.id)}
							<label class="tile" class:on={type === t.id} class:off={locked && type !== t.id} title={t.hint}>
								<input type="radio" name="type" value={t.id} bind:group={type} disabled={locked && type !== t.id} />
								<span class="ico" aria-hidden="true">{t.icon}</span>
								<strong>{t.label}</strong>
								<small>{t.short}</small>
							</label>
						{/each}
					</div>
				</div>
			{/each}
			<p class="explain">{TYPES.find((t) => t.id === type)?.hint}</p>
		</section>

		<section class="card step stack" aria-labelledby="s2">
			<h2 class="step-title" id="s2"><span class="n">2</span> La question</h2>
<div class="grid2">
				<label class="field">
					<span>jour</span>
					<select name="day" value={data.prefillDay}>
						<option value="">— pas encore de jour —</option>
						{#each data.days as d (d.date)}
							<option value={d.date}>{dayLabel(d.date)} · {d.time}{d.excluded ? ' (exclu)' : ''}</option>
						{/each}
					</select>
				</label>
				{#if data.days.length === 0}
					<p class="muted">Aucune case libre : génère le calendrier dans <a href="/admin/reglages">Réglages</a>.</p>
				{/if}
			</div>

			<label class="field">
				<span>la question</span>
				<textarea name="text" rows="3" maxlength="500" required placeholder="Quel collaborateur a…">{q?.text ?? ''}</textarea>
			</label>

		</section>

		<details class="card step media" open={needsImage || onImage2 || !!q?.hasImage || !!q?.hasImage2 || !!q?.hasAudio}>
			<summary class="step-title">
				<span class="n">3</span> Médias
				<span class="muted sum">image · 2e image · audio</span>
				{#if needsImage}<span class="pill gold">image obligatoire</span>{:else if onImage2}<span class="pill gold">2e image obligatoire</span>{/if}
			</summary>
			<div class="media-grid">
			<div class="field">
				<span>{needsImage ? 'l’image (obligatoire)' : 'une image ? (optionnel)'}</span>
				<div class="row">
					{#if imageSrc && !drawnOn}<img src={imageSrc} alt="Visuel actuel de la question" class="thumb" />{/if}
					<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" onchange={pickImage} disabled={locked && needsImage} />
					{#if q?.hasImage && !needsImage}<label class="check"><input type="checkbox" name="removeImage" /> retirer l'image</label>{/if}
				</div>
				<p class="muted">JPG, PNG, WebP ou GIF, 2 Mo maximum. Visible par les joueurs seulement à l'ouverture.</p>
			</div>

			<div class="field">
				<span>une 2e image ? (optionnel)</span>
				<div class="row">
					{#if image2Src}<img src={image2Src} alt="Deuxième visuel actuel" class="thumb" />{/if}
					<input type="file" name="image2" accept="image/png,image/jpeg,image/webp,image/gif" onchange={pickImage2} />
					{#if q?.hasImage2}<label class="check"><input type="checkbox" name="removeImage2" /> retirer la 2e image</label>{/if}
				</div>
				<p class="muted">
					{#if onImage2}Obligatoire : les joueurs cliquent dessus (ex. le plan des locaux), toujours nette.
					{:else}{type === 'zone' || type === 'pin' ? 'Par exemple la photo de l’objet à retrouver sur le plan. ' : ''}Toujours montrée nette, à côté de la question.{/if}
				</p>
			</div>

			<div class="field">
				<span>un extrait audio ? (blind test, optionnel)</span>
				<div class="row">
					{#if q?.hasAudio}<audio controls preload="none" src="/audio/q/{q.id}" aria-label="Extrait audio actuel"></audio>{/if}
					<input type="file" name="audio" accept="audio/mpeg,.mp3" />
					{#if q?.hasAudio}<label class="check"><input type="checkbox" name="removeAudio" /> retirer l'audio</label>{/if}
				</div>
				<p class="muted">MP3, 3 Mo maximum (10 à 20 s suffisent). Titre et artiste du fichier sont effacés. Pour un blind test, choisis QCM ou Liste comme type de question : le joueur écoute puis répond.</p>
			</div>

			</div>
		</details>

		<section class="card step stack" aria-labelledby="s4">
			<h2 class="step-title" id="s4"><span class="n">4</span> La réponse</h2>
			{#if staged}
				<fieldset class="types">
					<legend class="hand">comment répondre ?</legend>
					<div class="row">
						{#each [{ id: 'list', label: 'Dans une liste' }, { id: 'zone', label: 'Zone sur la 2e image' }, { id: 'pin', label: 'Viser juste sur la 2e image' }] as m (m.id)}
							<label class="type" class:on={answer === m.id}>
								<input type="radio" name="answer" value={m.id} bind:group={answer} disabled={locked && answer !== m.id} />
								{m.label}
							</label>
						{/each}
					</div>
					{#if onImage2}<p class="muted">Ex. « Où a été prise cette photo ? » : le joueur clique sur le plan. Les points du clic sont multipliés par ceux du niveau de {type === 'zoom' ? 'dézoom' : 'défloutage'}.</p>{/if}
				</fieldset>
			{/if}

			{#if type === 'blur'}
				<p class="notice ok">
					La photo démarre très pixellisée : chaque joueur peut la déflouter lui-même, au prix de points.
					11 niveaux : les premiers clics coûtent 5 %, puis de plus en plus (100 → 95 → 90 → 85 → 78 → 70 → 60 → 50 → 40 → 30 %), et la photo n'est nette qu'au dernier (20 %).
				</p>
			{/if}
			{#if type === 'zoom'}
				<div class="field">
					<span>point de départ du zoom</span>
					<PointEditor src={imageSrc} bind:point disabled={locked} hint="Clique sur le détail à montrer en très gros plan au départ." />
					<fieldset class="zoom-steps">
						<legend>crans du zoom : % de la largeur visible à chaque niveau</legend>
						<div class="steps">
							{#each zoomSteps as _, i (i)}
								<label class="step">
									<span class="muted">n° {i + 1} · {pts(i)} pts %</span>
									<input type="number" name="zoomStep" bind:value={zoomSteps[i]} min="1" max="99" step="0.5" readonly={locked} aria-label="Cran {i + 1} : % visible" />
								</label>
							{/each}
							<span class="step"><span class="muted">n° {zoomSteps.length + 1} · {pts(zoomSteps.length)} pts %</span><strong>100 %</strong></span>
						</div>
					</fieldset>
					<div class="row">
						<button type="button" class="btn small secondary" disabled={locked || zoomSteps.length <= ZOOM_STEPS_MIN} onclick={() => (zoomSteps = zoomSteps.slice(0, -1))}>− un cran</button>
						<button type="button" class="btn small secondary" disabled={locked || zoomSteps.length >= ZOOM_STEPS_MAX} onclick={() => (zoomSteps = [...zoomSteps, Math.min(99, Math.round(((zoomSteps.at(-1) ?? 0) + 100) / 2))])}>+ un cran</button>
						<button type="button" class="btn small secondary" disabled={locked} onclick={() => (zoomSteps = ZOOM_CROPS.slice(0, -1).map((v) => v * 100))}>Remettre par défaut</button>
					</div>
					<p class="muted">Petit = très zoomé. Chaque cran doit montrer plus que le précédent ; le dernier montre l'image entière. {zoomSteps.length + 1} niveaux : les points vont de 100 % au 1er à 20 % au dernier.</p>
				</div>
			{/if}
			{#if listLike}
			<div class="field">
					<span id="list-label">réponses possibles depuis la liste…</span>
					<div class="row" role="radiogroup" aria-labelledby="list-label">
						{#each data.lists as l (l.id)}
							<button type="button" role="radio" aria-checked={l.id === listId} class="btn small {l.id === listId ? '' : 'secondary'}" disabled={locked && l.id !== listId} onclick={() => changeList(l.id)}>
								{l.name} · {l.items.length}
							</button>
						{/each}
						<a href="/admin/listes" class="hand">+ gérer les listes</a>
					</div>
					<input type="hidden" name="listId" value={listId} />
				</div>
	{/if}
			{#if listLike}
			{#if data.lists.length === 0}
				<h2 id="ok-title">Bonnes réponses</h2>
				<p>Il faut d'abord une liste de réponses (par exemple « Collaborateurs »).</p>
				<a class="btn" href="/admin/listes">Créer une liste</a>
			{:else}
			<div>
				<h2 id="ok-title">Bonnes réponses</h2>
				<p class="hand" style="margin: 0">coche une ou plusieurs valeurs de « {list?.name} »</p>
			</div>

			<div class="row chips">
				{#each selected as id (id)}
					<input type="hidden" name="correct" value={id} />
					<span class="chip">
						{labelOf.get(id)}
						<button type="button" aria-label="Retirer {labelOf.get(id)}" disabled={locked} onclick={() => toggle(id)}>✕</button>
					</span>
				{:else}
					<span class="hand" style="color: var(--red-ink)">il faut au moins une bonne réponse !</span>
				{/each}
			</div>

			{#if locked}
				<!-- figé : message plus haut -->
			{:else if list && list.items.length === 0}
				<p>Cette liste est vide. <a href="/admin/listes/{list.id}">Ajoute des valeurs</a>.</p>
			{:else}
				<input type="search" bind:value={filter} placeholder="Filtrer…" aria-label="Filtrer les valeurs" />
				<ul class="items">
					{#each shown as item (item.id)}
						<li>
							<label class="check item" class:on={selected.includes(item.id)}>
								<input type="checkbox" checked={selected.includes(item.id)} onchange={() => toggle(item.id)} />
								{item.label}
							</label>
						</li>
					{/each}
				</ul>
				{#if hits.length > shown.length}<p class="muted">{hits.length - shown.length} de plus : affine le filtre.</p>{/if}
			{/if}
			{/if}
			{:else if type === 'choice'}
				<h2 id="ok-title">Propositions</h2>
				<p class="hand" style="margin: 0">2 à 6, et coche la bonne</p>
				<!-- Figé : les boutons radio sont désactivés et un champ désactivé n'est pas envoyé ; sans ce champ
				     caché, corriger une coquille dans le texte serait refusé (« coche la bonne proposition »). -->
				{#if locked && correctChoice !== null}<input type="hidden" name="correct" value={correctChoice} />{/if}
				{#each options as _, i (i)}
					<div class="opt-row">
						<input type="radio" name="correct" value={i} bind:group={correctChoice} aria-label="Proposition {i + 1} est la bonne réponse" disabled={locked} />
						<input type="text" name="option" bind:value={options[i]} maxlength="120" placeholder="Proposition {i + 1}{i < 2 ? '' : ' (optionnelle)'}" aria-label="Proposition {i + 1}" readonly={locked} />
					</div>
				{/each}
				<p class="muted">Laisse vides les lignes en trop. Elles seront mélangées à l'enregistrement (même ordre pour tous les joueurs) : la position de la bonne réponse ne trahit rien.</p>
			{:else if type === 'number'}
				<h2 id="ok-title">Bonne valeur</h2>
				<div class="grid2">
					<label class="field"><span>valeur exacte</span><input type="text" name="value" inputmode="decimal" bind:value={numberValue} placeholder="ex. 12 500" readonly={locked} /></label>
					<label class="field"><span>unité (optionnel)</span><input type="text" name="unit" bind:value={unit} maxlength="20" placeholder="cafés, km, €…" readonly={locked} /></label>
				</div>
				<p class="muted">Points : pile (à 1 % près) = 100 %, à 10 % = 70 %, à 25 % = 40 %, au-delà = 0.</p>
			{:else if type === 'order'}
				<h2 id="ok-title">Le bon ordre</h2>
				<p class="hand" style="margin: 0">saisis 3 à 5 éléments, du premier au dernier</p>
				{#each orderItems as _, i (i)}
					<div class="opt-row">
						<span class="rank">{i + 1}</span>
						<input type="text" name="item" bind:value={orderItems[i]} maxlength="120" placeholder="Élément {i + 1}{i < 3 ? '' : ' (optionnel)'}" aria-label="Élément en position {i + 1}" readonly={locked} />
					</div>
				{/each}
				<p class="muted">Les joueurs les verront mélangés. Points selon le nombre d'éléments à la bonne place.</p>
			{:else if type === 'match'}
				<h2 id="ok-title">Les paires</h2>
				<p class="hand" style="margin: 0">3 à 5 paires justes, la colonne de droite sera mélangée</p>
				{#each matchLeft as _, i (i)}
					<div class="opt-row pair">
						<input type="text" name="left" bind:value={matchLeft[i]} maxlength="120" placeholder="Gauche {i + 1}{i < 3 ? '' : ' (opt.)'}" aria-label="Élément de gauche {i + 1}" readonly={locked} />
						<span aria-hidden="true">→</span>
						<input type="text" name="right" bind:value={matchRight[i]} maxlength="120" placeholder="Droite {i + 1}{i < 3 ? '' : ' (opt.)'}" aria-label="Élément associé à gauche {i + 1}" readonly={locked} />
					</div>
				{/each}
				<p class="muted">Points selon le nombre de paires justes.</p>
			{:else if type === 'zone'}
				<h2 id="ok-title">Les bonnes zones</h2>
				<ZoneEditor src={imageSrc} bind:rects={zones} disabled={locked} />
			{:else if type === 'sixseven'}
				<h2 id="ok-title">Le défi</h2>
				<div class="grid2">
					<label class="field"><span>durée de la partie (secondes)</span><input type="number" name="seconds" min="3" max="60" bind:value={sevenSeconds} readonly={locked} /></label>
					<label class="field"><span>alternances pour le maximum de points</span><input type="number" name="goal" min="5" max="500" bind:value={sevenGoal} readonly={locked} /></label>
				</div>
				<p class="muted">
					Le joueur alterne ← et → (deux gros boutons sur téléphone) le plus vite possible avant la fin du chrono ; il s'échauffe d'abord autant qu'il veut, puis joue une seule partie notée.
					Points proportionnels au nombre d'alternances, plafonnés à l'objectif : avec {sevenGoal || '…'} alternances ou plus en {sevenSeconds || '…'} s, c'est le maximum. Défaut : 67 alternances en 10 s.
					Le décompte vient du navigateur du joueur : un score impossible à une main humaine (plus de 20 par seconde) est refusé, mais ce n'est pas infalsifiable.
				</p>
			{:else if type === 'whack'}
				<h2 id="ok-title">Le défi</h2>
				<div class="grid2">
					<label class="field"><span>durée de la partie (secondes)</span><input type="number" name="seconds" min="5" max="60" bind:value={whackSeconds} readonly={locked} /></label>
					<label class="field"><span>taupes pour le maximum de points</span><input type="number" name="goal" min="3" max="100" bind:value={whackGoal} readonly={locked} /></label>
				</div>
				<p class="muted">
					9 trous, une taupe à la fois (elle reste moins d'une seconde) ; taper à côté ne coûte rien. Essais libres, puis une seule partie notée.
					Points proportionnels aux taupes touchées, plafonnés à l'objectif. Défaut : 15 taupes en 15 s. Décompte fait par le navigateur du joueur (plus de 6 taupes par seconde refusé).
				</p>
			{:else if type === 'simon'}
				<h2 id="ok-title">Le défi</h2>
				<label class="field"><span>manches pour le maximum de points</span><input type="number" name="goal" min="3" max="20" bind:value={simonGoal} readonly={locked} /></label>
				<p class="muted">
					Le joueur regarde une séquence de couleurs puis la répète ; elle s'allonge d'une couleur à chaque manche. Une seule partie, la première erreur l'arrête.
					Points proportionnels aux manches réussies, maximum à {simonGoal || '…'} manches. Défaut : 8. Chaque case a une couleur, un symbole (▲ ● ■ ★) et sa note de musique (jouée en montrant la séquence et au toucher), donc le jeu reste lisible sans le son comme sans les couleurs.
				</p>
			{:else if type === 'timing'}
				<h2 id="ok-title">Le défi</h2>
				<label class="field"><span>durée visée (secondes)</span><input type="number" name="target" min="1" max="60" bind:value={timingTarget} readonly={locked} /></label>
				<p class="muted">
					Le chrono est visible à l'essai, caché pour la partie notée : le joueur l'arrête quand il pense être à {timingTarget || '…'} s. À 0,05 s près = 100 %, puis les points baissent jusqu'à 0 à 1 s d'écart. Défaut : 7 s.
					Le temps est mesuré par le navigateur du joueur : ce n'est pas infalsifiable.
				</p>
			{:else if type === 'timeline'}
				<h2 id="ok-title">Les événements</h2>
				<p class="hand" style="margin: 0">3 à 6 événements avec leur année, dans l’ordre que tu veux</p>
				{#each tlRows as _, i (i)}
					<div class="opt-row pair">
						<input type="text" name="item" bind:value={tlRows[i].item} maxlength="120" placeholder="Événement {i + 1}{i < 3 ? '' : ' (opt.)'}" aria-label="Événement {i + 1}" readonly={locked} />
						<input type="text" name="year" inputmode="numeric" bind:value={tlRows[i].year} maxlength="5" placeholder="Année" aria-label="Année de l’événement {i + 1}" style="max-width: 110px" readonly={locked} />
					</div>
				{/each}
				<p class="muted">Les joueurs les voient mélangés et les classent du plus ancien au plus récent ; les années sont dévoilées à la fin. Année négative = avant J.-C. Deux événements ne peuvent pas avoir la même année. Points selon le nombre d’événements à la bonne place.</p>
			{:else if type === 'puzzle'}
				<h2 id="ok-title">Le puzzle</h2>
				<div class="grid2">
					<label class="field"><span>colonnes (2 à 12)</span><input type="number" name="cols" min="2" max="12" bind:value={puzzleCols} readonly={locked} /></label>
					<label class="field"><span>lignes (2 à 11)</span><input type="number" name="rows" min="2" max="11" bind:value={puzzleRows} readonly={locked} /></label>
				</div>
				<label class="check"><input type="checkbox" name="preview" bind:checked={puzzlePreview} onclick={(e) => locked && e.preventDefault()} /> montrer le modèle (miniature de l’image entière) pendant le jeu</label>
				<label class="check"><input type="checkbox" name="hint" bind:checked={puzzleHint} onclick={(e) => locked && e.preventDefault()} /> cadre vert sur les pièces bien placées (aide)</label>
				{#if imageSrc}
					<div class="pz-prev" style:--c={Number(puzzleCols) || 1} style:--r={Number(puzzleRows) || 1}>
						<img src={imageSrc} alt="Grille de découpe" />
						<span class="pz-grid" aria-hidden="true"></span>
					</div>
				{/if}
				<p class="muted">
					{(Number(puzzleCols) || 0) * (Number(puzzleRows) || 0)} pièces : l’image est découpée dans le navigateur du joueur, les pièces sont mélangées (aucune n’est bien placée au départ) et il les remet en place
					en les glissant ou en touchant deux pièces. Points selon les pièces bien placées, avec le bonus de rapidité habituel. Défaut : 3 × 3. Au-delà de 8 × 8, les pièces deviennent petites sur téléphone.
					Le serveur ne peut pas cacher l’image (le joueur voit les pièces) : « sans modèle » rend le puzzle plus dur, pas infalsifiable. La grille en cours est gardée dans le navigateur du joueur.
				</p>
			{:else if type === 'place'}
				<h2 id="ok-title">Les zones et leurs textes</h2>
				<PlaceEditor src={imageSrc} bind:zones={placeZones} bind:penalty={placePenalty} disabled={locked} />
			{:else if type === 'pin'}
				<h2 id="ok-title">La cible</h2>
				<PointEditor src={imageSrc} bind:point disabled={locked} hint="Clique sur l'endroit exact à viser." />
				<p class="muted">Points selon la distance du clic (en part du grand côté de l'image) : à 3 % = 100 %, à 6 % = 70 %, à 12 % = 40 %, à 20 % = 15 %, au-delà = 0.</p>
			{:else if onImage2 && answer === 'zone'}
				<h2 id="ok-title">Les bonnes zones (2e image)</h2>
				<ZoneEditor src={image2Src} bind:rects={zones} disabled={locked} />
			{:else if onImage2}
				<h2 id="ok-title">La cible (2e image)</h2>
				<PointEditor src={image2Src} bind:point={target} prefix="t" disabled={locked} hint="Clique sur l'endroit exact à viser." />
				<p class="muted">Points selon la distance du clic : à 3 % = 100 %, à 6 % = 70 %, à 12 % = 40 %, à 20 % = 15 %, au-delà = 0 ; puis multipliés par le niveau de {type === 'zoom' ? 'dézoom' : 'défloutage'}.</p>
			{:else if type === 'word'}
				<h2 id="ok-title">Le mot</h2>
				<label class="field"><span>mot à trouver</span><input type="text" name="word" bind:value={word} minlength={WORD_MIN} maxlength={WORD_MAX} autocomplete="off" placeholder="ex. ATLAS" readonly={locked} /></label>
				<p class="muted">
					{WORD_MIN} à {WORD_MAX} lettres, un seul mot (accents ignorés, ni espace ni tiret). Les joueurs ont 6 essais ; trouvé au 1er essai = {WORD_POINTS.map((p) => `${Math.round(p * 100)} %`).join(' → ')} au 6e.
					La question sert d'indice : « Nom du projet de migration cloud lancé en 2024 ».
				</p>
			{:else if type === 'anagram'}
				<h2 id="ok-title">La réponse</h2>
				<label class="field"><span>mot ou expression à retrouver</span><input type="text" name="word" bind:value={word} maxlength="40" autocomplete="off" placeholder="ex. Père Noël" readonly={locked} /></label>
				<p class="muted">
					{ANAGRAM_MIN} à {ANAGRAM_MAX} lettres, plusieurs mots possibles (accents ignorés, pas de chiffres). Les joueurs voient les lettres mélangées et le nombre de lettres de chaque mot ; une seule tentative.
					Seule cette réponse compte : évite un mot qui a d'autres anagrammes courantes (NICHE / CHIEN).
				</p>
			{/if}
		</section>

		<div class="actions row">
			<button class="btn big" type="submit" disabled={!canSave}>Enregistrer</button>
			{#if q}
				<!-- Aperçu de la page joueur, rattachée à un jour ou non : réponse testée, jamais enregistrée. -->
				<a class="btn secondary" href="/jour/apercu-{q.id}">Tester en aperçu</a>
			{/if}
		</div>
	</form>

{#if q && locked}
	<form method="POST" action="?/resetAnswers" use:enhance={() => ({ update }) => update({ reset: true })} class="card reset-zone">
		<p><strong>Remettre cette question à zéro</strong> : efface les {q.answered} réponse(s) et leurs points, <em>uniquement pour cette question</em> (les autres quêtes et les rattrapages ne bougent pas). Les joueurs pourront rejouer ; le type, la solution et l’image redeviennent modifiables.</p>
		<input type="hidden" name="expected" value={q.answered} />
		<div class="row">
			<label>Tape <b>EFFACER</b> <input name="confirm" autocomplete="off" required /></label>
			<button class="btn danger small" type="submit">Effacer les réponses</button>
		</div>
	</form>
{/if}

{#if q}
	<form method="POST" action="?/delete" use:enhance class="card row danger-zone">
		<label class="check"><input type="checkbox" required /> je veux supprimer cette quête</label>
		<button class="btn danger small" type="submit" disabled={locked}>Supprimer</button>
	</form>
{/if}

<style>
	.back { color: var(--white); font-family: var(--font-hand); font-size: 20px; }
	h1 { font-size: clamp(30px, 6vw, 40px); }
	h2 { font-size: 22px; }
	.flash { position: sticky; top: 10px; z-index: 30; display: flex; flex-direction: column; gap: 8px; }
	.flash :global(.notice) { box-shadow: 0 4px 0 var(--ink); }
	.wizard { max-width: 900px; display: flex; flex-direction: column; gap: 22px; }
	.step { margin: 0; }
	.step-title { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 0 0 14px; font: 700 26px var(--font-title); }
	.step.stack .step-title { margin-bottom: 0; }
	.n { flex: none; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; border: 3.5px solid var(--ink); border-radius: 50%; background: var(--gold); box-shadow: 0 3px 0 var(--ink); font: 700 18px var(--font-title); }
	.sum { font: 400 15px var(--font-body); }
	/* Type : des tuiles rangées par famille, la sélection ressort. */
	.grp + .grp { margin-top: 14px; }
	.grp-name { margin: 0 0 6px; font-size: 20px; }
	.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(158px, 1fr)); gap: 10px; }
	.tile { position: relative; display: flex; flex-direction: column; gap: 1px; padding: 10px 12px; border: 3px solid var(--ink); border-radius: 16px; background: var(--white); cursor: pointer; transition: transform 0.1s, box-shadow 0.1s; }
	.tile:hover:not(.off) { transform: translateY(-2px); box-shadow: 0 4px 0 var(--ink); }
	.tile.on { background: var(--gold); box-shadow: 0 4px 0 var(--ink); transform: translateY(-2px); }
	.tile.off { opacity: 0.45; cursor: not-allowed; }
	.tile:focus-within { outline: 4px solid var(--gold); outline-offset: 2px; }
	.tile input { position: absolute; opacity: 0; width: 1px; height: 1px; }
	.tile .ico { font-size: 26px; line-height: 1.1; }
	.tile strong { font: 700 17px var(--font-title); }
	.tile small { font-size: 13px; line-height: 1.2; opacity: 0.8; }
	.explain { margin: 14px 0 0; padding: 10px 14px; border: 3px dashed var(--ink); border-radius: 14px; background: var(--paper); }
	/* Médias : repliés quand ils ne servent pas, trois cartes côte à côte sinon. */
	.media > summary { margin: 0; cursor: pointer; list-style: none; }
	.media > summary::-webkit-details-marker { display: none; }
	.media > summary::after { content: '▾'; margin-left: auto; transition: transform 0.15s; }
	.media[open] > summary::after { transform: rotate(180deg); }
	.media[open] > summary { margin-bottom: 14px; }
	.media-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; align-items: start; }
	.media-grid > .field { padding: 12px; border: 3px solid var(--ink); border-radius: 16px; background: var(--paper); min-width: 0; }
	.actions { position: sticky; bottom: 12px; z-index: 5; padding: 10px 14px; border: 3.5px solid var(--ink); border-radius: 20px; background: var(--paper); box-shadow: 0 5px 0 var(--ink); }
	.thumb { max-height: 90px; border: 3px solid var(--ink); border-radius: 12px; }
	.chips { min-height: 40px; }
	.chip { display: inline-flex; align-items: center; gap: 4px; padding: 4px 6px 4px 12px; border: 3px solid var(--ink); border-radius: 999px; background: var(--green); font-family: var(--font-title); font-weight: 600; }
	.chip button { width: 28px; height: 28px; border: 0; border-radius: 50%; background: transparent; cursor: pointer; font-weight: 700; }
	.items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 380px; overflow-y: auto; }
	.item { padding: 6px 12px; border: 2.5px solid #e2d8c8; border-radius: 12px; font-family: var(--font-title); font-weight: 500; }
	.item.on { border-color: var(--ink); background: #e3f6eb; }
	.types { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
	.types legend { font-size: 20px; padding: 0; margin-bottom: 4px; }
	.type { display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px; border: 3px solid var(--ink); border-radius: 999px; background: var(--white); font: 600 16px var(--font-title); cursor: pointer; }
	.type.on { background: var(--gold); box-shadow: 0 3px 0 var(--ink); }
	.type:focus-within { outline: 4px solid var(--gold); outline-offset: 2px; }
	.type input { position: absolute; opacity: 0; width: 1px; height: 1px; }
	.opt-row { display: flex; align-items: center; gap: 10px; }
	.opt-row input[type='radio'] { width: 24px; height: 24px; flex: none; accent-color: var(--green-dark); }
	.pair span { font: 700 18px var(--font-title); }
	.rank { width: 32px; height: 32px; flex: none; border: 3px solid var(--ink); border-radius: 50%; background: var(--gold); display: flex; align-items: center; justify-content: center; font: 700 15px var(--font-title); }
	.zoom-steps { border: 0; margin: 0; padding: 0; }
	.zoom-steps legend { padding: 0; margin-bottom: 6px; }
	.steps { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
	.step { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
	.step strong { padding: 8px 0; }
	.pz-prev { position: relative; max-width: 420px; border: 3px solid var(--ink); border-radius: 8px; overflow: hidden; line-height: 0; }
	.pz-prev img { width: 100%; height: auto; }
	.pz-grid { position: absolute; inset: 0; background-image: linear-gradient(to right, rgb(255 255 255 / 0.85) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.85) 1px, transparent 1px); background-size: calc(100% / var(--c)) calc(100% / var(--r)); box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.4); }
	.reset-zone { display: flex; flex-direction: column; gap: 10px; padding: 14px 20px; }
	.danger-zone { justify-content: space-between; padding: 14px 20px; }
</style>
