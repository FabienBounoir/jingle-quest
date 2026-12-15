import { beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';

// Tests avec une vraie base (Postgres de `docker compose up -d`). Chaque test tourne dans une transaction
// annulée à la fin : aucune donnée n'est laissée, les vraies données de dev ne sont pas touchées.
// Sans base joignable (CI : tests purs), ils sont ignorés.
type Mod = typeof import('$lib/server/db');
let m: Mod | null = null;
let reset: typeof import('./resetQuestion').resetQuestionAnswers;
let resetOne: typeof import('./resetQuestion').resetPlayerAnswer;

beforeAll(async () => {
	try {
		const mod = await import('$lib/server/db');
		await mod.db.execute(sql`select 1`);
		m = mod;
		const rq = await import('./resetQuestion');
		reset = rq.resetQuestionAnswers;
		resetOne = rq.resetPlayerAnswer;
	} catch {
		m = null;
	}
});

class Rollback extends Error {}

/** Exécute `fn` dans une transaction toujours annulée. */
async function sandbox(fn: (tx: Parameters<Parameters<Mod['db']['transaction']>[0]>[0], m: Mod) => Promise<void>) {
	if (!m) return; // pas de base : ignoré
	await m.db.transaction(async (tx) => {
		await fn(tx, m!);
		throw new Rollback();
	}).catch((e) => {
		if (!(e instanceof Rollback)) throw e;
	});
}

/** 3 joueurs, 3 questions : A (à remettre à zéro), B (jour même), C (répondue en retard). */
async function seed(tx: Parameters<Parameters<Mod['db']['transaction']>[0]>[0], { users, questions, answers, reveals }: Mod) {
	const u = await tx.insert(users).values([1, 2, 3].map((i) => ({ email: `reset-test-${i}@x.test`, displayName: `Joueur ${i}` }))).returning({ id: users.id });
	const q = await tx.insert(questions).values(['A', 'B', 'C'].map((t) => ({ type: 'number' as const, text: `Q ${t}` }))).returning({ id: questions.id });
	const [A, B, C] = q.map((x) => x.id);
	const row = (user: number, question: number, points: number) => ({ userId: u[user].id, questionId: question, isCorrect: points > 0, points, elapsedMs: 1000 });
	await tx.insert(answers).values([
		row(0, A, 100), row(1, A, 60), row(2, A, 0), // A : 3 réponses
		row(0, B, 150), row(1, B, 100), // B : 2 réponses, autre question
		row(0, C, 50) // C : réponse en retard (rattrapage), autre question
	]);
	await tx.insert(reveals).values([
		{ userId: u[0].id, questionId: A, stage: 2 },
		{ userId: u[0].id, questionId: B, stage: 1 }
	]);
	return { u: u.map((x) => x.id), A, B, C };
}

const total = async (tx: Parameters<Parameters<Mod['db']['transaction']>[0]>[0], { answers }: Mod, userId: string) =>
	(await tx.select({ p: sql<number>`coalesce(sum(${answers.points}), 0)::int` }).from(answers).where(eq(answers.userId, userId)))[0].p;

describe('resetQuestionAnswers (base de données)', () => {
	it('efface les réponses de la question visée et rend les points', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			const r = await reset(tx, s.A, 3);
			expect(r).toEqual({ removed: 3, points: 160 });
			const left = await tx.select({ q: mod.answers.questionId }).from(mod.answers).where(eq(mod.answers.questionId, s.A));
			expect(left).toHaveLength(0);
		});
	});

	it('ne touche JAMAIS aux autres questions (jour même ou rattrapage en retard)', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await reset(tx, s.A, 3);
			const rest = await tx.select({ q: mod.answers.questionId, p: mod.answers.points }).from(mod.answers).where(sql`${mod.answers.questionId} in (${s.B}, ${s.C})`);
			expect(rest).toHaveLength(3);
			expect(rest.filter((x) => x.q === s.B).map((x) => x.p).sort()).toEqual([100, 150]);
			expect(rest.find((x) => x.q === s.C)?.p).toBe(50);
		});
	});

	it('le total de chaque joueur ne perd que les points de la question', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			expect([await total(tx, mod, s.u[0]), await total(tx, mod, s.u[1]), await total(tx, mod, s.u[2])]).toEqual([300, 160, 0]);
			await reset(tx, s.A, 3);
			expect([await total(tx, mod, s.u[0]), await total(tx, mod, s.u[1]), await total(tx, mod, s.u[2])]).toEqual([200, 100, 0]);
		});
	});

	it('efface la progression (niveaux, essais) de cette question seulement', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await reset(tx, s.A, 3);
			const r = await tx.select({ q: mod.reveals.questionId }).from(mod.reveals).where(inArray(mod.reveals.userId, s.u));
			expect(r.map((x) => x.q)).toEqual([s.B]);
		});
	});

	it('ne supprime ni la question ni les joueurs', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await reset(tx, s.A, 3);
			expect(await tx.select().from(mod.questions).where(eq(mod.questions.id, s.A))).toHaveLength(1);
			expect(await tx.select().from(mod.users).where(sql`${mod.users.id} in ${s.u}`)).toHaveLength(3);
		});
	});

	it('refuse si le nombre de réponses a changé depuis la page (et ne supprime rien)', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			// Le SAVEPOINT imite la transaction réelle qui s'annule : la suppression ne doit pas survivre au refus.
			await expect(tx.transaction((t) => reset(t, s.A, 2))).rejects.toThrow(/3 réponse\(s\) en base au lieu de 2/);
			expect(await tx.select().from(mod.answers).where(eq(mod.answers.questionId, s.A))).toHaveLength(3);
			expect(await tx.select().from(mod.reveals).where(eq(mod.reveals.questionId, s.A))).toHaveLength(1);
		});
	});

	it('refuse une question sans réponse, inconnue ou un id invalide', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			const [empty] = await tx.insert(mod.questions).values({ type: 'number' as const, text: 'vide' }).returning({ id: mod.questions.id });
			await expect(reset(tx, empty.id, 0)).rejects.toThrow(/Aucune réponse/);
			await expect(reset(tx, 2_000_000_000, 1)).rejects.toThrow(/introuvable/);
			await expect(reset(tx, 0, 1)).rejects.toThrow(/invalide/);
			await expect(reset(tx, s.A, -1)).rejects.toThrow(/invalide/);
			await expect(reset(tx, s.A, 1.5)).rejects.toThrow(/invalide/);
			expect(await tx.select().from(mod.answers).where(eq(mod.answers.questionId, s.A))).toHaveLength(3);
		});
	});

	it('une deuxième remise à zéro est refusée (rien à effacer)', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await reset(tx, s.A, 3);
			await expect(reset(tx, s.A, 3)).rejects.toThrow(/Aucune réponse/);
		});
	});

	it('la question remise à zéro peut être rejouée (la clé primaire est libérée)', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await reset(tx, s.A, 3);
			await tx.insert(mod.answers).values({ userId: s.u[0], questionId: s.A, isCorrect: true, points: 80, elapsedMs: 500 });
			expect(await total(tx, mod, s.u[0])).toBe(150 + 50 + 80);
		});
	});
});

