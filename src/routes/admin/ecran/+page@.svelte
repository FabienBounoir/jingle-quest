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

	// Plein écran : double-clic n'importe où (le coin haut droit sert au QR code).
	const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});

	// Disposition selon les images : texte seul, image paysage (wide), portrait (tall), plan + objet (duo).
	const main = $derived(data.today?.image ? `/img/q/${data.today.image}` : data.today?.image2 ? `/img/q/${data.today.image2}?n=2` : null);
	const inset = $derived(data.today?.image && data.today.image2 ? `/img/q/${data.today.image2}?n=2` : null);
	// Proportions lues sur l'image chargée, rattachées à son adresse (une autre question repart de zéro).
	let shape = $state<{ src: string; ratio: number } | null>(null);
	function measure(img: HTMLImageElement, src: string) {
		const set = () => img.naturalWidth && (shape = { src, ratio: img.naturalHeight / img.naturalWidth });
		if (img.complete) set(); // déjà chargée avant l'hydratation
		img.addEventListener('load', set);
		return {
			update(next: string) {
				src = next;
				if (img.complete) set();
			},
			destroy: () => img.removeEventListener('load', set)
		};
	}
	const tall = $derived(shape?.src === main && shape.ratio > 1.1);
	const layout = $derived(!main ? 'text' : inset ? 'duo' : tall ? 'tall' : 'wide');
	const long = $derived((data.today?.text.length ?? 0) > 90);

	// Question trop longue pour la place (texte, propositions) : on réduit le texte par pas de 5 % (jusqu'à
	// 55 %) plutôt que de le couper ou de le faire passer sous le pied de carte.
	let bodyEl = $state<HTMLElement>();
	function fitText() {
		const el = bodyEl;
		if (!el) return;
		const card = el.parentElement!;
		let k = 1;
		card.style.setProperty('--k', '1');
		if (matchMedia('(max-width: 800px)').matches) return; // téléphone : la page défile
		// Seul le bloc texte compte : la photo penchée ou le polaroïd dépassent un peu exprès.
		const txt = el.querySelector<HTMLElement>('.txt');
		// Bas du dernier élément comparé au bas de la zone (scrollHeight compte aussi les jambages des chiffres).
		const over = () => {
			const last = txt?.lastElementChild;
			return !!last && last.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom + 1;
		};
		while (k > 0.55 && over()) card.style.setProperty('--k', String((k -= 0.05)));
	}
	$effect(() => {
		if (!bodyEl) return;
		const ro = new ResizeObserver(fitText);
		ro.observe(bodyEl);
		document.fonts?.ready.then(fitText);
		return () => ro.disconnect();
	});
	$effect(() => {
		void data.today?.questionId;
		void layout;
		fitText();
	});

	// Classement : autant de lignes que la hauteur en laisse (720p, 1080p, 4K…), jamais une ligne coupée.
	let listEl = $state<HTMLOListElement>();
	let fit = $state(7);
	function fitRows() {
		const el = listEl;
		if (!el) return;
		if (matchMedia('(max-width: 800px)').matches) return void (fit = 7); // téléphone : la page défile
		const row = el.querySelector('li');
		if (!row) return;
		const cs = getComputedStyle(el);
		const gap = parseFloat(cs.rowGap) || 0;
		const room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
		fit = Math.max(0, Math.floor((room + gap) / (row.offsetHeight + gap)));
	}
	$effect(() => {
		if (!listEl) return;
		const ro = new ResizeObserver(fitRows);
		ro.observe(listEl);
		document.fonts?.ready.then(fitRows); // la police change la hauteur des lignes
		return () => ro.disconnect();
	});
	$effect(() => {
		void rest.length;
		fitRows();
	});
	// Une ligne au moins reste dans le DOM pour mesurer, masquée si rien ne tient.
	const shown = $derived(rest.slice(0, Math.max(1, fit)));
</script>

<svelte:head><title>Écran géant · {data.eventName}</title></svelte:head>

