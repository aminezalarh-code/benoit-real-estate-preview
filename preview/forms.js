/**
 * The forms, for the free online preview.
 *
 * Checks a form and answers like Benoit_Lead_Handler and Benoit_Valuation do in PHP, so every message on the screen is the
 * real one. Nothing is sent or kept. tests/preview.mjs compares the answers with those of the website.
 */
import { clean, cut, esc, money, number, round } from './words.js';

/** Data: the answer of /?benoit_local=preview. */
export const makeForms = (data) => {
	const { forms, phone, tel, sms, towns, values } = data;

	/* ---------- Home value range: Benoit_Valuation ---------- */

	const quantile = (list, share) => {
		const sorted = [...list].sort((a, b) => a - b);
		const position = (sorted.length - 1) * share;
		const [low, high] = [Math.floor(position), Math.ceil(position)];
		return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
	};

	/** Sales: { town: { type: [[square feet, price per square foot], …] } } */
	const estimate = (town, type, text, sales) => {
		const known = sales[town]?.[type] ?? [];
		if (known.length < values.least) return null;
		const { value: factor, report } = values.factor[town][type];
		const range = (list) => ({ perFoot: [0.2, 0.8].map((share) => quantile(list.map(([, price]) => price), share) * factor), count: list.length, report });
		const area = parseFloat(text.replace(/[^\d.]/g, '')) || 0;
		if (area < 300 || area > 9000) return range(known);
		for (const spread of values.spread) {
			const near = known.filter(([size]) => Math.abs(size - area) / area <= spread);
			if (near.length >= values.least) return { ...range(near), area };
		}
		return null;
	};

	const value = ({ name, town, type, area }, sales) => {
		const found = estimate(town, type, area, sales);
		const first = esc(name.split(' ')[0]);
		if (!found) return `<h3>Thank you, ${first}.</h3><p>There are not enough recorded sales like yours for an honest range on screen. Shane will look at your address and call or text you with a number.</p>`;
		const kind = values.kinds[type];
		const place = esc(towns.find(({ slug }) => slug === town)?.name ?? '');
		const [low, high] = found.perFoot.map((price) => money(round(price)));
		const whole = found.area && found.perFoot.map((price) => money(round((price * found.area) / 5000) * 5000));
		return [
			whole
				? `<h3>${first}, homes like yours point to</h3><p class="benoit-range">${whole[0]} <span>to</span> ${whole[1]}</p><p>That is ${low} to ${high} per square foot for ${number(Math.trunc(found.area))} square feet, from ${number(found.count)} recorded ${esc(kind)} sales of a similar size in ${place}.</p>`
				: `<h3>Thank you, ${first}.</h3><p>${esc(kind[0].toUpperCase() + kind.slice(1))} homes in ${place} mostly sell for <strong>${low} to ${high} per square foot</strong>. Once we look up your living area, Shane can turn that into a price.</p>`,
			found.report ? `<p>Adjusted to the figures in our ${esc(found.report)}.</p>` : '',
			'<p><strong>This is a starting point, not an appraisal.</strong> Condition, parking, light and layout can move a home well outside the range. Shane will call or text you with a figure for your actual home.</p>',
		].join('');
	};

	/* ---------- Checks and answers: Benoit_Lead_Handler ---------- */

	const isPhone = (text) => {
		const digits = text.replace(/\D/g, '');
		if (text.startsWith('+') && /^[^1]\d{7,14}$/.test(digits)) return true;
		return /^1?[2-9]\d{2}[2-9]\d{6}$/.test(digits);
	};

	/** The same rules as is_email() of WordPress. */
	const isEmail = (text) => text.length > 5 && /^[\w!#$%&'*+/=?^`{|}~.-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(text);

	const thanks = (type, fields, sales) => {
		const { about, done } = forms[type];
		const hello = `<h3>Thank you, ${esc(fields.name.split(' ')[0])}.</h3>`;
		if (done) return `<div class="benoit-thanks" tabindex="-1">${hello}<p>${esc(done)}</p></div>`;
		const text = type === 'value' ? value(fields, sales) : `${hello}<p>Your message about ${esc(about)} is with us. Expect a call or text from <a href="${esc(tel)}">${esc(phone)}</a>.</p>`;
		return `<div class="benoit-thanks" tabindex="-1">${text}<p class="benoit-thanks-actions"><a class="benoit-button is-quiet" href="${esc(tel)}">Call now</a> <a class="benoit-button is-quiet" href="${esc(sms)}">Text us</a></p></div>`;
	};

	/** What the website answers: { ok: false, message, fields } or { ok: true, form, html }. Only the form "value" needs the sales. */
	const answer = (input, sales = {}) => {
		const { fields } = forms[input.form];
		const values = {};
		const wrong = {};
		for (const [name, { kind, options, missing }] of Object.entries(fields)) {
			const text = cut(clean(String(input[name] ?? '').trim(), kind === 'textarea'), ['textarea', 'hidden'].includes(kind) ? 2000 : 160);
			values[name] = kind === 'select' && !options.includes(text) ? '' : text;
			if (!values[name] && missing) wrong[name] = missing;
		}
		if (values.phone && !isPhone(values.phone)) wrong.phone = 'Please enter a full phone number with area code.';
		if (values.email && !isEmail(values.email)) wrong.email = 'Please check the email address.';
		if (Object.keys(wrong).length) return { ok: false, message: [...new Set(Object.values(wrong))].join(' '), fields: wrong };
		return { ok: true, form: input.form, html: thanks(input.form, values, sales) };
	};

	return { answer };
};
