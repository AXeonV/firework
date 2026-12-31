import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFireworkServer } from './server.mjs';
import specialNames from './special.js';

test('relay sends only validated launches to other clients', { timeout: 5000 }, async t => {
	const server = createFireworkServer();
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(() => {
		server.close();
		server.closeAllConnections();
	});
	const base = 'http://127.0.0.1:' + server.address().port;
	const get = path => fetch(base + path);
	const post = data => fetch(base + '/ignite', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(data)
	});

	async function join() {
		const response = await get('/events');
		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let buffer = '';
		async function next() {
			while (!buffer.includes('\n\n')) {
				const { done, value } = await reader.read();
				assert.ok(!done);
				buffer += value;
			}
			const end = buffer.indexOf('\n\n');
			const event = buffer.slice(0, end);
			buffer = buffer.slice(end + 2);
			return event.match(/^data: (.+)$/m)[1];
		}
		return { id: await next(), next };
	}

	assert.match(await (await get('/')).text(), /window.shareLaunch =/);
	assert.equal((await get('/.git/config')).status, 404);
	assert.equal((await get('/server.mjs')).status, 404);
	const a = await join();
	const b = await join();
	const c = await join();
	const first = [
		[0, 1, 'Heart', 0, 0, 0],
		[0.1, 0.9, 'Saturn', 42, 3, 873.64],
		[0.2, 0.8, 'Falling Leaves', 0xffffffff, 5, 1240.3]
	];
	const second = [[0.7, 0.12, 'Galaxy', 705, 2, 2741.45]];
	assert.equal((await post(first)).status, 403);
	for (const invalid of [
		[], [[-1, 0, 'Heart', 5, 3, 800]], [[0, '0', 'Palm', 4, 2, 800]], [[0, 1]], [[0, 1, 2]],
		[[0, 1, 'Random', 1, 3, 800]], [[0, 1, 'constructor', 2, 3, 800]], Array(65).fill(first[0]),
		[[0, 1, 'Ring', 1]], [[0, 1, 'Ring', 1, 3]],
		...[-1, 1.5, 2**32].map(seed => [[0, 1, 'Ring', seed, 3, 800]]),
		...[-1, 6, '2'].map(size => [[0, 1, 'Ring', 1, size, 800]]),
		...[-1, 20001, null].map(time => [[0, 1, 'Ring', 1, 3, time]])
	]) {
		assert.equal((await post({ id: a.id, points: invalid })).status, 400);
	}
	assert.equal((await post({ id: a.id, extra: 'x'.repeat(8200) })).status, 413);
	assert.equal((await post({ id: a.id, points: first, extra: 'ignore' })).status, 204);
	assert.equal((await post({ id: b.id, points: second })).status, 204);
	assert.deepEqual(JSON.parse(await a.next()), second);
	assert.deepEqual(JSON.parse(await b.next()), first);
	assert.deepEqual(JSON.parse(await c.next()), first);
	assert.deepEqual(JSON.parse(await c.next()), second);

	// A mixed drag must preserve each special design and its individual colour seed.
	assert.equal(new Set(specialNames).size, 36);
	const special = specialNames.map((name, i) => [i / specialNames.length, 0.5, name, i, i % 6, 1200.5 + i]);
	assert.equal((await post({ id: c.id, points: special })).status, 204);
	assert.deepEqual(JSON.parse(await a.next()), special);
	assert.deepEqual(JSON.parse(await b.next()), special);
});
