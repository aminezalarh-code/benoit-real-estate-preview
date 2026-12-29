/**
 * The chatbot. Loaded when a visitor opens it for the first time (see the end of benoit.js).
 *
 * It looks for words it knows. The answers come from content/chat.php through the address /wp-json/benoit/v1/chat.
 * Nothing that a visitor types is sent. The questions stay in this browser tab, so the chat goes on on the next page.
 */
const KEEP = 'benoit-chat';
const FIRST = [ 'sale', 'rent', 'worth', 'manage', 'tenant', 'person' ];
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Property types and kinds of search, and the words for them. The first that fits counts. */
const TYPES = [
	[ 'multi', 'multi-family homes', /\b(?:multi ?famil\w+|(?:two|2|three|3|four|4) famil\w+|triple deckers?|duplex\w*)\b/ ],
	[ 'single', 'single-family homes', /\b(?:single famil\w+|houses?)\b/ ],
	[ 'condo', 'condos', /\bcondo(?:s|minium\w*)?\b/ ],
	[ 'land', 'land', /\b(?:land|lots?)\b/ ],
	[ 'commercial', 'commercial properties', /\bcommercial\b/ ],
];
const SHOW = [
	[ 'open', 'with an open house', /\bopen houses?\b/ ],
	[ 'sold', 'sold recently', /\b(?:recently sold|sold)\b/ ],
	[ 'rent', 'for rent', /\b(?:for rent|rentals?|to rent|apartments?|apts?|studios?|a month|per month|monthly)\b/ ],
];

const plain = ( text ) => ` ${ text.toLowerCase().replace( /[’']/g, '' ).replace( /[^a-z0-9$.,]+/g, ' ' ).replace( /[.,](?!\d)/g, ' ' ).replace( /(\d),(?=\d{3})/g, '$1' ).replace( /\s+/g, ' ' ).trim() } `;
const money = ( value ) => `$${ value.toLocaleString( 'en-US' ) }`;

/** "two bed*!" becomes a pattern and the points it is worth. */
const readWords = ( list ) => list.split( ',' ).map( ( entry ) => {
	const [ , phrase, mark ] = entry.trim().match( /^(.*?)([!~]?)$/ );
	const words = phrase.split( ' ' ).map( ( word ) => plain( word ).trim() + ( word.endsWith( '*' ) ? '[a-z0-9]*' : '' ) );
	return [ new RegExp( ` ${ words.join( ' ' ) } ` ), mark === '~' ? 1 : words.length * 3 + ( mark ? 12 : 2 ) ];
} );

/* ---------- Understanding a search such as "2 bed condo in Somerville under 800k" ---------- */

const readPrice = ( text, renting ) => {
	const UNIT = '\\$? ?(\\d+(?:\\.\\d+)?) ?(k|m|mil|million|thousand)?(?= )(?! (?:bed|bath|br |family|families|unit))';
	const worth = ( number, unit ) => {
		const value = number * ( { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6 }[ unit ] ?? 1 );
		return Math.round( ! unit && ! renting && value >= 100 && value < 1000 ? value * 1000 : value );
	};
	const real = ( value ) => ( value >= 300 ? value : 0 );
	const find = ( start ) => {
		const part = text.match( new RegExp( `${ start } ${ UNIT }` ) );
		return part ? real( worth( part[ 1 ], part[ 2 ] ) ) : 0;
	};
	const both = text.match( new RegExp( ` (?:between|from)? ?${ UNIT } (?:and|to) ${ UNIT }` ) );
	if ( both ) {
		const high = real( worth( both[ 3 ], both[ 4 ] ) );
		const low = real( worth( both[ 1 ], both[ 2 ] ?? ( high >= 1000 && both[ 1 ] < 1000 ? both[ 4 ] : undefined ) ) );
		if ( low && high ) {
			return { min: Math.min( low, high ), max: Math.max( low, high ) };
		}
	}
	const max = find( ' (?:under|below|less than|up to|max|maximum|at most|no more than|within|around|about|budget|budget is|budget of|for)' );
	const min = find( ' (?:over|above|more than|at least|from|min|minimum|starting at)' );
	const alone = text.match( / \$ ?(\d+(?:\.\d+)?) ?(k|m|mil|million)? | (\d+(?:\.\d+)?) ?(k|m|mil|million) / );
	return { min, max: max || ( ! min && alone ? real( worth( alone[ 1 ] ?? alone[ 3 ], alone[ 2 ] ?? alone[ 4 ] ) ) : 0 ) };
};

