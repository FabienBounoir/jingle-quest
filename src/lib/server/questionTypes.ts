// Les types de question hors « list » et « blur » (réponse dans une liste : listes + question_answers).
// Pur (pas de base) : testé dans questionTypes.test.ts. Pour chaque type :
//   - config   : ce que voit le joueur
//   - solution : la réponse, jamais envoyée au client avant la fin de l'événement
//   - parseAdmin : formulaire admin → { config, solution }
//   - score : réponse du joueur → part des points (0 à 1)
import { randomInt } from 'node:crypto';
import { fold } from '$lib/text';
import { ANAGRAM_MAX, ANAGRAM_MIN, WORD_MAX, WORD_MIN, WORD_POINTS, WORD_TRIES, normalizeWord } from '$lib/word';
import type { QuestionType } from './db/schema';
import { PLACE_MAX, PLACE_MIN, PLACE_TEXT_MAX } from '$lib/place';
import { ZOOM_CROPS, ZOOM_STEPS_MAX, ZOOM_STEPS_MIN } from '$lib/blur';
import { PUZZLE_COLS, PUZZLE_ROWS } from '$lib/puzzle';

export class BadAnswer extends Error {}

export type ChoiceConfig = { options: string[] };
export type ChoiceSolution = { correct: number };
export type NumberConfig = { unit: string };
export type NumberSolution = { value: number };
/** `items` est déjà mélangé : l'ordre affiché ne trahit pas la solution. */
export type OrderConfig = { items: string[] };
/** Indices de `items`, dans le bon ordre. */
export type OrderSolution = { order: number[] };
/** Rectangle en fractions de l'image (0 à 1), donc indépendant de la taille d'affichage. */
export type ZoneSolution = { x: number; y: number; w: number; h: number };
/** Zone : une ou plusieurs bonnes zones (cliquer dans l'une d'elles suffit). Les anciennes questions n'ont qu'un rectangle `{x,y,w,h}`. */
export type ZonesSolution = { zones: ZoneSolution[] };
export const ZONE_MAX = 6;
export const zonesOf = (s: ZoneSolution | ZonesSolution): ZoneSolution[] => ('zones' in s ? s.zones : [s]);
/** `right` est mélangée : la ligne k de gauche ne fait pas face à sa bonne réponse. */
export type MatchConfig = { left: string[]; right: string[] };
/** pairs[i] = indice dans `right` qui va avec left[i]. */
export type MatchSolution = { pairs: number[] };
/** Point en fractions de l'image (zoom : point de départ ; viser juste : la cible). */
export type Point = { x: number; y: number };
/** `ratio` = hauteur / largeur de l'image, pour mesurer les distances en vraies proportions. */
export type PinSolution = Point & { ratio: number };
export type WordConfig = { length: number };
export type WordSolution = { word: string };
/** Lettres déjà mélangées (jamais dans l'ordre de la réponse) ; `words` = longueur de chaque mot. */
export type AnagramConfig = { letters: string; words: number[] };
/** `word` : lettres seules, pour comparer ; `display` : la réponse telle que saisie par l'admin. */
export type AnagramSolution = { word: string; display: string };

/**
 * `zones` : rectangles numérotés dans l'ordre de l'admin ; `texts` : les textes à poser, DÉJÀ mélangés
 * (un par zone) ; `penalty` : une mauvaise place retire des points (sinon elle ne coûte rien).
 */
export type PlaceConfig = { zones: ZoneSolution[]; texts: string[]; penalty: boolean };
/** answer[z] = indice dans `texts` du texte qui va dans la zone z. */
export type PlaceSolution = { answer: number[] };

/** Frise : `items` mélangés comme « order » ; `order` = indices dans le bon ordre chronologique ; `years[k]` = année du k-ième. */
export type TimelineSolution = OrderSolution & { years: number[] };
export const TIMELINE_MIN = 3;
export const TIMELINE_MAX = 6;
/** « 1969 », « 44 av. J.-C. » : une année négative est avant notre ère. */
export const fmtYear = (y: number) => (y < 0 ? `${-y} av. J.-C.` : String(y));

/**
 * Six Seven : jeu de rythme. On alterne ← et → (ou deux paumes au doigt) pendant `seconds` secondes ; chaque
 * alternance compte ; les points montent jusqu'à `goal` alternances (le maximum). Rien de secret : pas de solution.
 */
export type SixSevenConfig = { seconds: number; goal: number };
export const SIXSEVEN_SECONDS = { min: 3, max: 60, def: 10 };
export const SIXSEVEN_GOAL = { min: 5, max: 500, def: 67 };
/** Cadence humaine maximale tolérée (alternances par seconde) : au-delà, le résultat est refusé (script). */
export const SIXSEVEN_MAX_RATE = 20;
/** Part des points : linéaire jusqu'à l'objectif, puis plafonnée. */
export const sixSevenScore = (count: number, goal: number) => Math.min(1, count / goal);

