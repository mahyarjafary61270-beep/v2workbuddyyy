// NOVA — default radio stations (fixed, non-deletable) + manager
'use strict';

const DEFAULT_RADIOS = [
	{ id: 'rapfa',   name: 'رپ فارسی',  desc: 'رپ فارسی',        url: 'https://stream.radiox.pro/listen/rapfa/radio.mp3' },
	{ id: 'phonk',   name: 'فونک',      desc: 'پرانرژی',           url: 'https://stream.radiox.pro/listen/phonk/radio.mp3' },
	{ id: 'shooti',  name: 'شوتی',      desc: 'شوتی',              url: 'https://stream.radiox.pro/listen/shooti/radio.mp3' },
	{ id: 'classic', name: 'کلاسیک',    desc: 'قدیمی و خاطره‌انگیز', url: 'https://stream.radiox.pro/listen/classic/radio.mp3' },
	{ id: 'khaaz',   name: 'خاک',       desc: 'نوستالژی',          url: 'https://stream.radiox.pro/listen/khaaz/radio.mp3' },
	{ id: 'ebi',     name: 'ابی',       desc: 'ابی',               url: 'https://stream.radiox.pro/listen/ebi/radio.mp3' },
	{ id: 'hiphop',  name: 'هیپ‌هاپ',   desc: 'خارجی',             url: 'https://stream.radiox.pro/listen/hiphop/radio.mp3' },
	{ id: 'lofi',    name: 'لوفای',     desc: 'آروم',              url: 'https://stream.radiox.pro/listen/lofi/radio.mp3' },
];

function allRadios(store) {
	const custom = (store.get('radioCustom') || []).map((r) => ({ ...r, custom: true }));
	return [...DEFAULT_RADIOS.map((r) => ({ ...r })), ...custom];
}

function findRadio(idOrName, store) {
	const list = allRadios(store);
	const q = String(idOrName || '').trim().toLowerCase();
	return list.find((r) => r.id === q) || list.find((r) => r.name.toLowerCase() === q) ||
		list.find((r) => r.name.includes(q) && q.length > 2) || null;
}

module.exports = { DEFAULT_RADIOS, allRadios, findRadio };
