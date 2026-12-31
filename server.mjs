import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { buildPage, sounds } from './build.mjs';
import specialNames from './special.js';

// Allow brief bursts of taps while bounding sustained particle load.
function limiter(rate) {
	let tokens = rate;
	let last = performance.now();
	return count => {
		const now = performance.now();
		tokens = Math.min(rate, tokens + rate * (now - last) / 1000);
		last = now;
		if (tokens < count) return false;
		tokens -= count;
		return true;
	};
}

const allowedShells = new Set([
	'Crackle', 'Crossette', 'Crysanthemum', 'Falling Leaves', 'Floral', 'Ghost',
	'Horse Tail', 'Palm', 'Ring', 'Strobe', 'Willow',
	...specialNames
]);
const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
function validLaunch(p) {
	if (!Array.isArray(p) || p.length !== 6) return false;
	const [x, y, type, seed, size, flightTime] = p;
	return unit(x) && unit(y) && allowedShells.has(type) &&
		Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff &&
		Number.isFinite(size) && size >= 0 && size <= 5 &&
		Number.isFinite(flightTime) && flightTime >= 0 && flightTime <= 20000;
}

export function createFireworkServer() {
	const page = Buffer.from(buildPage());
	const clients = new Map();
	const allowLaunch = limiter(360);

	function subscribe(res) {
		if (clients.size >= 64) return res.writeHead(503).end();
		const id = randomUUID();
		clients.set(id, { res, allow: limiter(180) });
		res.writeHead(200, {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache, no-transform',
			'X-Accel-Buffering': 'no'
		});
		res.write('retry: 1500\nevent: ready\ndata: ' + id + '\n\n');
		const timer = setInterval(() => res.write(': keepalive\n\n'), 15000);
		res.on('close', () => {
			clearInterval(timer);
			clients.delete(id);
		});
	}

	function broadcast(body, res) {
		let data;
		try {
			data = JSON.parse(body);
		} catch {
			return res.writeHead(400).end();
		}
		const { id, points } = data ?? {};
		const sender = clients.get(id);
		if (!sender) return res.writeHead(403).end();
		if (!Array.isArray(points) || !points.length || points.length > 64 ||
			!points.every(validLaunch)) {
			return res.writeHead(400).end();
		}
		if (!sender.allow(points.length) || !allowLaunch(points.length)) return res.writeHead(429).end();

		const message = 'data: ' + JSON.stringify(points) + '\n\n';
		for (const client of clients.values()) {
			if (client !== sender && !client.res.writableNeedDrain) client.res.write(message);
		}
		res.writeHead(204).end();
	}

	return createServer({ requestTimeout: 10000, headersTimeout: 10000 }, (req, res) => {
		const path = req.url.split('?')[0];
		res.setHeader('X-Content-Type-Options', 'nosniff');
		if (req.method === 'GET') {
			if (path === '/events') return subscribe(res);
			if (path === '/' || path === '/index.html' || path === '/firework.html') {
				return res.writeHead(200, {
					'Content-Type': 'text/html; charset=utf-8',
					'Cache-Control': 'no-store'
				}).end(page);
			}
			if (sounds.has(path)) {
				return res.writeHead(200, {
					'Content-Type': 'audio/mpeg',
					'Cache-Control': 'public, max-age=86400'
				}).end(sounds.get(path));
			}
		}
		if (req.method === 'POST' && path === '/ignite') {
			if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();
			let body = '';
			req.on('data', chunk => {
				if (res.writableEnded) return;
				if (body.length + chunk.length > 8192) return res.writeHead(413).end();
				body += chunk;
			});
			req.on('end', () => {
				if (!res.writableEnded) broadcast(body, res);
			});
			return;
		}
		res.writeHead(404).end();
	});
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const port = Number(process.env.PORT || 8787);
	createFireworkServer().listen(port, '127.0.0.1', () => {
		console.log('烟花联机已启动  http://127.0.0.1:' + port + '/  (Ctrl+C 停止)');
	});
}