{#if final !== null}<Countdown321 value={final} />{/if}

<div class="bubbles" aria-live="polite">
	{#each bubbles as b (b.key)}<p class="bubble hand">{b.name} vient de répondre !</p>{/each}
	{#if more > 0}<p class="bubble hand more">et {more} autre{more > 1 ? 's' : ''}…</p>{/if}
</div>

{#snippet footer()}
	<footer class="foot">
		{#if data.today}<p class="count"><strong>{answered}</strong> réponse{answered > 1 ? 's' : ''} sur {players} joueur{players > 1 ? 's' : ''}</p>{/if}
		{#if data.next}
			<p class="next">
				<span class="hand">prochain cadeau {dayLabel(data.next.date)} à {data.next.time.replace(':', 'h')}</span>
				<span class="clock" aria-live="off">
					{#if t.d > 0}<span>{t.d}<small>j</small></span>{/if}
					<span>{t.h}<small>h</small></span><span>{t.m}<small>min</small></span><span>{t.s}<small>s</small></span>
				</span>
			</p>
		{:else}
			<p class="hand next">{data.ended ? 'l’aventure est terminée, merci à tous !' : 'dernière case ouverte : à vous de jouer !'}</p>
		{/if}
	</footer>
{/snippet}

<main class="tv" ondblclick={toggleFull}>
	<header>
		<div class="brand">
			{#if data.hasLogo}<img src="/img/logo" alt="" class="logo" />{/if}
			<div class="titles">
				<h1 class="title-on-bg">{data.eventName}</h1>
				<!-- Annonce admin, la même que la bannière des joueurs (flux SSE) ; retirée quand l'admin la retire. -->
				{#if live.announce}
					{#key live.announce.id}
						<p class="announce" role="status" aria-live="polite"><span aria-hidden="true">📣</span><span class="atext">{live.announce.text}</span></p>
					{/key}
				{/if}
			</div>
		</div>
		<div class="live hand" class:off={!live.connected}>
			<span class="dot"></span>{live.connected ? 'en direct' : 'reconnexion…'}
		</div>
		<div class="scan">
			<!-- SVG produit par le serveur (bibliothèque qrcode) depuis ORIGIN : rien de saisi par un utilisateur. -->
			<div class="qr" role="img" aria-label="QR code vers le site du jeu">{@html data.qr}</div>
			<p class="scan-t">Scanne et joue !</p>
		</div>
	</header>

	<div class="grid {layout}">
		<section class="card question {layout}" class:long>
			{#if data.today}
				<div class="body" bind:this={bodyEl}>
					<div class="txt">
						<p class="hand kicker">quête n°{data.today.number} · {dayLabel(data.today.date)}</p>
						<h2>{data.today.text}</h2>
						{#if data.today.letters}<p class="letters">{data.today.letters.split('').join(' ')}</p>{/if}
						{#if data.today.options}
							<ol class="options">
								{#each data.today.options as o, i (i)}
									<li style:--c={['#ffc542', '#7fd1a6', '#f2b48a', '#b9c8f0', '#f6b3c8', '#d9cfc0'][i]}><span class="ab">{'ABCDEF'[i]}</span><span class="ot">{o}</span></li>
								{/each}
							</ol>
						{/if}
						{#if layout === 'tall'}{@render footer()}{/if}
					</div>
					{#if main}
						<div class="pic">
							<img class="qimg" src={main} alt="" use:measure={main} />
							{#if inset}
								<figure class="inset">
									<img src={inset} alt="" />
									<figcaption class="hand">à retrouver !</figcaption>
								</figure>
							{/if}
						</div>
					{/if}
				</div>
			{:else}
				<h2>Le calendrier n'a pas encore commencé</h2>
			{/if}

			<!-- Portrait : le pied passe dans la colonne de gauche, sous la question (la photo prend toute la hauteur). -->
			{#if layout !== 'tall'}{@render footer()}{/if}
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
					<ol class="card list" bind:this={listEl}>
						{#each shown as r, k (r.userId)}
							<li animate:flip={{ duration: 500 }} class:hide={k >= fit}>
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
	/* Même cadre que le logo de la page d'accueil : fond papier, contour, ombre, penché. */
	.logo { width: min(5vw, 9vh); height: min(5vw, 9vh); min-width: 44px; min-height: 44px; flex: none; box-sizing: border-box; padding: 0.4vw; transform: rotate(-6deg); border: 4px solid var(--ink); border-radius: 16px; background: var(--paper); box-shadow: 5px 5px 0 var(--ink); object-fit: contain; }
	.titles { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 0.7vw; }
	.announce { margin: 0; max-width: 100%; box-sizing: border-box; display: flex; align-items: center; gap: 0.7vw; padding: 0.4vw 1.1vw; border: 3.5px solid var(--ink); border-radius: 14px; background: var(--gold); box-shadow: 4px 4px 0 var(--ink); transform: rotate(-0.6deg); font: 600 clamp(16px, 1.35vw, 32px)/1.25 var(--font-title); animation: drop 0.4s ease-out; }
	/* 3 lignes au plus (annonce de 280 caractères) : l'en-tête ne mange pas la place de la question. */
	.atext { min-width: 0; white-space: pre-line; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
	@keyframes drop { from { opacity: 0; transform: translateY(-10px) rotate(-3deg); } }
	.scan { display: flex; align-items: center; gap: 1vw; padding: 0.5vw 1.2vw 0.5vw 0.5vw; border: 4px solid var(--ink); border-radius: 18px; background: var(--paper); box-shadow: 5px 5px 0 var(--ink); transform: rotate(1.5deg); }
	/* Assez grand pour être scanné à quelques mètres d'une télé. */
	.qr { width: min(7vw, 12vh); min-width: 72px; aspect-ratio: 1; box-sizing: border-box; padding: 0.4vw; border-radius: 8px; background: var(--white); }
	.qr :global(svg) { display: block; width: 100%; height: 100%; }
	.scan-t { margin: 0; font: 700 clamp(18px, 1.6vw, 36px)/1.1 var(--font-title); }
	h1 { font-size: clamp(28px, 3.4vw, 64px); }
	.live { display: inline-flex; align-items: center; gap: 8px; color: var(--white); font-size: clamp(16px, 1.4vw, 28px); }
	.dot { width: 14px; height: 14px; border-radius: 50%; background: #3fdc7a; border: 2.5px solid var(--ink); animation: pulse 1.4s ease-in-out infinite; }
	.live.off .dot { background: var(--grey); animation: none; }
	@keyframes pulse { 50% { transform: scale(1.35); } }
	/* minmax(0, 1fr) : la rangée prend la hauteur restante, jamais celle d'une grande image. */
	.grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 1.3fr 1fr; grid-template-rows: minmax(0, 1fr); gap: 2vw; }
	.grid.wide, .grid.duo { grid-template-columns: 1.5fr 1fr; }
	/* La carte ne déborde jamais : chaque bloc rétrécit (images) ou a une taille bornée (texte). */
	.question { display: flex; flex-direction: column; min-height: 0; overflow: hidden; padding: 2vw; justify-content: flex-start; gap: 1vw; }
	.body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1.2vw; }
	.tall .body { flex-direction: row; }
	.txt { flex: none; min-width: 0; display: flex; flex-direction: column; gap: calc(var(--k, 1) * 1vw); }
	.text .txt { flex: 1; justify-content: center; }
	.tall .txt { flex: 1; }
	.kicker { margin: 0; font-size: clamp(18px, 1.6vw, 32px); }
	.question h2 { font-size: calc(var(--k, 1) * clamp(24px, 2.6vw, 56px)); line-height: 1.12; text-wrap: balance; }
	.question.long h2 { font-size: calc(var(--k, 1) * clamp(20px, 2vw, 44px)); }
	.question.text h2 { font-size: calc(var(--k, 1) * clamp(30px, 3.6vw, 80px)); }
	/* Portrait : la question a toute la colonne de gauche pour elle. */
	.question.tall h2 { font-size: calc(var(--k, 1) * clamp(26px, 3.2vw, 68px)); }
	.question.tall.long h2 { font-size: calc(var(--k, 1) * clamp(22px, 2.4vw, 52px)); }
	.question.text.long h2 { font-size: calc(var(--k, 1) * clamp(24px, 2.7vw, 60px)); }
	.letters { margin: 0; font: 700 calc(var(--k, 1) * clamp(28px, 3.2vw, 72px)) var(--font-title); letter-spacing: 0.1em; }
	.options { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.9vw; }
	.options li { display: flex; align-items: center; gap: 0.8vw; min-width: 0; padding: calc(var(--k, 1) * 0.7vw) 1vw; border: 3.5px solid var(--ink); border-radius: 16px; background: var(--c); box-shadow: 4px 4px 0 var(--ink); }
	.ab { width: 2.4vw; height: 2.4vw; min-width: 28px; min-height: 28px; flex: none; border: 3px solid var(--ink); border-radius: 50%; background: var(--white); display: flex; align-items: center; justify-content: center; font: 700 clamp(14px, 1.2vw, 28px) var(--font-title); }
	.ot { min-width: 0; font: 600 calc(var(--k, 1) * clamp(16px, 1.5vw, 34px))/1.15 var(--font-title); overflow-wrap: anywhere; }
	.pic { flex: 1; min-height: 0; min-width: 0; position: relative; display: flex; justify-content: center; }
	.tall .pic { flex: 0 1 auto; max-width: 46%; }
	.qimg { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; box-sizing: border-box; border: 4px solid var(--ink); border-radius: 18px; background: var(--white); }
	.tall .qimg { width: auto; max-width: 100%; transform: rotate(1.2deg); }
	.inset { position: absolute; right: 0.6vw; bottom: 0.6vw; margin: 0; width: min(30%, 13vw); max-height: 85%; box-sizing: border-box; padding: 0.5vw 0.5vw 0.2vw; display: flex; flex-direction: column; gap: 0.2vw; border: 4px solid var(--ink); border-radius: 14px; background: var(--white); box-shadow: 6px 6px 0 var(--ink); transform: rotate(4deg); }
	.inset img { display: block; width: 100%; min-height: 0; aspect-ratio: 1; object-fit: cover; border-radius: 6px; }
	.inset figcaption { text-align: center; font-size: clamp(14px, 1.3vw, 28px); }
	.tall .foot { margin-top: auto; }
	.foot { flex: none; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.4vw 2vw; border-top: 3px dashed var(--ink); padding-top: 0.8vw; }
	.foot p { margin: 0; }
	.count { font-size: clamp(16px, 1.4vw, 30px); }
	.count strong { font: 700 clamp(24px, 2.4vw, 52px) var(--font-title); }
	.next { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.4vw 1.2vw; font-size: clamp(16px, 1.4vw, 30px); }
	.next .hand::first-letter, .hand.next::first-letter { text-transform: uppercase; }
	.clock { display: flex; gap: 1vw; font: 700 clamp(28px, 3vw, 72px)/1 var(--font-title); font-variant-numeric: tabular-nums; }
	.clock small { font-size: 0.4em; margin-left: 0.1em; }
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
	.list li.hide { visibility: hidden; }
	/* Écran étroit (aperçu sur un téléphone) : on empile et on laisse défiler. */
	@media (max-width: 800px) {
		.tv { height: auto; overflow: visible; padding: 16px; gap: 16px; }
		.grid, .grid.wide, .grid.duo { grid-template-columns: 1fr; grid-template-rows: auto; gap: 16px; }
		.s1 .block { height: 110px; } .s2 .block { height: 80px; } .s3 .block { height: 60px; }
		.block { font-size: 40px; }
		.list li { flex: none; max-height: none; padding: 8px 12px; }
		/* Téléphone : on est déjà sur le site, le QR code ne sert à rien. */
		header { flex-wrap: wrap; }
		.scan { display: none; }
		.tall .body { flex-direction: column; }
		.tall .pic { max-width: none; max-height: 70vh; }
		.question { overflow: visible; }
		.qimg { height: auto; max-height: 60vh; }
	}
	.bubbles { position: fixed; z-index: 20; left: 2.5vw; bottom: 2vw; display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 0.6vh; pointer-events: none; }
	.bubble { margin: 0; padding: 0.4vh 1.2vw; border: 3px solid var(--ink); border-radius: 999px; background: var(--gold); box-shadow: 0 4px 0 var(--ink); font-size: clamp(16px, 1.5vw, 32px); white-space: nowrap; animation: arrive 4s ease-in-out forwards; }
	.bubble.more { background: var(--paper); animation: none; }
	@keyframes arrive { 0% { opacity: 0; transform: translateX(-20px) rotate(-2deg); } 8%, 85% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(8px); } }
	.gain, .up { color: var(--green-dark); font: 700 clamp(16px, 1.4vw, 30px) var(--font-title); animation: flash 0.5s steps(2, jump-none) 10; }
	.gain { padding: 0 0.5vw; border: 2.5px solid var(--ink); border-radius: 8px; background: var(--green); color: var(--ink); }
	@keyframes flash { 50% { opacity: 0.2; } }
	@media (prefers-reduced-motion: reduce) { .gain, .up, .bubble, .announce { animation: none; } }
</style>
