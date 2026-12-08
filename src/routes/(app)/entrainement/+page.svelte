<script lang="ts">
	import { TYPE_SHORT } from '$lib/qtypes';
	let { data } = $props();
</script>

<h1 class="title-on-bg">Entraînement</h1>
<p class="hand sub">des quêtes en plus, à rejouer à volonté · aucun point en jeu</p>

<section class="card stack">
	{#if data.questions.length === 0}
		<p class="hand">rien à se mettre sous la dent pour l'instant…</p>
	{:else}
		<ul class="list-rows">
			{#each data.questions as q (q.id)}
				<li>
					<span class="pill green">{TYPE_SHORT[q.type]}</span>
					<span class="text">{q.text}</span>
					<a href="/jour/entrainement-{q.id}" class="btn small">Jouer</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.sub { color: var(--white); }
	.text { flex: 1 1 220px; font-family: var(--font-title); font-weight: 600; font-size: 17px; }
</style>
