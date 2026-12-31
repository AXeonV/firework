import { readFileSync } from 'node:fs';

const file = name => new URL(name, import.meta.url);
const source = name => readFileSync(file(name), 'utf8').replace(/[ \t]*\r?\n/g, '\n');

// Only publish sounds referenced by the renderer.
const script = source('script.js');
export const sounds = new Map();
for (const [, name] of script.matchAll(/'([\w-]+\.mp3)'/g)) {
	sounds.set('/resources/' + name, readFileSync(file('resources/' + name)));
}

export function buildPage() {
	const html = source('index.html')
		.replace(/^.*(?:firework-burst-icon-v2\.png|family=Russo\+One\.css).*\n/gm, '')
		.replace(/<link rel="stylesheet" href="\.\/(.+?)">/g, (_, path) => '<style>\n' + source(path) + '</style>')
		.replace(/<script src=["']\.\/(.+?)["']><\/script>/g, (_, path) => '<script>\n' + source(path) + '\n</script>');

	return html.replace('</body>', () => '<script>\n' + source('multiplayer.js') + '\n</script>\n</body>');
}