export const readSearch = ( question, { towns, areas } ) => {
	let text = plain( question );
	const search = { points: 0 };
	const show = SHOW.find( ( [ , , words ] ) => words.test( text ) );
	if ( show?.[ 0 ] === 'open' ) {
		text = text.replace( show[ 2 ], ' ' ); // Not a house that is open, but a home of any type.
	}
	const type = TYPES.find( ( [ , , words ] ) => words.test( text ) );
	if ( type ) {
		search.type = type[ 0 ];
		search.noun = type[ 1 ];
		text = text.replace( type[ 2 ], ' ' );
	}
	if ( show || / rent(?:ing)? /.test( text ) ) {
		[ search.show, search.kind ] = show ?? SHOW[ 2 ];
	}
	const count = ( words ) => {
		const part = text.match( new RegExp( ` (\\d+(?:\\.5)?|${ Object.keys( NUMBERS ).join( '|' ) })\\+? ?(?:or more )?(?:${ words }) ` ) );
		return part ? NUMBERS[ part[ 1 ] ] ?? Number( part[ 1 ] ) : 0;
	};
	search.beds = Math.floor( count( 'bed|beds|bedroom|bedrooms|br|bd|bdrm' ) );
	search.baths = count( 'bath|baths|bathroom|bathrooms|ba' );
	Object.assign( search, readPrice( text, search.show === 'rent' ) );
	// Nobody sells a home for $3,000.
	if ( ! search.show && search.max && search.max < 20000 ) {
		[ search.show, search.kind ] = SHOW[ 2 ];
	}
	const area = areas.find( ( [ name ] ) => name.split( ' and ' ).concat( name ).some( ( part ) => text.includes( plain( part ) ) ) );
	const found = area ? towns.filter( ( [ , slug ] ) => slug === area[ 1 ] ) : towns.filter( ( [ name ] ) => text.includes( plain( name ) ) );
	search.towns = found;
	search.area = area;
	const noun = / (?:homes?|listings?|propert(?:y|ies)|for sale|places?|buildings?) /.test( text );
	search.points = ( search.beds ? 5 : 0 ) + ( search.baths ? 4 : 0 ) + ( search.max || search.min ? 5 : 0 ) + ( type ? 4 : 0 ) + ( show ? 4 : 0 ) + ( noun ? 4 : 0 );
	return search;
};

const searchAddress = ( listings, { type, show, beds, baths, min, max, towns, area } ) => {
	const values = { town: towns.map( ( [ , slug ] ) => slug ).join( ',' ), area: area?.[ 2 ], type, min, max, beds, baths, show };
	const query = Object.entries( values ).filter( ( [ , value ] ) => value ).map( ( [ key, value ] ) => `${ key }=${ value }` );
	return listings + ( query.length ? `?${ query.join( '&' ) }` : '' );
};

const describe = ( { noun = 'homes', show, kind = 'for sale', beds, baths, min, max, towns, area } ) => {
	const names = towns.map( ( [ name ] ) => name );
	const place = area ? `${ area[ 0 ] }, ${ names[ 0 ] }` : names.length > 1 ? `${ names.slice( 0, -1 ).join( ', ' ) } and ${ names.at( -1 ) }` : names[ 0 ];
	const rooms = [ beds && `${ beds } bedroom${ beds === 1 ? '' : 's' }`, baths && `${ baths } bath${ baths === 1 ? '' : 's' }` ].filter( Boolean );
	const price = min && max ? `from ${ money( min ) } to ${ money( max ) }` : max ? `up to ${ money( max ) }` : min ? `from ${ money( min ) }` : '';
	const what = [ noun, kind, place && `in ${ place }`, rooms.length && `with at least ${ rooms.join( ' and ' ) }` ].filter( Boolean ).join( ' ' );
	return price ? `${ what }, ${ price }${ show === 'rent' ? ' a month' : '' }` : what;
};

/* ---------- Finding the answer ---------- */