/** Entier dans [min, max] lu dans le formulaire ; vide = défaut. */
type IntRange = { min: number; max: number; def: number };
function readInt(fd: FormData, k: string, r: IntRange, err: string) {
	const raw = String(fd.get(k) ?? '').trim();
	const v = raw === '' ? r.def : Number(raw);
	if (!Number.isInteger(v) || v < r.min || v > r.max) throw new BadAnswer(`${err} entre ${r.min} et ${r.max}.`);
	return v;
}

/** Tape-taupe : 9 trous, une taupe à la fois ; chaque taupe touchée compte, les points montent jusqu'à `goal`. */
export type WhackConfig = { seconds: number; goal: number };
export const WHACK_SECONDS: IntRange = { min: 5, max: 60, def: 15 };
export const WHACK_GOAL: IntRange = { min: 3, max: 100, def: 15 };
/** Cadence humaine maximale tolérée (taupes par seconde). */
export const WHACK_MAX_RATE = 6;
/** Simon : répéter une séquence de couleurs qui s'allonge ; les points montent jusqu'à `goal` manches réussies. */
export type SimonConfig = { goal: number };
export const SIMON_GOAL: IntRange = { min: 3, max: 20, def: 8 };
/** Pile à l'heure : arrêter un chrono caché à `target` secondes ; les points baissent avec l'écart. */
export type TimingConfig = { target: number };
export const TIMING_TARGET: IntRange = { min: 1, max: 60, def: 7 };
/** Écart (ms) toléré pour le maximum, et écart à partir duquel on ne gagne plus rien. */
export const TIMING_PERFECT_MS = 50;
export const TIMING_ZERO_MS = 1000;
export const timingScore = (ms: number, target: number) => Math.max(0, Math.min(1, 1 - (Math.abs(ms - target * 1000) - TIMING_PERFECT_MS) / (TIMING_ZERO_MS - TIMING_PERFECT_MS)));
const ratio = (n: number, goal: number) => Math.min(1, n / goal);

/**
 * Puzzle : l'image est découpée en cols × rows pièces. Une pièce porte pour numéro sa BONNE place (0 en haut à
 * gauche, ligne par ligne) : `start[place] = numéro de la pièce posée là au départ`, déjà mélangé (aucune pièce
 * bien placée au départ). La solution est donc toujours l'identité : rien de secret côté serveur, l'image
 * découpée suffit au joueur, qui la voit. `preview` : miniature de l'image entière ; `hint` : une pièce bien placée se voit.
 */
export type PuzzleConfig = { cols: number; rows: number; start: number[]; preview: boolean; hint: boolean };

/** Types avec config + solution propres (liste, photo floue et zoom passent par question_answers). */
export type TypedQuestion = Exclude<QuestionType, 'list' | 'blur' | 'zoom'>;

export const TYPE_LABELS: Record<QuestionType, string> = {
	list: 'Liste (autocomplétion)',
	choice: 'QCM',
	number: 'Estimation',
	order: "Remettre dans l'ordre",
	zone: "Zone sur l'image",
	match: 'Associer',
	blur: 'Photo qui se dévoile',
	zoom: 'Zoom mystère',
	pin: 'Viser juste',
	word: 'Mot mystère',
	anagram: 'Anagramme',
	place: 'Placer les textes sur l’image',
	timeline: 'Frise chronologique',
	sixseven: 'Six Seven (alterner ← →)',
	whack: 'Tape-taupe',
	simon: 'Simon (séquence de couleurs)',
	timing: 'Pile à l’heure (chrono caché)',
	puzzle: 'Puzzle (image à reconstituer)'
};

// ---------- Admin : formulaire → config + solution ----------

const texts = (fd: FormData, name: string) =>
	fd
		.getAll(name)
		.map((v) => String(v).trim().replace(/\s+/g, ' '))
		.filter(Boolean);

function num(raw: FormDataEntryValue | null): number {
	const t = String(raw ?? '').trim().replace(',', '.').replace(/\s/g, '');
	if (t === '') return NaN; // Number('') vaut 0 : un champ vide n'est pas « zéro »
	const n = Number(t);
	return Number.isFinite(n) ? n : NaN;
}

/**
 * Mélange uniforme (Fisher-Yates, aléa crypto). Volontairement SANS exclure l'ordre d'origine : le code
 * est lisible par les joueurs, et « l'ordre affiché n'est jamais le bon » serait une information.
 */
export function shuffledOrder(n: number): number[] {
	const idx = [...Array(n).keys()];
	for (let i = n - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[idx[i], idx[j]] = [idx[j], idx[i]];
	}
	return idx;
}

/** Mélange où aucune pièce ne reste à sa place (sinon un puzzle de départ rapporterait déjà des points). */
export function shuffledNoFixedPoint(n: number): number[] {
	for (;;) {
		const p = shuffledOrder(n);
		if (p.every((v, i) => v !== i)) return p;
	}
}

/** Lettres mélangées, jamais dans l'ordre de la réponse (sinon la question se répond toute seule). */
export function shuffleLetters(word: string): string {
	for (;;) {
		const s = shuffledOrder(word.length).map((i) => word[i]).join('');
		if (s !== word) return s;
	}
}

