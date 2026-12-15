<script lang="ts">
	import Avatar from '$lib/components/Avatar.svelte';
	let { data } = $props();
	let search = $state('');
	const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
	const shown = $derived(data.players.filter((p) => norm(`${p.name} ${p.email}`).includes(norm(search.trim()))));
</script>

<h1 class="title-on-bg">Joueurs</h1>
<p class="hand intro">touche un joueur pour voir ce qu'il a répondu à chaque quête</p>

<section class="card stack">
	<label class="field">
		<span>rechercher</span>
		<input type="search" bind:value={search} placeholder="nom ou e-mail" autocomplete="off" />
	</label>

	{#if data.players.length === 0}
		<p class="hand">personne ne s'est encore connecté.</p>
	{:else if shown.length === 0}
		<p class="hand">aucun joueur ne correspond.</p>
	{:else}
		<ul class="list-rows">
			{#each shown as p (p.id)}
				<li>
					<Avatar class="mini" userId={p.id} name={p.name} />
					<a href="/admin/joueurs/{p.id}" class="who">
						<span class="name">{p.name}{#if p.banned} <span class="pill">banni</span>{/if}</span>
						<span class="muted">{p.email}</span>
					</a>
					<span class="pill">{p.correct}/{p.answered} justes</span>
					<strong class="pts">{p.points} pts</strong>
				</li>
			{/each}
		</ul>
		<p class="muted">{shown.length} joueur{shown.length > 1 ? 's' : ''}</p>
	{/if}
</section>

<style>
	.intro { margin: -10px 0 0; color: var(--white); }
	.who { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; text-decoration: none; }
	.name { font-family: var(--font-title); font-size: 18px; font-weight: 600; text-decoration: underline; }
	.who .muted { overflow: hidden; text-overflow: ellipsis; }
	.pts { font: 700 18px var(--font-title); }
	:global(.mini) { width: 40px; height: 40px; flex: none; display: flex; align-items: center; justify-content: center; border: 3px solid var(--ink); border-radius: 50%; background: var(--gold); font: 700 14px var(--font-title); }
	p { margin: 0; }
</style>
