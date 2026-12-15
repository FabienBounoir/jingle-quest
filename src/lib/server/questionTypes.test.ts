import { describe, expect, it } from 'vitest';
import { BadAnswer, type PuzzleConfig, shuffledNoFixedPoint, answerText, fmtYear, sixSevenScore, timingScore, numberScore, parseAdmin, placeScore, type PlaceConfig, type PlaceSolution, parseZoomSteps, sameShuffledQuestion, scoreAnswer, shuffledOrder, solutionText, type MatchConfig, type MatchSolution, type OrderConfig, type OrderSolution } from './questionTypes';

const form = (entries: [string, string][]) => {
	const fd = new FormData();
	for (const [k, v] of entries) fd.append(k, v);
	return fd;
};

describe('QCM', () => {
	it('valide les propositions et note juste ou faux', () => {
		const q = parseAdmin('choice', form([['option', 'Lyon'], ['option', ' Paris '], ['option', ''], ['option', 'Nantes'], ['correct', '1']]));
		const c = q.config as { options: string[] };
		const good = (q.solution as { correct: number }).correct;
		expect([...c.options].sort()).toEqual(['Lyon', 'Nantes', 'Paris']); // mélangées
		expect(c.options[good]).toBe('Paris');
		expect(scoreAnswer('choice', q.config, q.solution, form([['choice', String(good)]])).score).toBe(1);
		expect(scoreAnswer('choice', q.config, q.solution, form([['choice', String((good + 1) % 3)]])).score).toBe(0);
		expect(() => scoreAnswer('choice', q.config, q.solution, form([['choice', '7']]))).toThrow(BadAnswer);
		expect(solutionText('choice', q.config, q.solution)).toBe('Paris');
	});
	it('place la bonne réponse partout, pas seulement là où l’admin l’a mise', () => {
		const at = new Set<number>();
		for (let i = 0; i < 200; i++) at.add((parseAdmin('choice', form([['option', 'A'], ['option', 'B'], ['option', 'C'], ['correct', '0']])).solution as { correct: number }).correct);
		expect(at).toEqual(new Set([0, 1, 2]));
	});
	it('reconnaît un QCM inchangé malgré un autre mélange', () => {
		const f = () => form([['option', 'A'], ['option', 'B'], ['option', 'C'], ['correct', '1']]);
		expect(sameShuffledQuestion('choice', parseAdmin('choice', f()), parseAdmin('choice', f()))).toBe(true);
		expect(sameShuffledQuestion('choice', parseAdmin('choice', f()), parseAdmin('choice', form([['option', 'A'], ['option', 'B'], ['option', 'C'], ['correct', '2']])))).toBe(false);
	});
	it('refuse un QCM incohérent', () => {
		expect(() => parseAdmin('choice', form([['option', 'Seul'], ['correct', '0']]))).toThrow(/entre 2 et 6/);
		expect(() => parseAdmin('choice', form([['option', 'Lyon'], ['option', 'lyon'], ['correct', '0']]))).toThrow(/identiques/);
		expect(() => parseAdmin('choice', form([['option', 'A'], ['option', 'B']]))).toThrow(/coche/);
	});
});

describe('Estimation', () => {
	it('donne des points selon la proximité', () => {
		expect(numberScore(1000, 1000)).toBe(1);
		expect(numberScore(1008, 1000)).toBe(1); // à 1 % près
		expect(numberScore(1090, 1000)).toBe(0.7);
		expect(numberScore(800, 1000)).toBe(0.4);
		expect(numberScore(700, 1000)).toBe(0);
		expect(numberScore(0, 0)).toBe(1);
		expect(numberScore(1, 0)).toBe(0);
	});
	it('accepte la virgule et les espaces des claviers français', () => {
		const q = parseAdmin('number', form([['value', '12 500,5'], ['unit', 'cafés']]));
		expect(q.solution).toEqual({ value: 12500.5 });
		expect(scoreAnswer('number', q.config, q.solution, form([['value', '12500']])).score).toBe(1);
		expect(() => scoreAnswer('number', q.config, q.solution, form([['value', 'beaucoup']]))).toThrow(BadAnswer);
		expect(() => scoreAnswer('number', q.config, q.solution, form([['value', '']]))).toThrow(BadAnswer);
		expect(answerText('number', q.config, { value: 12000 })).toBe('12 000 cafés');
	});
});

