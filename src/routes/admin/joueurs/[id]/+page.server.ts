import { eq } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { db, users } from '$lib/server/db';
import { getDays, history } from '$lib/server/play';
import { BadInput, guard, int } from '$lib/server/form';
import { dropUser, reloadLive } from '$lib/server/live';
import { banUser, unbanUser } from '$lib/server/ban';
import { resetPlayerAnswer } from '$lib/server/resetQuestion';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.isAdmin) error(403, 'Réservé aux admins');
	if (!UUID.test(params.id)) error(404, 'Joueur introuvable');
	const [player] = await db
		.select({ id: users.id, name: users.displayName, email: users.email, lastLoginAt: users.lastLoginAt, bannedAt: users.bannedAt })
		.from(users)
		.where(eq(users.id, params.id));
	if (!player) error(404, 'Joueur introuvable');
	const h = await history(player.id, { withSolutions: true });
	const qOfDay = new Map((await getDays()).map((d) => [d.date, d.questionId]));
	const rows = h.rows.map((r) => ({ ...r, questionId: qOfDay.get(r.date) ?? null })); // l'id reste côté admin (pas dans HistoryRow, vu aussi des joueurs)
	return { player, rows: rows.reverse(), recap: h.recap }; // la plus récente en haut
};

export const actions: Actions = {
	/** Bannit / débannit ce joueur (cf. ban.ts). Accès admin vérifié dans hooks.server.ts. */
	ban: async ({ request, params, locals }) => {
		if (!UUID.test(params.id)) error(404, 'Joueur introuvable');
		const res = await guard(async () => {
			if ((await request.formData()).get('confirm') !== 'on') throw new BadInput('Coche la case pour confirmer.');
			await db.transaction((tx) => banUser(tx, params.id, locals.user!.id));
			dropUser(params.id);
			console.info(JSON.stringify({ evt: 'player_banned', userId: params.id, by: locals.user!.id }));
			await reloadLive();
			return null;
		});
		return res ?? { ok: 'Joueur banni : déconnecté, absent des classements.' };
	},
	unban: async ({ params }) => {
		if (!UUID.test(params.id)) error(404, 'Joueur introuvable');
		const res = await guard(async () => {
			await db.transaction((tx) => unbanUser(tx, params.id));
			console.info(JSON.stringify({ evt: 'player_unbanned', userId: params.id }));
			await reloadLive();
			return null;
		});
		return res ?? { ok: 'Joueur débanni : il peut se reconnecter et revient au classement.' };
	},

	/** Annule la réponse de CE joueur à UNE question (cf. resetPlayerAnswer). Accès admin vérifié dans hooks.server.ts. */
	resetAnswer: async ({ request, params }) => {
		if (!UUID.test(params.id)) error(404, 'Joueur introuvable');
		const res = await guard(async () => {
			const fd = await request.formData();
			if (fd.get('confirm') !== 'on') throw new BadInput('Coche la case pour confirmer.');
			const questionId = int(fd, 'questionId', { min: 1, max: 2 ** 31 - 1, label: 'Question' });
			const points = int(fd, 'points', { min: -1_000_000, max: 1_000_000, label: 'Points' });
			const r = await db.transaction((tx) => resetPlayerAnswer(tx, params.id, questionId, points));
			console.info(JSON.stringify({ evt: 'player_answer_reset', userId: params.id, questionId, points: r.points }));
			await reloadLive();
			return r;
		});
		if ('points' in res) return { ok: `Réponse annulée (${res.points} points retirés). Le joueur peut rejouer cette question.` };
		return res;
	}
};