export const makeAnswers = ( known ) => {
	const byId = new Map( known.topics.map( ( topic ) => [ topic.id, topic ] ) );
	const patterns = known.topics.map( ( { id, words } ) => [ id, readWords( words ) ] );
	const link = ( id, i ) => byId.get( id ).links[ i ];

	const answer = ( question ) => {
		const text = plain( question );
		const number = text.match( / (?:mls )?(\d{8}) / );
		const street = text.match( / (\d+[a-z]? (?:[a-z]+ ){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|place|pl|court|ct|terrace|ter|way|parkway|pkwy|circle)) / );
		const lookUp = ( words ) => `${ known.listings }?q=${ encodeURIComponent( words ) }`;
		if ( number ) {
			return { say: 'I can look that number up in our listings.', links: [ [ `Find MLS ${ number[ 1 ] }`, lookUp( number[ 1 ] ) ] ], more: [ 'sale', 'person' ] };
		}

		// The best word counts in full, every other one a little.
		const best = patterns.map( ( [ id, words ] ) => {
			const hits = words.filter( ( [ pattern ] ) => pattern.test( text ) ).map( ( [ , points ] ) => points );
			return [ id, hits.length ? Math.max( ...hits ) + hits.length / 10 : 0 ];
		} ).reduce( ( top, next ) => ( next[ 1 ] > top[ 1 ] ? next : top ) );

		if ( street && best[ 1 ] < 12 ) {
			return { say: 'I can look for that address in our listings.', links: [ [ `Search for “${ street[ 1 ] }”`, lookUp( street[ 1 ] ) ] ], more: [ 'worth', 'person' ] };
		}
		const search = readSearch( question, known );
		if ( search.points && search.points + ( search.towns.length ? 4 : 2 ) >= best[ 1 ] ) {
			const renting = search.show === 'rent';
			return {
				say: `Here are ${ describe( search ) }. If nothing fits, tell us what you want and we will look for you.`,
				links: [ [ 'See these homes', searchAddress( known.listings, search ) ], link( renting ? 'rent' : 'buy', 1 ) ],
				more: renting ? [ 'fee', 'upfront', 'person' ] : [ 'calc', 'buy', 'person' ],
			};
		}
		if ( best[ 1 ] < 5 && search.towns.length ) {
			const [ name, , guide ] = search.towns[ 0 ];
			return {
				say: `What would you like to see in ${ search.area?.[ 0 ] ?? name }?`,
				links: [
					[ 'Homes for sale', searchAddress( known.listings, search ) ],
					[ 'Homes for rent', searchAddress( known.listings, { ...search, show: 'rent' } ) ],
					[ `Guide to ${ name }`, guide ],
				],
				more: [ 'market', 'taxes', 'person' ],
			};
		}
		if ( best[ 1 ] ) {
			return byId.get( best[ 0 ] );
		}
		return { say: `I do not have an answer to that. ${ byId.get( 'person' ).say }`, links: byId.get( 'person' ).links, more: [ 'sale', 'rent', 'worth' ] };
	};
	return { answer, byId };
};

/* ---------- The window ---------- */

const make = ( tag, props = {}, ...inside ) => {
	const node = Object.assign( document.createElement( tag ), props );
	node.append( ...inside );
	return node;
};
const icon = ( path ) => {
	const box = make( 'span' );
	box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ path }"/></svg>`;
	return box.firstChild;
};

const remember = {
	read: () => {
		try {
			return JSON.parse( sessionStorage.getItem( KEEP ) ) ?? [];
		} catch {
			return [];
		}
	},
	add: ( entry ) => {
		try {
			sessionStorage.setItem( KEEP, JSON.stringify( [ ...remember.read(), entry ].slice( -12 ) ) );
		} catch {
			// Private windows may refuse. The chat works without it.
		}
	},
};

