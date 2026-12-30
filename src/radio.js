// NOVA — default radio stations (fixed, non-deletable) + manager
'use strict';

// Every station streams from radiox.pro. `group` powers the filter chips in the
// radio tab (fa = فارسی, intl = خارجی, pick = منتخب‌ها) and `hue` gives each card
// its own soft colour so the grid reads as a set of distinct stations.
const STREAM_BASE = 'https://stream.radiox.pro/listen/';
const station = (slug, id, name, desc, group, hue) => ({
	id, name, desc, group, hue,
	url: STREAM_BASE + slug + '/radio.mp3',
});

const DEFAULT_RADIOS = [
	station('anime',       'anime',       'Anime',       'انیمه و اوست‌های ژاپنی',      'intl', 268),
	station('classic',     'classic',     'Classic',     'کلاسیک‌های ماندگار',         'intl', 38),
	station('country',     'country',     'Country',     'کانتری و جاده‌های غربی',      'intl', 28),
	station('dep',         'dep',         'Dep',         'غمگین و عمیق',               'intl', 222),
	station('dreamcore',   'dreamcore',   'Dreamcore',   'دریم‌کور و فضای رؤیایی',      'intl', 290),
	station('games',       'games',       'Games',       'موسیقی گیم و بازی',          'intl', 190),
	station('hiphop',      'hiphop',      'HipHop',      'هیپ‌هاپ و رپ خارجی',          'intl', 14),
	station('khaaz',       'khaaz',       'Khaaz',       'خاک؛ نوستالژی فارسی',        'fa',   96),
	station('lofi',        'lofi',        'Lo-Fi',       'لوفای و بیت آروم',           'intl', 168),
	station('metal',       'metal',       'Metal',       'متال و راک سنگین',           'intl', 350),
	station('nil',         'nil',         'Nil Pick',    'منتخب‌های نیل',               'pick', 205),
	station('phonk',       'phonk',       'Phonk',       'فونک پرانرژی',               'intl', 320),
	station('pop',         'pop',         'Pop',         'پاپ خارجی',                  'intl', 330),
	station('popular',     'popular',     'Popular',     'محبوب‌ترین‌های خارجی',        'intl', 45),
	station('popularfa',   'popularfa',   'Popular Fa',  'محبوب‌ترین‌های فارسی',        'fa',   140),
	station('rapfa',       'rapfa',       'Rap Fa',      'رپ فارسی',                   'fa',   100),
	station('remixfa',     'remixfa',     'Remix Fa',    'ریمیکس‌های فارسی',            'fa',   155),
	station('russian',     'russian',     'Russian',     'موسیقی روسی',                'intl', 215),
	station('sad',         'sad',         'Sad',         'آهنگ‌های غمگین',              'intl', 232),
	station('shooti',      'shooti',      'Shooti',      'شوتی و تند',                 'fa',   16),
	station('sofre_khone', 'sofre_khone', 'Sofre Khone', 'سفره‌خونه؛ دورهمی فارسی',     'fa',   35),
	station('vigen',       'vigen',       'Vigen',       'ویگن؛ پاپ قدیمی',             'fa',   48),
	station('souls',       'souls',       'Souls',       'سول و آر‌اند‌بی',              'intl', 275),
	station('zero',        'zero',        'Zero Pick',   'منتخب‌های زیرو',              'pick', 182),
	station('popfa',       'popfa',       'Pop Fa',      'پاپ فارسی',                  'fa',   335),
	station('alternative', 'alternative', 'Alternative', 'آلترنتیو و ایندی',           'intl', 130),
	station('80s',         '80s',         'The 80s',     'دههٔ ۸۰ میلادی',              'intl', 300),
	station('dariush',     'dariush',     'Dariush',     'داریوش',                     'fa',   88),
	station('ebi',         'ebi',         'Ebi',         'ابی',                        'fa',   120),
	station('hayedeh',     'hayedeh',     'Hayedeh',     'هایده',                      'fa',   5),
	station('moein',       'moein',       'Moein',       'معین',                       'fa',   52),
	station('kbn',         'kbn',         'KBN Pick',    'منتخب‌های KBN',               'pick', 250),
	station('driving',     'driving',     'Driving',     'موسیقی رانندگی',             'intl', 200),
	station('jazz',        'jazz',        'Jazz',        'جاز و بلوز',                 'intl', 42),
	station('night',       'night',       'Night Time',  'شب و موسیقی آرام',           'intl', 240),
	station('rain',        'rain',        'Rain',        'باران و لوفای بارانی',        'intl', 195),
	station('club',        'club',        'Club',        'کلاب و دنس',                 'intl', 315),
	station('ghomayshi',   'ghomayshi',   'Ghomayshi',   'غمایشی',                     'fa',   18),
	station('christmas',   'christmas',   'Christmas',   'کریسمس و تعطیلات',           'intl', 355),
];

function allRadios(store) {
	const custom = (store.get('radioCustom') || []).map((r) => ({ ...r, custom: true }));
	return [...DEFAULT_RADIOS.map((r) => ({ ...r })), ...custom];
}

// Chat command `!radio <name>`: match id, exact name, or a forgiving substring
// ("rap fa" / "rapfa" / "rap-fa" all find Rap Fa). Spaces, dashes and underscores
// are ignored so "lo-fi" and "lofi" behave the same.
function findRadio(idOrName, store) {
	const list = allRadios(store);
	const raw = String(idOrName || '').trim().toLowerCase();
	if (!raw) return null;
	const norm = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, '');
	const q = norm(raw);
	return list.find((r) => r.id === raw)
		|| list.find((r) => norm(r.name) === q)
		|| (q.length > 1 ? list.find((r) => norm(r.name).startsWith(q)) : null)
		|| (q.length > 2 ? list.find((r) => norm(r.name).includes(q)) : null)
		|| (q.length > 2 ? list.find((r) => norm(r.desc).includes(q)) : null)
		|| null;
}

module.exports = { DEFAULT_RADIOS, allRadios, findRadio };
