// Export / import du contenu (template partageable entre entreprises, ou passage local → prod).
// Contient la configuration et les questions, jamais les joueurs ni leurs réponses.
import { asc, count, eq } from 'drizzle-orm';
import { answerLists, answers, days, db, listItems, questionAnswers, questions, settings } from '$lib/server/db';
import { getSettings, invalidateSettings } from './settings';
import { isValidTimeZone, localParts, zonedTime } from './tz';
import { FULL_POINTS_DAYS_MAX } from './game';
import { MAX_IMAGE_BYTES, MAX_LABEL, sniffImage } from './upload';
import { sanitizeImage } from './images';
import { MAX_AUDIO_BYTES, cleanMp3 } from './audio';
import { parseAdmin, parsePoint, parseZoomSteps, type TypedQuestion } from './questionTypes';
import { IMAGE_TYPES, LIST_TYPES, QUESTION_TYPES, type QuestionType } from './db/schema';
import { answerKind } from '$lib/qtypes';

export const FORMAT = 'jingle-quest/1';

type Image = { mime: string; base64: string };
export type ExportFile = {
	format: typeof FORMAT;
	exportedAt: string;
	settings: {
		eventName: string;
		bgColor: string;
		timezone: string;
		startDate: string;
		endDate: string;
		workdaysOnly: boolean;
		defaultOpenTime: string;
		pointsCorrect: number;
		pointsCatchup: number;
		bonusMax: number;
		bonusMinutes: number;
		/** Fin de l'événement réglée à la main (ISO), ou null pour « minuit après la dernière case ». */
		endsAt?: string | null;
		logo: Image | null;
	};
	lists: { name: string; items: string[] }[];
	/** type « list » : list + correct ; autres types : config + solution (cf. questionTypes.ts). */
	questions: {
		type: QuestionType;
		text: string;
		list: string | null;
		correct: string[];
		config: unknown;
		solution: unknown;
		day: string | null;
		image: Image | null;
		/** Absente des exports d'avant la 2e image. */
		image2?: Image | null;
		/** Absent des exports d'avant le blind test. */
		audio?: Image | null;
		/** Absent des exports d'avant l'entraînement. */
		practice?: boolean;
	}[];
	days: { date: string; time: string; excluded: boolean; noBonus?: boolean; fullPointsDays?: number }[];
};

const img = (buf: Buffer | null, mime: string | null): Image | null => (buf && mime ? { mime, base64: buf.toString('base64') } : null);

export async function exportData(): Promise<ExportFile> {
	const s = await getSettings();
	const lists = await db.select().from(answerLists).orderBy(asc(answerLists.name));
	const items = await db.select().from(listItems).orderBy(asc(listItems.label));
	const qs = await db.select().from(questions).orderBy(asc(questions.id));
	const qa = await db.select().from(questionAnswers);
	const ds = await db.select().from(days).orderBy(asc(days.date));
	const listName = new Map(lists.map((l) => [l.id, l.name]));
	const label = new Map(items.map((i) => [i.id, i.label]));
	const dayOf = new Map(ds.filter((d) => d.questionId).map((d) => [d.questionId!, d.date]));
	return {
		format: FORMAT,
		exportedAt: new Date().toISOString(),
		settings: {
			eventName: s.eventName,
			bgColor: s.bgColor,
			timezone: s.timezone,
			startDate: s.startDate,
			endDate: s.endDate,
			workdaysOnly: s.workdaysOnly,
			defaultOpenTime: s.defaultOpenTime.slice(0, 5),
			pointsCorrect: s.pointsCorrect,
			pointsCatchup: s.pointsCatchup,
			bonusMax: s.bonusMax,
			bonusMinutes: s.bonusMinutes,
			endsAt: s.endsAt?.toISOString() ?? null,
			logo: img(s.logo, s.logoMime)
		},
		lists: lists.map((l) => ({ name: l.name, items: items.filter((i) => i.listId === l.id).map((i) => i.label) })),
		questions: qs.map((q) => ({
			type: q.type,
			text: q.text,
			list: q.listId ? listName.get(q.listId)! : null,
			config: q.config,
			solution: q.solution,
			correct: qa.filter((a) => a.questionId === q.id).map((a) => label.get(a.itemId)!),
			day: dayOf.get(q.id) ?? null,
			image: img(q.image, q.imageMime),
			image2: img(q.image2, q.image2Mime),
			audio: img(q.audio, q.audioMime),
			practice: q.practice
		})),
		days: ds.map((d) => ({ date: d.date, time: localParts(d.opensAt, s.timezone).time, excluded: d.excluded, noBonus: d.noBonus, fullPointsDays: d.fullPointsDays }))
	};
}

// ---------- Validation (pure, testée) ----------