/** Point choisi par l'admin (zoom, viser juste), champs `px` et `py`. */
export function parsePoint(fd: FormData, what: string): Point {
	const [x, y] = [num(fd.get('px')), num(fd.get('py'))];
	if (![x, y].every((v) => v >= 0 && v <= 1)) throw new BadAnswer(`${what} : clique sur l’image pour placer le point.`);
	return { x, y };
}

/**
 * Crans du zoom saisis en % (champs `zoomStep`, un par niveau sauf le dernier, toujours l'image entière)
 * → fractions. null = le barème par défaut (rien de saisi, ou identique).
 */
export function parseZoomSteps(fd: FormData): number[] | null {
	const raw = fd.getAll('zoomStep').map((v) => String(v).trim());
	if (raw.every((v) => v === '')) return null;
	if (raw.length < ZOOM_STEPS_MIN || raw.length > ZOOM_STEPS_MAX) throw new BadAnswer(`Zoom : de ${ZOOM_STEPS_MIN} à ${ZOOM_STEPS_MAX} crans avant l'image entière.`);
	const steps = [...raw.map((v) => Math.round(num(v) * 10) / 1000), 1];
	if (!steps.every((v, i) => v >= 0.01 && v <= 1 && (i === 0 || v > steps[i - 1])))
		throw new BadAnswer('Zoom : chaque cran entre 1 et 99 %, et plus grand que le précédent (on dézoome).');
	return steps.length === ZOOM_CROPS.length && steps.every((v, i) => v === ZOOM_CROPS[i]) ? null : steps;
}

