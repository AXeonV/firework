// Only the server includes this script. Keep every local launch independent of the network.
(() => {
	let id;
	let sending = false;
	const pending = [];

	function connect() {
		const stream = new EventSource('/events');
		stream.addEventListener('ready', event => {
			id = event.data;
			flush();
		});
		stream.onerror = () => {
			id = null;
			if (stream.readyState === EventSource.CLOSED) setTimeout(connect, 3000);
		};
		stream.onmessage = event => {
			if (document.hidden || !isRunning()) return;
			for (const point of JSON.parse(event.data)) launchAt(...point);
		};
	}

	// Send the first point immediately. While a POST is in flight, collect the
	// next drag points in order and drain them as soon as the reply arrives.
	async function flush() {
		if (!id || sending || !pending.length) return;
		sending = true;
		const points = pending.splice(0, 64);
		try {
			await fetch('/ignite', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id, points }),
				signal: AbortSignal.timeout?.(2500)
			});
		} catch {
			// A lost connection should not interrupt local fireworks.
		} finally {
			sending = false;
			flush();
		}
	}

	window.shareLaunch = (x, y, type, seed, size, flightTime) => {
		if (pending.length === 128) pending.shift();
		pending.push([x, y, type, seed, size, flightTime]);
		flush();
	};
	connect();
})();