describe('Remettre dans l’ordre', () => {
	it('mélange uniformément, ordre d’origine compris (sinon ce serait une information)', () => {
		const seen = new Set<string>();
		for (let i = 0; i < 600; i++) {
			const o = shuffledOrder(3);
			expect([...o].sort()).toEqual([0, 1, 2]);
			seen.add(o.join());
		}
		expect(seen.size).toBe(6); // les 6 permutations sortent, y compris 0,1,2
	});
	it('retrouve la solution à partir des éléments mélangés et note les positions justes', () => {
		const q = parseAdmin('order', form([['item', '2015'], ['item', '2018'], ['item', '2021'], ['item', '2024']]));
		const c = q.config as OrderConfig;
		const sol = q.solution as OrderSolution;
		expect(sol.order.map((i) => c.items[i])).toEqual(['2015', '2018', '2021', '2024']);
		const perfect = sol.order.join(',');
		expect(scoreAnswer('order', c, sol, form([['order', perfect]])).score).toBe(1);
		const swapped = [sol.order[1], sol.order[0], sol.order[2], sol.order[3]].join(',');
		expect(scoreAnswer('order', c, sol, form([['order', swapped]])).score).toBe(0.5);
		expect(() => scoreAnswer('order', c, sol, form([['order', '0,0,1,2']]))).toThrow(BadAnswer);
		expect(solutionText('order', c, sol)).toBe('2015 → 2018 → 2021 → 2024');
	});
	it('reconnaît une question inchangée malgré un autre mélange', () => {
		const items = [['item', 'A'], ['item', 'B'], ['item', 'C']] as [string, string][];
		expect(sameShuffledQuestion('order', parseAdmin('order', form(items)), parseAdmin('order', form(items)))).toBe(true);
		expect(sameShuffledQuestion('order', parseAdmin('order', form(items)), parseAdmin('order', form([...items].reverse())))).toBe(false);
	});
});

describe('Zone', () => {
	it('juste dans le rectangle, faux dehors', () => {
		const q = parseAdmin('zone', form([['zx', '0.2'], ['zy', '0.3'], ['zw', '0.1'], ['zh', '0.2']]));
		expect(scoreAnswer('zone', q.config, q.solution, form([['x', '0.25'], ['y', '0.4']])).score).toBe(1);
		expect(scoreAnswer('zone', q.config, q.solution, form([['x', '0.35'], ['y', '0.4']])).score).toBe(0);
		expect(() => scoreAnswer('zone', q.config, q.solution, form([['x', '2'], ['y', '0.4']]))).toThrow(BadAnswer);
		expect(() => scoreAnswer('zone', q.config, q.solution, form([]))).toThrow(BadAnswer);
		expect(() => parseAdmin('zone', form([['zx', '0.9'], ['zy', '0'], ['zw', '0.5'], ['zh', '0.5']]))).toThrow(/rectangle/);
		expect(() => parseAdmin('zone', form([]))).toThrow(/rectangle/);
	});
	it('zone : plusieurs bonnes zones, cliquer dans l’une suffit', () => {
		const z = (x: string) => [['zx', x], ['zy', '0.1'], ['zw', '0.2'], ['zh', '0.2']] as [string, string][];
		const q = parseAdmin('zone', form([...z('0.1'), ...z('0.6')]));
		const hit = (x: string, y = '0.2') => scoreAnswer('zone', q.config, q.solution, form([['x', x], ['y', y]])).score;
		expect(hit('0.15')).toBe(1);
		expect(hit('0.65')).toBe(1);
		expect(hit('0.4')).toBe(0); // entre les deux
		expect(() => parseAdmin('zone', form([...z('0.1'), ['zx', '0.5'], ['zy', ''], ['zw', ''], ['zh', '']]))).toThrow(/rectangle/); // zone incomplète
		expect(() => parseAdmin('zone', form([...Array.from({ length: 7 }, (_, i) => z(String(i * 0.1))).flat()]))).toThrow(/6 zones/);
		// Ancien format (un seul rectangle {x,y,w,h}) : toujours noté.
		expect(scoreAnswer('zone', {}, { x: 0.2, y: 0.3, w: 0.1, h: 0.2 }, form([['x', '0.25'], ['y', '0.4']])).score).toBe(1);
	});
});

