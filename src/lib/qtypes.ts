// Partagé client/serveur : libellés courts des types de question, et comment se donne la réponse.
import type { QuestionType } from '$lib/server/db/schema';

export const TYPE_SHORT: Record<QuestionType, string> = {
	list: 'Liste',
	choice: 'QCM',
	number: 'Estimation',
	order: 'Ordre',
	zone: 'Zone',
	match: 'Associer',
	blur: 'Photo floue',
	zoom: 'Zoom mystère',
	pin: 'Viser juste',
	word: 'Mot mystère',
	anagram: 'Anagramme',
	place: 'Placer',
	timeline: 'Frise',
	sixseven: 'Six Seven',
	whack: 'Tape-taupe',
	simon: 'Simon',
	timing: 'Pile à l’heure',
	puzzle: 'Puzzle'
};

export type AnswerKind = Exclude<QuestionType, 'blur' | 'zoom'>;

/**
 * Le type qui note la réponse. Photo floue et zoom : dans une liste (défaut), ou un clic sur la 2e image
 * (`config.answer` = 'zone' ou 'pin', solution dans `solution.target`). Les autres types : eux-mêmes.
 */
export function answerKind(type: QuestionType, config: unknown): AnswerKind {
	if (type !== 'blur' && type !== 'zoom') return type;
	const a = (config as { answer?: unknown } | null)?.answer;
	return a === 'zone' || a === 'pin' ? a : 'list';
}
