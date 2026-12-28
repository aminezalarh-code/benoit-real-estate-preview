/* The map view of the search: move, zoom, open a group of homes, and see the home behind a price. */
( () => {
	'use strict';

	const WORLD = [ 10100, 9850 ]; // The drawn part of the map, in map units.
	const CLOSEST = 350; // Width of the closest view, a little over a quarter mile.
	const APART = 36; // Homes closer together than this many pixels share one number. Smaller, and a finger could not choose.

	const setUp = ( map ) => {
		if ( map.dataset.ready ) {
			return;
		}
		map.dataset.ready = '1';

		const svg = map.querySelector( 'svg' );
		const whole = svg.getAttribute( 'viewBox' ).split( ' ' ).map( Number ); // What has to be in view at the start.
		const marks = [ ...map.querySelectorAll( ':scope > [style*="left"]' ) ].map( ( node ) => ( {
			node,
			x: whole[ 0 ] + ( parseFloat( node.style.left ) / 100 ) * whole[ 2 ],
			y: whole[ 1 ] + ( parseFloat( node.style.top ) / 100 ) * whole[ 3 ],
			price: node.classList.contains( 'map-price' ),
			name: node.classList.contains( 'map-area-name' ),
			half: ( node.textContent.length * 8.5 + 18 ) / 2,
			homes: ( node.dataset.refs || '' ).split( ',' ).length,
			grouped: false,
		} ) );
		let groups = []; // The numbers on the map: { node, x, y, marks }.
		let next = null; // A home that gets the focus after its number was opened with the keyboard.
		let start = [ ...whole ];
		let view = [ ...whole ];
		let drawn = [ ...whole ];
		let frame = 0;
		let rest = 0;

		const isOut = ( { x, y } ) => {
			const left = ( x - view[ 0 ] ) / view[ 2 ];
			const top = ( y - view[ 1 ] ) / view[ 3 ];
			return left < -0.05 || left > 1.05 || top < -0.05 || top > 1.1;
		};

		/** A round number for homes that stand close together. */
		const number = ( { x, y, marks: inside } ) => {
			const node = document.createElement( 'button' );
			const count = inside.reduce( ( sum, mark ) => sum + mark.homes, 0 );
			node.type = 'button';
			node.className = 'map-number';
			node.textContent = String( count );
			node.setAttribute( 'aria-label', `${ count } homes close together` );
			node.style.left = `${ ( ( x - view[ 0 ] ) / view[ 2 ] ) * 100 }%`;
			node.style.top = `${ ( ( y - view[ 1 ] ) / view[ 3 ] ) * 100 }%`;
			inside[ 0 ].node.before( node );
			return { node, x, y, marks: inside };
		};

		/**
		 * Homes that stand too close together become one number. The others show their price where it covers nothing,
		 * the newest first, and otherwise a dot. The names of the neighborhoods fill the room that is left.
		 */
		const spread = () => {
			const { clientWidth: width, clientHeight: height } = map;
			const lost = groups.some( ( { node } ) => node === document.activeElement );
			const spot = ( { x, y } ) => [ ( ( x - view[ 0 ] ) / view[ 2 ] ) * width, ( ( y - view[ 1 ] ) / view[ 3 ] ) * height ];
			const square = ( [ left, top ], half ) => [ left - half, top - half, left + half, top + half ];
			const tag = ( [ left, top ], half ) => [ left - half, top - 31, left + half, top ];
			const touch = ( a, b ) => a[ 0 ] < b[ 2 ] && a[ 2 ] > b[ 0 ] && a[ 1 ] < b[ 3 ] && a[ 3 ] > b[ 1 ];

			const places = [];
			const homes = marks.filter( ( mark ) => mark.price && ! isOut( mark ) );
			const chosen = homes.find( ( mark ) => mark.node.classList.contains( 'is-chosen' ) );
			homes.filter( ( mark ) => mark !== chosen ).forEach( ( mark ) => {
				const at = spot( mark );
				const near = places.find( ( place ) => Math.abs( place.at[ 0 ] - at[ 0 ] ) < APART && Math.abs( place.at[ 1 ] - at[ 1 ] ) < APART );
				near ? near.marks.push( mark ) : places.push( { at, x: mark.x, y: mark.y, marks: [ mark ] } );
			} );
			groups.forEach( ( { node } ) => node.remove() );
			groups = places.filter( ( place ) => place.marks.length > 1 ).map( number );
			homes.forEach( ( mark ) => ( mark.grouped = false ) );
			groups.forEach( ( group ) => group.marks.forEach( ( mark ) => ( mark.grouped = true ) ) );
			homes.forEach( ( mark ) => ( mark.node.hidden = mark.grouped ) );

			places.forEach( ( place ) => ( place.area = square( place.at, place.marks.length > 1 ? 17 : 12 ) ) );
			const tags = chosen ? [ tag( spot( chosen ), chosen.half ) ] : [];
			places.filter( ( place ) => place.marks.length === 1 ).forEach( ( place ) => {
				const [ mark ] = place.marks;
				const area = tag( place.at, mark.half );
				const fits = ! tags.some( ( other ) => touch( area, other ) ) && ! places.some( ( other ) => other !== place && touch( area, other.area ) );
				mark.node.classList.toggle( 'is-dot', ! fits );
				if ( fits ) {
					place.area = area;
					tags.push( area );
				}
			} );

			const taken = [ ...tags, ...places.map( ( place ) => place.area ) ];
			const free = ( area ) => ! taken.some( ( other ) => touch( area, other ) );
			marks.filter( ( mark ) => mark.name ).forEach( ( mark ) => {
				const [ left, top ] = spot( mark );
				const half = mark.node.textContent.length * 3.6;
				const area = [ left - half, top - 9, left + half, top + 9 ];
				const fits = free( area );
				mark.node.classList.toggle( 'is-covered', ! fits );
				if ( fits ) {
					taken.push( area );
				}
			} );
			if ( lost && next ) {
				( groups.find( ( group ) => group.marks.includes( next ) ) || next ).node.focus( { preventScroll: true } );
			}
			next = null;
		};

		/** Draws the lines again at the new size. Until then the old drawing is moved and stretched, which is faster. */
		const settle = () => {
			drawn = [ ...view ];
			svg.style.transform = '';
			svg.setAttribute( 'viewBox', view.join( ' ' ) );
			map.style.setProperty( '--thin', String( Math.min( 1, Math.max( 0.3, view[ 2 ] / 5200 ) ) ) );
			spread();
		};

		const draw = () => {
			frame = 0;
			const { clientWidth: width, clientHeight: height } = map;
			svg.style.transform = `translate(${ ( ( drawn[ 0 ] - view[ 0 ] ) / view[ 2 ] ) * width }px, ${ ( ( drawn[ 1 ] - view[ 1 ] ) / view[ 3 ] ) * height }px) scale(${ drawn[ 2 ] / view[ 2 ] })`;
			[ ...marks, ...groups ].forEach( ( mark ) => {
				mark.node.style.left = `${ ( ( mark.x - view[ 0 ] ) / view[ 2 ] ) * 100 }%`;
				mark.node.style.top = `${ ( ( mark.y - view[ 1 ] ) / view[ 3 ] ) * 100 }%`;
				mark.node.hidden = mark.grouped || isOut( mark );
			} );
			clearTimeout( rest );
			rest = setTimeout( settle, 140 );
		};

		const look = ( x, y, width ) => {
			const wide = Math.max( CLOSEST, Math.min( Math.max( WORLD[ 0 ], start[ 2 ] ), width ) );
			const high = ( wide * start[ 3 ] ) / start[ 2 ];
			const middle = [ Math.max( 0, Math.min( WORLD[ 0 ], x + width / 2 ) ), Math.max( 0, Math.min( WORLD[ 1 ], y + ( width * start[ 3 ] ) / start[ 2 ] / 2 ) ) ];
			view = [ middle[ 0 ] - wide / 2, middle[ 1 ] - high / 2, wide, high ];
			frame ||= requestAnimationFrame( draw );
		};

		/** Zooms around a point of the window, or around the middle. */
		const zoom = ( times, clientX, clientY ) => {
			const box = map.getBoundingClientRect();
			const across = clientX === undefined ? 0.5 : ( clientX - box.left ) / box.width;
			const down = clientY === undefined ? 0.5 : ( clientY - box.top ) / box.height;
			const wide = Math.max( CLOSEST, Math.min( Math.max( WORLD[ 0 ], start[ 2 ] ), view[ 2 ] / times ) );
			const high = ( wide * start[ 3 ] ) / start[ 2 ];
			look( view[ 0 ] + across * ( view[ 2 ] - wide ), view[ 1 ] + down * ( view[ 3 ] - high ), wide );
		};

		/** Gives the view the shape of the frame, which is taller on a phone and wider on a computer. */
		const shape = () => {
			const ratio = map.clientWidth / map.clientHeight;
			if ( ! Number.isFinite( ratio ) || ! ratio ) {
				return; // Not on screen.
			}
			const untouched = view.every( ( value, i ) => value === start[ i ] );
			const wide = Math.max( whole[ 2 ], whole[ 3 ] * ratio );
			start = [ whole[ 0 ] + ( whole[ 2 ] - wide ) / 2, whole[ 1 ] + ( whole[ 3 ] - wide / ratio ) / 2, wide, wide / ratio ];
			view = untouched ? [ ...start ] : [ view[ 0 ], view[ 1 ] + ( view[ 3 ] - view[ 2 ] / ratio ) / 2, view[ 2 ], view[ 2 ] / ratio ];
			draw();
			clearTimeout( rest );
			settle();
		};

		/* Fingers and mouse */
		const down = new Map();
		let moved = false;
		map.addEventListener( 'pointerdown', ( event ) => {
			if ( event.button || event.target.closest( '.map-buttons' ) ) {
				return;
			}
			down.set( event.pointerId, event );
			moved = down.size > 1;
		} );
		map.addEventListener( 'pointermove', ( event ) => {
			const last = down.get( event.pointerId );
			if ( ! last ) {
				return;
			}
			if ( ! moved && Math.hypot( event.clientX - last.clientX, event.clientY - last.clientY ) < 5 ) {
				return;
			}
			if ( ! map.hasPointerCapture( event.pointerId ) ) {
				map.setPointerCapture( event.pointerId );
			}
			moved = true;
			const width = map.clientWidth;
			const other = [ ...down.values() ].find( ( finger ) => finger.pointerId !== event.pointerId );
			if ( other ) {
				const before = Math.hypot( last.clientX - other.clientX, last.clientY - other.clientY );
				const after = Math.hypot( event.clientX - other.clientX, event.clientY - other.clientY );
				zoom( after / Math.max( 1, before ), ( event.clientX + other.clientX ) / 2, ( event.clientY + other.clientY ) / 2 );
			} else {
				const unit = view[ 2 ] / width;
				look( view[ 0 ] - ( event.clientX - last.clientX ) * unit, view[ 1 ] - ( event.clientY - last.clientY ) * unit, view[ 2 ] );
			}
			down.set( event.pointerId, event );
		} );
		[ 'pointerup', 'pointercancel' ].forEach( ( name ) => map.addEventListener( name, ( event ) => down.delete( event.pointerId ) ) );
		map.addEventListener( 'dragstart', ( event ) => event.preventDefault() );
		map.addEventListener( 'dblclick', ( event ) => zoom( 1.8, event.clientX, event.clientY ) );
		map.addEventListener( 'wheel', ( event ) => {
			if ( event.ctrlKey || event.metaKey ) { // A plain wheel keeps scrolling the page.
				event.preventDefault();
				zoom( Math.exp( -event.deltaY / 300 ), event.clientX, event.clientY );
			}
		}, { passive: false } );

		/* Buttons and keys */
		const buttons = map.querySelector( '.map-buttons' );
		buttons.hidden = false;
		buttons.addEventListener( 'click', ( event ) => {
			const what = event.target.closest( 'button' )?.dataset.zoom;
			if ( what === 'all' ) {
				look( ...start );
			} else if ( what ) {
				zoom( what === 'in' ? 1.7 : 1 / 1.7 );
			}
		} );
		map.addEventListener( 'keydown', ( event ) => {
			const [ x, y ] = { ArrowLeft: [ -1, 0 ], ArrowRight: [ 1, 0 ], ArrowUp: [ 0, -1 ], ArrowDown: [ 0, 1 ] }[ event.key ] || [];
			if ( x !== undefined ) {
				event.preventDefault();
				look( view[ 0 ] + x * view[ 2 ] * 0.15, view[ 1 ] + y * view[ 3 ] * 0.15, view[ 2 ] );
			}
		} );

		/* A price shows its home next to the map. A number goes closer, until its homes stand apart. */
		const panel = map.parentElement.querySelector( '[data-benoit-map-home]' );
		const show = async ( refs ) => {
			const response = await fetch( `${ window.benoitCore.api }homes?refs=${ encodeURIComponent( refs ) }` );
			panel.innerHTML = ( await response.json() ).html;
			// The page ends with the notice of the MLS. Beside the map it would only push the homes away.
			if ( document.querySelectorAll( '.benoit-mls-notice' ).length > 1 ) {
				panel.querySelector( '.benoit-mls-notice' )?.remove();
			}
			window.benoitShowHomes?.( panel );
			panel.scrollIntoView( { block: 'nearest', behavior: matchMedia( '(prefers-reduced-motion: reduce)' ).matches ? 'auto' : 'smooth' } );
		};
		const open = ( { marks: inside } ) => {
			const ends = [ 'x', 'y' ].flatMap( ( side ) => [ Math.min, Math.max ].map( ( end ) => end( ...inside.map( ( mark ) => mark[ side ] ) ) ) );
			const [ wide, high ] = [ ends[ 1 ] - ends[ 0 ], ends[ 3 ] - ends[ 2 ] ];
			if ( ( Math.max( wide, high ) / CLOSEST ) * map.clientWidth < APART ) {
				show( inside.map( ( mark ) => mark.node.dataset.refs ).join() ).catch( () => {} ); // Houses side by side. No map can part them.
				return;
			}
			const shapeOf = start[ 3 ] / start[ 2 ];
			const width = Math.max( CLOSEST, Math.min( view[ 2 ] / 1.7, Math.max( wide, high / shapeOf ) * 1.5 ) );
			next = inside[ 0 ];
			look( ( ends[ 0 ] + ends[ 1 ] - width ) / 2, ( ends[ 2 ] + ends[ 3 ] - width * shapeOf ) / 2, width );
		};
		map.addEventListener( 'click', ( event ) => {
			const link = event.target.closest( '.map-price' );
			const group = groups.find( ( { node } ) => node === event.target.closest( '.map-number' ) );
			if ( moved ) { // The end of a drag is not a tap.
				event.preventDefault();
				moved = false;
				return;
			}
			if ( group ) {
				open( group );
			}
			if ( ! link || ! panel || event.metaKey || event.ctrlKey || event.shiftKey ) {
				return;
			}
			event.preventDefault();
			map.querySelector( '.is-chosen' )?.classList.remove( 'is-chosen' );
			link.classList.add( 'is-chosen' );
			link.classList.remove( 'is-dot' );
			spread();
			show( link.dataset.refs ).catch( () => ( location.href = link.href ) );
		} );

		map.classList.add( 'is-ready' );
		shape();
		new ResizeObserver( shape ).observe( map );
	};

	const setUpAll = () => document.querySelectorAll( '[data-benoit-map]' ).forEach( setUp );
	setUpAll();
	document.addEventListener( 'benoit:homes', setUpAll );
} )();