/** Reconstruit le formulaire admin d'une question typée à partir de l'export, pour la revalider. */
function typedForm(type: TypedQuestion, config: unknown, solution: unknown): FormData {
	const c = (config ?? {}) as { options?: unknown[]; unit?: unknown; items?: unknown[]; left?: unknown[]; right?: unknown[]; seconds?: unknown; goal?: unknown; target?: unknown; zones?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }[]; texts?: unknown[]; penalty?: unknown };
	const sol = (solution ?? {}) as { years?: unknown[]; answer?: unknown[]; correct?: unknown; value?: unknown; order?: unknown[]; pairs?: unknown[]; x?: unknown; y?: unknown; w?: unknown; h?: unknown; ratio?: unknown; word?: unknown; zones?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }[] };
	const fd = new FormData();
	const add = (k: string, v: unknown) => fd.append(k, String(v ?? ''));
	if (type === 'choice') {
		for (const o of c.options ?? []) add('option', o);
		add('correct', sol.correct);
	} else if (type === 'number') {
		add('value', sol.value);
		add('unit', c.unit);
	} else if (type === 'order') {
		for (const i of sol.order ?? []) add('item', (c.items ?? [])[Number(i)]);
	} else if (type === 'sixseven' || type === 'whack' || type === 'simon' || type === 'timing') {
		// Un champ absent donne '' : parseAdmin applique alors la valeur par défaut du type.
		add('seconds', c.seconds);
		add('goal', c.goal);
		add('target', c.target);
	} else if (type === 'timeline') {
		(sol.order ?? []).forEach((i, rank) => {
			add('item', (c.items ?? [])[Number(i)]);
			add('year', (sol.years ?? [])[rank]);
		});
	} else if (type === 'match') {
		(c.left ?? []).forEach((l, i) => {
			add('left', l);
			add('right', (c.right ?? [])[Number((sol.pairs ?? [])[i])]);
		});
	} else if (type === 'puzzle') {
		const p = c as { cols?: unknown; rows?: unknown; preview?: unknown; hint?: unknown };
		add('cols', p.cols);
		add('rows', p.rows);
		if (p.preview) add('preview', 'on');
		if (p.hint) add('hint', 'on');
	} else if (type === 'place') {
		(c.zones ?? []).forEach((z, i) => {
			add('zx', z?.x);
			add('zy', z?.y);
			add('zw', z?.w);
			add('zh', z?.h);
			add('ztext', (c.texts ?? [])[Number((sol.answer ?? [])[i])]);
		});
		if (c.penalty !== false) add('penalty', 'on');
	} else if (type === 'pin') {
		add('px', sol.x);
		add('py', sol.y);
		add('ratio', sol.ratio);
	} else if (type === 'word') {
		add('word', sol.word);
	} else if (type === 'anagram') {
		add('word', (sol as { display?: unknown }).display);
	} else {
		// Zone : plusieurs zones (`zones`), ou l'ancien rectangle unique.
		for (const z of sol.zones ?? [sol]) {
			add('zx', z.x);
			add('zy', z.y);
			add('zw', z.w);
			add('zh', z.h);
		}
	}
	return fd;
}

export class ImportError extends Error {}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function image(v: unknown, where: string): { buf: Buffer; mime: string } | null {
	if (v === null || v === undefined) return null;
	const b64 = (v as Image)?.base64;
	if (typeof b64 !== 'string') throw new ImportError(`${where} : image illisible.`);
	const buf = Buffer.from(b64, 'base64');
	if (buf.length > MAX_IMAGE_BYTES) throw new ImportError(`${where} : image de plus de 2 Mo.`);
	// On ne croit pas le type déclaré dans le fichier : on le relit dans les octets (pas de SVG).
	const mime = sniffImage(buf);
	if (!mime) throw new ImportError(`${where} : format d'image refusé.`);
	return { buf, mime };
}

