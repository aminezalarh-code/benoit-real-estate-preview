/**
 * The list of saved homes and searches, for the free online preview.
 *
 * On the website the list is in the database and opens with a link by email (Benoit_Visitors). The preview has neither, so the
 * list stays in this browser and the link is shown on the page. A cookie tells homes.js that a list is open, as on the website.
 */
const KEY = 'benoitPreview';
const COOKIE = 'benoit_has_list';
const MOST = 100;

const read = () => {
	try {
		return JSON.parse(localStorage.getItem(KEY)) ?? {};
	} catch {
		return {};
	}
};

const write = (state) => {
	try {
		localStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		// Without storage there is no list. Everything else works.
	}
};

const setCookie = (path, on) => (document.cookie = `${COOKIE}=${on ? 1 : ''}; path=${path}; max-age=${on ? 180 * 86400 : 0}; samesite=lax`);

const add = (items, item) => (items.includes(item) || items.length >= MOST ? items : [item, ...items]);
const refs = (text) => String(text ?? '').split(',').filter((ref) => /^[om][\w-]{1,79}$/.test(ref));

/** Path: the folder of the preview, so the cookie stays out of other sites on the same address. */
export const makeList = (path) => {
	/** The list that is open here: { email, updates, homes, searches }, or null. */
	const current = () => (new RegExp(`(?:^|;\\s*)${COOKIE}=1`).test(document.cookie) ? (read().list ?? null) : null);

	/** Someone signed up. The list is only made when they open the link. */
	const invite = ({ name, email, homes, search }) => write({ ...read(), link: { name, email: email.trim().toLowerCase(), homes: refs(homes), search } });

	/** Someone asked for their link again. True when there is a list for that address. */
	const remind = (email) => {
		const { list } = read();
		if (list?.email !== email.trim().toLowerCase()) return false;
		write({ list, link: { email: list.email } });
		return true;
	};

	const hasLink = () => Boolean(read().link);

	/** Opens the link. It opens the list again later, but adds nothing a second time, or homes that were taken off would come back. */
	const open = () => {
		const { list, link } = read();
		const mine = link && list?.email === link.email ? list : null;
		if (!mine && !link?.name) return false; // The list was deleted since then.
		const { email, homes = [], search } = link;
		const { updates, homes: before, searches } = mine ?? { updates: true, homes: [], searches: [] };
		write({ list: { email, updates, homes: [...homes].reverse().reduce(add, before), searches: search ? add(searches, search) : searches }, link: { email } });
		setCookie(path, true);
		return true;
	};

	/** What the script asks of /me: { save: 'm1,m2' }, { drop: 'm1' } or { search: address }. */
	const change = ({ save, drop, search }) => {
		const { list, link } = read();
		const homes = refs(save).reduce(add, list.homes).filter((ref) => !refs(drop).includes(ref));
		write({ list: { ...list, homes, searches: search ? add(list.searches, search) : list.searches }, link });
	};

	/** The buttons of the list. Returns the name of the message that follows. */
	const press = (what, item) => {
		const { list, link } = read();
		if (what === 'updates') {
			write({ list: { ...list, updates: !list.updates }, link });
			return list.updates ? 'stopped' : 'started';
		}
		if (what === 'drop_search') {
			write({ list: { ...list, searches: list.searches.filter((search) => search !== item) }, link });
			return 'dropped';
		}
		write(what === 'delete' ? {} : { list }); // Signing out ends the link too.
		setCookie(path, false);
		return what === 'delete' ? 'deleted' : 'out';
	};

	return { change, current, hasLink, invite, open, press, remind };
};