export function parseAdmin(type: TypedQuestion, fd: FormData): { config: object; solution: object } {
	if (type === 'choice') {
		const options = texts(fd, 'option');
		if (options.length < 2 || options.length > 6) throw new BadAnswer('QCM : entre 2 et 6 propositions.');
		if (options.some((o) => o.length > 120)) throw new BadAnswer('QCM : 120 caractères maximum par proposition.');
		if (new Set(options.map(fold)).size !== options.length) throw new BadAnswer('QCM : deux propositions identiques.');
		const raw = fd.get('correct');
		// Number(null) vaut 0 : sans ce test, « rien de coché » deviendrait « la 1re proposition ».
		const correct = raw === null || raw === '' ? NaN : Number(raw);
		if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) throw new BadAnswer('QCM : coche la bonne proposition.');
		// Mélangées à l'enregistrement : la position de la bonne réponse ne dépend pas de l'admin
		// (qui met souvent la bonne en premier).
		const shown = shuffledOrder(options.length);
		return {
			config: { options: shown.map((i) => options[i]) } satisfies ChoiceConfig,
			solution: { correct: shown.indexOf(correct) } satisfies ChoiceSolution
		};
	}
	if (type === 'number') {
		const value = num(fd.get('value'));
		if (Number.isNaN(value) || Math.abs(value) > 1e12) throw new BadAnswer('Estimation : la bonne valeur doit être un nombre.');
		const unit = String(fd.get('unit') ?? '').trim().slice(0, 20);
		return { config: { unit } satisfies NumberConfig, solution: { value } satisfies NumberSolution };
	}
	if (type === 'order') {
		const inOrder = texts(fd, 'item'); // saisis par l'admin dans le BON ordre
		if (inOrder.length < 3 || inOrder.length > 5) throw new BadAnswer('Ordre : entre 3 et 5 éléments.');
		if (inOrder.some((o) => o.length > 120)) throw new BadAnswer('Ordre : 120 caractères maximum par élément.');
		if (new Set(inOrder.map(fold)).size !== inOrder.length) throw new BadAnswer('Ordre : deux éléments identiques.');
		const shown = shuffledOrder(inOrder.length); // shown[k] = indice d'origine de l'élément affiché en k
		const items = shown.map((i) => inOrder[i]);
		const order = inOrder.map((_, rank) => shown.indexOf(rank));
		return { config: { items } satisfies OrderConfig, solution: { order } satisfies OrderSolution };
	}
	if (type === 'match') {
		// Les lignes vides des deux côtés sont ignorées ; une ligne à moitié remplie est une erreur.
		const lefts = fd.getAll('left').map((v) => String(v).trim().replace(/\s+/g, ' '));
		const rights = fd.getAll('right').map((v) => String(v).trim().replace(/\s+/g, ' '));
		const rows = lefts.map((l, i) => [l, rights[i] ?? ''] as const).filter(([l, r]) => l || r);
		if (rows.some(([l, r]) => !l || !r)) throw new BadAnswer('Associer : chaque ligne a besoin de ses deux éléments.');
		if (rows.length < 3 || rows.length > 5) throw new BadAnswer('Associer : entre 3 et 5 paires.');
		if (rows.some(([l, r]) => l.length > 120 || r.length > 120)) throw new BadAnswer('Associer : 120 caractères maximum par élément.');
		for (const side of [0, 1])
			if (new Set(rows.map((r) => fold(r[side]))).size !== rows.length) throw new BadAnswer('Associer : deux éléments identiques dans une colonne.');
		const shown = shuffledOrder(rows.length); // right affichée en k = rows[shown[k]][1]
		const left = rows.map((r) => r[0]);
		const right = shown.map((i) => rows[i][1]);
		const pairs = rows.map((_, i) => shown.indexOf(i));
		return { config: { left, right } satisfies MatchConfig, solution: { pairs } satisfies MatchSolution };
	}
	if (type === 'pin') {
		const p = parsePoint(fd, 'Viser juste');
		const ratio = num(fd.get('ratio'));
		if (!(ratio >= 0.05 && ratio <= 20)) throw new BadAnswer('Viser juste : proportions de l’image inconnues, recharge l’image.');
		return { config: {}, solution: { ...p, ratio } satisfies PinSolution };
	}
	if (type === 'word') {
		const raw = String(fd.get('word') ?? '').trim();
		// Le joueur ne tape que A à Z : un Œ, un espace ou un tiret dans le mot le rendraient introuvable.
		if (!/^[a-z]*$/i.test(raw.normalize('NFD').replace(/\p{Diacritic}/gu, '')))
			throw new BadAnswer('Mot mystère : un seul mot, lettres A à Z (accents acceptés), ni espace, ni tiret, ni chiffre.');
		const word = normalizeWord(raw);
		if (word.length < WORD_MIN || word.length > WORD_MAX) throw new BadAnswer(`Mot mystère : entre ${WORD_MIN} et ${WORD_MAX} lettres.`);
		return { config: { length: word.length } satisfies WordConfig, solution: { word } satisfies WordSolution };
	}
	if (type === 'anagram') {
		const display = String(fd.get('word') ?? '').trim().replace(/\s+/g, ' ');
		const parts = display.split(/[ -]+/).filter(Boolean).map(normalizeWord);
		// Même alphabet que le mot mystère : le joueur ne tape que A à Z.
		if (!parts.length || !display.split(/[ -]+/).every((p) => /^[a-z]+$/i.test(p.normalize('NFD').replace(/\p{Diacritic}/gu, ''))))
			throw new BadAnswer('Anagramme : lettres A à Z (accents acceptés), mots séparés par un espace ou un tiret, ni chiffre ni ponctuation.');
		const word = parts.join('');
		if (word.length < ANAGRAM_MIN || word.length > ANAGRAM_MAX) throw new BadAnswer(`Anagramme : entre ${ANAGRAM_MIN} et ${ANAGRAM_MAX} lettres.`);
		if (new Set(word).size < 2) throw new BadAnswer('Anagramme : il faut au moins deux lettres différentes.');
		return { config: { letters: shuffleLetters(word), words: parts.map((p) => p.length) } satisfies AnagramConfig, solution: { word, display } satisfies AnagramSolution };
	}
	if (type === 'sixseven') {
		const seconds = readInt(fd, 'seconds', SIXSEVEN_SECONDS, 'Six Seven : durée en secondes');
		const goal = readInt(fd, 'goal', SIXSEVEN_GOAL, 'Six Seven : objectif en alternances');
		return { config: { seconds, goal } satisfies SixSevenConfig, solution: {} };
	}
	if (type === 'whack') {
		const seconds = readInt(fd, 'seconds', WHACK_SECONDS, 'Tape-taupe : durée en secondes');
		const goal = readInt(fd, 'goal', WHACK_GOAL, 'Tape-taupe : objectif de taupes');
		return { config: { seconds, goal } satisfies WhackConfig, solution: {} };
	}
	if (type === 'simon') return { config: { goal: readInt(fd, 'goal', SIMON_GOAL, 'Simon : nombre de manches') } satisfies SimonConfig, solution: {} };
	if (type === 'timing') return { config: { target: readInt(fd, 'target', TIMING_TARGET, 'Pile à l’heure : durée visée en secondes') } satisfies TimingConfig, solution: {} };
	if (type === 'puzzle') {
		const cols = readInt(fd, 'cols', PUZZLE_COLS, 'Puzzle : colonnes');
		const rows = readInt(fd, 'rows', PUZZLE_ROWS, 'Puzzle : lignes');
		return {
			config: { cols, rows, start: shuffledNoFixedPoint(cols * rows), preview: fd.get('preview') === 'on', hint: fd.get('hint') === 'on' } satisfies PuzzleConfig,
			solution: {}
		};
	}
	if (type === 'timeline') {
		// Les événements sont saisis dans n'importe quel ordre, chacun avec son année : c'est le serveur qui trie.
		const labels = fd.getAll('item').map((v) => String(v).trim().replace(/\s+/g, ' '));
		const years = fd.getAll('year').map((v) => String(v).trim());
		const rows = labels.map((l, i) => [l, years[i] ?? ''] as const).filter(([l, y]) => l || y);
		if (rows.some(([l, y]) => !l || !y)) throw new BadAnswer('Frise : chaque ligne a besoin de son événement et de son année.');
		if (rows.length < TIMELINE_MIN || rows.length > TIMELINE_MAX) throw new BadAnswer(`Frise : entre ${TIMELINE_MIN} et ${TIMELINE_MAX} événements.`);
		if (rows.some(([l]) => l.length > 120)) throw new BadAnswer('Frise : 120 caractères maximum par événement.');
		if (new Set(rows.map(([l]) => fold(l))).size !== rows.length) throw new BadAnswer('Frise : deux événements identiques.');
		const ys = rows.map(([, y]) => (/^-?\d{1,4}$/.test(y) ? Number(y) : NaN));
		if (ys.some((y) => Number.isNaN(y))) throw new BadAnswer('Frise : l’année est un entier (négatif pour avant J.-C.), ex. 1969.');
		if (new Set(ys).size !== ys.length) throw new BadAnswer('Frise : deux événements de la même année, l’ordre serait ambigu.');
		const chrono = rows.map((_, i) => i).sort((a, b) => ys[a] - ys[b]); // chrono[rank] = ligne saisie
		const shown = shuffledOrder(rows.length); // élément affiché en k = rows[shown[k]]
		return {
			config: { items: shown.map((i) => rows[i][0]) } satisfies OrderConfig,
			solution: { order: chrono.map((r) => shown.indexOf(r)), years: chrono.map((r) => ys[r]) } satisfies TimelineSolution
		};
	}
	if (type === 'place') {
		// Une ligne par zone : le rectangle (zx, zy, zw, zh en fractions) et son texte (ztext), dans l'ordre.
		const col = (k: string) => fd.getAll(k).map(num);
		const [xs, ys, ws, hs] = [col('zx'), col('zy'), col('zw'), col('zh')];
		const answers = fd.getAll('ztext').map((v) => String(v).trim().replace(/\s+/g, ' '));
		const n = answers.length;
		if (n < PLACE_MIN || n > PLACE_MAX) throw new BadAnswer(`Placer : entre ${PLACE_MIN} et ${PLACE_MAX} zones.`);
		if (![xs, ys, ws, hs].every((c) => c.length === n)) throw new BadAnswer('Placer : zones incomplètes, redessine-les.');
		const zones = xs.map((x, i) => ({ x, y: ys[i], w: ws[i], h: hs[i] }));
		if (!zones.every((z) => [z.x, z.y, z.w, z.h].every((v) => v >= 0 && v <= 1) && z.w >= 0.01 && z.h >= 0.01 && z.x + z.w <= 1.0001 && z.y + z.h <= 1.0001))
			throw new BadAnswer('Placer : une zone est mal dessinée, redessine-la sur l’image.');
		if (answers.some((a) => !a)) throw new BadAnswer('Placer : chaque zone a besoin de son texte.');
		if (answers.some((a) => a.length > PLACE_TEXT_MAX)) throw new BadAnswer(`Placer : ${PLACE_TEXT_MAX} caractères maximum par texte.`);
		if (new Set(answers.map(fold)).size !== n) throw new BadAnswer('Placer : deux textes identiques.');
		const shown = shuffledOrder(n); // texte affiché en k = answers[shown[k]]
		return {
			config: { zones, texts: shown.map((i) => answers[i]), penalty: fd.get('penalty') === 'on' } satisfies PlaceConfig,
			solution: { answer: answers.map((_, z) => shown.indexOf(z)) } satisfies PlaceSolution
		};
	}
	// zone
	// Une ligne par zone dessinée (zx, zy, zw, zh en fractions) ; les lignes vides sont ignorées.
	const cols = ['zx', 'zy', 'zw', 'zh'].map((k) => fd.getAll(k));
	const zones = cols[0]
		.map((_, i) => cols.map((c) => c[i]))
		.filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
		.map((r) => {
			const [x, y, w, h] = r.map(num);
			return { x, y, w, h };
		});
	if (zones.length > ZONE_MAX) throw new BadAnswer(`Zone : ${ZONE_MAX} zones au maximum.`);
	const ok = (z: ZoneSolution) => [z.x, z.y, z.w, z.h].every((v) => v >= 0 && v <= 1) && z.w >= 0.01 && z.h >= 0.01 && z.x + z.w <= 1.0001 && z.y + z.h <= 1.0001;
	if (zones.length === 0 || !zones.every(ok)) throw new BadAnswer('Zone : dessine le rectangle sur l’image.');
	return { config: {}, solution: { zones } satisfies ZonesSolution };
}

