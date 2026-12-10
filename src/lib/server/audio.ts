// Extrait audio d'une question (blind test). MP3 uniquement : on le relit dans les octets (jamais le type
// annoncé par le navigateur) et on retire les étiquettes ID3, qui contiennent souvent le titre et l'artiste,
// c'est-à-dire la réponse.
export const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

/** Le MP3 sans ID3v2 (début) ni ID3v1 (fin), ou null si ce n'est pas un MP3 lisible. */
export function cleanMp3(buf: Buffer): Buffer | null {
	let start = 0;
	let end = buf.length;
	if (end >= 10 && buf.toString('latin1', 0, 3) === 'ID3') {
		const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
		start = 10 + size + (buf[5] & 0x10 ? 10 : 0); // bit 4 des drapeaux : pied de page de 10 octets
	}
	if (end - start >= 128 && buf.toString('latin1', end - 128, end - 125) === 'TAG') end -= 128;
	if (end - start < 4) return null;
	// En-tête de trame : 11 bits de synchro, version ≠ réservée, couche ≠ réservée, débit et fréquence valides.
	const [b1, b2, b3] = [buf[start + 1], buf[start + 2], buf.length];
	const ok = buf[start] === 0xff && (b1 & 0xe0) === 0xe0 && ((b1 >> 3) & 3) !== 1 && ((b1 >> 1) & 3) !== 0 && b2 >> 4 !== 15 && ((b2 >> 2) & 3) !== 3 && b3 > 0;
	return ok ? buf.subarray(start, end) : null;
}

/**
 * En-tête HTTP `Range` (« bytes=a-b », « bytes=a- », « bytes=-n ») → octets à servir, ou null si absent,
 * illisible ou hors du fichier. Safari refuse de lire un média servi sans 206.
 */
export function parseRange(header: string | null, total: number): { start: number; end: number } | 'invalid' | null {
	const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header) : null;
	if (!m || (!m[1] && !m[2])) return null;
	const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
	const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
	return start >= total || start > end ? 'invalid' : { start, end };
}
