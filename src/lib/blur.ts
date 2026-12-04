// Partagé client/serveur : niveaux de la photo floue (et du zoom mystère, qui suit le même barème). Le joueur défloute lui-même ; chaque niveau
// affine la mosaïque et réduit la part des points qu'une bonne réponse peut rapporter (bonus compris).
// Premiers clics bon marché, puis de plus en plus chers ; la photo ne devient nette qu'au dernier.
export const BLUR_LEVELS = [
	{ block: 1 / 10, points: 1 },
	{ block: 1 / 11, points: 0.95 },
	{ block: 1 / 12, points: 0.9 },
	{ block: 1 / 14, points: 0.85 },
	{ block: 1 / 16, points: 0.78 },
	{ block: 1 / 18, points: 0.7 },
	{ block: 1 / 21, points: 0.6 },
	{ block: 1 / 24, points: 0.5 },
	{ block: 1 / 28, points: 0.4 },
	{ block: 1 / 33, points: 0.3 }, // encore en mosaïque : le détail n'apparaît qu'au dernier clic
	{ block: 0, points: 0.2 } // nette
] as const;

/** Part des points max selon le niveau de défloutage (0 = le plus flou, dernier = nette). */
export const BLUR_MULTIPLIERS: readonly number[] = BLUR_LEVELS.map((l) => l.points);
export const BLUR_STAGES = BLUR_LEVELS.length;
export const LAST_STAGE = BLUR_STAGES - 1;

/**
 * Zoom mystère : part de l'image visible à chaque niveau (autour du point choisi par l'admin). Même
 * nombre de niveaux et mêmes points que la photo floue ; l'image entière n'apparaît qu'au dernier.
 */
export const ZOOM_CROPS = [0.06, 0.08, 0.1, 0.13, 0.17, 0.22, 0.3, 0.4, 0.55, 0.75, 1] as const;

/**
 * Part visible au niveau `stage`. Les crans sont réglables par question (`config.zoomSteps`, un par niveau,
 * le dernier = image entière) ; sans réglage, le barème ci-dessus.
 */
export const zoomCrop = (stage: number, steps?: readonly number[]): number => steps?.[stage] ?? ZOOM_CROPS[stage];

/** Nombre de crans réglables (le dernier, l'image entière, s'ajoute) : de 1 à 10, donc 2 à 11 niveaux. */
export const ZOOM_STEPS_MIN = 1;
export const ZOOM_STEPS_MAX = ZOOM_CROPS.length - 1;

/**
 * Part des points à chaque niveau d'une question. Photo floue, zoom par défaut : le barème. Zoom avec moins
 * de crans : les mêmes bornes (100 % → 20 %), en sautant des niveaux du barème.
 */
export function stagePoints(config: unknown): readonly number[] {
	const steps = (config as { zoomSteps?: readonly number[] } | null)?.zoomSteps;
	if (!steps || steps.length === BLUR_STAGES) return BLUR_MULTIPLIERS;
	return steps.map((_, i) => BLUR_MULTIPLIERS[Math.round((i * LAST_STAGE) / (steps.length - 1))]);
}