/**
 * Même question que celle enregistrée, malgré un autre mélange ? (QCM, ordre, associer) On garde alors
 * l'ancien mélange au lieu d'en tirer un nouveau à chaque enregistrement.
 */
export function sameShuffledQuestion(type: QuestionType, prev: { config: unknown; solution: unknown }, next: { config: unknown; solution: unknown }) {
	if (type === 'order' || type === 'timeline') {
		const p = prev as { config: OrderConfig; solution: TimelineSolution };
		const n = next as { config: OrderConfig; solution: TimelineSolution };
		if (!p.config?.items || !p.solution?.order) return false;
		const asText = (q: typeof p) => q.solution.order.map((i, rank) => `${q.config.items[i]}\u0001${q.solution.years?.[rank] ?? ''}`).join('\u0000');
		return asText(p) === asText(n);
	}
	if (type === 'choice') {
		const p = prev as { config: ChoiceConfig; solution: ChoiceSolution };
		const n = next as { config: ChoiceConfig; solution: ChoiceSolution };
		if (!p.config?.options || p.solution?.correct === undefined) return false;
		const set = (q: typeof p) => [...q.config.options].sort().join('\u0000');
		const good = (q: typeof p) => q.config.options[q.solution.correct];
		return set(p) === set(n) && good(p) === good(n);
	}
	if (type === 'anagram') {
		const p = prev as { solution: AnagramSolution };
		const n = next as { solution: AnagramSolution };
		return p.solution?.word === n.solution.word && p.solution?.display === n.solution.display;
	}
	if (type === 'match') {
		const p = prev as { config: MatchConfig; solution: MatchSolution };
		const n = next as { config: MatchConfig; solution: MatchSolution };
		if (!p.config?.left || !p.solution?.pairs) return false;
		const asText = (q: typeof p) => q.config.left.map((l, i) => `${l}\u0001${q.config.right[q.solution.pairs[i]]}`).join('\u0000');
		return asText(p) === asText(n);
	}
	if (type === 'puzzle') {
		const p = prev.config as Partial<PuzzleConfig> | null;
		const n = next.config as PuzzleConfig;
		return !!p?.start && p.cols === n.cols && p.rows === n.rows && p.preview === n.preview && p.hint === n.hint;
	}
	if (type === 'place') {
		const p = prev as { config: PlaceConfig; solution: PlaceSolution };
		const n = next as { config: PlaceConfig; solution: PlaceSolution };
		if (!p.config?.zones || !p.config?.texts || !p.solution?.answer) return false;
		const asText = (q: typeof p) => JSON.stringify([q.config.penalty, q.config.zones, q.solution.answer.map((t) => q.config.texts[t])]);
		return asText(p) === asText(n);
	}
	return false;
}