/** Vérifie un fichier d'export avant d'écrire quoi que ce soit. Lève ImportError avec un message lisible. */
export function parseExport(raw: unknown) {
	const f = raw as Partial<ExportFile>;
	if (!f || f.format !== FORMAT) throw new ImportError(`Ce n'est pas un export Jingle Quest (format attendu : ${FORMAT}).`);
	const s = f.settings;
	if (
		!s ||
		!isText(s.eventName, 80) ||
		typeof s.bgColor !== 'string' ||
		!/^#[0-9a-f]{6}$/i.test(s.bgColor) ||
		typeof s.timezone !== 'string' ||
		!isValidTimeZone(s.timezone) ||
		!isDate(s.startDate) ||
		!isDate(s.endDate) ||
		s.startDate > s.endDate ||
		typeof s.workdaysOnly !== 'boolean' ||
		!isTime(s.defaultOpenTime) ||
		!isInt(s.pointsCorrect, 0, 10_000) ||
		!isInt(s.pointsCatchup, 0, 10_000) ||
		!isInt(s.bonusMax, 0, 10_000) ||
		!isInt(s.bonusMinutes, 1, 1440)
	)
		throw new ImportError('Réglages invalides dans le fichier.');
	if (s.endsAt != null && (typeof s.endsAt !== 'string' || Number.isNaN(Date.parse(s.endsAt))))
		throw new ImportError('Fin de l’événement invalide dans le fichier.');

	if (!Array.isArray(f.lists) || !Array.isArray(f.questions) || !Array.isArray(f.days)) throw new ImportError('Fichier incomplet.');
	const lists = new Map<string, Set<string>>();
	for (const l of f.lists) {
		if (!isText(l?.name, 60) || !Array.isArray(l.items)) throw new ImportError('Liste invalide dans le fichier.');
		if (lists.has(l.name)) throw new ImportError(`Liste « ${l.name} » en double.`);
		if (!l.items.every((i) => isText(i, MAX_LABEL))) throw new ImportError(`Valeur invalide dans la liste « ${l.name} ».`);
		lists.set(l.name, new Set(l.items));
	}
	const dates = new Set<string>();
	for (const d of f.days) {
		if (!isDate(d?.date) || !isTime(d.time) || typeof d.excluded !== 'boolean' || (d.noBonus !== undefined && typeof d.noBonus !== 'boolean') || (d.fullPointsDays !== undefined && !isInt(d.fullPointsDays, 0, FULL_POINTS_DAYS_MAX))) throw new ImportError('Case du calendrier invalide.');
		dates.add(d.date);
	}
	const usedDays = new Set<string>();
	const qs = f.questions.map((q, i) => {
		const where = `Question ${i + 1}`;
		if (!isText(q?.text, 500)) throw new ImportError(`${where} : texte invalide.`);
		const type = (q.type ?? 'list') as QuestionType; // exports d'avant les types : tout est « list »
		if (!QUESTION_TYPES.includes(type)) throw new ImportError(`${where} : type « ${type} » inconnu.`);
		if (q.day !== null && (!dates.has(q.day) || usedDays.has(q.day))) throw new ImportError(`${where} : jour ${q.day} inconnu ou déjà pris.`);
		if (q.day) usedDays.add(q.day);
		const img = image(q.image, where);
		const img2 = image(q.image2, `${where} (2e image)`);
		// Audio : MP3 relu dans les octets et débarrassé de ses étiquettes, comme un envoi admin.
		const rawAudio = q.audio ? Buffer.from((q.audio as Image).base64 ?? '', 'base64') : null;
		const cleanAudio = rawAudio && rawAudio.length <= MAX_AUDIO_BYTES ? cleanMp3(rawAudio) : null;
		if (rawAudio && !cleanAudio) throw new ImportError(`${where} : audio illisible (MP3 de 3 Mo maximum).`);
		const audio = cleanAudio ? { buf: cleanAudio, mime: 'audio/mpeg' } : null;
		if (IMAGE_TYPES.includes(type) && !img) throw new ImportError(`${where} : ce type de question a besoin de son image.`);
		if (LIST_TYPES.includes(type)) {
			// Photo floue, zoom : réponse dans une liste, ou clic sur la 2e image (cible dans solution.target).
			const kind = answerKind(type, q.config);
			const items = q.list ? lists.get(q.list) : undefined;
			if (kind === 'list' && !items) throw new ImportError(`${where} : liste « ${q.list} » absente du fichier.`);
			if (kind === 'list' && (!Array.isArray(q.correct) || q.correct.length === 0 || !q.correct.every((c) => items!.has(c))))
				throw new ImportError(`${where} : bonnes réponses absentes de la liste « ${q.list} ».`);
			if (kind !== 'list' && !img2) throw new ImportError(`${where} : la réponse se clique sur la 2e image, absente du fichier.`);
			let solution: object = {};
			let config: object = {};
			if (type === 'zoom') {
				const p = (q.solution ?? {}) as { x?: unknown; y?: unknown };
				const zs = (q.config as { zoomSteps?: unknown } | null)?.zoomSteps;
				const fd = new FormData();
				fd.append('px', String(p.x ?? ''));
				fd.append('py', String(p.y ?? ''));
				if (Array.isArray(zs)) for (const v of zs.slice(0, -1)) fd.append('zoomStep', String(Number(v) * 100));
				try {
					solution = parsePoint(fd, 'Zoom');
					const zoomSteps = parseZoomSteps(fd);
					if (zoomSteps) config = { zoomSteps };
				} catch (e) {
					throw new ImportError(`${where} : ${e instanceof Error ? e.message : 'point invalide'}`);
				}
			}
			if (kind === 'list') return { type, text: q.text, list: q.list, correct: q.correct, config, solution, day: q.day, image: img, image2: img2, audio };
			try {
				const target = parseAdmin(kind as TypedQuestion, typedForm(kind as TypedQuestion, {}, (q.solution as { target?: unknown } | null)?.target)).solution;
				return { type, text: q.text, list: null, correct: [], config: { ...config, answer: kind }, solution: { ...solution, target }, day: q.day, image: img, image2: img2, audio };
			} catch (e) {
				throw new ImportError(`${where} : ${e instanceof Error ? e.message : 'cible invalide'}`);
			}
		}
		// On repasse par la validation du formulaire admin : un fichier ne peut rien introduire qu'un
		// admin n'aurait pas pu saisir (l'ordre est remélangé au passage).
		try {
			const typed = parseAdmin(type as TypedQuestion, typedForm(type as TypedQuestion, q.config, q.solution));
			return { type, text: q.text, list: null, correct: [], ...typed, day: q.day, image: img, image2: img2, audio };
		} catch (e) {
			throw new ImportError(`${where} : ${e instanceof Error ? e.message : 'réglages invalides'}`);
		}
	});
	return {
		settings: { ...s, endsAt: s.endsAt ? new Date(s.endsAt) : null, logo: image(s.logo, 'Logo') },
		lists: [...lists].map(([name, items]) => ({ name, items: [...items] })),
		questions: qs.map((q, i) => ({ ...q, practice: f.questions![i].practice === true })),
		days: f.days
	};
}

