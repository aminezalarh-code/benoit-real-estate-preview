/* Saved homes, sharing, photos and the home search. Loaded only on pages that show homes. */
( () => {
	'use strict';

	const core = window.benoitCore || {};
	const all = ( selector, root = document ) => [ ...root.querySelectorAll( selector ) ];

	/* ---------- Short messages at the bottom of the screen ---------- */

	const toast = document.querySelector( '[data-benoit-toast]' );
	let timer;
	if ( toast ) {
		toast.hidden = false; // Empty it cannot be seen. A screen reader only reads changes of a line that was there before.
	}
	const say = ( text, action, run ) => {
		if ( ! toast ) {
			return;
		}
		toast.replaceChildren( text );
		if ( action ) {
			const button = document.createElement( 'button' );
			button.type = 'button';
			button.textContent = action;
			button.addEventListener( 'click', () => {
				toast.replaceChildren();
				run();
			} );
			toast.append( ' ', button );
		}
		const hide = () => {
			if ( toast.matches( ':hover, :focus-within' ) ) {
				timer = setTimeout( hide, 2000 );
			} else {
				toast.replaceChildren();
			}
		};
		clearTimeout( timer );
		timer = setTimeout( hide, action ? 9000 : 4000 );
	};

	/* ---------- The list. It lives in this browser until the visitor opens the link from our email. ---------- */

	const KEY = 'benoitHomes';
	let account = /(?:^|;\s*)benoit_has_list=1/.test( document.cookie );
	let homes = [];
	let searches = [];
	let mine = []; // Kept in this browser before the list was opened here.
	try {
		const kept = JSON.parse( localStorage.getItem( KEY ) ) || {};
		// After signing out, the copy of the list must not stay behind on a shared computer.
		homes = kept.account && ! account ? [] : [ ...( kept.homes || [] ) ].filter( ( ref ) => typeof ref === 'string' );
		mine = account && ! kept.account ? homes : [];
	} catch {
		// Private window: the list lasts as long as the page.
	}

	const show = ( root = document ) => {
		all( '[data-benoit-save]', root ).forEach( ( button ) => {
			const on = homes.includes( button.dataset.benoitSave );
			button.hidden = false;
			button.setAttribute( 'aria-pressed', String( on ) );
			if ( button.classList.contains( 'has-text' ) ) {
				button.querySelector( 'span' ).textContent = on ? 'Saved' : 'Save';
				button.setAttribute( 'aria-label', `${ on ? 'Saved' : 'Save' } ${ button.dataset.title }` );
			}
		} );
		all( '[data-benoit-save-search]', root ).forEach( ( button ) => {
			const on = searches.includes( button.dataset.benoitSaveSearch );
			button.hidden = false;
			button.setAttribute( 'aria-pressed', String( on ) );
			button.textContent = on ? 'Search saved' : 'Save this search';
		} );
		all( '[data-benoit-share], [data-benoit-print]', root ).forEach( ( button ) => ( button.hidden = false ) );
	};

	const keep = () => {
		try {
			localStorage.setItem( KEY, JSON.stringify( { homes, account } ) );
		} catch {
			// As above.
		}
		all( 'form[data-benoit-form="save"]' ).forEach( ( form ) => ( form.elements.homes.value = homes.join( ',' ) ) );
		window.benoitShowSaved?.();
		show();
	};

	/** Reads or changes the list on the server. Answers may arrive in another order, so only the one to the last question counts. */
	let asked = 0;
	const ask = async ( values ) => {
		const turn = ++asked;
		const response = await fetch( `${ core.api }me`, values ? { method: 'POST', body: new URLSearchParams( values ) } : { cache: 'no-store' } );
		if ( ! response.ok ) {
			throw new Error( `List: ${ response.status }` );
		}
		const state = await response.json();
		if ( turn !== asked ) {
			return;
		}
		if ( state.in ) {
			homes = state.homes;
			searches = state.searches;
			mine = [];
		} else if ( account ) { // Signed out in the meantime, here or on another device. Only homes that were never on the list stay.
			homes = mine;
			searches = [];
		}
		account = state.in;
		keep();
	};

	const toggle = async ( button ) => {
		const ref = button.dataset.benoitSave;
		const before = homes;
		const on = ! homes.includes( ref );
		homes = on ? [ ref, ...homes ] : homes.filter( ( item ) => item !== ref );
		keep();
		if ( ! account ) {
			say( on ? 'Saved on this device.' : 'Removed from your list.', on ? 'Keep it on all my devices' : '', () => openWindow() );
			return;
		}
		try {
			await ask( { [ on ? 'save' : 'drop' ]: ref } );
			if ( ! account && on ) {
				homes = [ ref, ...homes.filter( ( item ) => item !== ref ) ];
				keep();
				say( 'Saved on this device.', 'Keep it on all my devices', () => openWindow() );
				return;
			}
			say( on ? 'Saved to your list.' : 'Removed from your list.' );
		} catch {
			homes = before;
			keep();
			say( 'That did not work. Please try again.' );
		}
	};

	/* ---------- Window with the sign-up form ---------- */

	const box = document.querySelector( 'dialog[data-benoit-keep]' );
	const blank = box?.querySelector( '.benoit-form' ).cloneNode( true );
	const openWindow = ( search = '' ) => {
		if ( ! box?.showModal ) {
			location.href = core.list;
			return;
		}
		if ( box.querySelector( '.is-sent' ) ) { // The next list needs an empty form.
			const fresh = blank.cloneNode( true );
			delete fresh.querySelector( 'form' ).dataset.ready;
			box.querySelector( '.benoit-form' ).replaceWith( fresh );
			window.benoitSetUpForms?.( box );
		}
		const form = box.querySelector( 'form' );
		form.elements.homes.value = homes.join( ',' );
		form.elements.search.value = search;
		box.showModal();
		box.scrollTop = 0;
	};
	if ( box ) {
		// A tap outside the window closes it. Text selected with the mouse does not.
		const outside = ( event ) => {
			const area = box.getBoundingClientRect();
			return event.target === box && ( event.clientX < area.left || event.clientX > area.right || event.clientY < area.top || event.clientY > area.bottom );
		};
		let pressed = false;
		box.addEventListener( 'pointerdown', ( event ) => ( pressed = outside( event ) ) );
		box.addEventListener( 'click', ( event ) => {
			if ( event.target.closest( '[data-close]' ) || ( pressed && outside( event ) ) ) {
				box.close();
			}
		} );
	}

	const saveSearch = async ( button ) => {
		const url = button.dataset.benoitSaveSearch;
		if ( ! account ) {
			openWindow( url );
			return;
		}
		if ( searches.includes( url ) ) {
			location.href = core.list;
			return;
		}
		try {
			await ask( { search: url } );
			if ( ! account ) {
				openWindow( url );
				return;
			}
			say( 'Search saved. We email you when a new home fits.', 'See my list', () => ( location.href = core.list ) );
		} catch {
			say( 'That did not work. Please try again.' );
		}
	};

	/* ---------- Sharing ---------- */

	const share = async ( button ) => {
		const { benoitShare: url, title } = button.dataset;
		if ( navigator.share && matchMedia( '(pointer: coarse)' ).matches ) {
			navigator.share( { title, url } ).catch( () => {} ); // Closed without sharing.
			return;
		}
		try {
			await navigator.clipboard.writeText( url );
			say( 'Link copied.' );
		} catch {
			say( url );
		}
	};

	document.addEventListener( 'click', ( event ) => {
		const button = event.target.closest( '[data-benoit-save], [data-benoit-save-search], [data-benoit-share], [data-benoit-print]' );
		if ( ! button ) {
			return;
		}
		if ( button.matches( '[data-benoit-save]' ) ) {
			toggle( button );
		} else if ( button.matches( '[data-benoit-save-search]' ) ) {
			saveSearch( button );
		} else if ( button.matches( '[data-benoit-share]' ) ) {
			share( button );
		} else {
			window.print();
		}
	} );

	/* ---------- The page with the list ---------- */

	const local = document.querySelector( '[data-benoit-local]' );
	const showLocal = async () => {
		const none = document.querySelector( '[data-benoit-local-none]' );
		none.hidden = homes.length > 0;
		if ( ! homes.length ) {
			local.replaceChildren();
			return;
		}
		try {
			const response = await fetch( `${ core.api }homes?refs=${ encodeURIComponent( homes.join( ',' ) ) }` );
			const found = await response.json();
			local.innerHTML = found.html;
			none.hidden = found.homes.length > 0;
			if ( found.live ) { // Homes that left the site since then are gone for good.
				homes = homes.filter( ( ref ) => found.homes.includes( ref ) );
			}
			keep();
		} catch {
			local.textContent = 'Your list could not be loaded. Please try again.';
		}
	};

	keep();
	if ( account ) {
		const pending = mine.join( ',' );
		ask( pending ? { save: pending } : null )
			.then( () => pending && document.querySelector( '.my-homes' ) && location.reload() )
			.catch( () => {} );
	} else if ( local ) {
		showLocal();
	}

	/* ---------- Photos of a home in a large window ---------- */

	const gallery = document.querySelector( '[data-benoit-photos]' );
	if ( gallery && window.HTMLDialogElement ) {
		const links = all( 'a', gallery );
		const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5.500 6.500 6.500L9 18.500"/></svg>';
		let viewer = null;
		let row = null;
		let rest = 0;
		let now = 0; // The photo in view, or the one that is moving into view.
		const count = () => {
			viewer.querySelector( '[data-count]' ).textContent = `${ now + 1 } of ${ links.length }`;
			// Not switched off, because a button that is switched off loses the focus, and then the arrow keys do nothing.
			viewer.querySelector( '[data-go="-1"]' ).setAttribute( 'aria-disabled', String( now === 0 ) );
			viewer.querySelector( '[data-go="1"]' ).setAttribute( 'aria-disabled', String( now === links.length - 1 ) );
		};
		const go = ( index, smooth = ! matchMedia( '(prefers-reduced-motion: reduce)' ).matches ) => {
			now = Math.max( 0, Math.min( links.length - 1, index ) );
			row.scrollTo( { left: now * row.clientWidth, behavior: smooth ? 'smooth' : 'instant' } );
			count();
		};
		const build = () => {
			viewer = document.createElement( 'dialog' );
			viewer.className = 'benoit-photos';
			viewer.setAttribute( 'aria-label', 'Photos' );
			viewer.innerHTML = `<div class="benoit-photos-row"></div><p class="benoit-photos-bar"><button type="button" class="is-back" data-go="-1" aria-label="Previous photo">${ arrow }</button><span data-count aria-live="polite"></span><button type="button" data-go="1" aria-label="Next photo">${ arrow }</button><button type="button" class="is-close" data-close aria-label="Close the photos">×</button></p>`;
			row = viewer.firstElementChild;
			links.forEach( ( link ) => {
				const image = new Image();
				image.loading = 'lazy';
				image.alt = link.querySelector( 'img' ).alt;
				image.src = link.href;
				row.append( image );
			} );
			viewer.addEventListener( 'click', ( event ) => {
				const button = event.target.closest( 'button' );
				if ( event.target === row || event.target === viewer || button?.matches( '[data-close]' ) ) {
					viewer.close();
				} else if ( button ) {
					go( now + Number( button.dataset.go ) );
				}
			} );
			viewer.addEventListener( 'keydown', ( event ) => {
				const step = { ArrowLeft: -1, ArrowRight: 1 }[ event.key ];
				if ( step ) {
					event.preventDefault();
					go( now + step );
				}
			} );
			// After a swipe.
			row.addEventListener( 'scroll', () => {
				clearTimeout( rest );
				rest = setTimeout( () => {
					now = Math.round( row.scrollLeft / Math.max( 1, row.clientWidth ) );
					count();
				}, 120 );
			}, { passive: true } );
			document.body.append( viewer );
		};
		gallery.addEventListener( 'click', ( event ) => {
			const link = event.target.closest( 'a, .gallery-more' );
			if ( ! link || event.metaKey || event.ctrlKey || event.shiftKey ) {
				return;
			}
			event.preventDefault();
			if ( ! viewer ) {
				build();
			}
			viewer.showModal();
			go( links.indexOf( link ), false ); // "See all" starts with the first.
		} );
	}

	/* ---------- Search: results change without a new page ---------- */

	const search = document.querySelector( '[data-benoit-search]' );
	if ( search ) {
		const said = search.querySelector( '[data-benoit-said]' );
		const form = () => document.getElementById( 'search-form' );
		const results = () => search.querySelector( '[data-benoit-results]' );
		let stop = null;

		/** Shows the search behind an address. The filters are only replaced when they did not start the search. */
		const load = async ( url, { fromForm = false, back = false } = {} ) => {
			stop?.abort();
			stop = new AbortController();
			results().setAttribute( 'aria-busy', 'true' );
			let page;
			let address;
			try {
				const response = await fetch( url, { signal: stop.signal, credentials: 'same-origin' } );
				page = new DOMParser().parseFromString( await response.text(), 'text/html' );
				address = response.url;
			} catch ( error ) {
				if ( error.name !== 'AbortError' ) {
					location.href = url;
				}
				return;
			}
			const next = page.querySelector( '[data-benoit-results]' );
			if ( ! next ) { // An MLS number leads to the home itself.
				location.href = address;
				return;
			}
			results().replaceWith( document.adoptNode( next ) );
			all( '[data-benoit-swap]' ).forEach( ( part ) => {
				const other = page.querySelector( `[data-benoit-swap="${ part.dataset.benoitSwap }"]` );
				if ( other ) {
					part.replaceWith( document.adoptNode( other ) );
				}
			} );
			const fresh = page.getElementById( 'search-form' );
			if ( fromForm ) {
				all( '[data-filter]', fresh ).forEach( ( filter ) => {
					form().querySelector( `[data-filter="${ filter.dataset.filter }"] [data-chosen]` ).textContent = filter.querySelector( '[data-chosen]' ).textContent;
				} );
			} else if ( fresh ) {
				form().replaceWith( document.adoptNode( fresh ) );
				setUpForm();
			}
			document.title = page.title;
			if ( ! back && address !== location.href ) {
				history.pushState( null, '', address );
			}
			show( search );
			said.textContent = results().querySelector( '.benoit-search-count' ).textContent;
			document.dispatchEvent( new CustomEvent( 'benoit:homes' ) );
			if ( ! fromForm && ! back ) {
				results().querySelector( '.benoit-search-count' ).focus( { preventScroll: true } );
				results().scrollIntoView( { block: 'start' } );
			}
		};

		const loadForm = () => {
			const values = [ ...new FormData( form() ) ].filter( ( [ , value ] ) => value !== '' );
			load( `${ form().action }?${ new URLSearchParams( values ) }`, { fromForm: true } );
		};

		const closeOthers = ( except ) => {
			if ( matchMedia( '(min-width: 900px)' ).matches ) {
				all( 'details[open]', form() ).forEach( ( filter ) => ( filter.open = filter === except ) );
			}
		};

		const setUpForm = () => {
			const button = form().querySelector( '.benoit-search-toggle' );
			button.hidden = false;
			button.addEventListener( 'click', () => {
				const open = button.getAttribute( 'aria-expanded' ) !== 'true';
				button.setAttribute( 'aria-expanded', String( open ) );
				form().classList.toggle( 'is-open', open );
			} );
			form().classList.add( 'is-ready' );
			form().addEventListener( 'submit', ( event ) => {
				event.preventDefault();
				document.activeElement?.blur?.(); // Puts the keyboard of a phone away.
				closeOthers( null );
				loadForm();
			} );
			all( 'details', form() ).forEach( ( filter ) => filter.addEventListener( 'toggle', () => filter.open && closeOthers( filter ) ) );
		};
		setUpForm();

		search.addEventListener( 'change', ( event ) => {
			if ( event.target.matches( 'select, input[type="checkbox"]' ) ) {
				if ( event.target.name === 'near' && event.target.value ) { // The neighborhood brings its own town.
					all( 'input[name="town[]"]', form() ).forEach( ( input ) => ( input.checked = input.value === event.target.value.split( '/' )[ 0 ] ) );
				} else if ( event.target.name === 'town[]' ) {
					form().elements.near.value = '';
				}
				loadForm();
			}
		} );
		search.addEventListener( 'click', ( event ) => {
			const link = event.target.closest( '.benoit-search-tabs a, .benoit-search-view a, .benoit-search-chips a, .benoit-search-pages a, .benoit-search-empty a' );
			if ( link && ! event.metaKey && ! event.ctrlKey && ! event.shiftKey ) {
				event.preventDefault();
				load( link.href );
			}
		} );
		document.addEventListener( 'click', ( event ) => {
			if ( ! event.target.closest( '.benoit-filter' ) ) {
				closeOthers( null );
			}
		} );
		document.addEventListener( 'keydown', ( event ) => {
			const open = event.key === 'Escape' && form().querySelector( 'details[open]' );
			if ( open ) {
				open.open = false;
				open.querySelector( 'summary' ).focus();
			}
		} );
		addEventListener( 'popstate', () => load( location.href, { back: true } ) );
	}

	window.benoitShowHomes = show;
} )();
