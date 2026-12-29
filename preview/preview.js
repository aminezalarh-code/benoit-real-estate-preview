/**
 * The free online preview is a copy of the pages without a server behind it. This file is on every page, before the scripts
 * of the website, and gives them the answers that WordPress would give: forms, saved homes and the search. The scripts of
 * the website stay as they are.
 *
 * Nothing that a visitor types leaves the browser.
 */
import site from './data/site.js';
import { makeForms } from './forms.js';
import { makeList } from './list.js';
import { bostonTime, esc, number, openText, slug, upcoming } from './words.js';

const API = `${site.base}/wp-json/benoit/v1/`;
const LISTINGS = `${site.base}/listings/`;
const NOT_SENT = '<p class="benoit-source">This is a preview: your message was not sent.</p>';

export const list = makeList(new URL(`${site.base}/`).pathname);
export const NO_EMAIL = `<p class="benoit-source">This preview sends no email. On the finished website this button is in the email:</p><p class="benoit-thanks-actions"><a class="benoit-button" href="${site.base}/my-homes/?key=preview">Open my list</a></p>`;

/* ---------- Answers in place of the server ---------- */

const real = window.fetch.bind(window);
const forms = makeForms(site);
const reply = (text, { type = 'application/json', status = 200, url = '' } = {}) => Object.defineProperty(new Response(text, { status, headers: { 'Content-Type': type } }), 'url', { value: url });

const ANSWERS = {
	lead: async (url, body) => {
		const sales = body.form === 'value' ? await (await real(new URL('data/sales.json', import.meta.url))).json() : {};
		const answer = forms.answer(body, sales);
		if (!answer.ok) return reply(JSON.stringify(answer), { status: 400 });
		if (answer.form === 'save') list.invite(body);
		return reply(JSON.stringify({ ...answer, html: answer.html.replace(/<\/div>$/, `${answer.form === 'save' ? NO_EMAIL : NOT_SENT}</div>`) }));
	},
	chat: () => real(new URL('data/chat.json', import.meta.url)),
	me: (url, body) => {
		if (body && list.current()) list.change(body);
		const mine = list.current();
		return reply(JSON.stringify(mine ? { in: true, homes: mine.homes, searches: mine.searches } : { in: false }));
	},
	homes: async (url) => {
		const { search } = await import('./pages.js');
		return reply(JSON.stringify(search.answer(url.searchParams.get('refs').split(','))));
	},
};

/** The page of a search. An MLS number leads to the page of the home, which homes.js then opens. */
const results = async ({ href }) => {
	const { search } = await import('./pages.js');
	const url = search.settle(href);
	const page = url.startsWith(LISTINGS) ? search.page(url) : null;
	const html = page ? `<title>${esc(page.title)}</title><div data-benoit-swap="head">${page.head}</div>${page.form}${page.results}<div class="search-more" data-benoit-swap="more">${page.more}</div>` : '';
	return reply(`<!doctype html>${html}`, { type: 'text/html', url });
};

window.fetch = async (address, options = {}) => {
	const url = new URL(address, location.href);
	const work = url.href.startsWith(API) ? ANSWERS[url.href.slice(API.length).split('?')[0]] : url.href.startsWith(LISTINGS) && results;
	if (!work) return real(address, options);
	await new Promise((done) => setTimeout(done, 60)); // Long enough to see that something happens.
	options.signal?.throwIfAborted();
	return work(url, options.body && Object.fromEntries(options.body));
};

/* ---------- What PHP writes into a page when it is asked for ---------- */

// Open houses of the made-up homes come back every week, so their dates are never in the past.
for (const node of document.querySelectorAll('[data-open]')) {
	const opens = upcoming(JSON.parse(node.dataset.open), bostonTime());
	if (node.matches('.listing-open')) node.innerHTML = `<strong>Open house${opens.length > 1 ? 's' : ''}:</strong> ${opens.map((open) => esc(openText(open, true))).join('<br>')}`;
	else node.textContent = `Open ${openText(opens[0])}`;
}

// The page of a home passes its price and town along to the calculator, other pages pass a town along to the home value form.
const query = new URLSearchParams(location.search);
const calculator = document.querySelector('[data-benoit-mortgage]');
if (calculator) {
	const price = Number(query.get('price'));
	if (price > 0) calculator.querySelector('[name="price"]').value = number(price);
	const town = [...calculator.querySelectorAll('[name="tax"] option')].find(({ text }) => slug(text) === query.get('town'));
	if (town) town.selected = true;
}
const home = document.querySelector('form[data-benoit-form="value"]');
if (home) {
	if (query.has('address')) home.elements.address.value = query.get('address');
	for (const [name, key] of [['town', 'town'], ['type', 'kind']]) {
		const option = [...home.elements[name].options].find(({ value }) => value && value === query.get(key));
		if (option) option.selected = true;
	}
}