// ---------- Import (remplace tout le contenu) ----------

export async function importData(raw: unknown): Promise<{ lists: number; questions: number; days: number }> {
	const data = parseExport(raw);
	const [{ n }] = await db.select({ n: count() }).from(answers);
	if (n > 0) throw new ImportError(`${n} réponse(s) de joueurs existent : remets d'abord les réponses à zéro.`);

	// Un fichier d'export peut venir d'ailleurs : ses images sont nettoyées comme un envoi admin.
	const clean = async (i: { buf: Buffer; mime: string } | null) => {
		if (!i) return null;
		const c = await sanitizeImage(i.buf);
		return c ? { buf: c.data, mime: c.mime } : null;
	};
	data.settings.logo = await clean(data.settings.logo);
	for (const q of data.questions) [q.image, q.image2] = [await clean(q.image), await clean(q.image2)];

	await db.transaction(async (tx) => {
		await tx.delete(days);
		await tx.delete(questions); // cascade : question_answers
		await tx.delete(answerLists); // cascade : list_items
		const { logo, ...s } = data.settings;
		await tx
			.update(settings)
			.set({ ...s, logo: logo?.buf ?? null, logoMime: logo?.mime ?? null })
			.where(eq(settings.id, 1));

		const itemIds = new Map<string, number>(); // "liste\u0000valeur" → id
		for (const l of data.lists) {
			const [row] = await tx.insert(answerLists).values({ name: l.name }).returning({ id: answerLists.id });
			if (l.items.length === 0) continue;
			const inserted = await tx
				.insert(listItems)
				.values(l.items.map((label) => ({ listId: row.id, label })))
				.returning({ id: listItems.id, label: listItems.label });
			for (const it of inserted) itemIds.set(`${l.name}\u0000${it.label}`, it.id);
		}
		const listIds = new Map((await tx.select().from(answerLists)).map((l) => [l.name, l.id]));

		const questionOfDay = new Map<string, number>();
		for (const q of data.questions) {
			const [row] = await tx
				.insert(questions)
				.values({
					type: q.type,
					practice: q.practice,
					text: q.text,
					listId: q.list ? listIds.get(q.list)! : null,
					config: q.config,
					solution: q.solution,
					image: q.image?.buf ?? null,
					imageMime: q.image?.mime ?? null,
					image2: q.image2?.buf ?? null,
					image2Mime: q.image2?.mime ?? null,
					audio: q.audio?.buf ?? null,
					audioMime: q.audio?.mime ?? null
				})
				.returning({ id: questions.id });
			if (q.correct.length)
				await tx.insert(questionAnswers).values(q.correct.map((c) => ({ questionId: row.id, itemId: itemIds.get(`${q.list}\u0000${c}`)! })));
			if (q.day) questionOfDay.set(q.day, row.id);
		}
		if (data.days.length)
			await tx.insert(days).values(
				data.days.map((d) => ({
					date: d.date,
					opensAt: zonedTime(d.date, d.time, data.settings.timezone),
					excluded: d.excluded,
					noBonus: d.noBonus ?? false,
					fullPointsDays: d.fullPointsDays ?? 0,
					questionId: questionOfDay.get(d.date) ?? null
				}))
			);
	});
	invalidateSettings();
	return { lists: data.lists.length, questions: data.questions.length, days: data.days.length };
}
