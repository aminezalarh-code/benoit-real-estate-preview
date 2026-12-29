/**
 * The home search, for the free online preview.
 *
 * The preview has no server. So this file does in the browser what Benoit_Search, Benoit_Homes, Benoit_Home_View and the
 * map of the theme do in PHP, with the same names in the same order. tests/preview.mjs compares the two, search by search.
 * When the website changes there, that test fails until this file follows.
 *
 * It only makes text and never touches the page, so the test can run it without a browser. See pages.js for the rest.
 */
import { bostonTime, clean, cut, empty, esc, money, moneyShort, number, openText, plain, round, slug, upcoming } from './words.js';

const PER_PAGE = 24;
const MAP_LIMIT = 500;

const omit = (object, keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
const pick = (object, keys) => Object.fromEntries(Object.entries(object).filter(([key]) => keys.includes(key)));
const has = (object, key) => Object.hasOwn(object, key);
const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const compare = (a, b) => (a < b ? -1 : Number(a > b));

/** Like http_build_query(), with plain commas. */
const build = (values) => {
	const encode = (text) => encodeURIComponent(text).replace(/[!'()*~]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, '+').replace(/%2C/g, ',');
	return Object.entries(values)
		.flatMap(([key, value]) => (Array.isArray(value) ? value.map((one, i) => [`${key}[${i}]`, one]) : [[key, value]]))
		.map((pair) => pair.map(encode).join('='))
		.join('&');
};

/** Values of a web address, like $_GET. */
const input = (query) => {
	const values = {};
	for (const [name, value] of new URLSearchParams(query)) {
		const [, key, list] = name.match(/^([^[]*)(\[.*)?$/s);
		if (!list) values[key] = value;
		else if (Array.isArray(values[key])) values[key].push(value);
		else values[key] = [value];
	}
	return values;
};

/** Data: the answer of /?benoit_local=preview. Now: the time in Boston. */
export const makeSearch = (data, now = bostonTime()) => {
	const { base, towns, listings } = data;
	const { KEYS, VIEWS, SHOW, TYPES, SORT, VIEW, PRICES, MEANING } = data.search;
	const homes = data.homes.map((home) => {
		const opens = upcoming(home.opens, now);
		return { ...home, opens, open_last: opens.at(-1)?.[1] ?? home.open_last };
	});
	const root = new URL(`${base}/listings/`).pathname;

	const townBy = (name) => towns.find((town) => town.slug === name);
	const areasOf = (town) => townBy(town)?.areas ?? [];
	const findArea = (town, area) => areasOf(town).find((one) => one.slug === area);
	const areaName = (town, area) => findArea(town, area)?.name ?? '';
	const rental = (home) => ['rent', 'rented'].includes(home.status);

	/* ---------- Finding homes: Benoit_Homes ---------- */

	const words = (text) => {
		const list = plain(text).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
		return list.map((word) => (has(data.short, word) ? data.short[word] : word)).filter((word) => !['', 'unit', 'apt', 'apartment', 'ma', 'massachusetts', 'usa'].includes(word)).join(' ');
	};

	const TESTS = {
		area: (home, value) => home.area === value,
		min: (home, value) => home.price >= value,
		max: (home, value) => home.price > 0 && home.price <= value,
		beds: (home, value) => home.beds !== null && home.beds >= value,
		baths: (home, value) => home.baths !== null && home.baths >= value,
		sqft: (home, value) => home.sqft >= value,
		built: (home, value) => home.year >= value,
	};

	const matching = (filters) => {
		const tests = [];
		const inside = (column, list) => list.length && tests.push((home) => list.includes(home[column]));
		inside('status', data.statuses[filters.show] ?? []);
		if (filters.show === 'open') tests.push((home) => home.open_last >= now);
		inside('town', filters.town ?? []);
		inside('type', (filters.type ?? []).flatMap((type) => data.types[type] ?? [type]));
		for (const [key, test] of Object.entries(TESTS)) {
			if (!empty(filters[key])) tests.push((home) => test(home, filters[key]));
		}
		for (const word of words(filters.q ?? '').split(' ').filter((one) => !empty(one))) {
			// A house number has to fit as a whole.
			const part = /^\d{1,4}$/.test(word) ? ` ${word} ` : ` ${word}`;
			tests.push((home) => home.words.includes(part));
		}
		return homes.filter((home) => tests.every((test) => test(home)));
	};

	const ORDER = {
		new: (a, b) => compare(b.added, a.added),
		low: (a, b) => (a.price === 0) - (b.price === 0) || a.price - b.price,
		high: (a, b) => b.price - a.price,
		big: (a, b) => b.sqft - a.sqft,
		soon: (a, b) => compare(a.open_last, b.open_last),
		sold: (a, b) => compare(b.closed, a.closed),
	};

	const count = (filters) => matching(filters).length;
	const find = (filters, limit, offset) => {
		const list = matching(filters).sort((a, b) => (ORDER[filters.sort] ?? ORDER.new)(a, b) || b.id - a.id);
		return { homes: list.slice(offset, offset + limit), total: list.length };
	};

	/* ---------- Filters and addresses: Benoit_Search ---------- */

	const standardSort = (show) => ({ open: 'soon', sold: 'sold' })[show] ?? 'new';

	/** Finds the town, neighborhood and property type in words such as "condos in Davis Square". */
	const understand = (filters) => {
		const flat = (text) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
		let left = flat(filters.q);
		if (/\d| (?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|place|pl|court|ct|terrace|ter|way|parkway|pkwy|circle) /.test(left)) return;
		const take = (text) => {
			const before = left;
			left = left.split(flat(text)).join(' ');
			return left !== before;
		};
		const places = new Map();
		for (const town of towns) {
			for (const area of town.areas) {
				for (const name of [area.name, ...area.name.split(' and ')]) places.set(name, [town.slug, area.slug]);
			}
		}
		for (const [name, [town, area]] of [...places].sort(([a], [b]) => b.length - a.length)) {
			if (!filters.area && (!filters.town.length || alike(filters.town, [town])) && take(name)) {
				filters.town = [town];
				filters.area = area;
			}
		}
		for (const town of towns) {
			if (take(town.name) && !filters.town.includes(town.slug) && !filters.area) filters.town = [...filters.town, town.slug];
		}
		for (const [text, [key, value]] of Object.entries(MEANING)) {
			if (!take(text)) continue;
			if (key === 'type') filters.type = [...new Set([...filters.type, value])];
			else filters.show = value;
		}
		left = left.replace(/ (?:homes?|for|sale|in|near|the|and|ma|massachusetts|real|estate|propert(?:y|ies)|listings?|buy|all|on|market)(?= )/g, ' ').trim();
		filters.q = flat(filters.q).trim() === left ? filters.q : left;
	};

	/** Filters from a form or a web address, checked and without the standard values. */
	const read = (values) => {
		const text = (key) => (typeof values[key] === 'string' ? clean(values[key]) : '');
		const amount = (key, most) => Math.min(most, Number(text(key).replace(/\..*|[^\d]/g, '')));
		const list = (key, allowed) => {
			const chosen = Array.isArray(values[key]) ? values[key] : String(values[key] ?? '').split(',');
			return allowed.filter((one) => chosen.includes(one));
		};
		const choice = (key, allowed) => (has(allowed, text(key)) ? text(key) : '');
		const filters = {
			q: cut(text('q'), 80),
			town: list('town', towns.map((town) => town.slug)),
			area: slug(text('area')),
			type: list('type', Object.keys(TYPES)),
			min: amount('min', 100000000),
			max: amount('max', 100000000),
			beds: amount('beds', 20),
			baths: Math.min(20, round((parseFloat(text('baths')) || 0) * 2) / 2),
			sqft: amount('sqft', 100000),
			built: amount('built', 2100),
			show: choice('show', SHOW),
			sort: choice('sort', SORT),
			view: choice('view', VIEW),
			pg: amount('pg', 10000),
		};
		if (text('near').includes('/')) { // One choice in the form for the town and the neighborhood.
			const [town, ...rest] = text('near').split('/');
			if (findArea(town, rest.join('/'))) Object.assign(filters, { town: [town], area: rest.join('/') });
		}
		if (!empty(filters.q)) understand(filters);
		if (filters.area && (filters.town.length !== 1 || !findArea(filters.town[0], filters.area))) filters.area = '';
		if (filters.min && filters.max && filters.min > filters.max) [filters.min, filters.max] = [filters.max, filters.min];
		if (filters.town.length === towns.length) filters.town = [];
		const standard = { show: 'sale', view: 'photos', sort: standardSort(filters.show), pg: 1 };
		return Object.fromEntries(Object.entries(filters).filter(([key, value]) => !empty(value) && value !== standard[key]));
	};

	/** The one right address of a search. */
	const url = (chosen) => {
		const filters = { ...chosen };
		let path = '/listings/';
		if (filters.town?.length === 1) {
			path += `${filters.town[0]}/`;
			delete filters.town;
		}
		for (const [part, [key, value]] of Object.entries(VIEWS)) {
			if (alike(filters[key], value) && (key === 'show' || empty(filters.show) || filters.show === 'sale')) {
				path += `${part}/`;
				delete filters[key];
				break;
			}
		}
		if (filters.show === 'sale') delete filters.show;
		const query = {};
		for (const key of KEYS) {
			if (!empty(filters[key])) query[key] = Array.isArray(filters[key]) ? filters[key].join(',') : filters[key];
		}
		return base + path + (Object.keys(query).length ? `?${build(query)}` : '');
	};

	/** Filters that a short address stands for, or null when it is unknown. */
	const fixed = (parts) => {
		const filters = {};
		for (const [i, part] of parts.entries()) {
			if (i === 0 && townBy(part)) filters.town = [part];
			else if (has(VIEWS, part) && !Object.keys(omit(filters, ['town'])).length) filters[VIEWS[part][0]] = VIEWS[part][1];
			else return null;
		}
		return filters;
	};

	const split = (address) => {
		const { pathname, search } = new URL(address, base);
		return { path: pathname, parts: pathname.slice(root.length).split('/').filter(Boolean), values: input(search) };
	};

	/** Leads a filled-in form to the shortest address with the same meaning, and an MLS number to its home. */
	const settle = (address) => {
		for (let i = 0; i < 5; i++) { // The right address of a search can have a still shorter one.
			const { path, parts, values } = split(address);
			const known = pick(values, KEYS);
			const start = fixed(parts);
			if (!start || !Object.keys(known).length) return address;
			const filters = read({ ...values, ...start });
			const code = (filters.q ?? '').replace(/^(?:mls)?[\s#]*/i, '').toUpperCase();
			const home = /^[A-Z]*\d{6,}$/.test(code) && homes.filter(({ mls }) => mls === code).sort((a, b) => b.id - a.id)[0];
			const right = home ? home.url : url(filters);
			if (right === `${new URL(base).origin}${path}?${build(known)}`) return address;
			const rest = omit(values, KEYS); // Marks of a campaign, for example.
			address = Object.keys(rest).length ? `${right}${right.includes('?') ? '&' : '?'}${build(rest)}` : right;
			if (home) return address;
		}
		return address;
	};

	/* ---------- Words for a search ---------- */

	/** "Somerville, Medford and Arlington" */
	const townNames = (list) => {
		const names = list.map((name) => townBy(name)?.name ?? '');
		const last = names.pop();
		return names.length ? `${names.join(', ')} and ${last}` : last;
	};

	/** "Condos for sale in Cambridge", or with a number "14 condos for sale in Cambridge". */
	const describe = (filters, total = null) => {
		const types = filters.type ?? [];
		const form = total === 1 ? 1 : 2;
		const noun = types.length === 1 ? TYPES[types[0]][form] : ['home', 'homes'][form - 1];
		let text = {
			rent: `${noun} for rent`,
			open: types.length ? `${noun} with an open house` : (form === 1 ? 'home with an open house' : (total === null ? 'open houses' : 'homes with an open house')),
			pending: `${noun} under agreement`,
			sold: `sold ${noun}`,
		}[filters.show ?? 'sale'] ?? `${noun} for sale`;
		if (!empty(filters.area)) text += ` in ${areaName(filters.town[0], filters.area)}, ${townNames(filters.town)}`;
		else if (!empty(filters.town)) text += ` in ${townNames(filters.town)}`;
		return total === null ? text[0].toUpperCase() + text.slice(1) : `${total ? number(total) : 'No'} ${text}`;
	};

	const amountText = (value) => (value < 20000 ? money(value) : moneyShort(value));

	/** The other filters in words, each with the address of the search without it. */
	const chips = (filters) => {
		const list = [];
		const all = omit(filters, ['pg']);
		const add = (text, key, value = null) => {
			const rest = omit(all, [key]);
			const others = value === null ? [] : all[key].filter((one) => one !== value);
			list.push({ text, url: url(others.length ? { ...rest, [key]: others } : rest) });
		};
		if (empty(all.area)) (all.town ?? []).forEach((town) => add(townNames([town]), 'town', town));
		else add(areaName(all.town[0], all.area), 'area');
		(all.type ?? []).forEach((type) => add(TYPES[type][0], 'type', type));
		const texts = {
			min: (value) => `From ${amountText(value)}`,
			max: (value) => `Up to ${amountText(value)}`,
			beds: (value) => `${value}+ beds`,
			baths: (value) => `${value}+ baths`,
			sqft: (value) => `${number(value)}+ sq ft`,
			built: (value) => `Built ${value} or later`,
			q: (value) => `“${value}”`,
		};
		for (const [key, text] of Object.entries(texts)) {
			if (!empty(all[key])) add(text(all[key]), key);
		}
		return list;
	};

	/** "Condos for sale in Cambridge, 2+ beds, up to $900K" */
	const title = (filters) => {
		const rest = chips(omit(filters, filters.type?.length === 1 ? ['town', 'area', 'type'] : ['town', 'area']));
		return [describe(filters), ...rest.map(({ text }) => text[0].toLowerCase() + text.slice(1))].join(', ');
	};

	/* ---------- Homes on a page: Benoit_Home_View ---------- */

	const card = (home, first = '') => {
		const open = home.opens.length ? `<span class="benoit-listing-open">Open ${esc(openText(home.opens[0]))}</span>` : '';
		const html = first ? home.card.replace('loading="lazy"', first) : home.card;
		return html.replace('</a>', () => `${open}</a>`);
	};

	/** At the top of a page the first photos load at once. WordPress marks the first one from its own library as urgent too. */
	const cards = (list, atOnce = 0) => {
		const library = list.slice(0, atOnce).findIndex((home) => home.source === 'office');
		const first = (i) => (i < atOnce ? `loading="eager"${i === 0 || i === library ? ' fetchpriority="high"' : ''}` : '');
		return list.length ? `<ul class="benoit-listings">${list.map((home, i) => `<li>${card(home, first(i))}</li>`).join('')}</ul>` : '';
	};

	const table = (list) => {
		const columns = ['Address', 'Price', 'Beds', 'Baths', 'Sq ft', 'Per sq ft', 'Type', 'Status'];
		return `<div class="benoit-table-wrap" tabindex="0" role="region" aria-label="Homes as a list"><table class="benoit-table is-homes is-list-on-phones" role="table"><thead role="rowgroup"><tr role="row">${columns.map((column) => `<th scope="col" role="columnheader">${column}</th>`).join('')}</tr></thead><tbody role="rowgroup">${list.map((home) => home.row).join('')}</tbody></table></div>`;
	};

	const notice = (list) => (list.some((home) => home.source === 'mls') ? data.notice : '');

	/* ---------- The map: inc/map.php of the theme ---------- */

	const point = ({ lat, lon }) => [(lon - data.map.west) * data.map.squeeze * data.map.scale, (data.map.north - lat) * data.map.scale];
	const located = (place) => place.lat !== null && place.lon !== null;
	const covers = (home) => {
		const [x, y] = point(home);
		return x > 0 && y > 0 && x < 10100 && y < 9850;
	};
	const fit = (x, y, width, height, ratio) => {
		const wide = width / height > ratio ? width : height * ratio;
		const high = width / height > ratio ? width / ratio : height;
		return [x - wide / 2, y - high / 2, wide, high].map(round);
	};

	const map = (box, town, groups) => {
		const [left, top, width, height] = box;
		const shape = (id, css) => `<use href="${esc(data.map.file)}#${id}" class="${css}"/>`;
		const place = ([x, y]) => `left:${(((x - left) / width) * 100).toFixed(2)}%;top:${(((y - top) / height) * 100).toFixed(2)}%`;
		const names = Object.keys(data.map.towns);
		const behind = (name) => (town && name !== town ? ' is-behind' : '');
		const seen = data.map.stations.filter(({ x, y }) => {
			const [across, down] = [(x - left) / width, (y - top) / height];
			return Math.min(across, down) >= 0.03 && Math.max(across, down) <= 0.97;
		});
		const price = (group) => {
			const [home] = group;
			const many = group.length > 1;
			const street = home.address.replace(/,.*/, '');
			const show = Object.keys(data.statuses).find((key) => alike(data.statuses[key], [home.status])) ?? '';
			const text = many ? `${group.length} homes` : (rental(home) && home.price < 20000 ? money(home.price) : moneyShort(home.price)) || 'Ask';
			const link = many ? url({ q: street, show, ...(home.town ? { town: [home.town] } : {}) }) : home.url;
			const label = many ? `${group.length} homes at ${street}` : `${text}, ${home.name}`;
			return `<a class="map-price is-${home.status}${groups.length > 40 ? ' is-dot' : ''}" href="${esc(link)}" style="${place(point(home))}" data-refs="${group.map(({ ref }) => ref).join(',')}" aria-label="${esc(label)}">${esc(text)}</a>`;
		};
		return [
			`<div class="map can-zoom" role="group" aria-label="Map of the homes. Every price is a link." style="aspect-ratio:${width}/${height}" data-benoit-map>`,
			`<svg viewBox="${box.join(' ')}" aria-hidden="true" focusable="false">`,
			shape('around-borders', 'map-borders') + shape('around-main', 'map-around'),
			...names.map((name) => shape(`area-${name}`, `map-area is-${name}${behind(name)}`)),
			`<g class="map-streets">${shape('water', 'map-water')}`,
			...names.map((name) => shape(`side-${name}`, `map-side${behind(name)}`) + shape(`main-${name}`, `map-main${behind(name)}`)),
			...['orange', 'green', 'red'].map((line) => shape(`rail-${line}`, `map-rail is-${line}`)),
			'</g></svg>',
			...seen.map(({ x, y, line }) => `<span class="map-station is-${line} is-small" style="${place([x, y])}"></span>`),
			...areasOf(town).filter(located).map((area) => `<span class="map-area-name" style="${place(point(area))}" aria-hidden="true">${esc(area.name.split(' and ')[0])}</span>`),
			...groups.map(price),
			'<div class="map-buttons" hidden><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="all" aria-label="Show the whole map again">⤢</button></div></div>',
		].join('');
	};

	/** The map view of the search: a price at every address, and the homes outside the map below it. */
	const mapView = (list, filters) => {
		const groups = new Map();
		const rest = [];
		for (const home of list) {
			if (!located(home) || !covers(home)) {
				rest.push(home);
				continue;
			}
			const spot = `${home.lat.toFixed(4)}|${home.lon.toFixed(4)}`;
			groups.set(spot, [...(groups.get(spot) ?? []), home]);
		}
		let html = '';
		if (groups.size) {
			const town = filters.town?.length === 1 && has(data.map.towns, filters.town[0]) ? filters.town[0] : '';
			const spots = [...groups.values()].map(([home]) => point(home));
			const [x, y] = [0, 1].map((side) => spots.map((spot) => spot[side])).map((all) => [Math.min(...all), Math.max(...all)]);
			const box = fit((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, Math.max(1800, (x[1] - x[0]) * 1.25), Math.max(1200, (y[1] - y[0]) * 1.25), 1.5);
			html = `<div class="map-search">${map(box, town, [...groups.values()])}<div class="map-search-home" data-benoit-map-home aria-live="polite"><p>Choose a price on the map to see the home.</p></div></div>`;
		}
		return html + (rest.length ? `<h3>${groups.size ? 'Not on this map' : 'These homes are outside our map'}</h3>${cards(rest)}` : '');
	};

	/* ---------- The parts of the page: Benoit_Search and page-listings.php ---------- */

	const choices = (name, label, options, chosen, any) => {
		const list = [...options];
		if (!empty(chosen) && !list.some(([value]) => String(value) === String(chosen))) {
			list.push([chosen, ['min', 'max'].includes(name) ? money(chosen) : String(chosen)]);
			list.sort(([a], [b]) => a - b);
		}
		const option = ([value, text]) => `<option value="${value}"${String(value) === String(chosen) ? " selected='selected'" : ''}>${esc(text)}</option>`;
		return `<p class="benoit-filter-field"><label for="search-${name}">${label}</label><select id="search-${name}" name="${name}"><option value="">${any}</option>${list.map(option).join('')}</select></p>`;
	};

	const boxes = (name, options, chosen) =>
		options.map(([value, text]) => `<label><input type="checkbox" name="${name}[]" value="${value}"${chosen.includes(value) ? " checked='checked'" : ''}> ${esc(text)}</label>`).join('');

	const group = (name, label, chosen, panel) =>
		`<details class="benoit-filter" data-filter="${name}"><summary><span class="benoit-filter-name">${label}</span> <span data-chosen>${esc(chosen)}</span></summary><div class="benoit-filter-panel">${panel}</div></details>`;

	const form = (filters) => {
		const value = (key) => filters[key] ?? '';
		const list = (key) => filters[key] ?? [];
		const prices = PRICES[filters.show === 'rent' ? 'rent' : 'sale'].map((amount) => [amount, money(amount)]);
		const texts = chips(pick(filters, ['min', 'max', 'beds', 'baths'])).map(({ text }) => text);
		const range = [value('min'), value('max')].filter(Boolean).map(amountText).join(' to ');
		const price = value('min') && value('max') ? range : (range ? texts[0] : 'Any');
		const rooms = texts.filter((text) => text.includes('+')).join(', ') || 'Any';
		const more = ['area', 'sqft', 'built'].filter((key) => has(filters, key)).length;
		const many = (key, name, one) => (list(key).length ? (list(key).length > 1 ? `${list(key).length} ${name}` : one(list(key))) : 'Any');
		const near = towns.filter((town) => town.main).map((town) => {
			const options = town.areas.map((area) => `<option value="${town.slug}/${area.slug}"${value('area') === area.slug && list('town').includes(town.slug) ? " selected='selected'" : ''}>${esc(area.name)}</option>`);
			return `<optgroup label="${esc(town.name)}">${options.join('')}</optgroup>`;
		});
		const orMore = (values) => values.map((one) => [one, `${one} or more`]);
		return [
			`<form class="benoit-search-form" id="search-form" action="${base}/listings/" method="get" role="search" aria-label="Filters">`,
			`<p class="benoit-search-text"><label for="search-q">Address, neighborhood, ZIP or MLS number</label><input type="search" id="search-q" name="q" value="${esc(value('q'))}" placeholder="Street, ZIP or MLS number" autocomplete="off" enterkeyhint="search"></p>`,
			'<button type="button" class="benoit-search-toggle" aria-expanded="false" aria-controls="search-filters" hidden>Filters</button>',
			'<div class="benoit-search-filters" id="search-filters">',
			group('town', 'Town', many('town', 'towns', townNames), `<fieldset><legend>Towns</legend>${boxes('town', towns.map((town) => [town.slug, town.name]), list('town'))}</fieldset>`),
			group('price', 'Price', price, choices('min', 'From', prices, value('min'), 'No minimum') + choices('max', 'Up to', prices, value('max'), 'No maximum')),
			group('rooms', 'Rooms', rooms, choices('beds', 'Bedrooms', orMore([1, 2, 3, 4, 5]), value('beds'), 'Any') + choices('baths', 'Bathrooms', orMore([1, 1.5, 2, 3]), value('baths'), 'Any')),
			group('type', 'Type', many('type', 'types', ([type]) => TYPES[type][0]), `<fieldset><legend>Property type</legend>${boxes('type', Object.entries(TYPES).map(([type, [name]]) => [type, name]), list('type'))}</fieldset>`),
			group('more', 'More', more || '', [
				`<p class="benoit-filter-field"><label for="search-near">Neighborhood</label><select id="search-near" name="near"><option value="">Any</option>${near.join('')}</select></p>`,
				choices('sqft', 'Size', [500, 750, 1000, 1250, 1500, 2000, 2500, 3000].map((size) => [size, `${number(size)} sq ft or more`]), value('sqft'), 'Any'),
				choices('built', 'Built', [1900, 1950, 1980, 2000, 2010, 2020].map((year) => [year, `${year} or later`]), value('built'), 'Any year'),
			].join('')),
			'</div>',
			...['show', 'view'].filter((key) => value(key)).map((key) => `<input type="hidden" name="${key}" value="${value(key)}">`),
			'<button type="submit" class="benoit-button">Search</button></form>',
		].join('');
	};

	/** Prices only fit one of rent and sale, so they are left behind when someone changes between the two. */
	const tabs = (filters) => {
		const show = filters.show ?? 'sale';
		const items = Object.entries(SHOW).map(([key, text]) => {
			const other = omit(filters, (key === 'rent') === (show === 'rent') ? ['pg', 'show', 'sort'] : ['pg', 'show', 'sort', 'min', 'max']);
			const total = count({ ...other, show: key });
			if (key === 'pending' && !total && show !== key) return '';
			return `<li><a href="${esc(url(key === 'sale' ? other : { ...other, show: key }))}"${show === key ? ' aria-current="page"' : ''}>${text} <span>${number(total)}</span></a></li>`;
		});
		return `<nav class="benoit-search-tabs" aria-label="What to show"><ul>${items.join('')}</ul></nav>`;
	};

	const nothing = (filters, total) => {
		if (total) return `<p class="benoit-search-empty"><a href="${esc(url(omit(filters, ['pg'])))}">Back to the first page</a></p>`; // A page after the last one.
		return `<div class="benoit-search-empty"><p>${chips(filters).length > 1 ? 'Remove a filter above, or tell us what you want and we will look for it.' : 'Nothing on this site fits right now. Tell us what you want and we will look for it.'}</p></div>`;
	};

	const pages = (filters, total, size) => {
		const last = Math.ceil(total / size);
		const page = filters.pg ?? 1;
		if (last < 2 || page > last) return '';
		const link = (to, text, more = '') => `<a href="${esc(url({ ...omit(filters, ['pg']), ...(to > 1 ? { pg: to } : {}) }))}"${more}>${text}</a>`;
		const numbers = Array.from({ length: last }, (_, i) => i + 1).map((i) => {
			if (i === 1 || i === last || Math.abs(i - page) < 2) return `<li>${link(i, `<span class="screen-reader-text">Page </span>${i}`, i === page ? ' aria-current="page"' : '')}</li>`;
			return Math.abs(i - page) === 2 ? '<li aria-hidden="true">…</li>' : '';
		});
		return `<nav class="benoit-search-pages" aria-label="Pages of homes">${page > 1 ? link(page - 1, 'Previous', ' rel="prev"') : ''}<ul>${numbers.join('')}</ul>${page < last ? link(page + 1, 'Next', ' rel="next"') : ''}</nav>`;
	};

	const results = (filters) => {
		const show = filters.show ?? 'sale';
		const view = filters.view ?? 'photos';
		const sort = filters.sort ?? standardSort(show);
		const size = view === 'map' ? MAP_LIMIT : PER_PAGE;
		const found = find({ ...filters, show, sort }, size, ((filters.pg ?? 1) - 1) * size);
		const rest = omit(filters, ['pg']);
		const saved = omit(rest, ['view', 'sort']);
		const orders = Object.entries(SORT).filter(([key]) => !((key === 'soon' && show !== 'open') || (key === 'sold' && show !== 'sold') || (key === 'new' && show === 'sold')));
		const inUse = chips(filters);
		let list = nothing(filters, found.total);
		if (found.homes.length) list = view === 'map' ? mapView(found.homes, filters) : (view === 'list' ? table(found.homes) : cards(found.homes, 3));
		return [
			`<div class="benoit-results" id="results" data-benoit-results>${tabs(filters)}`,
			`<div class="benoit-search-bar"><h2 class="benoit-search-count" tabindex="-1">${esc(describe(filters, found.total))}</h2>`,
			`<p class="benoit-search-sort"><label for="search-sort">Sort by</label><select id="search-sort" name="sort" form="search-form">${orders.map(([key, text]) => `<option value="${key}"${sort === key ? " selected='selected'" : ''}>${text}</option>`).join('')}</select></p>`,
			`<ul class="benoit-search-view" aria-label="How to show the homes">${Object.entries(VIEW).map(([key, text]) => `<li><a href="${esc(url({ ...omit(rest, ['view']), ...(key === 'photos' ? {} : { view: key }) }))}"${view === key ? ' aria-current="true"' : ''} rel="nofollow">${text}</a></li>`).join('')}</ul>`,
			`<button type="button" class="benoit-save-search" data-benoit-save-search="${esc(url(saved))}" data-title="${esc(title(saved))}" aria-pressed="false" hidden>Save this search</button></div>`,
			inUse.length ? `<ul class="benoit-search-chips" aria-label="Filters in use">${inUse.map((chip) => `<li><a href="${esc(chip.url)}" rel="nofollow"><span class="screen-reader-text">Remove </span>${esc(chip.text)}</a></li>`).join('')}<li><a class="is-all" href="${esc(url(pick(filters, ['show', 'view'])))}" rel="nofollow">Clear all</a></li></ul>` : '',
			`${list}${pages(filters, found.total, size)}${notice(found.homes)}</div>`,
		].join('');
	};

	/** The links below the results. Without a town: the other towns, and on /listings/ itself the text of that page. */
	const more = (filters, main) => {
		const town = filters.town?.length === 1 ? townBy(filters.town[0]) : null;
		const links = (heading, list) => `<section><h2>${esc(heading)}</h2><ul class="link-list">${list.map((one) => `<li><a href="${esc(one.url)}">${esc(one.name)}</a></li>`).join('')}</ul></section>`;
		const text = main && listings.text.trim() ? `<div class="text">${listings.text}</div>` : '';
		if (!town) return links('By town', towns.map(({ name, slug: one }) => ({ name, url: url({ town: [one] }) }))) + text;
		const ready = [{}, ...Object.values(VIEWS).map(([key, value]) => ({ [key]: value }))]
			.filter((view) => count({ show: 'sale', ...view, town: [town.slug] }))
			.map((view) => ({ name: describe(view), url: url({ ...view, town: [town.slug] }) }));
		return links(`More in ${town.name}`, [...ready, { name: `Prices, taxes and transit in ${town.name}`, url: town.url }]) + (town.areas.length ? links(`${town.name} by neighborhood`, town.areas) : '') + text;
	};

	/** Everything on the page of a search that settle() has led to: title, head, form, results and more. Null for an unknown address. */
	const page = (address) => {
		const { parts, values } = split(address);
		const start = fixed(parts);
		if (!start) return null;
		const filters = read({ ...values, ...start });
		const main = !parts.length;
		const town = start.town && townBy(start.town[0]);
		const heading = main && !Object.keys(omit(filters, ['pg'])).length ? listings.heading : describe(main ? filters : start);
		const onPage = filters.pg > 1 ? `, page ${filters.pg}` : '';
		const name = main ? listings.title : `${heading}${town ? ', MA' : ''}`;
		const full = `${name}${onPage} | ${data.short_name}`;
		const trail = [['Home', `${base}/`], ['Listings', `${base}/listings/`], ...(town && parts.length > 1 ? [[town.name, url({ town: start.town })]] : [])];
		return {
			filters,
			title: main || [...full].length > 65 ? `${name}${onPage}` : full,
			head: `<header class="page-head boards"><div class="wrap"><div class="page-head-text">${main ? '' : `<nav class="trail" aria-label="Breadcrumb"><ol>${trail.map(([text, link]) => `<li><a href="${esc(link)}">${esc(text)}</a></li>`).join('')}</ol></nav>`}<h1>${esc(heading)}</h1>${main ? `<p class="lead">${esc(listings.lead)}</p>` : ''}</div></div></header>`,
			form: form(filters),
			results: results(filters),
			more: more(filters, main),
		};
	};

	/* ---------- Saved homes: Benoit_Visitors and my-homes.php ---------- */

	/** Homes for a list of refs, in the order of the list. */
	const many = (refs) => [...new Set(refs)].map((ref) => homes.find((home) => home.ref === ref)).filter(Boolean);

	/** What the server answers to /homes?refs= */
	const answer = (refs) => {
		const found = many(refs);
		return { homes: found.map(({ ref }) => ref), html: cards(found) + notice(found), live: true };
	};

	/** The page of someone who has a list: { email, updates, homes (refs), searches (addresses) }. */
	const myHomes = (list) => {
		const button = (what, label, item = '') => `<form data-list="${what}"><input type="hidden" name="item" value="${esc(item)}"><button type="submit">${label}</button></form>`;
		const found = many(list.homes);
		const searches = list.searches.map((address) => {
			const { parts, values } = split(address);
			const filters = read({ ...values, ...fixed(parts) });
			const total = count({ show: 'sale', ...filters });
			const text = esc(title(filters));
			return `<li><a href="${esc(address)}"><strong>${text}</strong> <span>${total === 1 ? '1 home now' : `${total ? number(total) : 'No'} homes now`}</span></a> ${button('drop_search', `Remove<span class="screen-reader-text"> ${text}</span>`, address)}</li>`;
		});
		return [
			`<section><h2>Homes</h2>${found.length ? cards(found, 3) + notice(found) : `<p>No homes yet. <a href="${base}/listings/">Look at what is for sale</a> and tap the heart on the ones you like.</p>`}</section>`,
			`<section><h2>Searches</h2>${searches.length ? `<ul class="my-searches">${searches.join('')}</ul>` : `<p>No searches yet. Set the filters on the <a href="${base}/listings/">search page</a>, then choose “Save this search”.</p>`}</section>`,
			`<section class="my-settings"><h2>Your settings</h2><p>${list.updates ? `We write to ${esc(list.email)} in the morning when a saved home changes or a new one fits a saved search.` : `Emails to ${esc(list.email)} are off.`}</p>`,
			`<div class="my-buttons">${button('updates', list.updates ? 'Stop the emails' : 'Turn the emails on')}${button('out', 'Sign out everywhere')}${button('delete', 'Delete my list')}</div></section>`,
		].join('');
	};

	return { settle, page, answer, myHomes };
};
