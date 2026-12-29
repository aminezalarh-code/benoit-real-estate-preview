/* Forms, calculators, charts and the chat. No libraries. */
( () => {
	'use strict';

	const core = window.benoitCore || {};
	const phone = core.phone || '';
	const all = ( selector, root = document ) => [ ...root.querySelectorAll( selector ) ];

	/* ---------- Where the visitor came from, kept for this visit only ---------- */

	const source = ( () => {
		try {
			const saved = sessionStorage.getItem( 'benoitSource' );
			if ( saved ) {
				return saved;
			}
			const query = new URLSearchParams( location.search );
			const campaign = [ 'utm_source', 'utm_medium', 'utm_campaign' ].map( ( key ) => query.get( key ) ).filter( Boolean ).join( ' / ' );
			const from = document.referrer && new URL( document.referrer ).host !== location.host ? new URL( document.referrer ).host : '';
			const text = `${ campaign || from || 'Direct visit' }, first page ${ location.pathname }`.slice( 0, 280 );
			sessionStorage.setItem( 'benoitSource', text );
			return text;
		} catch {
			return '';
		}
	} )();

	/* ---------- Forms ---------- */

	/** The token in the page is good for 30 days. Only a page from an old cache needs a new one. */
	const freshToken = async ( form ) => {
		const age = Date.now() / 1000 - parseInt( form.elements.token.value, 10 );
		if ( age < 20 * 86400 || form.dataset.fresh || ! core.api ) {
			return;
		}
		form.dataset.fresh = '1';
		try {
			const response = await fetch( `${ core.api }token`, { cache: 'no-store' } );
			const { token } = await response.json();
			if ( token ) {
				form.elements.token.value = token;
			}
		} catch {
			delete form.dataset.fresh;
		}
	};

	const clearErrors = ( form ) => {
		all( '[aria-invalid]', form ).forEach( ( input ) => {
			input.removeAttribute( 'aria-invalid' );
			input.removeAttribute( 'aria-errormessage' );
		} );
		all( '.benoit-field-error', form ).forEach( ( node ) => node.remove() );
		const box = form.querySelector( '.benoit-form-error' );
		box.hidden = true;
		box.textContent = '';
	};

	const showErrors = ( form, message, fields = {} ) => {
		let first = null;
		Object.entries( fields ).forEach( ( [ name, text ] ) => {
			const input = form.elements[ name ];
			if ( ! input ) {
				return;
			}
			const note = document.createElement( 'p' );
			note.className = 'benoit-field-error';
			note.id = `${ input.id }-error`;
			note.textContent = text;
			input.setAttribute( 'aria-invalid', 'true' );
			input.setAttribute( 'aria-errormessage', note.id );
			input.after( note );
			first ??= input;
		} );
		const box = form.querySelector( '.benoit-form-error' );
		box.textContent = message;
		box.hidden = Boolean( first );
		if ( first ) {
			form.dispatchEvent( new CustomEvent( 'benoit:show', { detail: first } ) );
			first.focus();
		}
	};

	const send = async ( event ) => {
		event.preventDefault();
		const form = event.currentTarget;
		const button = form.querySelector( 'button[type="submit"]' );
		if ( button.disabled ) {
			return;
		}
		clearErrors( form );
		const label = button.textContent;
		button.disabled = true;
		button.textContent = 'Sending…';
		form.elements.source.value = source;

		const stop = new AbortController();
		const timer = setTimeout( () => stop.abort(), 25000 );
		try {
			const response = await fetch( `${ core.api }lead`, { method: 'POST', body: new FormData( form ), signal: stop.signal } );
			const result = await response.json();
			if ( ! result.ok ) {
				showErrors( form, result.message || `Something went wrong. Please call ${ phone }.`, result.fields );
				return;
			}
			const box = form.closest( '.benoit-form' );
			box.innerHTML = result.html;
			box.classList.add( 'is-sent' );
			box.querySelector( '.benoit-thanks' )?.focus( { preventScroll: true } );
			box.scrollIntoView( { block: 'nearest', behavior: 'smooth' } );
			if ( typeof window.gtag === 'function' ) {
				window.gtag( 'event', 'generate_lead', { form_name: result.form } );
			}
		} catch {
			showErrors( form, `Your message did not go through. Please try again or call ${ phone }.` );
		} finally {
			clearTimeout( timer );
			button.disabled = false;
			button.textContent = label;
		}
	};

	/**
	 * The address typed on the home page travels to the home value tool inside this browser tab.
	 * In the web address it would end up in analytics and server logs.
	 */
	const homeKey = 'benoitHome';
	all( 'form[data-benoit-start]' ).forEach( ( form ) => {
		form.addEventListener( 'submit', ( event ) => {
			try {
				sessionStorage.setItem( homeKey, JSON.stringify( Object.fromEntries( new FormData( form ) ) ) );
			} catch {
				return;
			}
			event.preventDefault();
			location.href = form.action;
		} );
	} );
	const fillHome = ( form ) => {
		try {
			Object.entries( JSON.parse( sessionStorage.getItem( homeKey ) ) || {} ).forEach( ( [ name, value ] ) => {
				if ( form.elements[ name ] ) {
					form.elements[ name ].value = value;
				}
			} );
			sessionStorage.removeItem( homeKey );
		} catch {
			// The visitor types it again.
		}
	};

	/** The home value form asks about the home first and for the contact details second. */
	const twoSteps = ( form ) => {
		const second = [ 'timing', 'notes', 'name', 'phone', 'email' ];
		const fields = all( '[data-field]', form );
		const later = [ ...fields.filter( ( field ) => second.includes( field.dataset.field ) ), form.querySelector( '.benoit-check' ), form.querySelector( 'button[type="submit"]' ) ];
		const now = fields.filter( ( field ) => ! second.includes( field.dataset.field ) );

		const count = document.createElement( 'p' );
		count.className = 'benoit-step';
		count.tabIndex = -1;
		form.prepend( count );

		const next = document.createElement( 'button' );
		next.type = 'button';
		next.className = 'benoit-button benoit-next';
		next.textContent = 'Next';
		const back = document.createElement( 'button' );
		back.type = 'button';
		back.className = 'benoit-back';
		back.textContent = 'Back';
		form.append( next, back );

		const show = ( step, focus = true ) => {
			now.forEach( ( node ) => ( node.hidden = step === 2 ) );
			later.forEach( ( node ) => ( node.hidden = step === 1 ) );
			next.hidden = step === 2;
			back.hidden = step === 1;
			count.textContent = step === 1 ? 'Step 1 of 2: your home' : 'Step 2 of 2: where Shane can reach you';
			if ( focus ) {
				count.focus( { preventScroll: true } );
				form.closest( '.benoit-form' ).scrollIntoView( { block: 'nearest', behavior: 'smooth' } );
			}
		};
		next.addEventListener( 'click', () => {
			const wrong = now.map( ( node ) => node.querySelector( 'input, select' ) ).find( ( input ) => input && ! input.checkValidity() );
			if ( wrong ) {
				wrong.reportValidity();
			} else {
				show( 2 );
			}
		} );
		back.addEventListener( 'click', () => show( 1 ) );
		form.addEventListener( 'keydown', ( event ) => {
			if ( event.key === 'Enter' && ! next.hidden && event.target.matches( 'input' ) ) {
				event.preventDefault();
				next.click();
			}
		} );
		form.addEventListener( 'benoit:show', ( event ) => {
			if ( now.some( ( node ) => node.contains( event.detail ) ) ) {
				show( 1, false );
			}
		} );
		show( 1, false );
	};

	const prettyPhone = ( event ) => {
		const digits = event.target.value.replace( /\D/g, '' ).replace( /^1(?=\d{10}$)/, '' );
		if ( digits.length === 10 && ! event.target.value.trim().startsWith( '+' ) ) {
			event.target.value = digits.replace( /(\d{3})(\d{3})(\d{4})/, '$1-$2-$3' );
		}
	};

	const setUpForms = ( root = document ) => {
		all( 'form[data-benoit-form]', root ).forEach( ( form ) => {
			if ( form.dataset.ready || ! core.api ) {
				return;
			}
			form.dataset.ready = '1';
			form.addEventListener( 'submit', send );
			form.addEventListener( 'focusin', () => freshToken( form ), { once: true } );
			all( 'input[type="tel"]', form ).forEach( ( input ) => input.addEventListener( 'blur', prettyPhone ) );
			if ( form.dataset.benoitForm === 'value' ) {
				fillHome( form );
				twoSteps( form );
			}
		} );
	};
	setUpForms();
	window.benoitSetUpForms = setUpForms;

	/* ---------- Number of saved homes, next to the link in the header. The list itself is in homes.js. ---------- */

	window.benoitShowSaved = () => {
		let count = 0;
		try {
			count = JSON.parse( localStorage.getItem( 'benoitHomes' ) )?.homes?.length || 0;
		} catch {
			// Private window.
		}
		all( '[data-benoit-count]' ).forEach( ( node ) => {
			node.textContent = count || '';
			node.hidden = ! count;
		} );
	};
	window.benoitShowSaved();

	/* ---------- Calculators ---------- */

	const dollars = ( value ) => ( Number.isFinite( value ) ? value.toLocaleString( 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } ) : '–' );
	const number = ( text ) => Math.max( 0, parseFloat( String( text ).replace( /[^\d.]/g, '' ) ) || 0 );
	const calculator = ( selector, work ) => {
		all( selector ).forEach( ( box ) => {
			const update = () => {
				const input = {};
				all( 'input, select', box ).forEach( ( node ) => ( input[ node.name ] = number( node.value ) ) );
				Object.entries( work( input ) ).forEach( ( [ key, value ] ) => {
					const out = box.querySelector( `[data-out="${ key }"]` );
					if ( out ) {
						out.textContent = value;
					}
				} );
			};
			box.addEventListener( 'input', update );
			all( 'input[data-step]', box ).forEach( ( node ) => {
				// Three decimals, because lenders quote rates such as 6.875%.
				const write = ( value ) => ( node.value = value.toLocaleString( 'en-US', { maximumFractionDigits: 3 } ) );
				node.addEventListener( 'change', () => write( number( node.value ) ) );
				node.addEventListener( 'keydown', ( event ) => {
					const way = { ArrowUp: 1, ArrowDown: -1 }[ event.key ];
					if ( way ) {
						event.preventDefault();
						write( Math.max( 0, number( node.value ) + way * Number( node.dataset.step ) ) );
						update();
					}
				} );
			} );
			update();
		} );
	};

	calculator( '[data-benoit-mortgage]', ( { price, down, rate, years, tax, insurance, fee } ) => {
		const loan = price * ( 1 - Math.min( down, 100 ) / 100 );
		const months = years * 12;
		const monthly = rate / 1200;
		const payment = monthly ? ( loan * monthly ) / ( 1 - ( 1 + monthly ) ** -months ) : loan / months;
		const taxes = ( price * tax ) / 1000 / 12;
		return {
			loan: dollars( payment ),
			tax: dollars( taxes ),
			insurance: dollars( insurance / 12 ),
			fee: dollars( fee ),
			total: dollars( payment + taxes + insurance / 12 + fee ),
		};
	} );

	calculator( '[data-benoit-income]', ( { price, units, rent, vacancy, costs } ) => {
		const gross = units * rent * 12;
		const empty = gross * Math.min( vacancy, 100 ) / 100;
		const spent = ( gross - empty ) * Math.min( costs, 100 ) / 100;
		const net = gross - empty - spent;
		return {
			gross: dollars( gross ),
			vacancy: `−${ dollars( empty ) }`,
			costs: `−${ dollars( spent ) }`,
			net: dollars( net ),
			cap: price ? `${ ( ( net / price ) * 100 ).toFixed( 1 ) }%` : '–',
			multiple: gross ? ( price / gross ).toFixed( 1 ) : '–',
		};
	} );

	/* ---------- Chart readout ---------- */

	all( '[data-benoit-chart]' ).forEach( ( plot ) => {
		const points = JSON.parse( plot.dataset.benoitChart );
		const [ width, height ] = plot.dataset.size.split( ',' ).map( Number );
		const svg = plot.querySelector( 'svg' );
		const cross = plot.querySelector( '.cross' );
		const dot = plot.querySelector( '.dot' );
		const tip = plot.querySelector( '.benoit-chart-tip' );
		let current = points.length - 1;

		const show = ( index ) => {
			current = Math.max( 0, Math.min( points.length - 1, index ) );
			const [ x, y, label, value ] = points[ current ];
			cross.setAttribute( 'x1', x );
			cross.setAttribute( 'x2', x );
			cross.removeAttribute( 'hidden' );
			dot.setAttribute( 'cx', x );
			dot.setAttribute( 'cy', y );
			tip.hidden = false;
			tip.querySelector( 'strong' ).textContent = value;
			tip.querySelector( 'span' ).textContent = label;
			tip.style.left = `${ ( x / width ) * 100 }%`;
			tip.style.top = `${ ( y / height ) * 100 }%`;
			tip.classList.toggle( 'is-left', x > width * 0.7 );
		};
		const hide = () => {
			const [ x, y ] = points.at( -1 );
			cross.setAttribute( 'hidden', '' );
			dot.setAttribute( 'cx', x );
			dot.setAttribute( 'cy', y );
			tip.hidden = true;
			current = points.length - 1;
		};
		plot.addEventListener( 'pointermove', ( event ) => {
			const box = svg.getBoundingClientRect();
			const x = ( ( event.clientX - box.left ) / box.width ) * width;
			show( points.reduce( ( best, point, i ) => ( Math.abs( point[ 0 ] - x ) < Math.abs( points[ best ][ 0 ] - x ) ? i : best ), 0 ) );
		} );
		plot.addEventListener( 'pointerleave', hide );
		plot.addEventListener( 'focus', () => plot.matches( ':focus-visible' ) && show( current ) );
		plot.addEventListener( 'blur', hide );
		plot.addEventListener( 'keydown', ( event ) => {
			const step = { ArrowLeft: -1, ArrowRight: 1 }[ event.key ];
			if ( step ) {
				event.preventDefault();
				show( current + step );
			}
		} );
	} );

	/* ---------- Chatbot: its script and its answers come with the first click ---------- */

	const opener = document.querySelector( '[data-benoit-bot]' );
	if ( opener ) {
		let toggle;
		opener.hidden = false;
		opener.addEventListener( 'click', async () => {
			if ( opener.hasAttribute( 'aria-busy' ) ) {
				return;
			}
			opener.setAttribute( 'aria-busy', 'true' );
			try {
				toggle ??= await ( await import( opener.dataset.benoitBot ) ).start( opener );
				toggle();
			} catch {
				location.href = opener.dataset.instead;
			} finally {
				opener.removeAttribute( 'aria-busy' );
			}
		} );
	}

	/* ---------- Chat of another company: load it only once the visitor is active ---------- */

	const chat = document.getElementById( 'benoit-chat' );
	if ( chat ) {
		const signals = [ 'scroll', 'pointerdown', 'keydown' ];
		let started = false;
		const start = () => {
			if ( started ) {
				return;
			}
			started = true;
			signals.forEach( ( name ) => removeEventListener( name, start ) );
			[ ...chat.content.childNodes ].forEach( ( node ) => {
				if ( node.nodeName !== 'SCRIPT' ) {
					document.body.append( node.cloneNode( true ) );
					return;
				}
				const script = document.createElement( 'script' );
				[ ...node.attributes ].forEach( ( { name, value } ) => script.setAttribute( name, value ) );
				script.text = node.text;
				document.body.append( script );
			} );
		};
		signals.forEach( ( name ) => addEventListener( name, start, { passive: true } ) );
		setTimeout( start, 8000 );
	}
} )();
