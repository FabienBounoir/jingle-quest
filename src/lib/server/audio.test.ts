import { describe, expect, it } from 'vitest';
import { cleanMp3, parseRange } from './audio';

// Trame MPEG-1 Layer III, 128 kbps, 44,1 kHz : ff fb 90 00.
const frame = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);
const id3v2 = (size: number) => Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, size]), Buffer.alloc(size, 0x41)]); // « titre » factice
const id3v1 = () => Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125, 0x42)]);

describe('cleanMp3', () => {
	it('garde un MP3 nu tel quel', () => {
		expect(cleanMp3(frame)?.equals(frame)).toBe(true);
	});
	it('retire les étiquettes ID3v2 (début) et ID3v1 (fin), qui contiennent titre et artiste', () => {
		const dirty = Buffer.concat([id3v2(40), frame, id3v1()]);
		const clean = cleanMp3(dirty);
		expect(clean?.equals(frame)).toBe(true);
		expect(clean?.includes(Buffer.from('AAAA'))).toBe(false);
	});
	it('refuse ce qui n’est pas un MP3', () => {
		expect(cleanMp3(Buffer.from('RIFF....WAVEfmt '))).toBeNull();
		expect(cleanMp3(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
		expect(cleanMp3(Buffer.alloc(0))).toBeNull();
		expect(cleanMp3(Buffer.from([0xff, 0xe0, 0x90, 0x00]))).toBeNull(); // version « réservée »
		expect(cleanMp3(Buffer.concat([id3v2(40)]))).toBeNull(); // des étiquettes sans audio
	});
});

describe('parseRange', () => {
	it('lit les trois formes de Range', () => {
		expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
		expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 });
		expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
		expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 }); // fin bornée au fichier
	});
	it('rend null sans Range (on sert tout) et « invalid » hors du fichier', () => {
		expect(parseRange(null, 1000)).toBeNull();
		expect(parseRange('items=0-9', 1000)).toBeNull();
		expect(parseRange('bytes=1000-', 1000)).toBe('invalid');
		expect(parseRange('bytes=50-10', 1000)).toBe('invalid');
	});
});
