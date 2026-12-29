/**
 * The two kinds of pages that the server makes for one visitor: a search with filters, and an open list of saved homes.
 * Loaded on those pages, and by preview.js when a script asks for homes. The page stays hidden until it is right, see
 * scripts/build-preview.mjs.
 */
import homes from './data/homes.js';
import site from './data/site.js';
import { NO_EMAIL, list } from './preview.js';
import { makeSearch } from './search.js';

export const search = makeSearch({ ...site, ...homes });

const LISTINGS = `${site.base}/listings/`;
const MINE = `${site.base}/my-homes/`;
const show = () => document.documentElement.classList.remove('is-finding');

/* ---------- The search ---------- */

/**
 * Every town and kind of home has a page, but filters are only in the address. Then homes.js draws the results, the same
 * way as after the "back" button. The order of the open houses changes during a weekend, so they are always drawn again.
 */
const showSearch = () => {
	const address = search.settle(location.href);
	if (!address.startsWith(LISTINGS)) {
		location.replace(address); // An MLS number leads to a home.
		return;
	}
	if (!location.search && !address.includes('/open-houses/')) {
		show();
		return;
	}
	if (address !== location.href) history.replaceState(null, '', address);
	document.addEventListener('benoit:homes', show, { once: true });
	document.addEventListener('DOMContentLoaded', () => dispatchEvent(new PopStateEvent('popstate')));
};

/* ---------- The list of saved homes ---------- */

/** After each button the page loads again with a message, as on the website. */
const showList = (page) => {
	const query = new URLSearchParams(location.search);
	const go = (rest) => location.assign(`${MINE}?note=${rest}`);
	let note = query.get('note');
	if (query.has('key')) {
		note = list.open() ? 'open' : 'old';
		history.replaceState(null, '', `${MINE}?note=${note}`);
	}
	const mine = list.current();
	if (mine) {
		document.querySelector('.page-head .lead')?.remove();
		page.querySelectorAll('[data-benoit-local], .my-start, .my-forms').forEach((part) => part.remove());
		page.insertAdjacentHTML('beforeend', search.myHomes(mine));
	}
	if (Object.hasOwn(site.notes, note ?? '')) {
		const about = { yes: NO_EMAIL, no: '<p class="benoit-source">This preview sends no email, and this browser has no list for that address.</p>' }[query.get('list')] ?? '';
		page.insertAdjacentHTML('afterbegin', `<p class="benoit-empty" role="status">${site.notes[note]}</p>${about}`);
	}
	page.addEventListener('submit', (event) => {
		const form = event.target;
		const values = new FormData(form);
		if (form.dataset.list) {
			event.preventDefault();
			go(list.press(form.dataset.list, values.get('item')));
		} else if (form.matches('.my-link')) {
			event.preventDefault();
			go(`sent&list=${list.remind(values.get('email')) ? 'yes' : 'no'}`);
		}
	});
	show();
};

const saved = document.querySelector('.my-homes');
if (document.querySelector('[data-benoit-search]')) showSearch();
else if (saved) showList(saved);