export const start = async ( opener ) => {
	const response = await fetch( `${ window.benoitCore.api }chat` );
	if ( ! response.ok ) {
		throw new Error( 'No answers' );
	}
	const known = await response.json();
	const { answer, byId } = makeAnswers( known );
	const corner = opener.parentElement;

	const log = make( 'div', { className: 'benoit-chat-log', tabIndex: 0 } );
	log.setAttribute( 'role', 'log' );
	log.setAttribute( 'aria-label', 'Questions and answers' );
	const input = make( 'input', { type: 'text', name: 'question', autocomplete: 'off', maxLength: 200, placeholder: 'Type your question', enterKeyHint: 'send' } );
	input.setAttribute( 'aria-label', 'Your question' );
	const form = make( 'form', { className: 'benoit-chat-form' }, input, make( 'button', { type: 'submit' }, icon( 'M4 12h15M13 6l6 6-6 6' ), make( 'span', { className: 'screen-reader-text', textContent: 'Send' } ) ) );
	const close = make( 'button', { type: 'button', className: 'benoit-chat-close' }, icon( 'm6 6 12 12M18 6 6 18' ), make( 'span', { className: 'screen-reader-text', textContent: 'Close the chat' } ) );
	const box = make( 'div', { className: 'benoit-chat', id: 'benoit-chat-window', hidden: true, tabIndex: -1 },
		make( 'div', { className: 'benoit-chat-head' }, make( 'p', {}, make( 'strong', { textContent: 'How can we help?' } ), make( 'span', { textContent: 'Automatic answers, day and night' } ) ), close ),
		log, form );
	box.setAttribute( 'role', 'dialog' );
	box.setAttribute( 'aria-label', 'Chat' );
	opener.setAttribute( 'aria-controls', box.id );
	corner.append( box );

	const line = ( who, ...inside ) => {
		const node = make( 'div', { className: `benoit-chat-line is-${ who }` }, ...inside );
		log.append( node );
		return node;
	};
	const say = ( { say: text, links = [], more = [] }, questions = more ) => {
		log.querySelector( '.benoit-chat-more' )?.remove();
		const node = line( 'us', make( 'p', { textContent: text } ) );
		if ( links.length ) {
			node.append( make( 'ul', {}, ...links.map( ( [ name, href, kind ] ) => {
				const item = make( 'a', { href, textContent: name } );
				if ( kind ) {
					item.dataset.quick = '';
				}
				if ( href.startsWith( 'http' ) && new URL( href ).origin !== location.origin ) {
					item.rel = 'noopener';
					item.target = '_blank';
				}
				return make( 'li', {}, item );
			} ) ) );
		}
		const offered = questions.map( ( id ) => byId.get( id ) ).filter( ( topic ) => topic?.ask );
		if ( offered.length ) {
			log.append( make( 'div', { className: 'benoit-chat-more' }, ...offered.map( ( topic ) => {
				const button = make( 'button', { type: 'button', textContent: topic.ask } );
				button.addEventListener( 'click', () => ask( { id: topic.id } ) );
				return button;
			} ) ) );
		}
	};
	const put = ( entry ) => {
		const topic = byId.get( entry.id );
		const asked = line( 'you', make( 'p', {}, make( 'span', { className: 'screen-reader-text', textContent: 'You asked: ' } ), topic?.ask ?? entry.text ) );
		say( topic ?? answer( entry.text ) );
		return asked;
	};
	function ask( entry ) {
		remember.add( entry );
		const inside = log.contains( document.activeElement );
		const asked = put( entry );
		log.scrollTop = asked.offsetTop - 12;
		if ( inside ) {
			log.focus( { preventScroll: true } ); // The button that was used is gone.
		}
	}

	say( { say: 'Hi! Ask me about homes, prices, renting, selling or property management. I give ready-made answers, and I can connect you with a person.' }, FIRST );
	remember.read().filter( ( { id, text } ) => byId.has( id ) || typeof text === 'string' ).forEach( put );

	form.addEventListener( 'submit', ( event ) => {
		event.preventDefault();
		const text = input.value.trim();
		if ( text ) {
			input.value = '';
			ask( { text } );
		}
	} );

	// The keyboard of a phone covers the lower part of the page. The chat keeps to the part that can be seen.
	const seen = window.visualViewport;
	const fit = () => {
		box.style.setProperty( '--covered', `${ Math.max( 0, Math.round( innerHeight - seen.height - seen.offsetTop ) ) }px` );
		box.style.setProperty( '--seen', `${ Math.round( seen.height ) }px` );
	};
	const toggle = ( open = box.hidden ) => {
		box.hidden = ! open;
		corner.classList.toggle( 'is-open', open );
		opener.setAttribute( 'aria-expanded', String( open ) );
		for ( const name of [ 'resize', 'scroll' ] ) {
			seen?.[ open ? 'addEventListener' : 'removeEventListener' ]( name, fit );
		}
		if ( open ) {
			if ( seen ) {
				fit();
			}
			if ( log.querySelector( '.is-you' ) ) {
				log.scrollTop = [ ...log.querySelectorAll( '.is-you' ) ].at( -1 ).offsetTop - 12;
			}
			// On a phone the keyboard would hide the questions, so it waits for a tap.
			( matchMedia( '(hover: hover)' ).matches ? input : box ).focus( { preventScroll: true } );
		} else {
			opener.focus( { preventScroll: true } );
		}
	};
	close.addEventListener( 'click', () => toggle( false ) );
	corner.addEventListener( 'keydown', ( event ) => {
		if ( event.key === 'Escape' && ! box.hidden ) {
			event.stopPropagation();
			toggle( false );
		}
	} );
	return toggle;
};