// ---------- Joueur : réponse → score ----------

/** Paliers de l'estimation : écart relatif max → part des points. */
export const NUMBER_TIERS: [number, number][] = [
	[0.01, 1],
	[0.1, 0.7],
	[0.25, 0.4]
];

/** Paliers de « viser juste » : distance max (part du grand côté de l'image) → part des points. */
export const PIN_TIERS: [number, number][] = [
	[0.03, 1],
	[0.06, 0.7],
	[0.12, 0.4],
	[0.2, 0.15]
];

/** Distance entre deux points en fractions d'image, rapportée au grand côté (une image large n'avantage pas l'axe vertical). */
export function pinDistance(a: Point, b: Point, ratio: number): number {
	return Math.hypot(a.x - b.x, (a.y - b.y) * ratio) / Math.max(1, ratio);
}

export const pinScore = (d: number) => PIN_TIERS.find(([max]) => d <= max)?.[1] ?? 0;

export function numberScore(answer: number, target: number): number {
	if (target === 0) return answer === 0 ? 1 : 0;
	const rel = Math.abs(answer - target) / Math.abs(target);
	return NUMBER_TIERS.find(([max]) => rel <= max)?.[1] ?? 0;
}

/**
 * « Placer » : chaque zone bien remplie vaut +1, mal remplie −1 si `penalty` (sinon 0), vide 0.
 * Part des points = total / nombre de zones, donc entre −1 et 1.
 */
export function placeScore(placed: (number | null)[], answer: number[], penalty: boolean) {
	let good = 0;
	let bad = 0;
	placed.forEach((t, z) => {
		if (t === null) return;
		if (t === answer[z]) good++;
		else bad++;
	});
	return { good, bad, score: (good - (penalty ? bad : 0)) / answer.length };
}

/**
 * Lit la réponse du joueur dans le formulaire et la note. Lève BadAnswer si elle est mal formée
 * (on ne compte jamais une réponse illisible comme une mauvaise réponse : le joueur peut corriger).
 */
