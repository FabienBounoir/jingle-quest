<script lang="ts">
	import { TYPE_SHORT as TYPES } from '$lib/qtypes';
	import Avatar from '$lib/components/Avatar.svelte';
	import { dayLabel } from '$lib/dates';
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/Notice.svelte';
	let { data, form } = $props();
	const STATE = {
		ok: { label: 'réussie', cls: 'ok' },
		part: { label: 'presque', cls: 'part' },
		ko: { label: 'ratée', cls: 'ko' },
		today: { label: 'pas encore répondu', cls: 'todo' },
		catch: { label: 'pas encore rattrapée', cls: 'todo' },
		closed: { label: 'pas répondu', cls: 'ko' },
		wrapped: { label: '', cls: '' },
		empty: { label: '', cls: '' }
	} as const;
	const at = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
	const duration = (ms: number) => {
		const s = Math.round(ms / 1000);
		return s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
	};
	const answered = (r: (typeof data.rows)[number]) => r.state === 'ok' || r.state === 'part' || r.state === 'ko';
</script>

<a class="back hand" href="/admin/joueurs">← tous les joueurs</a>

<div class="top">
	<Avatar class="big" userId={data.player.id} name={data.player.name} />
	<div>
		<h1 class="title-on-bg">{data.player.name}</h1>
		<p class="hand sub">
			{data.recap.points} pts · {data.recap.correct} juste{data.recap.correct > 1 ? 's' : ''} sur {data.recap.total} quête{data.recap.total > 1 ? 's' : ''} ouverte{data.recap.total > 1 ? 's' : ''}
		</p>
		<p class="note">{data.player.email} · dernière connexion {at.format(new Date(data.player.lastLoginAt))}</p>
	</div>
</div>

{#if data.player.bannedAt}
	<div class="card ban">
		<p><strong>Banni</strong> depuis le {at.format(new Date(data.player.bannedAt))} : il ne peut plus se connecter et n'apparaît plus au classement (ses réponses sont conservées).</p>
		<form method="POST" action="?/unban" use:enhance><button class="btn small" type="submit">Débannir</button></form>
	</div>
{:else}
	<form method="POST" action="?/ban" use:enhance class="card ban">
		<label class="check"><input type="checkbox" name="confirm" required /> bannir ce joueur (déconnexion, retiré du classement)</label>
		<button class="btn danger small" type="submit">Bannir</button>
	</form>
{/if}

<Notice {form} />

{#if data.rows.length === 0}
	<div class="card"><p class="hand">aucune case ouverte pour l'instant.</p></div>
{:else}
	<ol class="list">
		{#each data.rows as r (r.date)}
			<li class="card item {STATE[r.state].cls}">
				<div class="head">
					<span class="num">{r.number}</span>
					<span class="when">{dayLabel(r.date)}</span>
					<span class="pill">{TYPES[r.type]}</span>
					{#if STATE[r.state].label}<span class="pill state">{STATE[r.state].label}</span>{/if}
					{#if r.points}<strong class="pts">{r.points > 0 ? '+' : '−'}{Math.abs(r.points)} pts</strong>{/if}
				</div>
				<p class="q">{r.text}</p>
				<dl>
					{#if r.answer !== null}
						<div><dt>sa réponse</dt><dd>{r.answer}</dd></div>
					{:else if answered(r)}
						<div><dt>sa réponse</dt><dd>un clic sur l'image</dd></div>
					{/if}
					{#if r.solution}<div class="sol"><dt>la bonne réponse</dt><dd>{r.solution}</dd></div>{/if}
					{#if r.answeredAt}
						<div><dt>répondu</dt><dd>{at.format(new Date(r.answeredAt))}{#if r.elapsedMs !== null}{' · '}{duration(r.elapsedMs)} après l'ouverture{/if}</dd></div>
					{/if}
				</dl>
				{#if answered(r) && r.questionId}
					<form method="POST" action="?/resetAnswer" use:enhance class="reset">
						<input type="hidden" name="questionId" value={r.questionId} />
						<input type="hidden" name="points" value={r.points} />
						<label class="check"><input type="checkbox" name="confirm" required /> annuler sa réponse à cette quête</label>
						<button class="btn danger small" type="submit">Annuler ses points ({r.points})</button>
					</form>
				{/if}
			</li>
		{/each}
	</ol>
{/if}

<style>
	.back { color: var(--white); font-size: 20px; align-self: flex-start; }
	.top { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
	.top :global(.big) { width: 72px; height: 72px; flex: none; display: flex; align-items: center; justify-content: center; border: 4px solid var(--ink); border-radius: 50%; background: var(--gold); font: 700 24px var(--font-title); }
	h1 { font-size: clamp(30px, 6vw, 42px); }
	.sub { margin: 0; color: var(--white); font-size: 22px; }
	.note { margin: 0; color: var(--white); font-size: 14px; overflow-wrap: anywhere; }
	.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 16px; }
	.item { display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border-radius: 22px; }
	.item.ok { background: #e8f6ee; }
	.item.part { background: #fff6d6; }
	.item.ko { background: #f2ede6; }
	.item.todo { border-style: dashed; }
	.head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
	.num { width: 34px; height: 34px; border: 3px solid var(--ink); border-radius: 50%; background: var(--gold); display: flex; align-items: center; justify-content: center; font: 700 15px var(--font-title); }
	.when { font: 600 16px var(--font-title); }
	.when::first-letter { text-transform: uppercase; }
	.ok .state { background: var(--green); }
	.part .state { background: #fff0b8; }
	.ko .state { background: var(--grey); }
	.pts { margin-left: auto; font: 700 18px var(--font-title); }
	.q { margin: 0; font: 600 18px/1.3 var(--font-title); }
	dl { margin: 0; display: flex; flex-direction: column; gap: 6px; }
	dl div { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
	dt { font: 400 18px var(--font-hand); }
	dd { margin: 0; font-weight: 700; overflow-wrap: anywhere; }
	.ban { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 20px; }
	.ban p { margin: 0; }
	.reset { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between; }
	.sol dd { color: var(--green-dark); }
</style>
