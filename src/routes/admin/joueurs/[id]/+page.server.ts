import { eq } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db, users } from '$lib/server/db';
import { history } from '$lib/server/play';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.isAdmin) error(403, 'Réservé aux admins');
	if (!UUID.test(params.id)) error(404, 'Joueur introuvable');
	const [player] = await db
		.select({ id: users.id, name: users.displayName, email: users.email, lastLoginAt: users.lastLoginAt })
		.from(users)
		.where(eq(users.id, params.id));
	if (!player) error(404, 'Joueur introuvable');
	const h = await history(player.id, { withSolutions: true });
	return { player, rows: [...h.rows].reverse(), recap: h.recap }; // la plus récente en haut
};
