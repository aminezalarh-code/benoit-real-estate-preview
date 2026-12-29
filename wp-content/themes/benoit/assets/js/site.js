/* Menu, rows that scroll sideways, quick forms in a window, and tracking of calls, texts and WhatsApp. */
( () => {
	'use strict';

	/* ---------- Menu on phones and tablets ---------- */

	const button = document.querySelector( '.menu-button' );
	const header = document.querySelector( '.site-header' );
	if ( button ) {
		const toggle = ( open ) => {
			header.classList.toggle( 'is-open', open );
			document.documentElement.classList.toggle( 'menu-open', open );
			button.setAttribute( 'aria-expanded', String( open ) );
			button.textContent = open ? 'Close' : 'Menu';
		};
		button.addEventListener( 'click', () => toggle( button.getAttribute( 'aria-expanded' ) !== 'true' ) );
		document.addEventListener( 'keydown', ( event ) => {
			if ( event.key === 'Escape' && header.classList.contains( 'is-open' ) ) {
				toggle( false );
				button.focus();
			}
		} );
		matchMedia( '(min-width: 1200px)' ).addEventListener( 'change', () => {
			toggle( false );
			openItem( null );
		} );
	}

	/* ---------- The menu lies on the top of the page. It stays while the page scrolls, on its own ground then ---------- */

	const page = document.querySelector( '#content' );
	if ( header && page ) {
		const settle = () => header.classList.toggle( 'is-stuck', page.getBoundingClientRect().top < -16 );
		header.classList.add( 'can-stick' );
		addEventListener( 'scroll', settle, { passive: true } );
		settle();
	}

	/* ---------- Pages under a menu item: with the pointer, the arrow or the keyboard ---------- */

	const items = [ ...document.querySelectorAll( '.site-menu > .menu-item-has-children' ) ];
	const wide = matchMedia( '(min-width: 1200px)' );
	const openItem = ( item, open = true ) => {
		items.forEach( ( other ) => {
			// On phones several lists may be open at once.
			const on = other === item ? open : ( wide.matches || ! item ? false : other.classList.contains( 'is-open' ) );
			other.classList.toggle( 'is-open', on );
			other.querySelector( '.menu-more' ).setAttribute( 'aria-expanded', String( on ) );
		} );
	};
	items.forEach( ( item ) => {
		let timer;
		const byMouse = ( run ) => ( event ) => {
			if ( event.pointerType === 'mouse' && wide.matches ) {
				clearTimeout( timer );
				run();
			}
		};
		item.addEventListener( 'pointerenter', byMouse( () => openItem( item ) ) );
		// A short wait, so that a pointer that slips off for a moment does not close the list.
		item.addEventListener( 'pointerleave', byMouse( () => ( timer = setTimeout( () => openItem( item, false ), 220 ) ) ) );
		item.querySelector( '.menu-more' ).addEventListener( 'click', ( event ) => {
			const mouse = wide.matches && event.pointerType === 'mouse'; // The pointer has opened it already.
			openItem( item, mouse || ! item.classList.contains( 'is-open' ) );
		} );
		item.addEventListener( 'focusout', ( event ) => {
			if ( wide.matches && ! item.contains( event.relatedTarget ) ) {
				openItem( item, false );
			}
		} );
		item.addEventListener( 'keydown', ( event ) => {
			if ( event.key === 'Escape' && item.classList.contains( 'is-open' ) && wide.matches ) {
				event.stopPropagation();
				const inside = item.querySelector( '.sub-menu' ).contains( document.activeElement );
				openItem( item, false );
				if ( inside ) {
					item.querySelector( '.menu-more' ).focus();
				}
			}
		} );
	} );
	document.addEventListener( 'keydown', ( event ) => event.key === 'Escape' && wide.matches && openItem( null ) );

	/* ---------- Rows that scroll sideways get two buttons ---------- */

	document.querySelectorAll( '[data-row]' ).forEach( ( box ) => {
		const row = box.querySelector( 'ul' );
		const buttons = [ -1, 1 ].map( ( way ) => {
			const button = document.createElement( 'button' );
			button.type = 'button';
			button.setAttribute( 'aria-label', way < 0 ? 'Back' : 'Next' );
			button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5.500 6.500 6.500L9 18.500"/></svg>';
			button.addEventListener( 'click', () => row.scrollBy( { left: way * row.clientWidth * 0.85, behavior: matchMedia( '(prefers-reduced-motion: reduce)' ).matches ? 'instant' : 'smooth' } ) );
			return button;
		} );
		const bar = document.createElement( 'div' );
		bar.className = 'row-buttons';
		bar.append( ...buttons );
		box.prepend( bar );
		const check = () => {
			const rest = row.scrollWidth - row.clientWidth;
			bar.hidden = rest < 8;
			// Not switched off, because the button in use would lose the focus.
			buttons[ 0 ].setAttribute( 'aria-disabled', String( row.scrollLeft < 8 ) );
			buttons[ 1 ].setAttribute( 'aria-disabled', String( row.scrollLeft > rest - 8 ) );
		};
		row.addEventListener( 'scroll', check, { passive: true } );
		new ResizeObserver( check ).observe( row );
	} );

	/* ---------- Quick forms open on top of the page. Without JavaScript the link opens its own page. ---------- */

	const windowBox = document.querySelector( '.quick-window' );
	const body = windowBox?.querySelector( '.quick-window-body' );
	const loaded = new Map();

	const load = async ( url ) => {
		if ( ! loaded.has( url ) ) {
			const response = await fetch( url, { credentials: 'same-origin' } );
			const page = new DOMParser().parseFromString( await response.text(), 'text/html' );
			const form = page.querySelector( '.benoit-form' );
			if ( ! form ) {
				throw new Error( 'No form' );
			}
			// The same form may already be on this page, so its names must stay unique.
			form.id += '-window';
			form.querySelectorAll( '[id]' ).forEach( ( node ) => ( node.id += '-window' ) );
			form.querySelectorAll( '[for]' ).forEach( ( node ) => ( node.htmlFor += '-window' ) );
			form.querySelectorAll( '[aria-describedby]' ).forEach( ( node ) => node.setAttribute( 'aria-describedby', `${ node.getAttribute( 'aria-describedby' ) }-window` ) );
			const title = form.querySelector( 'h1' );
			if ( title ) {
				const smaller = document.createElement( 'h2' );
				smaller.className = title.className;
				smaller.textContent = title.textContent;
				title.replaceWith( smaller );
			}
			loaded.set( url, form );
		}
		return loaded.get( url );
	};

	if ( windowBox?.showModal ) {
		document.addEventListener( 'click', async ( event ) => {
			const link = event.target.closest( 'a[data-quick]' );
			if ( ! link || event.metaKey || event.ctrlKey || event.shiftKey ) {
				return;
			}
			event.preventDefault();
			link.setAttribute( 'aria-busy', 'true' );
			try {
				const form = await load( link.href );
				body.replaceChildren( form );
				window.benoitSetUpForms?.( body );
				windowBox.showModal();
				windowBox.scrollTop = 0;
				form.querySelector( 'input:not([type="hidden"]):not([tabindex="-1"]), .benoit-thanks' )?.focus( { preventScroll: true } );
			} catch {
				location.href = link.href;
			} finally {
				link.removeAttribute( 'aria-busy' );
			}
		} );
		// A tap outside the window closes it. Its own margin and text selected with the mouse do not.
		const outside = ( event ) => {
			const box = windowBox.getBoundingClientRect();
			return event.target === windowBox && ( event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom );
		};
		let pressed = false;
		windowBox.addEventListener( 'pointerdown', ( event ) => ( pressed = outside( event ) ) );
		windowBox.addEventListener( 'click', ( event ) => {
			if ( pressed && outside( event ) ) {
				windowBox.close();
			}
		} );
		// After a message is sent, the next one starts with an empty form.
		windowBox.addEventListener( 'close', () => {
			if ( body.querySelector( '.is-sent' ) ) {
				loaded.clear();
			}
		} );
	}

	/* ---------- Tell analytics about calls, texts and WhatsApp, when it is switched on ---------- */

	document.addEventListener( 'click', ( event ) => {
		const link = event.target.closest( 'a[href^="tel:"], a[href^="sms:"], a[href^="https://wa.me/"]' );
		if ( link && typeof window.gtag === 'function' ) {
			window.gtag( 'event', { 'tel:': 'click_to_call', 'sms:': 'click_to_text' }[ link.protocol ] ?? 'click_to_whatsapp' );
		}
	} );
} )();
