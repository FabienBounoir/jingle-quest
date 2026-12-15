import { beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';

// Tests avec une vraie base, chacun dans une transaction annulée (cf. resetQuestion.test.ts). Ignorés sans base.
type Mod = typeof import('$lib/server/db');
type Tx = Parameters<Parameters<Mod['db']['transaction']>[0]>[0];
let m: Mod | null = null;
let ban: typeof import('./ban');
let adminEmail = '';

beforeAll(async () => {
	try {
		const mod = await import('$lib/server/db');
		await mod.db.execute(sql`select 1`);
		m = mod;
		ban = await import('./ban');
		adminEmail = [...(await import('./config')).config.adminEmails][0] ?? '';
	} catch {
		m = null;
	}
});

class Rollback extends Error {}
async function sandbox(fn: (tx: Tx, m: Mod) => Promise<void>) {
	if (!m) return;
	await m.db.transaction(async (tx) => {
		await fn(tx, m!);
		throw new Rollback();
	}).catch((e) => {
		if (!(e instanceof Rollback)) throw e;
	});
}

/** 2 joueurs avec chacun une session, un abonnement push et une réponse ; + un admin si ADMIN_EMAILS est réglé. */
async function seed(tx: Tx, { users, sessions, pushSubscriptions, questions, answers }: Mod) {
	const u = await tx.insert(users).values([1, 2].map((i) => ({ email: `ban-test-${i}@x.test`, displayName: `Joueur ${i}` }))).returning({ id: users.id });
	const [q] = await tx.insert(questions).values({ type: 'number' as const, text: 'Q' }).returning({ id: questions.id });
	for (const [i, x] of u.entries()) {
		await tx.insert(sessions).values({ id: `ban-test-s${i}-${x.id}`, userId: x.id, expiresAt: new Date(Date.now() + 1e6) });
		await tx.insert(pushSubscriptions).values({ userId: x.id, endpoint: `https://fcm.googleapis.com/ban-test-${x.id}`, p256dh: 'p', auth: 'a' });
		await tx.insert(answers).values({ userId: x.id, questionId: q.id, isCorrect: true, points: 100, elapsedMs: 1 });
	}
	return { a: u[0].id, b: u[1].id, q: q.id, admin: u[1].id /* acteur fictif */ };
}
const count = async (tx: Tx, table: any, col: any, ids: string[]) => (await tx.select().from(table).where(inArray(col, ids))).length;

describe('banUser / unbanUser (base de données)', () => {
	it('bannit : session et push supprimés, réponses conservées, l’autre joueur intact', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await ban.banUser(tx, s.a, s.admin);
			const [a] = await tx.select({ bannedAt: mod.users.bannedAt }).from(mod.users).where(eq(mod.users.id, s.a));
			const [b] = await tx.select({ bannedAt: mod.users.bannedAt }).from(mod.users).where(eq(mod.users.id, s.b));
			expect(a.bannedAt).toBeInstanceOf(Date);
			expect(b.bannedAt).toBeNull();
			expect(await count(tx, mod.sessions, mod.sessions.userId, [s.a])).toBe(0);
			expect(await count(tx, mod.sessions, mod.sessions.userId, [s.b])).toBe(1);
			expect(await count(tx, mod.pushSubscriptions, mod.pushSubscriptions.userId, [s.a])).toBe(0);
			expect(await count(tx, mod.pushSubscriptions, mod.pushSubscriptions.userId, [s.b])).toBe(1);
			expect(await count(tx, mod.answers, mod.answers.userId, [s.a, s.b])).toBe(2); // réponses conservées
		});
	});

	it('débannit : le joueur redevient normal et ses réponses sont toujours là', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await ban.banUser(tx, s.a, s.admin);
			await ban.unbanUser(tx, s.a);
			const [a] = await tx.select({ bannedAt: mod.users.bannedAt }).from(mod.users).where(eq(mod.users.id, s.a));
			expect(a.bannedAt).toBeNull();
			expect(await count(tx, mod.answers, mod.answers.userId, [s.a])).toBe(1);
		});
	});

	it('refuse : soi-même, déjà banni, inconnu, identifiant invalide', async () => {
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await expect(ban.banUser(tx, s.a, s.a)).rejects.toThrow(/toi-même/);
			await ban.banUser(tx, s.a, s.admin);
			await expect(tx.transaction((t) => ban.banUser(t, s.a, s.admin))).rejects.toThrow(/déjà banni/);
			await expect(ban.banUser(tx, '00000000-0000-4000-8000-000000000000', s.admin)).rejects.toThrow(/introuvable/);
			await expect(ban.banUser(tx, 'nope', s.admin)).rejects.toThrow(/invalide/);
			await expect(ban.unbanUser(tx, '00000000-0000-4000-8000-000000000000')).rejects.toThrow(/introuvable/);
			await expect(ban.unbanUser(tx, 'nope')).rejects.toThrow(/invalide/);
		});
	});

	it('refuse de bannir un admin (et ne touche à rien)', async () => {
		if (!adminEmail) return; // ADMIN_EMAILS non réglé : rien à tester
		await sandbox(async (tx, mod) => {
			const s = await seed(tx, mod);
			await tx.update(mod.users).set({ email: sql`'old-' || ${mod.users.email}` }).where(eq(mod.users.email, adminEmail)); // libère l'e-mail si le compte existe déjà (annulé à la fin)
			await tx.update(mod.users).set({ email: adminEmail }).where(eq(mod.users.id, s.a)); // l'e-mail d'un admin, sans doublon : annulé à la fin
			await expect(tx.transaction((t) => ban.banUser(t, s.a, s.b))).rejects.toThrow(/admin/);
			expect(await count(tx, mod.sessions, mod.sessions.userId, [s.a])).toBe(1);
		});
	});
});

describe('validateSession d’un joueur banni', () => {
	it('refuse la session et la supprime (données réelles, nettoyées ensuite)', async () => {
		if (!m) return;
		const { db, users } = m;
		const { createSession, validateSession } = await import('./auth/session');
		const email = `ban-test-session-${Date.now()}@x.test`;
		const [u] = await db.insert(users).values({ email, displayName: 'Test ban' }).returning({ id: users.id });
		try {
			const { token } = await createSession(u.id);
			expect((await validateSession(token))?.user.id).toBe(u.id);
			await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, u.id));
			expect(await validateSession(token)).toBeNull();
			await db.update(users).set({ bannedAt: null }).where(eq(users.id, u.id));
			expect(await validateSession(token)).toBeNull(); // la session a été supprimée au refus : il doit se reconnecter
		} finally {
			await db.delete(users).where(eq(users.id, u.id)); // cascade : sessions
		}
	});
});
