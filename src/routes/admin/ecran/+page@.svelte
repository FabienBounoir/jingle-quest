<script lang="ts">
	import { flip } from 'svelte/animate';
	import { invalidateAll } from '$app/navigation';
	import Avatar from '$lib/components/Avatar.svelte';
	import Countdown321 from '$lib/components/Countdown321.svelte';
	import { countdown, serverClock } from '$lib/clock.svelte';
	import { dayLabel } from '$lib/dates';
	import { connectLive, live } from '$lib/live.svelte';
	let { data } = $props();

	// Vue « tv » : top 10 en direct, réponses une par une ; la télé ne compte pas dans la présence.
	$effect(() => connectLive('tv'));

	// « Nina vient de répondre ! » : 10 bulles au plus à l'écran, chacune 4 s.
	const BUBBLES = 10;
	let bubbles = $state<{ key: number; name: string }[]>([]);
	let more = $state(0); // réponses qui n'ont pas eu de bulle (rafale à l'ouverture)
	$effect(() => {
		const on = (e: Event) => {
			if (bubbles.length >= BUBBLES) {
				more++;
				setTimeout(() => (more = Math.max(0, more - 1)), 4000);
				return;
			}
			const b = { key: Math.random(), name: (e as CustomEvent<string>).detail };
			bubbles = [...bubbles, b];
			// Par clé : la bulle dans le tableau est un proxy $state, jamais === à l'objet d'origine.
			setTimeout(() => (bubbles = bubbles.filter((x) => x.key !== b.key)), 4000);
		};
		addEventListener('jq-answer', on);
		return () => removeEventListener('jq-answer', on);
	});

	// ▲ qui clignote quelques secondes quand quelqu'un gagne des places.
	let gains = $state<Record<string, number>>({});
	let prevRanks: Map<string, number> | null = null;
	$effect(() => {
		const list = live.top;
		if (!list) return;
		const ranks = new Map(list.map((r) => [r.userId, r.rank]));
		if (prevRanks) {
			for (const [id, rank] of ranks) {
				const before = prevRanks.get(id);
				const up = before === undefined ? 0 : before - rank; // entrée dans le top : pas de flèche (on ne sait pas d'où)
				if (up <= 0) continue;
				gains = { ...gains, [id]: up };
				setTimeout(() => {
					if (gains[id] === up) {
						const { [id]: _, ...rest } = gains;
						gains = rest;
					}
				}, 5000);
			}
		}
		prevRanks = ranks;
	});
	// Ouverture d'une case ou calendrier modifié : on recharge question du jour et compte à rebours.
	let seen = '';
	$effect(() => {
		const key = `${live.opened.seq}/${live.scheduleSeq}`;
		if (seen && key !== seen) invalidateAll();
		seen = key;
	});

	// svelte-ignore state_referenced_locally
	const clock = serverClock(data.serverNow);
	const left = $derived(data.next ? data.next.opensAt - clock.now : 0);
	const t = $derived(countdown(left));
	const final = $derived(data.next && left > 0 && left <= 3000 ? Math.ceil(left / 1000) : null);
	// Filet de sécurité si l'ouverture n'arrive pas par le flux (reconnexion à ce moment-là).
	let reloadedFor = 0;
	$effect(() => {
		if (data.next && left <= -2000 && reloadedFor !== data.next.opensAt) {
			reloadedFor = data.next.opensAt;
			invalidateAll();
		}
	});

	const top = $derived((live.top ?? data.top).slice(0, 10));
	const podium = $derived(top.slice(0, 3));
	const rest = $derived(top.slice(3));
	const answered = $derived(data.today && live.answered?.questionId === data.today.questionId ? live.answered.count : (data.today?.answered ?? 0));
	const players = $derived(Math.max(data.players, live.ranked));
	const short = (n: string) => {
		const [first, ...others] = n.split(/\s+/);
		return others.length ? `${first} ${others.at(-1)![0]}.` : first;
	};
	const ORDER = [1, 0, 2]; // 2e, 1er, 3e
	const COLORS = ['#1F8A55', '#C62F3B', '#2D4B9A'];

	let full = $state(false);
	$effect(() => {
		const on = () => (full = !!document.fullscreenElement);
		document.addEventListener('fullscreenchange', on);
		return () => document.removeEventListener('fullscreenchange', on);
	});
