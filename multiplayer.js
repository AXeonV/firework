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
			for (const [x, y, type, seed] of JSON.parse(event.data)) {
				launchShellFromConfig({ x: x * mainStage.width, y: y * mainStage.height }, type, seed);
			}
		};
	}

	// Batch drag points in order, without changing the original pointer event handlers.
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
			if (pending.length) setTimeout(flush, 16);
		}
	}

	window.shareLaunch = (x, y, type, seed) => {
		if (pending.length === 128) pending.shift();
		pending.push([x, y, type, seed]);
		if (pending.length === 1 && !sending) setTimeout(flush, 16);
	};
	connect();
})();