describe('Associer', () => {
	const rows: [string, string][] = [['left', 'Julien'], ['right', 'Lyon'], ['left', 'Inès'], ['right', 'Nantes'], ['left', 'Hugo'], ['right', 'Lille'], ['left', ''], ['right', '']];
	it('mélange la colonne de droite et note les paires justes', () => {
		const q = parseAdmin('match', form(rows));
		const c = q.config as MatchConfig;
		const sol = q.solution as MatchSolution;
		expect(c.left).toEqual(['Julien', 'Inès', 'Hugo']);
		expect([...c.right].sort()).toEqual(['Lille', 'Lyon', 'Nantes']); // mélangée (l'ordre d'origine peut sortir, cf. shuffledOrder)
		expect(sol.pairs.map((j, i) => `${c.left[i]}=${c.right[j]}`)).toEqual(['Julien=Lyon', 'Inès=Nantes', 'Hugo=Lille']);
		const perfect = sol.pairs.map(String).map((v) => ['pair', v] as [string, string]);
		expect(scoreAnswer('match', c, sol, form(perfect)).score).toBe(1);
		const swapped = [sol.pairs[1], sol.pairs[0], sol.pairs[2]].map((v) => ['pair', String(v)] as [string, string]);
		expect(scoreAnswer('match', c, sol, form(swapped)).score).toBeCloseTo(1 / 3);
		expect(() => scoreAnswer('match', c, sol, form([['pair', '0'], ['pair', '0'], ['pair', '1']]))).toThrow(/qu’une fois/);
		expect(() => scoreAnswer('match', c, sol, form([['pair', '0'], ['pair', '']]))).toThrow(BadAnswer);
		expect(solutionText('match', c, sol)).toBe('Julien → Lyon · Inès → Nantes · Hugo → Lille');
		expect(answerText('match', c, { pairs: swapped.map(([, v]) => Number(v)) })).toContain('Julien → Nantes');
	});
	it('refuse une ligne à moitié remplie, trop peu de paires ou des doublons', () => {
		expect(() => parseAdmin('match', form([...rows.slice(0, 6), ['left', 'Nina'], ['right', '']]))).toThrow(/deux éléments/);
		expect(() => parseAdmin('match', form(rows.slice(0, 4)))).toThrow(/entre 3 et 5/);
		expect(() => parseAdmin('match', form([...rows.slice(0, 4), ['left', 'Hugo'], ['right', 'lyon']]))).toThrow(/identiques/);
	});
	it('reconnaît une association inchangée malgré un autre mélange', () => {
		expect(sameShuffledQuestion('match', parseAdmin('match', form(rows)), parseAdmin('match', form(rows)))).toBe(true);
	});
});

describe('Viser juste', () => {
	it('donne des points selon la distance, en vraies proportions', () => {
		const q = parseAdmin('pin', form([['px', '0.5'], ['py', '0.5'], ['ratio', '0.5']])); // image 2:1
		const at = (x: string, y: string) => scoreAnswer('pin', q.config, q.solution, form([['x', x], ['y', y]]));
		expect(at('0.5', '0.5')).toMatchObject({ score: 1, correct: true });
		expect(at('0.55', '0.5').score).toBe(0.7); // 5 % de la largeur
		expect(at('0.5', '0.6').score).toBe(0.7); // 10 % de la hauteur = 5 % du grand côté
		expect(at('0.6', '0.5')).toMatchObject({ score: 0.4, correct: false });
		expect(at('0.9', '0.9').score).toBe(0);
		expect(() => at('', '0.5')).toThrow(BadAnswer);
		expect(() => parseAdmin('pin', form([['px', '0.5'], ['py', '0.5']]))).toThrow(/proportions/);
		expect(() => parseAdmin('pin', form([['ratio', '1']]))).toThrow(/placer le point/);
	});
});

describe('Mot mystère', () => {
	const q = parseAdmin('word', form([['word', ' Atlàs ']]));
	const play = (...g: string[]) => scoreAnswer('word', q.config, q.solution, form(g.map((x) => ['guess', x] as [string, string])));
	it('normalise le mot et ne donne que sa longueur au joueur', () => {
		expect(q).toEqual({ config: { length: 5 }, solution: { word: 'ATLAS' } });
		expect(() => parseAdmin('word', form([['word', 'Père Noël']]))).toThrow(/un seul mot/);
		expect(() => parseAdmin('word', form([['word', 'cœur']]))).toThrow(/un seul mot/);
		expect(() => parseAdmin('word', form([['word', 'ab']]))).toThrow(/entre 3 et 12/);
	});
	it('note selon l’essai qui trouve, refuse une partie pas finie', () => {
		expect(play('atlas')).toMatchObject({ score: 1, correct: true });
		expect(play('LASSO', 'ATLAS')).toMatchObject({ score: 0.9, correct: true, value: { guesses: ['LASSO', 'ATLAS'] } });
		expect(() => play('LASSO')).toThrow(/pas encore trouvé/);
		expect(play('AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE', 'FFFFF').score).toBe(0);
		expect(() => play('ATLA')).toThrow(BadAnswer);
		expect(solutionText('word', q.config, q.solution)).toBe('ATLAS');
	});
});