export function scoreAnswer(type: TypedQuestion, config: unknown, solution: unknown, fd: FormData): { score: number; value: unknown; correct?: boolean } {
	if (type === 'choice') {
		const c = config as ChoiceConfig;
		const rawChoice = fd.get('choice');
		const choice = rawChoice === null || rawChoice === '' ? NaN : Number(rawChoice);
		if (!Number.isInteger(choice) || choice < 0 || choice >= c.options.length) throw new BadAnswer('Choisis une proposition.');
		return { score: choice === (solution as ChoiceSolution).correct ? 1 : 0, value: { choice } };
	}
	if (type === 'number') {
		const value = num(fd.get('value'));
		if (Number.isNaN(value) || Math.abs(value) > 1e12) throw new BadAnswer('Tape un nombre.');
		return { score: numberScore(value, (solution as NumberSolution).value), value: { value } };
	}
	if (type === 'order' || type === 'timeline') {
		const n = (config as OrderConfig).items.length;
		const order = String(fd.get('order') ?? '')
			.split(',')
			.map(Number);
		if (order.length !== n || new Set(order).size !== n || order.some((i) => !Number.isInteger(i) || i < 0 || i >= n))
			throw new BadAnswer('Classe tous les éléments.');
		const good = (solution as OrderSolution).order.filter((v, i) => order[i] === v).length;
		return { score: good / n, value: { order } };
	}
	if (type === 'match') {
		const n = (config as MatchConfig).left.length;
		const pairs = fd.getAll('pair').map((v) => (String(v) === '' ? NaN : Number(v)));
		if (pairs.length !== n || pairs.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) throw new BadAnswer('Associe chaque élément.');
		if (new Set(pairs).size !== n) throw new BadAnswer('Chaque élément de droite ne sert qu’une fois.');
		const good = (solution as MatchSolution).pairs.filter((v, i) => pairs[i] === v).length;
		return { score: good / n, value: { pairs } };
	}
	if (type === 'word') {
		// Les essais viennent de la base (table reveals), jamais du navigateur, sauf en aperçu admin.
		const word = (solution as WordSolution).word;
		const guesses = fd.getAll('guess').map((g) => normalizeWord(String(g)));
		if (guesses.length > WORD_TRIES || guesses.some((g) => g.length !== word.length)) throw new BadAnswer('Essais invalides.');
		const found = guesses.indexOf(word);
		if (found >= 0) return { score: WORD_POINTS[found], value: { guesses: guesses.slice(0, found + 1) }, correct: true };
		if (guesses.length < WORD_TRIES) throw new BadAnswer('Le mot n’est pas encore trouvé : il te reste des essais.');
		return { score: 0, value: { guesses } };
	}
	if (type === 'anagram') {
		const text = String(fd.get('text') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
		if (!normalizeWord(text)) throw new BadAnswer('Tape ta réponse.');
		// Espaces, tirets, accents et casse ignorés : seules les lettres comptent.
		return { score: normalizeWord(text) === (solution as AnagramSolution).word ? 1 : 0, value: { text } };
	}
	if (type === 'sixseven') {
		const { seconds = SIXSEVEN_SECONDS.def, goal = SIXSEVEN_GOAL.def } = config as Partial<SixSevenConfig>;
		const count = String(fd.get('count') ?? '').trim() === '' ? NaN : Number(fd.get('count'));
		// Le décompte vient du navigateur : on refuse au moins ce qu'aucune main ne peut faire.
		if (!Number.isInteger(count) || count < 0 || count > seconds * SIXSEVEN_MAX_RATE) throw new BadAnswer('Résultat invalide, recommence.');
		return { score: sixSevenScore(count, goal), value: { count }, correct: count >= goal };
	}
	if (type === 'whack' || type === 'simon') {
		const { seconds = WHACK_SECONDS.def, goal = 1 } = config as Partial<WhackConfig>;
		const max = type === 'whack' ? seconds * WHACK_MAX_RATE : goal; // Simon : jamais plus de manches que l'objectif
		const count = String(fd.get('count') ?? '').trim() === '' ? NaN : Number(fd.get('count'));
		if (!Number.isInteger(count) || count < 0 || count > max) throw new BadAnswer('Résultat invalide, recommence.');
		return { score: ratio(count, goal), value: { count }, correct: count >= goal };
	}
	if (type === 'timing') {
		const { target = TIMING_TARGET.def } = config as Partial<TimingConfig>;
		const ms = String(fd.get('ms') ?? '').trim() === '' ? NaN : Number(fd.get('ms'));
		if (!Number.isInteger(ms) || ms < 0 || ms > 600_000) throw new BadAnswer('Résultat invalide, recommence.');
		return { score: timingScore(ms, target), value: { ms }, correct: Math.abs(ms - target * 1000) <= TIMING_PERFECT_MS };
	}
	if (type === 'puzzle') {
		const { cols, rows } = config as PuzzleConfig;
		const n = cols * rows;
		// grid[place] = numéro de la pièce posée là ; une pièce est bien placée quand son numéro est sa place.
		const grid = String(fd.get('grid') ?? '').split(',').map(Number);
		if (grid.length !== n || new Set(grid).size !== n || grid.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) throw new BadAnswer('Réponse illisible, recharge la page.');
		const good = grid.filter((piece, place) => piece === place).length;
		return { score: good / n, value: { grid }, correct: good === n };
	}
	if (type === 'place') {
		const c = config as PlaceConfig;
		const n = c.texts.length;
		// '' = zone laissée vide (ni gain ni perte).
		const placed = fd.getAll('place').map((v) => (String(v) === '' ? null : Number(v)));
		if (placed.length !== n || placed.some((t) => t !== null && (!Number.isInteger(t) || t < 0 || t >= n))) throw new BadAnswer('Réponse illisible, recharge la page.');
		const used = placed.filter((t) => t !== null);
		if (used.length === 0) throw new BadAnswer('Place au moins un texte.');
		if (new Set(used).size !== used.length) throw new BadAnswer('Chaque texte ne se place qu’une fois.');
		return { score: placeScore(placed, (solution as PlaceSolution).answer, c.penalty).score, value: { placed } };
	}
	const [x, y] = [num(fd.get('x')), num(fd.get('y'))];
	if (![x, y].every((v) => v >= 0 && v <= 1)) throw new BadAnswer('Clique sur l’image.');
	if (type === 'pin') {
		const p = solution as PinSolution;
		const score = pinScore(pinDistance({ x, y }, p, p.ratio));
		return { score, value: { x, y }, correct: score === 1 };
	}
	const inside = zonesOf(solution as ZoneSolution | ZonesSolution).some((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
	return { score: inside ? 1 : 0, value: { x, y } };
}

// ---------- Affichage ----------

const fmtNumber = (n: number, unit: string) => `${n.toLocaleString('fr-FR')}${unit ? ` ${unit}` : ''}`;

/** La réponse d'un joueur, en texte (zone, viser juste : null, elle se dessine sur l'image). */
export function answerText(type: TypedQuestion, config: unknown, value: unknown): string | null {
	// Réponse sans valeur (données importées ou anciennes) : « ? » plutôt qu'une page en erreur.
	const v = (value ?? {}) as { choice?: number; value?: number; order?: number[]; pairs?: number[]; guesses?: string[]; text?: string };
	if (type === 'choice') return (config as ChoiceConfig).options[v.choice ?? -1] ?? '?';
	if (type === 'number') return fmtNumber(v.value ?? 0, (config as NumberConfig).unit);
	if (type === 'order' || type === 'timeline') return (v.order ?? []).map((i) => (config as OrderConfig).items[i]).join(' → ');
	if (type === 'match') return matchText(config as MatchConfig, v.pairs ?? []);
	if (type === 'word') return (v.guesses ?? []).join(' · ');
	if (type === 'anagram') return v.text ?? '?';
	if (type === 'sixseven') {
		const n = (value as { count?: number } | null)?.count;
		return n === undefined ? '?' : `${n} alternance${n > 1 ? 's' : ''}`;
	}
	if (type === 'whack' || type === 'simon') {
		const n = (value as { count?: number } | null)?.count;
		if (n === undefined) return '?';
		return type === 'whack' ? `${n} taupe${n > 1 ? 's' : ''}` : `${n} manche${n > 1 ? 's' : ''}`;
	}
	if (type === 'timing') {
		const ms = (value as { ms?: number } | null)?.ms;
		return ms === undefined ? '?' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
	}
	if (type === 'puzzle') {
		const grid = (value as { grid?: number[] } | null)?.grid;
		return grid ? `${grid.filter((piece, place) => piece === place).length} pièce(s) sur ${grid.length} bien placée(s)` : '?';
	}
	if (type === 'place') {
		const c = config as PlaceConfig;
		return (value as { placed?: (number | null)[] } | null)?.placed?.map((t, z) => `${z + 1} → ${t === null ? '—' : (c.texts[t] ?? '?')}`).join(' · ') ?? '?';
	}
	return null;
}

const matchText = (c: MatchConfig, pairs: number[]) => c.left.map((l, i) => `${l} → ${c.right[pairs[i]] ?? '?'}`).join(' · ');

/** La solution, en texte, pour la révélation de fin (zone, viser juste : null, elle se dessine sur l'image). */
export function solutionText(type: TypedQuestion, config: unknown, solution: unknown): string | null {
	if (type === 'choice') return (config as ChoiceConfig).options[(solution as ChoiceSolution).correct];
	if (type === 'number') return fmtNumber((solution as NumberSolution).value, (config as NumberConfig).unit);
	if (type === 'order') return (solution as OrderSolution).order.map((i) => (config as OrderConfig).items[i]).join(' → ');
	if (type === 'sixseven') {
		const { seconds = SIXSEVEN_SECONDS.def, goal = SIXSEVEN_GOAL.def } = config as Partial<SixSevenConfig>;
		return `${goal} alternances en ${seconds} s pour le maximum de points`;
	}
	if (type === 'whack') {
		const { seconds = WHACK_SECONDS.def, goal = WHACK_GOAL.def } = config as Partial<WhackConfig>;
		return `${goal} taupes en ${seconds} s pour le maximum de points`;
	}
	if (type === 'simon') return `${(config as SimonConfig).goal} manches pour le maximum de points`;
	if (type === 'timing') return `${(config as TimingConfig).target} s pile`;
	if (type === 'timeline') return (solution as TimelineSolution).order.map((i, rank) => `${fmtYear((solution as TimelineSolution).years[rank])} · ${(config as OrderConfig).items[i]}`).join(' → ');
	if (type === 'match') return matchText(config as MatchConfig, (solution as MatchSolution).pairs);
	if (type === 'word') return (solution as WordSolution).word;
	if (type === 'anagram') return (solution as AnagramSolution).display;
	if (type === 'place') return (solution as PlaceSolution).answer.map((t, z) => `${z + 1} → ${(config as PlaceConfig).texts[t]}`).join(' · ');
	return null;
}
