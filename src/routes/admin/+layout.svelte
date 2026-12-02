<script lang="ts">
	import { page } from '$app/state';
	import SoundToggle from '$lib/components/SoundToggle.svelte';
	let { children } = $props();
	const nav = [
		{ href: '/admin', label: 'Calendrier' },
		{ href: '/admin/questions', label: 'Questions' },
		{ href: '/admin/listes', label: 'Listes de réponses' },
		{ href: '/admin/reglages', label: 'Réglages' },
		{ href: '/admin/joueurs', label: 'Joueurs' },
		{ href: '/admin/stats', label: 'Statistiques' },
		{ href: '/admin/donnees', label: 'Données' }
	];
	const current = (href: string) =>
		href === '/admin' ? page.url.pathname === '/admin' : page.url.pathname.startsWith(href);
</script>

<div class="wrap">
	<header class="row">
		<span class="title-on-bg brand">L'atelier du Père Noël</span>
		<span class="sticker tilt">ADMIN</span>
		<span style="margin-left: auto"><SoundToggle /></span>
		<a class="btn secondary small" href="/">Voir le site joueur →</a>
	</header>

	<div class="layout">
		<nav aria-label="Administration" class="card side">
			{#each nav as n (n.href)}
				<a href={n.href} aria-current={current(n.href) ? 'page' : undefined}>{n.label}</a>
			{/each}
			<!-- Pages joueur, visibles en aperçu par un admin avant la fin de l'événement. -->
			<a href="/bilan" class="preview">Aperçu du bilan de fin ↗</a>
			<a href="/admin/ecran" class="preview" target="_blank" rel="noopener">Écran géant (télé) ↗</a>
		</nav>
		<main>{@render children()}</main>
	</div>
</div>

<style>
	.wrap { max-width: 1320px; margin: 0 auto; padding: 20px 20px 56px; display: flex; flex-direction: column; gap: 22px; }
	.brand { font-family: var(--font-title); font-size: clamp(24px, 5vw, 30px); }
	.tilt { transform: rotate(-4deg); background: var(--gold); color: var(--ink); }
	.layout { display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; }
	.side { flex: 1 1 200px; max-width: 260px; padding: 10px; display: flex; flex-direction: column; gap: 4px; border-radius: 22px; }
	.side a { padding: 10px 14px; border: 3px solid transparent; border-radius: 12px; font-family: var(--font-title); font-weight: 500; text-decoration: none; }
	.side a.preview { margin-top: 6px; border-top: 2.5px dashed var(--ink); border-radius: 0 0 12px 12px; font-size: 14px; }
	.side a[aria-current='page'] { background: var(--gold); border-color: var(--ink); font-weight: 600; }
	main { flex: 999 1 600px; min-width: 0; display: flex; flex-direction: column; gap: 20px; }
	/* Téléphone : le menu passe en ligne au-dessus du contenu. */
	@media (max-width: 700px) {
		.side { max-width: none; flex-direction: row; flex-wrap: wrap; }
	}
</style>
