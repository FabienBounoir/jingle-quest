import { asc, eq, sql } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { answerLists, answers, days, db, questionAnswers, questions } from '$lib/server/db';

export const load: PageServerLoad = async () => {
	const rows = await db
		.select({
			id: questions.id,
			text: questions.text,
			type: questions.type,
			config: questions.config,
			list: answerLists.name,
			hasImage: sql<boolean>`${questions.image} is not null`,
			hasAudio: sql<boolean>`${questions.audioMime} is not null`,
			day: days.date,
			practice: questions.practice,
			correct: sql<number>`(select count(*)::int from ${questionAnswers} where ${questionAnswers.questionId} = ${questions.id})`,
			answered: sql<number>`(select count(*)::int from ${answers} where ${answers.questionId} = ${questions.id})`
		})
		.from(questions)
		.leftJoin(answerLists, eq(answerLists.id, questions.listId))
		.leftJoin(days, eq(days.questionId, questions.id))
		.orderBy(sql`${days.date} nulls last`, asc(questions.id));
	return { questions: rows };
};

export const actions: Actions = {
	practice: async ({ request }) => {
		const fd = await request.formData();
		const id = Number(fd.get('id'));
		if (Number.isInteger(id)) await db.update(questions).set({ practice: fd.get('on') === '1' }).where(eq(questions.id, id));
	}
};
