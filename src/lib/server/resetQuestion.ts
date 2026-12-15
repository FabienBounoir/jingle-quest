import { and, eq } from 'drizzle-orm';
import { answers, db, questions, reveals } from '$lib/server/db';
import { BadInput } from '$lib/server/form';

/** `db` ou une transaction : les tests passent une transaction qu'ils annulent à la fin. */
type Executor = Pick<typeof db, 'select' | 'delete'>;

/**
 * Efface les réponses (et la progression en cours) d'UNE question, rien d'autre : les points des autres
 * questions, rattrapages compris, ne bougent pas. Les points ne sont stockés nulle part ailleurs (le
 * classement est la somme de `answers`), donc supprimer les lignes suffit.
 *
 * Garde-fous : `expected` est le nombre de réponses que l'admin avait sous les yeux en confirmant ; si
 * quelqu'un a répondu (ou si une autre remise à zéro est passée) entre-temps, on refuse. À appeler dans
 * une transaction : tout est annulé si un contrôle échoue.
 */
export async function resetQuestionAnswers(tx: Executor, questionId: number, expected: number) {
	if (!Number.isInteger(questionId) || questionId < 1) throw new BadInput('Question invalide.');
	if (!Number.isInteger(expected) || expected < 0) throw new BadInput('Nombre de réponses invalide : recharge la page.');

	// Verrou sur la ligne : une réponse en cours d'écriture attend la fin de la remise à zéro.
	const [q] = await tx.select({ id: questions.id }).from(questions).where(eq(questions.id, questionId)).for('update');
	if (!q) throw new BadInput('Question introuvable.');

	const removed = await tx.delete(answers).where(eq(answers.questionId, questionId)).returning({ q: answers.questionId, points: answers.points });
	if (removed.length === 0) throw new BadInput('Aucune réponse à effacer.');
	if (removed.length !== expected) {
		// Lève → la transaction est annulée, rien n'a été supprimé.
		throw new BadInput(`${removed.length} réponse(s) en base au lieu de ${expected} : la page est périmée, recharge-la et vérifie.`);
	}
	if (removed.some((r) => r.q !== questionId)) throw new Error('reset_question: ligne d’une autre question supprimée'); // ceinture et bretelles
	// Photo floue, zoom, mot mystère : on repart de zéro (sinon le joueur retrouve ses niveaux / essais déjà joués).
	await tx.delete(reveals).where(eq(reveals.questionId, questionId));

	return { removed: removed.length, points: removed.reduce((s, r) => s + r.points, 0) };
}

/**
 * Annule la réponse d'UN joueur à UNE question (sa ligne `answers` et sa progression), il pourra rejouer.
 * Les deux clés sont dans le WHERE : les autres joueurs et les autres questions de ce joueur ne bougent pas.
 * `expectedPoints` = les points que l'admin voyait ; s'ils ont changé, ou si la réponse a disparu, on refuse.
 */
export async function resetPlayerAnswer(tx: Executor, userId: string, questionId: number, expectedPoints: number) {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) throw new BadInput('Joueur invalide.');
	if (!Number.isInteger(questionId) || questionId < 1) throw new BadInput('Question invalide.');
	if (!Number.isInteger(expectedPoints)) throw new BadInput('Points invalides : recharge la page.');

	const removed = await tx
		.delete(answers)
		.where(and(eq(answers.userId, userId), eq(answers.questionId, questionId), eq(answers.points, expectedPoints)))
		.returning({ u: answers.userId, q: answers.questionId, points: answers.points });
	if (removed.length !== 1) throw new BadInput('Réponse introuvable ou points différents : la page est périmée, recharge-la.');
	if (removed[0].u !== userId || removed[0].q !== questionId) throw new Error('reset_player: mauvaise ligne supprimée');
	await tx.delete(reveals).where(and(eq(reveals.userId, userId), eq(reveals.questionId, questionId)));
	return { points: removed[0].points };
}
