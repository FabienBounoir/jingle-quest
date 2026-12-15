import { desc, eq, sql } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { answers, db, users } from '$lib/server/db';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.isAdmin) error(403, 'Réservé aux admins');
	// Tous les comptes, même ceux qui n'ont jamais répondu (ils apparaissent à 0).
	const rows = await db
		.select({
			id: users.id,
			name: users.displayName,
			email: users.email,
			banned: sql<boolean>`${users.bannedAt} is not null`,
			answered: sql<number>`count(${answers.questionId})::int`,
			correct: sql<number>`count(${answers.questionId}) filter (where ${answers.isCorrect})::int`,
			points: sql<number>`coalesce(sum(${answers.points}), 0)::int`,
			lastAnswerAt: sql<Date | null>`max(${answers.answeredAt})`
		})
		.from(users)
		.leftJoin(answers, eq(answers.userId, users.id))
		.groupBy(users.id)
		.orderBy(desc(sql`coalesce(sum(${answers.points}), 0)`), users.displayName);
	return { players: rows };
};
