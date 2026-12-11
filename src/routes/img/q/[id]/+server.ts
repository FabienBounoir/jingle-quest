import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { stagePoints } from '$lib/blur';
import { pixelated, zoomed } from '$lib/server/blur';
import { STAGED_TYPES, days, db, questions } from '$lib/server/db';
import type { Point } from '$lib/server/questionTypes';
import { revealStage } from '$lib/server/play';
import { endOf } from '$lib/server/game';
import { getSettings } from '$lib/server/settings';

// L'image fait partie de la question : servie aux joueurs seulement une fois la case ouverte
// (sinon on devinerait la question du lendemain en tapant l'id). Les admins la voient toujours.
// Photo qui se dévoile, zoom mystère : la version dépend du niveau de dévoilement du joueur, lu en base (le ?stage du
// client ne sert qu'à changer d'URL à chaque niveau : on ne le croit jamais, sauf en aperçu admin).
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(404);
	// ?n=2 : la 2e image (jamais dévoilée par niveaux), mêmes règles d'accès que la première.
	const second = url.searchParams.get('n') === '2';
	const [q] = await db
		.select({
			image: second ? questions.image2 : questions.image,
			mime: second ? questions.image2Mime : questions.imageMime,
			type: questions.type,
			solution: questions.solution,
			config: questions.config,
			opensAt: days.opensAt,
			day: days.date,
			practice: questions.practice
		})
		.from(questions)
		.leftJoin(days, eq(days.questionId, questions.id))
		.where(eq(questions.id, id));
	if (!q?.image || !q.mime) error(404);
	const now = Date.now();
	// Entraînement (cochée et sans jour) : visible de tous, au niveau demandé par la page.
	const practice = q.practice && q.day === null;
	const open = practice || (q.opensAt !== null && q.opensAt.getTime() <= now);
	if (!locals.isAdmin && !open) error(404);

	// Un admin voit l'original (éditeur), sauf sur la page joueur (?stage) où il voit ce que voient les joueurs.
	const asPlayer = !locals.isAdmin || url.searchParams.has('stage');
	if (STAGED_TYPES.includes(q.type) && asPlayer && !second) {
		const s = await getSettings();
		const ended = now >= endOf(s).getTime();
		// Aperçu admin avant l'ouverture : niveau choisi dans la page (rien n'est enregistré). Sinon, la base.
		const last = stagePoints(q.config).length - 1;
		const previewStage = practice || (locals.isAdmin && !open) ? Math.max(0, Number(url.searchParams.get('stage')) || 0) : null;
		const stage = ended && !practice ? last : Math.min(last, previewStage ?? (await revealStage(locals.user!.id, id)));
		// Triche : ?stage trafiqué à la main par un joueur (le vrai site met toujours le bon niveau). Sans effet, juste tracé.
		const asked = url.searchParams.get('stage');
		if (!locals.isAdmin && !practice && asked !== null && !ended && Number(asked) !== stage) {
			console.warn(`[triche?] ?stage=${asked} au lieu de ${stage} : joueur ${locals.user!.id}, question ${id}`);
		}
		if (stage < last) {
			const img = q.type === 'zoom' ? await zoomed(id, stage, q.image, q.solution as Point, (q.config as { zoomSteps?: number[] }).zoomSteps) : await pixelated(id, stage, q.image);
			return new Response(new Uint8Array(img), {
				// Jamais en cache : la même URL doit donner la version suivante à l'étape suivante.
				headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
			});
		}
	}
	return new Response(new Uint8Array(q.image), {
		headers: {
			'Content-Type': q.mime,
			// private : jamais dans un cache partagé. Pas de cache côté admin, qui peut la remplacer.
			'Cache-Control': open && !locals.isAdmin ? 'private, max-age=86400' : 'no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
