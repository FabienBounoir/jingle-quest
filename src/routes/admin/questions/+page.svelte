<script lang="ts">
	import { enhance } from '$app/forms';
	import { dayShort } from '$lib/dates';
	import { TYPE_SHORT as TYPE_LABELS, answerKind } from '$lib/qtypes';
	let { data } = $props();
</script>

<div class="row">
	<h1 class="title-on-bg">Questions</h1>
	<a class="btn" href="/admin/questions/new" style="margin-left: auto">+ Nouvelle question</a>
</div>

<section class="card stack">
	<p class="muted">Une question sans jour peut être proposée à l'entraînement : les joueurs y jouent à volonté, sans points, et la réponse leur est donnée.</p>
	{#if data.questions.length === 0}
		<p class="hand">aucune quête pour l'instant… crée la première !</p>
	{:else}
		<ul class="list-rows">
			{#each data.questions as q (q.id)}
				<li>
					{#if q.day}<span class="pill gold">{dayShort(q.day)}</span>{:else}<span class="pill grey">sans jour</span>{/if}
					<a href="/admin/questions/{q.id}" class="text">{q.text}</a>
					{#if answerKind(q.type, q.config) !== 'list'}
						<span class="pill green">{TYPE_LABELS[q.type]}</span>
						{#if q.type !== answerKind(q.type, q.config)}<span class="pill">{TYPE_LABELS[answerKind(q.type, q.config)]} sur la 2e image</span>{/if}
					{:else}
						{#if q.type !== 'list'}<span class="pill green">{TYPE_LABELS[q.type]}</span>{/if}
						<span class="pill">{q.list}</span>
						<span class="pill {q.correct ? 'green' : ''}">{q.correct} bonne{q.correct > 1 ? 's' : ''} réponse{q.correct > 1 ? 's' : ''}</span>
					{/if}
					{#if q.hasImage}<span class="pill">image</span>{/if}
					{#if q.hasAudio}<span class="pill">♪ audio</span>{/if}
					{#if q.answered}<span class="pill">{q.answered} réponse{q.answered > 1 ? 's' : ''} de joueurs</span>{/if}
					{#if !q.day}
						<form method="POST" action="?/practice" use:enhance>
							<input type="hidden" name="id" value={q.id} />
							<input type="hidden" name="on" value={q.practice ? '0' : '1'} />
							<button class="btn small {q.practice ? '' : 'secondary'}" type="submit" aria-pressed={q.practice}>{q.practice ? '✓ À l’entraînement' : '+ Entraînement'}</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.text { flex: 1 1 280px; font-family: var(--font-title); font-weight: 600; font-size: 17px; }
</style>
