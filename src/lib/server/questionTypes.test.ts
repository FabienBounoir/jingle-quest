import { describe, expect, it } from 'vitest';
import { BadAnswer, answerText, numberScore, parseAdmin, parseZoomSteps, sameShuffledQuestion, scoreAnswer, shuffledOrder, solutionText, type MatchConfig, type MatchSolution, type OrderConfig, type OrderSolution } from './questionTypes';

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
		expect(() => parseAdmin('word', form([['word', 'Sopra Steria']]))).toThrow(/un seul mot/);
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
