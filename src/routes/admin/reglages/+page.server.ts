import { eq, notInArray, sql } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { eligibleDates } from '$lib/server/calendar';
import { days, db, settings, users } from '$lib/server/db';
import { generateToken } from '$lib/server/auth/tokens';
import { config } from '$lib/server/config';
import { BadInput, file, guard, hhmm, int, isoDate, str } from '$lib/server/form';
import { getSettings, invalidateSettings } from '$lib/server/settings';
import { isValidTimeZone, localParts, zonedTime } from '$lib/server/tz';
import { endOf } from '$lib/server/game';
import { MAX_IMAGE_BYTES } from '$lib/server/upload';
import { sanitizeImage } from '$lib/server/images';

export const load: PageServerLoad = async ({ locals }) => {
	const { logo, ...s } = await getSettings();
	const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(days);
	const end = endOf(s);
	const [me] = await db.select({ t: users.screenToken }).from(users).where(eq(users.id, locals.user!.id));
	return {
		s: { ...s, hasLogo: logo !== null },
		dayCount: n,
		// Fin réglée à la main (champs pré-remplis) et fin effective (affichée en clair).
		endsAt: s.endsAt ? localParts(s.endsAt, s.timezone) : null,
		effectiveEnd: localParts(end, s.timezone),
		hasScreenLink: me?.t != null
	};
};

export const actions: Actions = {
	// Lien télé de l'admin connecté. On ne garde que le hash : l'URL ne s'affiche qu'une fois, en régénérer
	// une invalide l'ancienne.
	screenLink: async ({ locals }) => {
		const { token, hash } = generateToken();
		await db.update(users).set({ screenToken: hash }).where(eq(users.id, locals.user!.id));
		return { ok: 'Lien télé créé. Copie-le maintenant : il ne sera plus affiché.', screenUrl: `${config.publicBaseUrl}/admin/ecran?k=${token}` };
	},
	screenRevoke: async ({ locals }) => {
		await db.update(users).set({ screenToken: null }).where(eq(users.id, locals.user!.id));
		return { ok: 'Lien télé révoqué : les télés qui l\'utilisaient sont déconnectées.' };
	},

	save: async ({ request }) =>
		guard(async () => {
			const fd = await request.formData();
			const bgColor = String(fd.get('bgColor') ?? '');
			if (!/^#[0-9a-f]{6}$/i.test(bgColor)) throw new BadInput('Couleur : format #RRGGBB.');
			const timezone = str(fd, 'timezone', { max: 64, label: 'Fuseau horaire' });
			if (!isValidTimeZone(timezone)) throw new BadInput('Fuseau horaire inconnu (ex. Europe/Paris).');
			const startDate = isoDate(fd, 'startDate', 'Début');
			const endDate = isoDate(fd, 'endDate', 'Fin');
			if (startDate > endDate) throw new BadInput('La fin doit être après le début.');
			if (eligibleDates(startDate, endDate, false).length >= 366) throw new BadInput('Un an maximum.');

			// Fin de l'événement : vide = minuit après la dernière case. Sinon jamais avant la dernière
			// ouverture (cette case serait injouable).
			const endsDate = String(fd.get('endsDate') ?? '').trim();
			const endsTime = String(fd.get('endsTime') ?? '').trim();
			let endsAt: Date | null = null;
			if (endsDate || endsTime) {
				if (!endsDate) throw new BadInput('Fin de l’événement : indique aussi la date.');
				endsAt = zonedTime(isoDate(fd, 'endsDate', 'Fin de l’événement'), endsTime ? hhmm(fd, 'endsTime', 'Heure de fin') : '00:00', timezone);
				const [{ last }] = await db
					.select({ last: sql<Date | null>`max(${days.opensAt})` })
					.from(days)
					.where(sql`${days.excluded} = false and ${days.date} <= ${endDate}`);
				const lastOpen = last ? new Date(last) : zonedTime(endDate, hhmm(fd, 'defaultOpenTime', "Heure d'ouverture"), timezone);
				if (endsAt <= lastOpen) throw new BadInput('La fin de l’événement doit venir après l’ouverture de la dernière case.');
			}

			const patch: Partial<typeof settings.$inferInsert> = {
				eventName: str(fd, 'eventName', { max: 80, label: "Nom de l'événement" }),
				bgColor,
				timezone,
				startDate,
				endDate,
				workdaysOnly: fd.get('workdaysOnly') === 'on',
				defaultOpenTime: hhmm(fd, 'defaultOpenTime', "Heure d'ouverture"),
				pointsCorrect: int(fd, 'pointsCorrect', { min: 0, max: 10_000, label: 'Points bonne réponse' }),
				pointsCatchup: int(fd, 'pointsCatchup', { min: 0, max: 10_000, label: 'Points rattrapage' }),
				bonusMax: int(fd, 'bonusMax', { min: 0, max: 10_000, label: 'Bonus maximum' }),
				bonusMinutes: int(fd, 'bonusMinutes', { min: 1, max: 1440, label: 'Durée du bonus' }),
				endsAt
			};
			const logo = await file(fd, 'logo');
			if (logo) {
				if (logo.length > MAX_IMAGE_BYTES) throw new BadInput('Logo : 2 Mo maximum.');
				const clean = await sanitizeImage(logo);
				if (!clean) throw new BadInput('Logo : JPG, PNG, WebP ou GIF uniquement.');
				Object.assign(patch, { logo: clean.data, logoMime: clean.mime });
			} else if (fd.get('removeLogo') === 'on') {
				Object.assign(patch, { logo: null, logoMime: null });
			}
			await db.update(settings).set(patch).where(eq(settings.id, 1));
			invalidateSettings();
			return { ok: 'Réglages enregistrés. Pense à regénérer le calendrier si tu as changé les dates.' };
		}),

	generate: async ({ request }) =>
		guard(async () => {
			const resetTimes = (await request.formData()).get('resetTimes') === 'on';
			const s = await getSettings();
			const dates = eligibleDates(s.startDate, s.endDate, s.workdaysOnly);
			const time = s.defaultOpenTime.slice(0, 5);
			await db.transaction(async (tx) => {
				// Les jours hors période disparaissent (leur question reste, détachée). Les réponses ne
				// pointent pas sur les jours : rien n'est perdu côté scores.
				await (dates.length ? tx.delete(days).where(notInArray(days.date, dates)) : tx.delete(days));
				if (dates.length === 0) return;
				const rows = dates.map((date) => ({ date, opensAt: zonedTime(date, time, s.timezone) }));
				const insert = tx.insert(days).values(rows);
				// Par défaut on garde les heures déjà personnalisées, la question et l'exclusion de chaque jour.
				await (resetTimes
					? insert.onConflictDoUpdate({
							target: days.date,
							// Même réarmement que l'édition d'une case : une case remise dans le futur repart de zéro.
							set: {
								opensAt: sql`excluded.opens_at`,
								notifiedAt: sql`case when excluded.opens_at > now() then null else ${days.notifiedAt} end`,
								remindedAt: sql`case when excluded.opens_at > now() then null else ${days.remindedAt} end`
							}
						})
					: insert.onConflictDoNothing());
			});
			return { ok: `Calendrier généré : ${dates.length} case${dates.length > 1 ? 's' : ''}.` };
		})
};