describe('Anagramme', () => {
	const q = parseAdmin('anagram', form([['word', ' Père  Noël ']]));
	const c = q.config as { letters: string; words: number[] };
	const play = (text: string) => scoreAnswer('anagram', q.config, q.solution, form([['text', text]]));
	it('mélange les lettres sans jamais donner la réponse, garde la forme des mots', () => {
		expect(q.solution).toEqual({ word: 'PERENOEL', display: 'Père Noël' });
		expect(c.words).toEqual([4, 4]);
		expect([...c.letters].sort().join('')).toBe([...'PERENOEL'].sort().join(''));
		for (let i = 0; i < 50; i++) expect((parseAdmin('anagram', form([['word', 'aab']])).config as { letters: string }).letters).not.toBe('AAB');
	});
	it('refuse ce que le joueur ne pourrait pas taper', () => {
		expect(() => parseAdmin('anagram', form([['word', 'Noël 2026']]))).toThrow(/A à Z/);
		expect(() => parseAdmin('anagram', form([['word', 'ab']]))).toThrow(/entre 3 et 20/);
		expect(() => parseAdmin('anagram', form([['word', 'aaaa']]))).toThrow(/deux lettres différentes/);
	});
	it('ignore accents, casse, espaces et tirets à la notation', () => {
		expect(play('pere-noel').score).toBe(1);
		expect(play('  PÈRE NOËL ').score).toBe(1);
		expect(play('PERE NOLE').score).toBe(0);
		expect(() => play(' - ')).toThrow(BadAnswer);
		expect(answerText('anagram', q.config, play('pere noel').value)).toBe('pere noel');
		expect(solutionText('anagram', q.config, q.solution)).toBe('Père Noël');
	});
	it('garde le même mélange si la réponse ne change pas', () => {
		expect(sameShuffledQuestion('anagram', q, parseAdmin('anagram', form([['word', 'Père Noël']])))).toBe(true);
		expect(sameShuffledQuestion('anagram', q, parseAdmin('anagram', form([['word', 'Père Fouettard']])))).toBe(false);
	});
});

describe('answerText sans valeur enregistrée', () => {
	it('affiche « ? » au lieu de planter', () => {
		expect(answerText('choice', { options: ['A', 'B'] }, null)).toBe('?');
		expect(answerText('order', { items: ['a'] }, null)).toBe('');
		expect(answerText('number', { unit: 'kg' }, undefined)).toBe('0 kg');
	});
});

