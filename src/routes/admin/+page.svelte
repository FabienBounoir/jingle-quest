<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/Notice.svelte';
	import { dayLabel } from '$lib/dates';
	let { data, form } = $props();
	const active = $derived(data.days.filter((d) => !d.excluded));
	const missing = $derived(active.filter((d) => !d.questionId).length);
</script>

<h1 class="title-on-bg">Calendrier</h1>
<Notice {form} />

<section class="card stack">
	<h2>Annonce en direct</h2>
	<p class="muted">S'affiche tout de suite en bannière chez tous les joueurs connectés, et chez ceux qui arrivent ensuite.</p>
	<form method="POST" action="?/announce" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		<textarea name="text" rows="2" maxlength="280" placeholder="Petit souci technique, ouverture à 9h05 !" aria-label="Texte de l'annonce">{data.announcement}</textarea>
		<label class="check"><input type="checkbox" name="push" /> envoyer aussi en notification push (aux abonnés, même appli fermée)</label>
		<div class="row">
			<button class="btn" type="submit">Envoyer</button>
			{#if data.announcement}<button class="btn secondary" type="submit" name="clear" value="1" formnovalidate>Retirer</button>{/if}
		</div>
	</form>
</section>

{#if data.days.length === 0}
	<section class="card stack">
		<p>Pas encore de cases. Règle les dates puis génère le calendrier.</p>
		<a class="btn" href="/admin/reglages">Aller aux réglages</a>
	</section>
{:else}
	<p class="summary hand">
		{active.length} cases · {missing === 0 ? 'toutes ont leur quête !' : `${missing} sans quête`} · heures en {data.timezone}
	</p>
	<section class="card">
		<ul class="list-rows">
			{#each data.days as d (d.date)}
				<li class:excluded={d.excluded}>
					<div class="head">
						<span class="date">{dayLabel(d.date)}</span>
						{#if d.open}<span class="pill green">ouverte</span>{/if}
						{#if d.noBonus}<span class="pill">sans bonus</span>{/if}
						{#if d.fullPointsDays}<span class="pill gold">plein tarif {d.fullPointsDays} j de plus</span>{/if}
					</div>
					<div class="q">
						{#if d.questionId}
							<a href="/admin/questions/{d.questionId}" title={d.text}>{d.text}</a>
						{:else if !d.excluded}
							<a class="btn small" href="/admin/questions/new?day={d.date}">+ Créer la quête</a>
						{/if}
					</div>
					<form method="POST" action="?/day" use:enhance={() => ({ update }) => update({ reset: false })} class="day row">
						<input type="hidden" name="date" value={d.date} />
						<input type="time" name="time" value={d.time} aria-label="Heure d'ouverture du {dayLabel(d.date)}" required />
						<label class="check"><input type="checkbox" name="excluded" checked={d.excluded} /> exclu</label>
						<label class="check"><input type="checkbox" name="noBonus" checked={d.noBonus} /> sans bonus</label>
						<label class="check" title="Une réponse dans ces jours-là vaut les points du jour J (0 = rattrapage normal)">
							plein tarif <input class="jours" type="number" name="fullPointsDays" value={d.fullPointsDays} min="0" max="14" step="1" inputmode="numeric" aria-label="Jours de rattrapage au plein tarif après le {dayLabel(d.date)}" /> j
						</label>
						<button class="btn secondary small" type="submit">OK</button>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.summary { margin: -8px 0 0; color: var(--white); }
	/* Grille : date + quête en haut, réglages en dessous ; tout sur une ligne en grand écran. */
	.list-rows > li { display: grid; grid-template-columns: 1fr; gap: 6px; }
	.head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
	.date { font-family: var(--font-title); font-weight: 600; }
	.date::first-letter { text-transform: uppercase; }
	.q { min-width: 0; }
	.q a:not(.btn) { display: block; font-family: var(--font-title); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.day { gap: 4px 14px; flex-wrap: wrap; }
	.day input[type='time'] { width: 112px; }
	.day .check { min-height: 36px; gap: 6px; }
	.day .jours { width: 4.2em; }
	@media (min-width: 900px) {
		.list-rows > li { grid-template-columns: 200px minmax(0, 1fr) auto; align-items: center; column-gap: 16px; }
		.head { flex-direction: column; align-items: flex-start; gap: 2px; }
	}
	li.excluded { background: var(--grey); }
</style>
