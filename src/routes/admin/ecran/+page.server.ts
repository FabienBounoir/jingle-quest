import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { STAGED_TYPES } from "$lib/server/db";
import { endOf } from "$lib/server/game";
import {
	answeredCount,
	getDays,
	getQuestion,
	getStandings,
	playerCount,
} from "$lib/server/play";
import { getSettings } from "$lib/server/settings";
import { localParts } from "$lib/server/tz";
import { config } from "$lib/server/config";
import QRCode from "qrcode";

// QR code vers le site (se connecter, puis jouer) : même adresse pour tout le monde, calculé une fois.
const qr = QRCode.toString(`${config.publicBaseUrl}/`, {
	type: "svg",
	margin: 0,
	errorCorrectionLevel: "M",
	color: { dark: "#2a1a1fff", light: "#ffffffff" },
});

// Écran géant (télé de la salle de pause). Page hors du layout admin (+page@), donc le garde-fou de
// admin/+layout.server.ts ne s'applique pas : on revérifie ici. locals.screen : ouverte par le lien télé.
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.isAdmin && !locals.screen) error(403, "Réservé aux admins");
	const s = await getSettings();
	const now = new Date();
	const all = await getDays();
	const opened = all.filter((d) => d.questionId && d.opensAt <= now);
	const last = opened.at(-1);
	const next = all
		.filter((d) => d.opensAt > now)
		.sort((a, b) => a.opensAt.getTime() - b.opensAt.getTime())[0];
	const q = last ? await getQuestion(last.questionId!) : null;
	const [top, players, answered] = await Promise.all([
		getStandings(),
		playerCount(),
		last ? answeredCount(last.questionId!) : 0,
	]);
	return {
		eventName: s.eventName,
		hasLogo: s.logo !== null,
		ended: now >= endOf(s),
		today: q
			? {
					questionId: q.id,
					date: last!.date,
					number: all.findIndex((d) => d.date === last!.date) + 1,
					text: q.text,
					// Photo floue, zoom : l'original en grand sur la télé donnerait la réponse.
					image: q.hasImage && !STAGED_TYPES.includes(q.type) ? q.id : null,
					image2: q.hasImage2 ? q.id : null,
					// Anagramme : les lettres mélangées (ce que voient les joueurs).
					letters: q.type === 'anagram' ? (q.config as { letters: string }).letters : null,
					// QCM : les propositions, lisibles de loin (les joueurs les voient déjà).
					options: q.type === 'choice' ? (q.config as { options: string[] }).options : null,
					answered,
				}
			: null,
		next: next
			? {
					date: next.date,
					opensAt: next.opensAt.getTime(),
					time: localParts(next.opensAt, s.timezone).time,
				}
			: null,
		top: top.slice(0, 10).map((r) => ({
			userId: r.userId,
			rank: r.rank,
			name: r.name,
			points: r.points,
			delta: r.delta,
		})),
		players,
		qr: await qr,
		siteUrl: config.publicBaseUrl.replace(/^https?:\/\//, ""),
		serverNow: now.getTime(),
	};
};