describe('resetPlayerAnswer (base de données)', () => {
	it('annule uniquement la réponse de ce joueur à cette question', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			expect(await resetOne(tx, s.u[0], s.A, 100)).toEqual({ points: 100 });
			const all = await tx.select({ u: mod.answers.userId, q: mod.answers.questionId }).from(mod.answers).where(inArray(mod.answers.userId, s.u));
			expect(all).toHaveLength(5); // 6 - 1
			expect(all.some((r) => r.u === s.u[0] && r.q === s.A)).toBe(false);
			// ses autres questions (jour même B, rattrapage C) et les autres joueurs sur A sont intacts
			expect(all.some((r) => r.u === s.u[0] && r.q === s.B)).toBe(true);
			expect(all.some((r) => r.u === s.u[0] && r.q === s.C)).toBe(true);
			expect(all.filter((r) => r.q === s.A).map((r) => r.u).sort()).toEqual([s.u[1], s.u[2]].sort());
			expect([await total(tx, mod, s.u[0]), await total(tx, mod, s.u[1])]).toEqual([200, 160]);
		});
	});

	it('ne touche pas un autre joueur qui a exactement les mêmes points sur la même question', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await tx.update(mod.answers).set({ points: 100 }).where(sql`${mod.answers.userId} = ${s.u[1]} and ${mod.answers.questionId} = ${s.A}`); // u1 = u0 = 100 sur A
			await resetOne(tx, s.u[0], s.A, 100);
			const left = await tx.select({ u: mod.answers.userId }).from(mod.answers).where(eq(mod.answers.questionId, s.A));
			expect(left.map((r) => r.u).sort()).toEqual([s.u[1], s.u[2]].sort());
		});
	});

	it('efface sa progression sur cette question seulement', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await resetOne(tx, s.u[0], s.A, 100);
			expect((await tx.select({ q: mod.reveals.questionId }).from(mod.reveals).where(inArray(mod.reveals.userId, s.u))).map((x) => x.q)).toEqual([s.B]);
		});
	});

	it('refuse si les points ont changé, si le joueur n’a pas répondu, ou des identifiants invalides', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await expect(tx.transaction((t) => resetOne(t, s.u[0], s.A, 99))).rejects.toThrow(/périmée/);
			await expect(tx.transaction((t) => resetOne(t, s.u[2], s.B, 0))).rejects.toThrow(/périmée/); // joueur 3 n'a pas répondu à B
			await expect(resetOne(tx, 'pas-un-uuid', s.A, 100)).rejects.toThrow(/Joueur invalide/);
			await expect(resetOne(tx, s.u[0], 0, 100)).rejects.toThrow(/Question invalide/);
			await expect(resetOne(tx, s.u[0], s.A, 1.5)).rejects.toThrow(/invalides/);
			expect(await tx.select().from(mod.answers).where(inArray(mod.answers.userId, s.u))).toHaveLength(6); // rien n'a bougé
		});
	});

	it('accepte une réponse à 0 point (ratée) et permet de rejouer', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await resetOne(tx, s.u[2], s.A, 0);
			await tx.insert(mod.answers).values({ userId: s.u[2], questionId: s.A, isCorrect: true, points: 90, elapsedMs: 700 });
			expect(await total(tx, mod, s.u[2])).toBe(90);
		});
	});
});
