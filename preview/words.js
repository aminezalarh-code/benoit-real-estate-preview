/** Text, money and dates, written like PHP writes them on the website. Shared by the other files of the preview. */

const MARKS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };

/** Text for a page. What is escaped already stays as it is, like in WordPress. */
export const esc = (text) => String(text).replace(/&(?!#?\w+;)|[<>"']/g, (mark) => MARKS[mark]);

/** What PHP takes for empty. */
export const empty = (value) => !value || value === '0' || (Array.isArray(value) && !value.length);

/** Halves go away from zero. */
export const round = (value) => Math.sign(value) * Math.round(Math.abs(value));

export const number = (value) => round(value).toLocaleString('en-US');

export const money = (value) => (value > 0 ? `$${number(value)}` : '');

/** $1,092,100 becomes $1.09M and $755,500 becomes $756K. */
export const moneyShort = (value) => {
	if (!(value > 0)) return '';
	return value >= 999500 ? `$${(round(value / 1e4) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}M` : `$${number(value / 1000)}K`;
};

/** Without accents: "Café" becomes "Cafe". */
export const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** A line of text that someone typed, like sanitize_text_field(). With lines, like sanitize_textarea_field(). */
export const clean = (text, lines = false) => {
	let left = String(text);
	if (left.includes('<')) {
		left = left.replace(/<[^>]*?((?=<)|>|$)/g, (part) => (part.includes('>') ? part : esc(part)));
		left = left.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim();
	}
	left = (lines ? left : left.replace(/[\r\n\t ]+/g, ' ')).trim();
	if (/%[a-f0-9]{2}/i.test(left)) {
		while (/%[a-f0-9]{2}/i.test(left)) left = left.replace(/%[a-f0-9]{2}/gi, '');
		left = left.replace(/ +/g, ' ').trim();
	}
	return left;
};

export const slug = (text) =>
	plain(clean(text)).toLowerCase().replace(/\./g, '-').replace(/[^a-z0-9 _-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

/** The first so many letters. Counts an emoji as one. */
export const cut = (text, length) => [...text].slice(0, length).join('');

/* ---------- Open houses ---------- */

/** The time in Boston, as "2027-01-09 11:00". */
export const bostonTime = (date = new Date()) => {
	const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
	const part = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
	return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
};

const WEEK = 7 * 86400000;

const move = (moment, weeks) => new Date(Date.parse(moment.slice(0, 10)) + weeks * WEEK).toISOString().slice(0, 10) + moment.slice(10);

/**
 * Open houses that are not over, as pairs of start and end. The homes of the preview are examples, and their open houses
 * come back every week. So the preview looks right on any day, and the number of open houses stays the same.
 */
export const upcoming = (opens, now) => {
	if (!opens?.length) return [];
	const last = opens.at(-1)[1];
	let weeks = Math.max(0, Math.ceil((Date.parse(now.slice(0, 10)) - Date.parse(last.slice(0, 10))) / WEEK));
	if (move(last, weeks) < now) weeks++;
	return opens.map((open) => open.map((moment) => (weeks ? move(moment, weeks) : moment))).filter(([, end]) => end >= now);
};

/** "Sat, Jan 9, 11 am to 1 pm" or "Saturday, January 9, 11 am to 1 pm" */
export const openText = ([start, end], long = false) => {
	const style = long ? 'long' : 'short';
	const hour = (time) => `${Number(time.slice(0, 2)) % 12 || 12}${time.slice(3) === '00' ? '' : time.slice(2)}`;
	const half = (time) => (Number(time.slice(0, 2)) < 12 ? ' am' : ' pm');
	const text = new Date(start.slice(0, 10)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: style, month: style, day: 'numeric' });
	const from = start.slice(11);
	const to = end.slice(11);
	if (!from) return text;
	if (to === '23:59') return `${text}, from ${hour(from)}${half(from)}`;
	return `${text}, ${hour(from)}${half(from) === half(to) ? '' : half(from)} to ${hour(to)}${half(to)}`;
};