</script>

<svelte:head><title>Écran géant · {data.eventName}</title></svelte:head>

{#if final !== null}<Countdown321 value={final} />{/if}

<div class="bubbles" aria-live="polite">
	{#each bubbles as b (b.key)}<p class="bubble hand">{b.name} vient de répondre !</p>{/each}
	{#if more > 0}<p class="bubble hand more">et {more} autre{more > 1 ? 's' : ''}…</p>{/if}
</div>

<main class="tv">
	<header>
		<div class="brand">
			{#if data.hasLogo}<img src="/img/logo" alt="" class="logo" />{/if}
			<h1 class="title-on-bg">{data.eventName}</h1>
		</div>
		<div class="live hand" class:off={!live.connected}>
			<span class="dot"></span>{live.connected ? 'en direct' : 'reconnexion…'}
		</div>
		{#if !full}
			<button class="btn secondary small" onclick={() => document.documentElement.requestFullscreen?.()}>Plein écran</button>
		{/if}
	</header>

	<div class="grid">
		<section class="card stack question">
			{#if data.today}
				<p class="hand kicker">quête n°{data.today.number} · {dayLabel(data.today.date)}</p>
				<h2>{data.today.text}</h2>
				{#if data.today.letters}<p class="letters">{data.today.letters.split('').join(' ')}</p>{/if}
				{#if data.today.image || data.today.image2}
					<div class="qimgs">
						{#if data.today.image}<img class="qimg" src="/img/q/{data.today.image}" alt="" />{/if}
						{#if data.today.image2}<img class="qimg" src="/img/q/{data.today.image2}?n=2" alt="" />{/if}
					</div>
				{/if}
				<p class="count"><strong>{answered}</strong> réponse{answered > 1 ? 's' : ''} sur {players} joueur{players > 1 ? 's' : ''}</p>
			{:else}
				<h2>Le calendrier n'a pas encore commencé</h2>
			{/if}

			<div class="next">
				{#if data.next}
					<p class="hand">prochain cadeau {dayLabel(data.next.date)} à {data.next.time.replace(':', 'h')}</p>
					<p class="clock" aria-live="off">
						{#if t.d > 0}<span>{t.d}<small>j</small></span>{/if}
						<span>{t.h}<small>h</small></span><span>{t.m}<small>min</small></span><span>{t.s}<small>s</small></span>
					</p>
				{:else}
					<p class="hand">{data.ended ? 'l’aventure est terminée, merci à tous !' : 'dernière case ouverte : à vous de jouer !'}</p>
				{/if}
			</div>
		</section>

		<section class="board">
			{#if top.length === 0}
				<div class="card"><p class="hand">personne n'a encore répondu… à vous de jouer !</p></div>
			{:else}
				<div class="podium">
					{#each ORDER as i (i)}
						{#if podium[i]}
							<div class="step s{i + 1}">
								<Avatar class="av" style="background: {COLORS[i]}" userId={podium[i].userId} name={podium[i].name} />
								<span class="who">{short(podium[i].name)}{#if gains[podium[i].userId]}<span class="up"> ▲{gains[podium[i].userId]}</span>{/if}</span>
								<span class="block"><span>{i + 1}</span><small>{podium[i].points} pts</small></span>
							</div>
						{/if}
					{/each}
				</div>
				{#if rest.length}
					<ol class="card list">
						{#each rest as r (r.userId)}
							<li animate:flip={{ duration: 500 }}>
								<span class="rk">{r.rank}</span>
								<Avatar class="mini" userId={r.userId} name={r.name} />
								<span class="nm">{r.name}</span>
								{#if gains[r.userId]}<span class="gain">▲{gains[r.userId]}</span>{:else if r.delta}<span class="delta {r.delta > 0 ? 'up' : 'down'}">{r.delta > 0 ? '▲' : '▼'}{Math.abs(r.delta)}</span>{/if}
								<span class="pts">{r.points}</span>
							</li>
						{/each}
					</ol>
				{/if}
			{/if}
		</section>
	</div>
</main>

<style>
	/* Pensé pour une télé 16:9 vue de loin : tout en vw, rien ne défile. */
	.tv { height: 100vh; height: 100dvh; box-sizing: border-box; padding: 2vw 2.5vw; display: flex; flex-direction: column; gap: 1.6vw; overflow: hidden; }
	header { display: flex; align-items: center; gap: 1.5vw; }
	.brand { display: flex; align-items: center; gap: 1vw; flex: 1; min-width: 0; }
	.logo { height: 4vw; min-height: 40px; }
	h1 { font-size: clamp(28px, 3.4vw, 64px); }
	.live { display: inline-flex; align-items: center; gap: 8px; color: var(--white); font-size: clamp(16px, 1.4vw, 28px); }
	.dot { width: 14px; height: 14px; border-radius: 50%; background: #3fdc7a; border: 2.5px solid var(--ink); animation: pulse 1.4s ease-in-out infinite; }
	.live.off .dot { background: var(--grey); animation: none; }
	@keyframes pulse { 50% { transform: scale(1.35); } }
	.grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1.1fr; gap: 2vw; }
	.question { min-height: 0; padding: 2vw; justify-content: flex-start; gap: 1.2vw; }
	.kicker { margin: 0; font-size: clamp(18px, 1.6vw, 32px); }
	.question h2 { font-size: clamp(26px, 2.8vw, 56px); line-height: 1.15; }
	.qimgs { flex: 1; min-height: 0; display: flex; gap: 2vw; }
	.qimgs .qimg { flex: 1 1 0; min-width: 0; }
	.letters { margin: 0; font: 700 clamp(28px, 3.2vw, 64px) var(--font-title); letter-spacing: 0.1em; }
	.qimg { flex: 1; min-height: 0; max-width: 100%; object-fit: contain; border: 4px solid var(--ink); border-radius: 18px; background: var(--white); }
	.count { margin: 0; font-size: clamp(18px, 1.5vw, 30px); }
	.count strong { font: 700 clamp(28px, 2.6vw, 52px) var(--font-title); }
	.next {
		margin-top: auto; border-top: 3px dashed var(--ink); padding-top: 1vw; }
	.next p { margin: 0; font-size: clamp(18px, 1.6vw, 32px); }
	.next p::first-letter { text-transform: uppercase; }
	.clock { display: flex; gap: 1.2vw; font: 700 clamp(40px, 5vw, 110px)/1 var(--font-title) !important; font-variant-numeric: tabular-nums; margin-top: 0.5vw !important; }
	.clock small { font-size: 0.35em; margin-left: 0.1em; }
	.board { min-height: 0; display: flex; flex-direction: column; gap: 1.4vw; }
	.podium { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.2vw; align-items: end; }
	.step { display: flex; flex-direction: column; align-items: center; gap: 0.6vw; min-width: 0; }
	.step :global(.av) { width: 9vh; height: 9vh; min-width: 54px; min-height: 54px; border: 4px solid var(--ink); border-radius: 50%; color: var(--white); display: flex; align-items: center; justify-content: center; font: 700 1.8vw var(--font-title); }
	.s1 :global(.av) { width: 11vh; height: 11vh; }
	.who { max-width: 100%; padding: 0.2vw 0.8vw; border: 3px solid var(--ink); border-radius: 10px; background: var(--white); font: 600 clamp(16px, 1.4vw, 30px) var(--font-title); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.block { width: 100%; border: 4px solid var(--ink); border-radius: 20px 20px 8px 8px; box-shadow: 6px 6px 0 var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; font: 700 6vh/1 var(--font-title); }
	.block small { font-size: 0.32em; margin-top: 0.3vw; }
	.s1 .block { height: 19vh; background: var(--gold); }
	.s2 .block { height: 14vh; background: #e7e2da; }
	.s3 .block { height: 12vh; background: #f2b48a; }
	.list { list-style: none; margin: 0; padding: 1vw; flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 0.8vh; border-radius: 24px; }
	.list li { flex: none; display: flex; align-items: center; gap: 1vw; padding: 0.5vh 1vw; border: 3px solid var(--ink); border-radius: 14px; background: var(--white); }
	.rk { width: 3.8vh; height: 3.8vh; min-width: 26px; min-height: 26px; flex: none; border: 3px solid var(--ink); border-radius: 50%; display: flex; align-items: center; justify-content: center; font: 700 clamp(14px, 1.1vw, 24px) var(--font-title); }
	.list :global(.mini) { width: 3.8vh; height: 3.8vh; min-width: 26px; min-height: 26px; flex: none; border: 3px solid var(--ink); border-radius: 50%; background: var(--green-dark); color: var(--white); display: flex; align-items: center; justify-content: center; font: 600 clamp(12px, 0.9vw, 20px) var(--font-title); }
	.nm { flex: 1; min-width: 0; font: 600 clamp(16px, 1.3vw, 28px) var(--font-title); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.delta { padding: 0 0.5vw; border: 2.5px solid var(--ink); border-radius: 8px; font-size: clamp(12px, 0.9vw, 20px); }
	.delta.up { background: var(--green); }
	.delta.down { background: #ffb3a8; }
	.pts { font: 700 clamp(18px, 1.6vw, 34px) var(--font-title); font-variant-numeric: tabular-nums; }
	/* Écran peu haut (720p, 768p) : top 8 au lieu de 10, sinon la dernière ligne est coupée. */
	@media (min-width: 801px) and (max-height: 800px) {
		.list li:nth-child(n + 7) { display: none; }
	}
	/* Écran étroit (aperçu sur un téléphone) : on empile et on laisse défiler. */
	@media (max-width: 800px) {
		.tv { height: auto; overflow: visible; padding: 16px; gap: 16px; }
		.grid { grid-template-columns: 1fr; gap: 16px; }
		.s1 .block { height: 110px; } .s2 .block { height: 80px; } .s3 .block { height: 60px; }
		.block { font-size: 40px; }
		.list li { flex: none; max-height: none; padding: 8px 12px; }
	}
	.bubbles { position: fixed; z-index: 20; left: 2.5vw; bottom: 2vw; display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 0.6vh; pointer-events: none; }
	.bubble { margin: 0; padding: 0.4vh 1.2vw; border: 3px solid var(--ink); border-radius: 999px; background: var(--gold); box-shadow: 0 4px 0 var(--ink); font-size: clamp(16px, 1.5vw, 32px); white-space: nowrap; animation: arrive 4s ease-in-out forwards; }
	.bubble.more { background: var(--paper); animation: none; }
	@keyframes arrive { 0% { opacity: 0; transform: translateX(-20px) rotate(-2deg); } 8%, 85% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(8px); } }
	.gain, .up { color: var(--green-dark); font: 700 clamp(16px, 1.4vw, 30px) var(--font-title); animation: flash 0.5s steps(2, jump-none) 10; }
	.gain { padding: 0 0.5vw; border: 2.5px solid var(--ink); border-radius: 8px; background: var(--green); color: var(--ink); }
	@keyframes flash { 50% { opacity: 0.2; } }
	@media (prefers-reduced-motion: reduce) { .gain, .up, .bubble { animation: none; } }
</style>
