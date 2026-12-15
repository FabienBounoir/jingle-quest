import { describe, expect, it } from 'vitest';
import { FORMAT, ImportError, parseExport } from './transfer';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const valid = () => ({
	format: FORMAT,
	exportedAt: '2026-11-06T00:00:00Z',
	settings: {
		eventName: 'Jingle Quest', bgColor: '#C62F3B', timezone: 'Europe/Paris', startDate: '2026-12-01', endDate: '2026-12-24',
		workdaysOnly: true, defaultOpenTime: '09:00', pointsCorrect: 100, pointsCatchup: 50, bonusMax: 50, bonusMinutes: 60, logo: null
	},
	lists: [{ name: 'Collaborateurs', items: ['Julien Robert', 'Inès Garnier'] }],
	questions: [{ text: 'Qui ?', list: 'Collaborateurs', correct: ['Julien Robert'], day: '2026-12-01', image: { mime: 'image/png', base64: png } }],
	days: [{ date: '2026-12-01', time: '09:00', excluded: false }]
});
const fails = (mutate: (f: ReturnType<typeof valid>) => void, msg: RegExp) => {
	const f = valid();
	mutate(f);
	expect(() => parseExport(f)).toThrowError(msg);
};

describe('parseExport', () => {
	it('accepte un export valide et relit le type des images', () => {
		const d = parseExport(valid());
		expect(d.questions[0].image?.mime).toBe('image/png');
		expect(d.lists[0].items).toEqual(['Julien Robert', 'Inès Garnier']);
	});
	it('refuse un fichier incohérent avec un message lisible', () => {
		expect(() => parseExport({ hello: 1 })).toThrow(ImportError);
		fails((f) => (f.settings.bgColor = 'red;}body{'), /Réglages invalides/);
		fails((f) => (f.questions[0].correct = ['Inconnu']), /bonnes réponses absentes/);
		fails((f) => (f.questions[0].list = 'Projets'), /absente du fichier/);
		fails((f) => (f.questions[0].day = '2026-12-02'), /jour 2026-12-02/);
		fails((f) => (f.questions[0].image = { mime: 'image/png', base64: Buffer.from('<svg onload=x>').toString('base64') }), /format d'image refusé/);
		fails((f) => f.lists.push({ name: 'Collaborateurs', items: [] }), /en double/);
	});
	it('transporte les autres types en les revalidant comme un formulaire admin', () => {
		const f = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		f.days.push({ date: '2026-12-02', time: '09:00', excluded: false });
		f.questions.push(
			{ type: 'choice', text: 'QCM ?', list: null, correct: [], config: { options: ['A', 'B', 'C'] }, solution: { correct: 2 }, day: '2026-12-02', image: null },
			{ type: 'order', text: 'Ordre ?', list: null, correct: [], config: { items: ['b', 'a', 'c'] }, solution: { order: [1, 0, 2] }, day: null, image: null }
		);
		const d = parseExport(f);
		const qcm = d.questions[1] as unknown as { config: { options: string[] }; solution: { correct: number } };
		expect(qcm.config.options[qcm.solution.correct]).toBe('C'); // remélangé, mais toujours « C »
		const o = d.questions[2] as unknown as { config: { items: string[] }; solution: { order: number[] } };
		expect(o.solution.order.map((i) => o.config.items[i])).toEqual(['a', 'b', 'c']);
		const bad = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		bad.questions.push({ type: 'choice', text: 'QCM ?', list: null, correct: [], config: { options: ['A'] }, solution: { correct: 0 }, day: null, image: null });
		expect(() => parseExport(bad)).toThrow(/Question 2 : QCM/);
		const ana = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		ana.questions.push({ type: 'anagram', text: 'Anagramme', list: null, correct: [], config: { letters: 'LEON', words: [4] }, solution: { word: 'NOEL', display: 'Noël' }, day: null, image: null, image2: null });
		expect(parseExport(ana).questions[1]).toMatchObject({ type: 'anagram', solution: { word: 'NOEL', display: 'Noël' }, image2: null });
		const place = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		place.questions.push({
			type: 'place', text: 'Où ?', list: null, correct: [], day: null, image: { mime: 'image/png', base64: png },
			config: { zones: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }], texts: ['Thé', 'Café'], penalty: false }, solution: { answer: [1, 0] }
		});
		const pl = parseExport(place).questions[1] as unknown as { config: { texts: string[]; penalty: boolean }; solution: { answer: number[] } };
		expect(pl.solution.answer.map((t) => pl.config.texts[t])).toEqual(['Café', 'Thé']); // remélangé, mais zone 1 = « Café »
		expect(pl.config.penalty).toBe(false);
		// Puzzle : la taille et les options passent l'export, le mélange est retiré au sort et reste sans pièce bien placée.
		const pz = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		pz.questions.push({ type: 'puzzle', text: 'Reconstitue', list: null, correct: [], day: null, image: { mime: 'image/png', base64: png }, config: { cols: 4, rows: 3, start: [], preview: true, hint: false }, solution: {} });
		const pzq = parseExport(pz).questions[1] as unknown as { config: { cols: number; rows: number; start: number[]; preview: boolean; hint: boolean } };
		expect(pzq.config).toMatchObject({ cols: 4, rows: 3, preview: true, hint: false });
		expect([...pzq.config.start].sort((x, y) => x - y)).toEqual([...Array(12).keys()]);
		const pzBad = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		pzBad.questions.push({ type: 'puzzle', text: 'Trop grand', list: null, correct: [], day: null, image: { mime: 'image/png', base64: png }, config: { cols: 20, rows: 3 }, solution: {} });
		expect(() => parseExport(pzBad)).toThrow(/Question 2 : Puzzle/);
		const pzNoImg = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		pzNoImg.questions.push({ type: 'puzzle', text: 'Sans image', list: null, correct: [], day: null, image: null, config: { cols: 3, rows: 3 }, solution: {} });
		expect(() => parseExport(pzNoImg)).toThrow(/besoin de son image/);
		// Frise + audio : la frise est retriée à l'import, l'audio perd son étiquette ID3 et un faux MP3 est refusé.
		const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 4]), Buffer.from('TIT2'), Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2])]).toString('base64');
		const tl = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		tl.questions.push({ type: 'timeline', text: 'Quand ?', list: null, correct: [], day: null, image: null, audio: { mime: 'audio/mpeg', base64: mp3 }, config: { items: ['B', 'A', 'C'] }, solution: { order: [1, 0, 2], years: [1990, 2000, 2010] } });
		const t = parseExport(tl).questions[1] as unknown as { solution: { order: number[]; years: number[] }; config: { items: string[] }; audio: { buf: Buffer; mime: string } };
		expect(t.solution.order.map((i) => t.config.items[i])).toEqual(['A', 'B', 'C']);
		expect(t.audio.buf.equals(Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2]))).toBe(true);
		const fake = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		fake.questions.push({ type: 'choice', text: 'QCM ?', list: null, correct: [], config: { options: ['A', 'B'] }, solution: { correct: 0 }, day: null, image: null, audio: { mime: 'audio/mpeg', base64: Buffer.from('pas un mp3').toString('base64') } });
		expect(() => parseExport(fake)).toThrow(/audio illisible/);
		const zone = valid() as ReturnType<typeof valid> & { questions: unknown[] };
		zone.questions.push({ type: 'zone', text: 'Où ?', list: null, correct: [], config: {}, solution: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, day: null, image: null });
		expect(() => parseExport(zone)).toThrow(/besoin de son image/);
		// Zone avec plusieurs bonnes zones, puis l'ancien format à un seul rectangle : les deux s'importent.
		const zs = (solution: unknown) => {
			const q = valid() as ReturnType<typeof valid> & { questions: unknown[] };
			q.questions.push({ type: 'zone', text: 'Où ?', list: null, correct: [], config: {}, solution, day: null, image: { mime: 'image/png', base64: png } });
			return (parseExport(q).questions[1] as unknown as { solution: { zones: unknown[] } }).solution.zones;
		};
		expect(zs({ zones: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }] })).toHaveLength(2);
		expect(zs({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 })).toHaveLength(1);
	});
});
