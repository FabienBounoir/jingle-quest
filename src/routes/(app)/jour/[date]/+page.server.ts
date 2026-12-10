import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { atFullPoints, bonusAt, endOf, isSameDay, scoringOf } from '$lib/server/game';
import { answeredCount, getDay, getDays, previewDay, getQuestion, getStandings, guessWord, myAnswerText, practiceDay, reveal, revealStage, submitAnswer, unblur, userAnswers, wordGuesses, type AnswerResult, type PlayDay } from '$lib/server/play';
import { STAGED_TYPES } from '$lib/server/db';
import { getSettings } from '$lib/server/settings';

/** /jour/entrainement-12 : quête d'entraînement, pour tout le monde, sans points.
 *  /jour/apercu-12 : aperçu admin de la quête 12, rattachée à un jour ou non (cf. previewDay). */
const dayFor = (param: string, isAdmin: boolean) => {
	const p = /^entrainement-(\d+)$/.exec(param);
	if (p) return practiceDay(Number(p[1]));
	const m = /^apercu-(\d+)$/.exec(param);
	if (m) return isAdmin ? previewDay(Number(m[1])) : Promise.resolve(null);
	return getDay(param);
};

/** Rien n'est écrit : entraînement, ou aperçu admin d'une case pas encore ouverte. */
const isDryRun = (param: string, day: PlayDay | null, isAdmin: boolean) => !!day && day.opensAt > new Date() && (isAdmin || param.startsWith('entrainement-'));

export const load: PageServerLoad = async ({ params, locals }) => {
	const day = await dayFor(params.date, locals.isAdmin);
	if (!day?.questionId) error(404, 'Pas de quête ce jour-là.');
	const now = new Date();
	// Avant l'heure : les joueurs attendent, les admins voient un aperçu (réponse testée, jamais enregistrée).
	const preview = day.opensAt > now;
	const practice = params.date.startsWith('entrainement-');
	if (preview && !practice && !locals.isAdmin) redirect(303, '/attente');

	const s = await getSettings();
	const end = endOf(s);
	const ended = !practice && now >= end;
	const [q, mine, answered, allDays] = await Promise.all([getQuestion(day.questionId), userAnswers(locals.user!.id), answeredCount(day.questionId), getDays()]);
	// En aperçu, on ignore une éventuelle vraie réponse de l'admin : il teste comme un nouveau joueur.
	const a = preview ? undefined : mine.find((x) => x.questionId === day.questionId);
	const sameDay = isSameDay(day.date, now, s.timezone);
	// En aperçu, la case n'est pas encore ouverte : plein tarif, comme le simule submitAnswer.
	const fullPoints = preview || atFullPoints(day, now, s.timezone);

	return {
		date: day.date,
		number: allDays.findIndex((d) => d.date === day.date) + 1,
		total: allDays.length,
		question: {
			id: q.id,
			type: q.type,
			text: q.text,
			hasImage: q.hasImage,
			hasImage2: q.hasImage2,
			hasAudio: q.hasAudio,
			listName: q.listName,
			config: q.config,
			// Inutile d'envoyer 2 000 noms à qui ne peut plus répondre.
			items: a || ended ? [] : q.items
		},
		myAnswer: a ? { text: await myAnswerText(q, a), value: a.value, score: a.score, isCorrect: a.isCorrect, points: a.points } : null,
		// Photo floue, zoom : niveau déjà atteint par ce joueur (0 en aperçu admin).
		blurStage: STAGED_TYPES.includes(q.type) && !preview ? await revealStage(locals.user!.id, q.id) : 0,
		// Mot mystère : essais déjà joués, avec leurs indices (aperçu admin : rien d'enregistré).
		guesses: q.type === 'word' && !preview ? await wordGuesses(locals.user!.id, q.id) : [],
		// La bonne réponse ne quitte le serveur qu'une fois l'événement terminé (SPECS §5.4).
		reveal: ended ? await reveal(day.questionId) : null,
		ended,
		preview,
		practice,
		sameDay,
		fullPoints,
		answered,
		scoring: { pointsCorrect: s.pointsCorrect, pointsCatchup: s.pointsCatchup, bonusMax: scoringOf(s, day).bonusMax, bonusMinutes: s.bonusMinutes },
		bonusNow: sameDay ? bonusAt(now.getTime() - day.opensAt.getTime(), scoringOf(s, day)) : 0,
		bonusEndsAt: day.noBonus ? 0 : day.opensAt.getTime() + s.bonusMinutes * 60_000,
		opensAt: day.opensAt.getTime(),
		serverNow: now.getTime()
	};
};

/** Résultat renvoyé au navigateur. Entraînement : avec la réponse donnée et la solution, pour corriger. */
async function resultOf(param: string, questionId: number, a: Extract<AnswerResult, { ok: true }>, rank: number | null) {
	const { score, correct, points, dryRun } = a;
	const practice = param.startsWith('entrainement-')
		? {
				myAnswer: { text: await myAnswerText(await getQuestion(questionId), a), value: a.value, score, isCorrect: correct, points: 0 },
				reveal: await reveal(questionId)
			}
		: null;
	return { score, correct, points, dryRun, rank, practice };
}

export const actions: Actions = {
	answer: async ({ request, params, locals }) => {
		const fd = await request.formData();
		const day = await dayFor(params.date, locals.isAdmin);
		const dryRun = isDryRun(params.date, day, locals.isAdmin);
		const res = await submitAnswer(locals.user!, day, fd, { dryRun });
		if (!res.ok) return fail(res.status, { error: res.error });
		const me = dryRun ? undefined : (await getStandings()).find((x) => x.userId === locals.user!.id);
		return { result: await resultOf(params.date, day!.questionId!, res, me?.rank ?? null) };
	},

	guess: async ({ request, params, locals }) => {
		const fd = await request.formData();
		const day = await dayFor(params.date, locals.isAdmin);
		const dryRun = isDryRun(params.date, day, locals.isAdmin);
		const res = await guessWord(locals.user!, day, fd, { dryRun });
		if (!res.ok) return fail(res.status, { error: res.error });
		const a = res.answer;
		if (a && !a.ok) return fail(a.status, { error: a.error });
		const me = a && !dryRun ? (await getStandings()).find((x) => x.userId === locals.user!.id) : undefined;
		return {
			guesses: res.guesses,
			result: a?.ok ? await resultOf(params.date, day!.questionId!, a, me?.rank ?? null) : undefined
		};
	},

	unblur: async ({ params, locals }) => {
		const res = await unblur(locals.user!.id, await dayFor(params.date, locals.isAdmin));
		if (!res.ok) return fail(res.status, { error: res.error });
		return { stage: res.stage };
	}
};