describe('parseZoomSteps', () => {
	const form = (vals: string[]) => {
		const fd = new FormData();
		for (const v of vals) fd.append('zoomStep', v);
		return fd;
	};
	it('null si vide ou identique au défaut, sinon les crans en fractions avec l’image entière au bout', () => {
		expect(parseZoomSteps(new FormData())).toBeNull();
		expect(parseZoomSteps(form(['6', '8', '10', '13', '17', '22', '30', '40', '55', '75']))).toBeNull();
		expect(parseZoomSteps(form(['20', '25', '30', '35', '40', '50', '60', '70', '80', '90']))).toEqual([0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
	});
	it('refuse des crans qui ne dézooment pas, ou trop de crans', () => {
		expect(() => parseZoomSteps(form(['20', '15', '30', '35', '40', '50', '60', '70', '80', '90']))).toThrow(BadAnswer);
		expect(() => parseZoomSteps(form(['5', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']))).toThrow(BadAnswer); // 11 crans + l'image entière : trop
	});
});

describe('parseZoomSteps (nombre)', () => {
	it('accepte moins de crans', () => {
		const fd = new FormData();
		for (const v of ['15', '40']) fd.append('zoomStep', v);
		expect(parseZoomSteps(fd)).toEqual([0.15, 0.4, 1]);
	});
});

describe('Placer', () => {
	const zone = (x: number) => [['zx', String(x)], ['zy', '0.1'], ['zw', '0.2'], ['zh', '0.2']] as [string, string][];
	const admin = (extra: [string, string][] = [], texts = ['Café', 'Thé', 'Lait']) =>
		form([...texts.flatMap((t, i) => [...zone(i * 0.3), ['ztext', t] as [string, string]]), ...extra]);
	// Réponse du joueur : par zone, le TEXTE posé (ou null) → indices dans la config mélangée.
	const answerFor = (c: PlaceConfig, byZone: (string | null)[]) => form(byZone.map((t) => ['place', t === null ? '' : String(c.texts.indexOf(t))] as [string, string]));

	it('mélange les textes mais garde le bon texte pour chaque zone', () => {
		const q = parseAdmin('place', admin([['penalty', 'on']]));
		const c = q.config as PlaceConfig;
		const s = q.solution as PlaceSolution;
		expect([...c.texts].sort()).toEqual(['Café', 'Lait', 'Thé']);
		expect(s.answer.map((t) => c.texts[t])).toEqual(['Café', 'Thé', 'Lait']);
		expect(c.penalty).toBe(true);
		expect(c.zones).toHaveLength(3);
		expect(solutionText('place', c, s)).toBe('1 → Café · 2 → Thé · 3 → Lait');
	});
	it('la perte est une option : décochée, une erreur ne coûte rien', () => {
		expect((parseAdmin('place', admin()).config as PlaceConfig).penalty).toBe(false);
	});
	it('refuse une configuration incohérente', () => {
		expect(() => parseAdmin('place', admin([], ['Seul']))).toThrow(/entre 2 et 8/);
		expect(() => parseAdmin('place', admin([], ['A', 'a']))).toThrow(/identiques/);
		expect(() => parseAdmin('place', admin([], ['A', '']))).toThrow(/besoin de son texte/);
		expect(() => parseAdmin('place', admin([], Array.from({ length: 9 }, (_, i) => `T${i}`)))).toThrow(/entre 2 et 8/);
		expect(() => parseAdmin('place', form([...zone(0.9), ['ztext', 'A'], ...zone(0.1), ['ztext', 'B']]))).toThrow(/mal dessinée/); // 0,9 + 0,2 > 1
		expect(() => parseAdmin('place', form([['zx', '0.1'], ['ztext', 'A'], ['ztext', 'B']]))).toThrow(/incomplètes/);
	});
	it('+1 par zone juste, −1 par zone fausse si la perte est active, 0 pour une zone vide', () => {
		expect(placeScore(['a', 'b', 'c'].map((_, i) => i), [0, 1, 2], true).score).toBe(1);
		expect(placeScore([0, 2, null], [0, 1, 2], true)).toEqual({ good: 1, bad: 1, score: 0 });
		expect(placeScore([2, 1, 0, null], [0, 1, 2, 3], true).score).toBe(-0.25); // 1 juste, 2 fausses, 1 vide
		expect(placeScore([2, 1, 0, null], [0, 1, 2, 3], false).score).toBe(0.25); // sans perte
		expect(placeScore([null, null, null], [0, 1, 2], true).score).toBe(0); // rien posé : ni gain ni perte
	});
	it('note la réponse du joueur, avec une perte seulement si l’admin l’a voulue', () => {
		for (const penalty of [true, false]) {
			const q = parseAdmin('place', admin(penalty ? [['penalty', 'on']] : []));
			const c = q.config as PlaceConfig;
			const right = scoreAnswer('place', c, q.solution, answerFor(c, ['Café', 'Thé', 'Lait']));
			expect(right.score).toBe(1); // parfait : play.ts le compte comme « juste » (score >= 1)
			const mixed = scoreAnswer('place', c, q.solution, answerFor(c, ['Thé', 'Café', null])); // 2 fausses, 1 vide
			expect(mixed.score).toBeCloseTo(penalty ? -2 / 3 : 0);
			expect(scoreAnswer('place', c, q.solution, answerFor(c, ['Café', null, null])).score).toBeCloseTo(1 / 3);
		}
	});
	it('refuse une réponse mal formée ou vide', () => {
		const q = parseAdmin('place', admin());
		const c = q.config as PlaceConfig;
		const bad = (entries: string[]) => () => scoreAnswer('place', c, q.solution, form(entries.map((v) => ['place', v] as [string, string])));
		expect(bad(['', '', ''])).toThrow(/au moins un texte/);
		expect(bad(['0', '0', ''])).toThrow(/qu’une fois/);
		expect(bad(['0', '1'])).toThrow(BadAnswer); // il manque une zone
		expect(bad(['0', '1', '5'])).toThrow(BadAnswer);
		expect(bad(['0', '1', 'x'])).toThrow(BadAnswer);
	});
	it('affiche la réponse zone par zone, « — » pour une zone vide', () => {
		const q = parseAdmin('place', admin());
		const c = q.config as PlaceConfig;
		const r = scoreAnswer('place', c, q.solution, answerFor(c, ['Café', null, 'Thé']));
		expect(answerText('place', c, r.value)).toBe('1 → Café · 2 → — · 3 → Thé');
		expect(answerText('place', c, null)).toBe('?');
	});
	it('reconnaît une question inchangée malgré un autre mélange, pas un changement de texte ou de pénalité', () => {
		const a = parseAdmin('place', admin([['penalty', 'on']]));
		expect(sameShuffledQuestion('place', a, parseAdmin('place', admin([['penalty', 'on']])))).toBe(true);
		expect(sameShuffledQuestion('place', a, parseAdmin('place', admin()))).toBe(false);
		expect(sameShuffledQuestion('place', a, parseAdmin('place', admin([['penalty', 'on']], ['Café', 'Thé', 'Lait chaud'])))).toBe(false);
	});
});

describe('Frise chronologique', () => {
	const rows = (r: [string, string][]) => form(r.flatMap(([i, y]) => [['item', i], ['year', y]] as [string, string][]));
	const sample = () => rows([['Mur de Berlin', '1989'], ['Alunissage', '1969'], ['Fin de la guerre', '1945'], ['Internet public', '1991']]);
	it('trie les événements saisis en vrac et mélange l’affichage', () => {
		const q = parseAdmin('timeline', sample());
		const c = q.config as OrderConfig;
		const s = q.solution as OrderSolution & { years: number[] };
		expect(s.order.map((i) => c.items[i])).toEqual(['Fin de la guerre', 'Alunissage', 'Mur de Berlin', 'Internet public']);
		expect(s.years).toEqual([1945, 1969, 1989, 1991]);
		expect([...c.items].sort()).toEqual(['Alunissage', 'Fin de la guerre', 'Internet public', 'Mur de Berlin']);
		expect(solutionText('timeline', c, s)).toBe('1945 · Fin de la guerre → 1969 · Alunissage → 1989 · Mur de Berlin → 1991 · Internet public');
	});
	it('note comme « ordre » : une part par événement à la bonne place', () => {
		const q = parseAdmin('timeline', sample());
		const c = q.config as OrderConfig;
		const s = q.solution as OrderSolution;
		const perfect = form([['order', s.order.join(',')]]);
		expect(scoreAnswer('timeline', c, q.solution, perfect).score).toBe(1);
		const swapped = [...s.order];
		[swapped[0], swapped[1]] = [swapped[1], swapped[0]];
		expect(scoreAnswer('timeline', c, q.solution, form([['order', swapped.join(',')]])).score).toBe(0.5);
		expect(() => scoreAnswer('timeline', c, q.solution, form([['order', '0,0,1,2']]))).toThrow(BadAnswer);
	});
	it('accepte les années avant J.-C. et les affiche', () => {
		const q = parseAdmin('timeline', rows([['Mort de César', '-44'], ['Naissance de Jésus', '0'], ['Chute de Rome', '476']]));
		expect((q.solution as { years: number[] }).years).toEqual([-44, 0, 476]);
		expect(fmtYear(-44)).toBe('44 av. J.-C.');
		expect(fmtYear(1969)).toBe('1969');
	});
	it('refuse une frise ambiguë ou incomplète', () => {
		expect(() => parseAdmin('timeline', rows([['A', '1990'], ['B', '2000']]))).toThrow(/entre 3 et 6/);
		expect(() => parseAdmin('timeline', rows([['A', '1990'], ['B', '1990'], ['C', '2000']]))).toThrow(/même année/);
		expect(() => parseAdmin('timeline', rows([['A', '1990'], ['B', 'vers 1995'], ['C', '2000']]))).toThrow(/entier/);
		expect(() => parseAdmin('timeline', rows([['A', '1990'], ['B', ''], ['C', '2000'], ['D', '2001']]))).toThrow(/événement et de son année/);
		expect(() => parseAdmin('timeline', rows([['A', '1990'], ['a', '1991'], ['C', '2000']]))).toThrow(/identiques/);
	});
	it('garde le mélange enregistré si rien ne change, mais pas si une année change', () => {
		const a = parseAdmin('timeline', sample());
		expect(sameShuffledQuestion('timeline', a, parseAdmin('timeline', sample()))).toBe(true);
		expect(sameShuffledQuestion('timeline', a, parseAdmin('timeline', rows([['Mur de Berlin', '1989'], ['Alunissage', '1970'], ['Fin de la guerre', '1945'], ['Internet public', '1991']])))).toBe(false);
	});
});

describe('Six Seven', () => {
	it('10 s et 67 alternances par défaut, réglables', () => {
		expect(parseAdmin('sixseven', form([])).config).toEqual({ seconds: 10, goal: 67 });
		expect(parseAdmin('sixseven', form([['seconds', '20'], ['goal', '120']])).config).toEqual({ seconds: 20, goal: 120 });
		expect(() => parseAdmin('sixseven', form([['seconds', '1']]))).toThrow(/durée/);
		expect(() => parseAdmin('sixseven', form([['goal', '4']]))).toThrow(/objectif/);
		expect(() => parseAdmin('sixseven', form([['goal', '67.5']]))).toThrow(BadAnswer);
	});
	it('points proportionnels aux alternances, plafonnés à l’objectif', () => {
		expect(sixSevenScore(0, 67)).toBe(0);
		expect(sixSevenScore(33.5, 67)).toBeCloseTo(0.5);
		expect(sixSevenScore(67, 67)).toBe(1);
		expect(sixSevenScore(120, 67)).toBe(1); // au-delà de l'objectif : toujours le maximum, pas plus
	});
	it('lit le résultat du joueur, refuse ce qu’une main ne peut pas faire', () => {
		const q = parseAdmin('sixseven', form([])); // 10 s : 200 alternances maximum tolérées
		const play = (v: string) => scoreAnswer('sixseven', q.config, q.solution, form([['count', v]]));
		expect(play('67')).toMatchObject({ score: 1, correct: true, value: { count: 67 } });
		expect(play('34')).toMatchObject({ correct: false });
		expect(play('0').score).toBe(0);
		expect(play('200').score).toBe(1);
		expect(() => play('201')).toThrow(/invalide/);
		expect(() => play('')).toThrow(BadAnswer);
		expect(() => play('-3')).toThrow(BadAnswer);
		expect(() => play('6.7')).toThrow(BadAnswer);
		expect(answerText('sixseven', q.config, { count: 65 })).toBe('65 alternances');
		expect(answerText('sixseven', q.config, { count: 1 })).toBe('1 alternance');
		expect(solutionText('sixseven', q.config, q.solution)).toBe('67 alternances en 10 s pour le maximum de points');
	});
});

describe('Tape-taupe, Simon, Pile à l’heure', () => {
	it('valeurs par défaut et bornes', () => {
		expect(parseAdmin('whack', form([])).config).toEqual({ seconds: 15, goal: 15 });
		expect(parseAdmin('simon', form([])).config).toEqual({ goal: 8 });
		expect(parseAdmin('timing', form([])).config).toEqual({ target: 7 });
		expect(() => parseAdmin('whack', form([['seconds', '2']]))).toThrow(/entre 5 et 60/);
		expect(() => parseAdmin('simon', form([['goal', '21']]))).toThrow(/entre 3 et 20/);
		expect(() => parseAdmin('timing', form([['target', '0']]))).toThrow(/entre 1 et 60/);
	});
	it('taupes et manches : proportionnel, plafonné, refus des scores impossibles', () => {
		const w = parseAdmin('whack', form([])); // 15 s : 90 taupes max tolérées
		const wp = (v: string) => scoreAnswer('whack', w.config, w.solution, form([['count', v]]));
		expect(wp('15')).toMatchObject({ score: 1, correct: true });
		expect(wp('30').score).toBe(1);
		expect(wp('0').score).toBe(0);
		expect(() => wp('91')).toThrow(/invalide/);
		expect(() => wp('')).toThrow(BadAnswer);
		const s = parseAdmin('simon', form([])); // 8 manches
		const sp = (v: string) => scoreAnswer('simon', s.config, s.solution, form([['count', v]]));
		expect(sp('4').score).toBeCloseTo(0.5);
		expect(sp('8')).toMatchObject({ score: 1, correct: true });
		expect(() => sp('9')).toThrow(BadAnswer); // plus de manches que l'objectif : impossible
		expect(answerText('whack', w.config, { count: 12 })).toBe('12 taupes');
		expect(answerText('simon', s.config, { count: 1 })).toBe('1 manche');
		expect(solutionText('whack', w.config, w.solution)).toBe('15 taupes en 15 s pour le maximum de points');
		expect(solutionText('simon', s.config, s.solution)).toBe('8 manches pour le maximum de points');
	});
	it('chrono : maximum à 50 ms près, zéro à 1 s', () => {
		expect(timingScore(7000, 7)).toBe(1);
		expect(timingScore(7050, 7)).toBe(1);
		expect(timingScore(6525, 7)).toBeCloseTo(0.55, 1); // 475 ms de trop après la tolérance de 50
		expect(timingScore(8000, 7)).toBe(0);
		expect(timingScore(1000, 7)).toBe(0);
		const t = parseAdmin('timing', form([]));
		const tp = (v: string) => scoreAnswer('timing', t.config, t.solution, form([['ms', v]]));
		expect(tp('7030')).toMatchObject({ score: 1, correct: true, value: { ms: 7030 } });
		expect(tp('7500').correct).toBe(false);
		expect(() => tp('-5')).toThrow(BadAnswer);
		expect(() => tp('7.5')).toThrow(BadAnswer);
		expect(() => tp('')).toThrow(BadAnswer);
		expect(answerText('timing', t.config, { ms: 7123 })).toBe('7,12 s');
		expect(solutionText('timing', t.config, t.solution)).toBe('7 s pile');
	});
});

describe('Puzzle', () => {
	const make = (cols: string, rows: string, extra: [string, string][] = []) => parseAdmin('puzzle', form([['cols', cols], ['rows', rows], ...extra]));
	const cfgOf = (q: { config: object }) => q.config as PuzzleConfig;
	const answer = (q: { config: object; solution: object }, grid: number[]) => scoreAnswer('puzzle', q.config, q.solution, form([['grid', grid.join(',')]]));

	it('découpe selon la taille choisie, jusqu’à 12 × 11, et lit les options', () => {
		const q = make('12', '11', [['preview', 'on']]);
		expect(cfgOf(q)).toMatchObject({ cols: 12, rows: 11, preview: true, hint: false });
		expect(cfgOf(q).start).toHaveLength(132);
		expect(make('', '').config).toMatchObject({ cols: 3, rows: 3 }); // vide = défaut
		expect(make('2', '2').config).toMatchObject({ cols: 2, rows: 2 });
	});
	it('refuse une taille hors limites ou illisible', () => {
		for (const [c, r] of [['1', '3'], ['13', '3'], ['3', '12'], ['3', '1'], ['2.5', '3'], ['abc', '3'], ['3', '-4']]) expect(() => make(c, r)).toThrow(BadAnswer);
	});
	it('mélange en permutation complète, sans aucune pièce bien placée au départ', () => {
		for (let i = 0; i < 200; i++) {
			const { start } = cfgOf(make('3', '2'));
			expect([...start].sort()).toEqual([0, 1, 2, 3, 4, 5]);
			expect(start.some((p, place) => p === place)).toBe(false);
		}
		const d = shuffledNoFixedPoint(2); // le seul mélange possible de 2 pièces
		expect(d).toEqual([1, 0]);
	});
	it('note la part de pièces bien placées, 100 % quand tout est en place', () => {
		const q = make('3', '2');
		const n = 6;
		const solved = [...Array(n).keys()];
		expect(answer(q, solved)).toMatchObject({ score: 1, correct: true });
		// 2 pièces échangées : 4 sur 6 bien placées
		expect(answer(q, [1, 0, 2, 3, 4, 5]).score).toBeCloseTo(4 / 6);
		expect(answer(q, [1, 0, 2, 3, 4, 5]).correct).toBe(false);
		// tout décalé : aucune bien placée
		expect(answer(q, [1, 2, 3, 4, 5, 0]).score).toBe(0);
		// une grille déjà au départ vaut 0 (aucune pièce bien placée par construction)
		expect(answer(q, cfgOf(q).start).score).toBe(0);
	});
	it('refuse une réponse mal formée (jamais comptée comme fausse)', () => {
		const q = make('3', '2');
		for (const g of ['', '0,1,2,3,4', '0,1,2,3,4,5,6', '0,0,1,2,3,4', '0,1,2,3,4,6', '0,1,2,3,4,-1', '0,1,2,3,4,x', '0,1,2,3,4,1.5', '0,1,2,3,4,'])
			expect(() => scoreAnswer('puzzle', q.config, q.solution, form([['grid', g]])), g).toThrow(BadAnswer);
		expect(() => scoreAnswer('puzzle', q.config, q.solution, form([]))).toThrow(BadAnswer);
	});
	it('garde le même mélange si rien ne change, en tire un autre si la taille ou les options changent', () => {
		const a = make('4', '3', [['hint', 'on']]);
		expect(sameShuffledQuestion('puzzle', a, make('4', '3', [['hint', 'on']]))).toBe(true);
		expect(sameShuffledQuestion('puzzle', a, make('4', '4', [['hint', 'on']]))).toBe(false);
		expect(sameShuffledQuestion('puzzle', a, make('4', '3'))).toBe(false); // l'aide change
		expect(sameShuffledQuestion('puzzle', a, make('4', '3', [['hint', 'on'], ['preview', 'on']]))).toBe(false);
		expect(sameShuffledQuestion('puzzle', { config: {}, solution: {} }, a)).toBe(false); // ancienne question sans mélange
	});
	it('affiche la réponse en texte', () => {
		const q = make('3', '2');
		expect(answerText('puzzle', q.config, { grid: [0, 1, 2, 3, 5, 4] })).toBe('4 pièce(s) sur 6 bien placée(s)');
		expect(answerText('puzzle', q.config, null)).toBe('?');
		expect(solutionText('puzzle', q.config, q.solution)).toBeNull(); // la révélation, c'est l'image entière
	});
});
