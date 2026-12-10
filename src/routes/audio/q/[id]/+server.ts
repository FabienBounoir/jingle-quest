import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { days, db, questions } from '$lib/server/db';
import { parseRange } from '$lib/server/audio';

// L'extrait audio fait partie de la question : mêmes règles d'accès que l'image (cf. img/q/[id]), donc
// jamais avant l'ouverture de la case, sauf pour les admins. Range géré : Safari en a besoin pour lire.
export const GET: RequestHandler = async ({ params, locals, request }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(404);
	const [q] = await db
		.select({ audio: questions.audio, mime: questions.audioMime, opensAt: days.opensAt, day: days.date, practice: questions.practice })
		.from(questions)
		.leftJoin(days, eq(days.questionId, questions.id))
		.where(eq(questions.id, id));
	if (!q?.audio || !q.mime) error(404);
	const practice = q.practice && q.day === null;
	const open = practice || (q.opensAt !== null && q.opensAt.getTime() <= Date.now());
	if (!locals.isAdmin && !open) error(404);

	const headers: Record<string, string> = {
		'Content-Type': q.mime,
		'Accept-Ranges': 'bytes',
		'Cache-Control': open && !locals.isAdmin ? 'private, max-age=86400' : 'no-store',
		'X-Content-Type-Options': 'nosniff'
	};
	const total = q.audio.length;
	const range = parseRange(request.headers.get('range'), total);
	if (range === 'invalid') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
	if (!range) return new Response(new Uint8Array(q.audio), { headers });
	return new Response(new Uint8Array(q.audio.subarray(range.start, range.end + 1)), {
		status: 206,
		headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${total}` }
	});
};
