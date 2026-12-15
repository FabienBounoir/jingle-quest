import { eq } from 'drizzle-orm';
import { db, pushSubscriptions, sessions, users } from '$lib/server/db';
import { BadInput } from '$lib/server/form';
import { isAdmin } from '$lib/server/config';

type Executor = Pick<typeof db, 'select' | 'update' | 'delete'>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Bannit un joueur : plus de connexion (sessions supprimées, refus au SSO), plus de push, absent des
 * classements. Ses réponses restent en base : `unbanUser` rend tout. Refuse un admin et soi-même.
 */
export async function banUser(tx: Executor, userId: string, actingUserId: string) {
	if (!UUID.test(userId)) throw new BadInput('Joueur invalide.');
	if (userId === actingUserId) throw new BadInput('Tu ne peux pas te bannir toi-même.');
	const [u] = await tx.select({ email: users.email, bannedAt: users.bannedAt }).from(users).where(eq(users.id, userId));
	if (!u) throw new BadInput('Joueur introuvable.');
	if (isAdmin(u.email)) throw new BadInput('Un admin ne peut pas être banni.');
	if (u.bannedAt) throw new BadInput('Ce joueur est déjà banni.');
	await tx.update(users).set({ bannedAt: new Date() }).where(eq(users.id, userId));
	await tx.delete(sessions).where(eq(sessions.userId, userId));
	await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

export async function unbanUser(tx: Executor, userId: string) {
	if (!UUID.test(userId)) throw new BadInput('Joueur invalide.');
	const done = await tx.update(users).set({ bannedAt: null }).where(eq(users.id, userId)).returning({ id: users.id });
	if (done.length !== 1) throw new BadInput('Joueur introuvable.');
}
