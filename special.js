// Coordinates are initial velocity vectors, in hundredths of the burst radius.
// Neither the paths nor the labels need to be drawn onto the canvas.
const SpecialShells = (() => {
	const { PI, cos, sin, abs, hypot, ceil, sqrt } = Math;
	const tau = 2 * PI;
	const designs = {};
	const sides = [-1, 1];

	// Original shapes use normalised coordinates. The themed designs use
	// the path brush in hundredths of the same radius.
	function pattern(name, draw) {
		designs[name] = { theme: name, draw };
	}

	function define(name, theme, draw) {
		designs[name] = { theme, draw(point, colors) {
			const paint = brush((x, y, tint, life = 1720, fade) => point(x/100, y/100, tint, life, fade));
			draw(paint, ...colors, trail);
		} };
	}

	function create() {
		const { Red, Purple, Blue, Green, Gold, White, Ice, Rose, Amber } = COLOR;
		const frost = [Ice, Blue, White];
		const sunset = [Amber, Red, Gold];
		const orchid = [Rose, Purple, White];
		const twilight = [Rose, Blue, Ice];
		const moonlight = [Ice, Purple, Gold];
		const nebula = [Purple, Blue, Rose];
		const champagne = [Gold, Amber, White];
		const sky = [[Ice, Blue, Gold], [Rose, Purple, Ice], [Gold, Amber, Ice], [Purple, Blue, Rose]];
		const winter = [[Green, Gold, Red], [Ice, White, Blue], [Rose, Gold, Purple], [Blue, Ice, Gold]];
		const gold = [[Gold, Amber, Red], [Gold, Rose, White], [Ice, Blue, White], [Rose, Purple, Gold]];
		const spring = [[Red, Gold, Amber], [Rose, Gold, Red], [Amber, White, Red], [Red, Ice, Gold]];
		const dream = [[Rose, Purple, White], [Ice, Blue, Rose], [Red, Rose, Gold], [Purple, Ice, Gold]];
		const palettes = {
			sky, winter, gold, spring, dream,
			Heart: [[Red, Rose, Gold], orchid, twilight, [Rose, Purple, Ice]],
			Saturn: [[Blue, Purple, Gold], sunset, moonlight, twilight],
			Galaxy: [nebula, moonlight, frost, twilight],
			Snowflake: [frost, [White, Purple, Ice], [Ice, Green, White], [Rose, Blue, White]],
			Butterfly: [orchid, twilight, nebula, moonlight],
			Star: [champagne, moonlight, orchid, frost],
			Bouquet: [sunset, orchid, twilight, frost]
		};
		return Object.fromEntries(Object.entries(designs).map(([name, { theme, draw }]) => [
			name, shape(palettes[theme], draw)
		]));
	}

	function brush(dot) {
		function line(color, vertices, step = 3.2, life) {
			for (let i = 2; i < vertices.length; i += 2) {
				const x = vertices[i-2], y = vertices[i-1];
				const dx = vertices[i]-x, dy = vertices[i+1]-y;
				const n = ceil(hypot(dx, dy) / step);
				for (let k = 0; k < n; k++) dot(x + k*dx/n, y + k*dy/n, color, life);
			}
		}

		// Cubic Bézier chain, resampled at approximately equal distances.
		function curve(color, coords, step = 3.2, life) {
			let carry = 0;
			for (let i = 0; i+7 < coords.length; i += 6) {
				const [x0,y0,x1,y1,x2,y2,x3,y3] = coords.slice(i, i+8);
				let x = x0, y = y0;
				for (let j = 1; j <= 24; j++) {
					const t = j/24, u = 1-t;
					const nx = u**3*x0 + 3*u*u*t*x1 + 3*u*t*t*x2 + t**3*x3;
					const ny = u**3*y0 + 3*u*u*t*y1 + 3*u*t*t*y2 + t**3*y3;
					const length = hypot(nx-x, ny-y);
					for (; carry < length; carry += step) {
						dot(x + (nx-x)*carry/length, y + (ny-y)*carry/length, color, life);
					}
					carry -= length;
					x = nx;
					y = ny;
				}
			}
		}

		function oval(color, x, y, rx, ry, n, start = 0, arc = tau, life) {
			for (let i = 0; i < n; i++) {
				const t = start + arc*i/n;
				dot(x + rx*cos(t), y + ry*sin(t), color, life);
			}
		}

		function jewel(color, x, y, r, tips = 4, hollow = 0.36, life) {
			const coords = [];
			for (let i = 0; i <= tips*2; i++) {
				const t = PI*i/tips, d = i%2 ? hollow*r : r;
				coords.push(x + d*sin(t), y - d*cos(t));
			}
			line(color, coords, Math.min(3.1, r*0.46), life);
		}

		function local(x, y, angle = 0, sx = 1, sy = sx) {
			const u = cos(angle), v = sin(angle);
			return brush((dx, dy, ...args) => dot(x + u*sx*dx - v*sy*dy, y + v*sx*dx + u*sy*dy, ...args));
		}

		return { dot, line, curve, oval, jewel, local };
	}

	// Secondary effects use simulation time and an independent stream per emitter.
	function delayed(star, delay, effect) {
		star.life = star.fullLife = delay;
		const random = seededRandom(Math.floor(shellRandom() * 2**32));
		star.onDeath = s => withShellRandom(random, () => effect(s));
	}

	function sparkle(x, y, color, count, speed, life) {
		for (let i = 0; i < count; i++) {
			const theta = tau*(i + shellRandom()*0.32)/count;
			Star.add(x, y, color, theta, speed*(0.55 + shellRandom()*0.45), life + 150*shellRandom(), 0, -0.3);
		}
	}

	function bow(g, a, b) {
		for (const side of sides) {
			const p = g.local(0, 0, 0, side, 1);
			p.curve(a, [4,-3, 32,-32, 52,1, 30,6, 21,10, 9,5, 4,2]);
			p.line(a, [6,4, 30,25, 17,22, 14,30, 1,6]);
			p.curve(b, [6,0, 15,-5, 23,-7, 27,-5], 4);
		}
		g.oval(b, 0,0, 6,6, 14);
	}

	function heart(g, color, step = 3) {
		for (const side of sides) {
			g.local(0,0,0,side,1).curve(color, [0,-22, 22,-66, 82,-24, 0,43], step);
		}
	}

	function shape(palettes, draw) {
		return size => {
			const palette = palettes[Math.floor(shellRandom() * palettes.length)];
			return {
				color: palette[0], palette, shellSize: size, spreadSize: 250 + 86 * size,
				pattern(x, y, speed) {
					// Positive dy points down the canvas. Lift the outline slightly against gravity.
					function point(dx, dy, tint, life = 1450, fade) {
						const star = Star.add(x, y, tint, Math.atan2(dx, dy),
							speed * Math.hypot(dx, dy), life + shellRandom() * 160, 0, -0.48);
						if (fade && fade !== tint) {
							star.secondColor = fade;
							star.transitionTime = life * 0.48;
						}
						return star;
					}
					draw(point, palette);
				}
			};
		};
	}

	function trail(star, color) {
		star.sparkColor = color;
		star.sparkFreq = 135 / quality;
		star.sparkSpeed = 0.22;
		star.sparkLife = 340;
	}

	// Four pointed highlights and small orbiting jewels use the same physics as the outlines.
	function glint(point, x, y, radius, tint) {
		const steps = radius >= 0.13 ? 10 : 5;
		for (let i = 0; i < 4*steps; i++) {
			const t = PI_2 * i / (4*steps);
			point(x + radius * 0.77 * Math.cos(t) ** 3, y + radius * Math.sin(t) ** 3,
				i % steps ? tint : COLOR.White, 1560, i % 2 ? COLOR.White : tint);
		}
		if (steps === 10) {
			for (let i = -3; i <= 3; i++) point(x, y + i*radius*0.1, COLOR.White, 1430, tint);
		}
	}

	pattern('Heart', (point, [a, b, c]) => {
		// Two interlaced ribbons wrap a smaller heart. Thin out the samples at the cusps.
		for (let i = 0; i < 248; i++) {
			const t = PI_2 * i / 248;
			const x = Math.sin(t) ** 3;
			const y = -(13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t) + 2.5) / 16;
			const weave = 0.055 * Math.sin(10*t);
			const edge = point(x*(0.96 + weave), y*(0.96 + weave), a, 1760, b);
			if (i % 12 === 0) trail(edge, a);
			if (i % 3) point(x*(0.96 - weave), y*(0.96 - weave), b, 1510, c);
			if (i % 2 === 0) point(x*0.68, y*0.68, c, 1480, a);
			if (i % 4 === 0) point(x*0.81, y*0.81, COLOR.White, 1250, c);
		}
		for (const side of [-1, 1]) glint(point, side*0.81, -0.68, 0.105, c);
		glint(point, 0, 0.04, 0.22, c);
		glint(point, 0, 1.035, 0.09, COLOR.White);
	});

	pattern('Saturn', (point, [a, b, c]) => {
		// Tilt the latitude lines and the orbital plane together.
		function planet(u, v, tint, life, fade) {
			return point(0.94*u + 0.34*v, -0.34*u + 0.94*v, tint, life, fade);
		}
		for (let i = 0; i < 112; i++) {
			const t = PI_2*i/112;
			planet(0.46*Math.cos(t), 0.46*Math.sin(t), a, 1650, b);
			if (Math.cos(t + 2.45) > 0) {
				planet(0.42*Math.cos(t), 0.42*Math.sin(t), COLOR.White, 1370, a);
			}
		}
		for (const v of [-0.34, -0.23, -0.12, 0, 0.24, 0.34]) {
			const width = Math.sqrt(0.46**2 - v*v);
			for (let k = 1; k < 23; k++) {
				const t = Math.PI*k/23;
				planet(width*Math.cos(t), v + 0.14*width*Math.sin(t), b, 1450, a);
			}
		}
		// Occlude the far side where the rings pass behind the planet.
		for (const [radius, count, color] of [[1.12, 206, c], [0.99, 112, COLOR.White], [0.82, 134, a]]) {
			for (let i = 0; i < count; i++) {
				const t = PI_2*i/count;
				const u = radius*Math.cos(t), v = radius*0.21*Math.sin(t);
				if (v < 0 && u*u + v*v < 0.46**2) continue;
				if (radius === 0.99 && i % 4 === 0) continue;
				const star = planet(u, v, color, 1740, i % 6 ? color : COLOR.White);
				if (radius > 1 && i % 14 === 0) trail(star, c);
			}
		}
		glint(point, 0.6, -0.68, 0.135, c);
		glint(point, -0.73, 0.63, 0.085, a);
	});

	pattern('Galaxy', (point, [core, rim, dust]) => {
		// A bright nucleus, three sweeping double arms and a broken outer halo.
		glint(point, 0, 0, 0.13, dust);
		for (let arm = 0; arm < 3; arm++) {
			const phase = PI_2 * arm / 3;
			for (let i = 0; i < 112; i++) {
				const t = i / 111;
				const r = Math.sqrt(0.025 + 0.85*t);
				const angle = phase + 4.85*r;
				const star = point(r*Math.cos(angle), r*Math.sin(angle), r < 0.56 ? core : rim,
					1380 + r*400, r < 0.38 ? COLOR.White : r < 0.7 ? rim : core);
				if (i % 13 === 0) trail(star, core);
				if (i % 2 === 0) {
					const track = angle + 0.42 * Math.sin(Math.PI*t)**0.6;
					point(r*Math.cos(track), r*Math.sin(track), dust, 1460, rim);
				}
				if (i % 4 === 0) {
					const scatter = angle - 0.12 - shellRandom()*0.32;
					point(r*Math.cos(scatter), r*Math.sin(scatter), COLOR.White, 1280, dust);
				}
			}
			for (let i = 0; i < 26; i++) {
				const t = phase + 4.68 + i*0.041;
				point(1.02*Math.cos(t), 1.02*Math.sin(t), dust, 1440, i % 3 ? core : COLOR.White);
			}
			glint(point, Math.cos(phase + 4.53), Math.sin(phase + 4.53), 0.089, dust);
		}
	});

	pattern('Snowflake',
		(point, [ice, shadow, light]) => {
			// Work in radial/tangential coordinates, repeating one crystal sector six times.
			for (let arm = 0; arm < 6; arm++) {
				const angle = arm * PI_2 / 6;
				const c = Math.cos(angle), s = Math.sin(angle);
				function crystal(r, offset, color, fade) {
					return point(s*r + c*offset, c*r - s*offset, color, 1640, fade);
				}
				for (let i = 1; i <= 32; i++) {
					crystal(i / 32, 0, ice, i % 4 ? ice : light);
				}
				// A hollow hexagon at the root of the six main spines.
				for (let i = 1; i < 8; i++) {
					crystal(0.24 - 0.12*i/8, 0.12*Math.sqrt(3)*i/8, shadow, light);
				}
				for (const side of [-1, 1]) {
					for (const [root, steps] of [[0.34, 8], [0.56, 6], [0.76, 4]]) {
						for (let k = 1; k <= steps; k++) {
							const tip = crystal(root + 0.021*k, side*0.026*k, shadow, k === steps ? light : ice);
							if (k === steps) trail(tip, light);
						}
						if (steps >= 6) {
							for (let k = 1; k <= 3; k++) {
								crystal(root + 0.084 + 0.03*k, side*0.104, light, shadow);
							}
						}
					}
					for (let i = 1; i < 6; i++) {
						crystal(0.82 + 0.03*i, side*0.021*Math.min(i, 6-i), light, shadow);
					}
				}
			}
		});

	pattern('Butterfly', (point, [top, bottom, trim]) => {
		// Trace both wings together so the outer edges, veins and jewels stay symmetric.
		function pair(x, y, tint, life, fade) {
			point(x, y, tint, life, fade);
			point(-x, y, tint, life, fade);
		}
		function wing(a, b, c, d, tint, fade) {
			for (let i = 0; i < 40; i++) {
				const t = i / 40, u = 1 - t;
				const sample = k => u**3*a[k] + 3*u*u*t*b[k] + 3*u*t*t*c[k] + t**3*d[k];
				const x = sample(0), y = sample(1);
				pair(x, y, tint, 1730, fade);
				if (i % 3 === 0) pair(x*0.87, y*0.84, COLOR.White, 1460, trim);
			}
		}
		wing([0.05, -0.06], [0.27, -0.62], [1.16, -1.12], [1.02, -0.6], top, bottom);
		wing([1.02, -0.6], [0.93, -0.28], [0.84, -0.05], [0.52, 0.06], top, bottom);
		wing([0.52, 0.06], [1.09, 0.26], [0.69, 1.06], [0.31, 0.67], bottom, top);
		wing([0.31, 0.67], [0.15, 0.52], [0.08, 0.16], [0.05, -0.06], bottom, top);
		for (const [x, y, bend] of [[0.56,-0.54,-0.1], [0.85,-0.52,0.05], [0.76,-0.19,0.08],
			[0.46,0.05,0.05], [0.66,0.22,-0.05], [0.29,0.55,0.12]]) {
			for (let k = 1; k <= 13; k++) {
				const t = k/13;
				pair(0.05 + (x-0.05)*t, y*t + bend*Math.sin(t*Math.PI), y < 0 ? bottom : top, 1420, trim);
			}
		}
		for (let i = -9; i <= 13; i++) point(0, i*0.03, trim, 1760);
		for (let i = 1; i <= 10; i++) pair(i*i*0.0019, -0.27 - i*0.027, trim, 1630);
		for (let i = 0; i < 24; i++) {
			const t = PI_2*i/24;
			pair(0.48 + 0.11*Math.cos(t), 0.38 + 0.147*Math.sin(t), trim, 1550, bottom);
		}
		for (const side of [-1, 1]) {
			glint(point, side*0.48, 0.38, 0.079, trim);
			glint(point, side*0.98, -0.717, 0.08, top);
		}
	});

	pattern('Star', (point, [a, b, c]) => {
		function vertex(i) {
			const r = i % 2 ? 0.45 : 1.06;
			return [r * Math.sin(i * Math.PI / 5), -r * Math.cos(i * Math.PI / 5)];
		}
		for (let i = 0; i < 10; i++) {
			const [x, y] = vertex(i);
			const [u, v] = vertex(i + 1);
			for (let k = 0; k < 26; k++) {
				const dx = x + (u-x)*k/26, dy = y + (v-y)*k/26;
				const edge = point(dx, dy, a, 1730, c);
				if (!k && i % 2 === 0) trail(edge, a);
				if (k % 2 === 0) point(0.55*dx, 0.55*dy, b, 1510, a);
			}
			// Facets at the tips and a broken dial in the five gaps.
			if (i % 2 === 0) {
				for (let k = 0; k < 11; k++) {
					const r = 0.61 + k*0.033;
					point(x*r, y*r, c, 1460, b);
				}
			} else {
				const angle = i*Math.PI/5;
				for (let k = -12; k <= 12; k++) {
					const t = angle + k*0.036;
					point(0.83*Math.sin(t), -0.83*Math.cos(t), b, 1520, a);
					if (k % 3 === 0) point(0.9*Math.sin(t), -0.9*Math.cos(t), c, 1390);
				}
				glint(point, 0.64*Math.sin(angle), -0.64*Math.cos(angle), 0.074, c);
			}
		}
		glint(point, 0, 0, 0.163, c);
	});

	pattern('Bouquet', (point, [a, b, c]) => {
		// Two offset whorls open first, followed by eight smaller five-petal flowers.
		for (let i = 0; i < 8; i++) {
			const angle = PI_2*i/8;
			for (let j = 0; j < 30; j++) {
				const t = PI_2*j/30;
				const r = 0.12 + 0.51*(1 - Math.cos(t))/2;
				const outer = angle + 0.29*Math.sin(t);
				const inner = outer + Math.PI/8;
				point(r*Math.cos(outer), r*Math.sin(outer), a, 1780, b);
				if (j % 2 === 0) point(0.62*r*Math.cos(inner), 0.62*r*Math.sin(inner), c, 1530, a);
			}
			const axis = angle + Math.PI/8;
			const bud = point(1.16*Math.cos(axis), 1.16*Math.sin(axis), a);
			bud.life = bud.fullLife = 556 + (i % 4)*43;
			trail(bud, c);
			const random = seededRandom(Math.floor(shellRandom() * 2 ** 32));
			bud.onDeath = star => {
				for (let k = 0; k < 35; k++) {
					const t = PI_2*k/35;
					const speed = 1.15 + 0.48*Math.cos(5*t);
					Star.add(star.x, star.y, i % 2 ? a : b, t + axis, speed, 950 + random()*160, 0, -0.25);
					if (k % 5 === 0) Star.add(star.x, star.y, c, t, 0.44, 780, 0, -0.25);
				}
				BurstFlash.add(star.x, star.y, 26);
				if (i < 4) soundManager.playSound('burstSmall');
			};
		}
		glint(point, 0, 0, 0.12, c);
	});

	// Dream sky
	define('Moon', 'gold', (g, a, b, c) => {
		const p = g.local(-4, 1, -0.28);
		p.curve(a, [14,-92, -109,-100, -117,91, 6,94, 50,94, 79,64, 87,37], 2.4);
		p.curve(a, [14,-92, -62,-46, -2,69, 87,37], 2.4);
		p.curve(b, [0,-85, -87,-55, -63,99, 66,60], 3);
		for (let i = 0; i < 70; i++) {
			const t = (0.43 + shellRandom()*0.94)*PI;
			const r = 62 + shellRandom()*16;
			p.dot(7 + r*cos(t), 2 + r*sin(t), i%4 ? b : COLOR.White, 1220);
		}
		g.jewel(c, 34,-27, 38,5,0.47);
		g.jewel(COLOR.White, 34,-27, 17,5);
		for (const [x,y,r] of [[-83,-51,8],[68,6,9],[52,-84,6],[-86,57,5],[2,6,5]]) g.jewel(c,x,y,r);
	});

	define('Stargate', 'sky', (g, a, b, c) => {
		g.oval(a,0,0,93,93,168);
		for (let i = 0; i < 3; i++) {
			const p = g.local(0,0, i*PI/3 + 0.28);
			p.oval([a,b,c][i], 0,0, 81,31,112);
			p.jewel(COLOR.White,81,0,6);
		}
		for (let i = 0; i < 48; i++) {
			const t = i*tau/48;
			const p = g.local(0,0,t);
			if (i%6 === 0) p.line(c,[86,-7,101,0,86,7,86,-7],4);
			else p.line(b,[97,0,i%2 ? 100 : 104,0]);
		}
		g.oval(b,0,0,20,20,38);
		g.jewel(COLOR.White,0,0,15);
	});

	// Twelve stylised zodiac star maps. A break starts a separate chain.
	const zodiac = [
		[[-68,-31, 22,-18, 58,1, 69,26, 51,34]],
		[[-68,-48,-17,6,10,15,31,2,71,-70],[-17,6,10,32,47,62],[10,15,10,32]],
		[[-43,-63,-30,-35,-10,14,-25,58],[-10,14,6,69],[-30,-35,29,-49,39,-75],[29,-49,45,8,38,52],[45,8,70,45]],
		[[0,-70,13,-15,0,17,-59,58],[0,17,54,64],[13,-15,55,-38]],
		[[-68,-20,-43,-47,-14,-37,-15,-8,-38,8,-52,43,25,28,68,53,40,7,-38,8],[25,28,40,7]],
		[[-68,-46,-29,-24,5,-32,20,0,54,10,65,51],[-29,-24,-7,13,20,0],[-7,13,-44,48],[20,0,10,64]],
		[[-52,6,4,-57,49,-14,25,14,-52,6,-65,42],[25,14,56,45]],
		[[-58,21,-71,45,-49,62,-21,59,-5,37,3,-5,34,-43,62,-66],[34,-43,77,-34],[34,-43,58,-3]],
		[[-64,10,-36,-20,-3,-8,20,-48,37,-10,65,8,25,30,-3,-8,-18,36,-36,-20],[25,30,50,64]],
		[[-72,-35,0,-12,70,-40,26,42,-12,58,-72,-35],[0,-12,26,42]],
		[[-71,-36,-32,-16,-12,-33,12,-11,38,-29,69,0],[-32,-16,-47,25,-34,53],[12,-11,7,25,30,59]],
		[[-66,22,-46,6,-29,32,-61,46,-66,22],[-29,32,10,48,63,57,29,0,14,-42,-7,-64,21,-72,14,-42]]
	];
	define('Constellation', 'sky', (g,a,b,c) => {
		const map = zodiac[Math.floor(shellRandom()*zodiac.length)];
		g.oval(b,0,0,94,94,131);
		for (let i=0; i<12; i++) {
			const p = g.local(0,0,i*tau/12);
			p.oval(a,0,0,101,101,11,0.06,0.38);
			p.line(c,[89,0,105,0],3);
		}
		const seen = new Set();
		for (const chain of map) {
			g.line(a,chain,3.3);
			for (let j=0; j<chain.length; j+=2) {
				const x = chain[j], y = chain[j+1], key = 1000*x+y;
				if (seen.has(key)) continue;
				seen.add(key);
				g.jewel(c,x,y,6+shellRandom()*4);
				g.dot(x,y,COLOR.White);
			}
		}
		for (let i=0;i<44;i++) {
			const r = sqrt(shellRandom())*85, t = tau*shellRandom();
			g.dot(r*cos(t),r*sin(t),b,1250);
		}
	});

	define('Aurora', 'sky', (g,a,b,c) => {
		for (let i=0;i<92;i++) {
			const t=i/91, x=198*t-99;
			const y=21*sin(t*8-1)+17*sin(14*t)+12;
			const h=22+49*sin(t*PI)**2+14*cos(17*t);
			for (let k=0;k<=7;k++) {
				const u=k/7;
				g.dot(x+u*(12*sin(t*7)+5),y-h*u,k<2 ? a : k<5 ? b : c,
					1240+490*(1-u), k<2 ? COLOR.Green : k<5 ? a : b);
			}
		}
		for (let i=0;i<3;i++) {
			const p=g.local(0, i*7);
			p.line(i===0?a:b,[-91,68,-63,40,-39,58,-15,35,16,65,42,46,78,68],4,1510);
		}
		g.jewel(COLOR.White,58,-62,10);
		g.oval(COLOR.White,-12,-53,12,12,20,0.25,4.13);
		g.oval(c,-7,-58,11,11,14,1,2.22);
		g.jewel(c,-69,-52,6);
	});

	define('Black Hole', 'gold', (g,a,b,c) => {
		const p=g.local(0,0,-0.22);
		p.oval(a,0,0,45,45,112);
		p.oval(b,0,0,51,51,96,PI,PI);
		for(let k=0;k<4;k++) {
			const r = 76+k*11;
			for(let i=0;i<144;i++) {
				const t=tau*i/144, x=r*cos(t), y=(12+4*k)*sin(t);
				if (y<0 && abs(x)<50) continue;
				p.dot(x,y, i%8 ? [b,a,c,a][k] : COLOR.White, 1470+k*96);
			}
			p.oval(k%2 ? a : b,0,0,52+k*4,54+k*5,48,PI+0.15,PI-0.30);
		}
	});

	define('Meteor Shower','sky',(g,a,b,c,trail) => {
		// Stagger the release of the descending comets, all on the same heading.
		for (let i=0;i<28;i++) {
			const x=shellRandom()*150-45, y=shellRandom()*105-97;
			const tint=[a,b,c,COLOR.White][i%4];
			const head=g.dot(x,y,tint);
			trail(head,tint);
			delayed(head,270+shellRandom()*460,s=>{
				for (let k=0;k<16;k++) {
					const d=0.8+0.30*k;
					const star=Star.add(s.x,s.y,tint,-0.59+shellRandom()*0.033,d,870+shellRandom()*380);
					if(k===15) {
						trail(star,COLOR.White);
						star.sparkFreq=11;
						star.sparkSpeed=0.38;
					}
				}
			});
		}
	});

	define('Hourglass','sky',(g,a,b,c) => {
		for (const sign of sides) {
			const p=g.local(0,0,0,1,sign);
			p.oval(a,0,-83,63,10,91);
			p.oval(c,0,-91,65,9,65);
			for (const side of sides) {
				const h=p.local(0,0,0,side,1);
				h.curve(b,[56,-79,57,-29,14,-33,4,0],2.8);
				h.line(c,[61,-77,61,0],4);
			}
		}
		for(let i=0;i<126;i++) {
			const t=sqrt(shellRandom()), side=shellRandom()*2-1;
			g.dot(t*39*side, -50*t-4, i%4 ? c : a);
			g.dot(t*46*side, 48+t*30, i%3 ? c : b);
		}
		g.line(COLOR.White,[0,-5,0,55],2.3);
		for(let i=0;i<10;i++) {
			const grain=g.dot(shellRandom()*6-3,-20,c);
			delayed(grain,450+75*i,s=>Star.add(s.x,s.y,c,0,3,650));
		}
	});

	// Winter
	function tree(g,a,b,c,mini = false) {
		for (let i=0;i<3;i++) {
			const width = 42 + i*17, y = -72 + i*37;
			for (const side of sides) {
				const p = g.local(0,y,0,side,1);
				p.curve(a,[i ? width*0.3 : 0,0, width*0.54,28,width*0.68,38,width,52,
					width*0.77,62,width*0.2,66,0,65],mini ? 7 : 2.6);
				if (!mini) {
					for (let k=1;k<7;k++) {
						const x=width*k/8;
						p.line(a,[x,57,x-7,47],4);
					}
				}
			}
			g.curve(b,[-width*0.68, y+42, -width*0.4,y+58, width*0.45,y+60,width*0.68,y+42],mini?7:3.4);
			if (!mini) {
				for (let k=-2;k<=2;k++) {
					const x=k*width*0.25;
					g.oval(k%2 ? c : COLOR.White, x, y+36-abs(k)*2,3,3,7);
				}
			}
		}
		g.line(b,[-11,67,-11,86,11,86,11,67],mini ? 6 : 3);
		g.jewel(b,0,-83,18,5,0.46);
	}

	define('Christmas Tree','winter',(g,a,b,c) => {
		tree(g,a,b,c);
		for (const side of sides) {
			g.jewel(b,side*70,-37,8);
			g.jewel(c,side*48,-73,6);
		}
		delayed(g.dot(0,-95,b),710,s=>sparkle(s.x,s.y,COLOR.White,22,0.85,840));
	});

	define('Bells','gold',(g,a,b,c) => {
		for (const side of sides) {
			const p=g.local(side*40,5,-side*0.41);
			for (const sign of sides) {
				p.local(0,0,0,sign,1).curve(a,[0,-46,39,-44,19,4,43,31],2.3);
			}
			p.oval(a,0,35,45,12,78);
			p.oval(b,0,31,43,11,61);
			p.oval(c,0,44,11,12,27);
			p.curve(COLOR.White,[-8,-35,-19,-31,-20,-13,-20,-6],2.6);
			p.jewel(c,0,-5,13,4);
			for (let i=0;i<2;i++) g.local(0,0,0,side,1).oval(b,71,7,22+i*9,32+i*11,16,-0.82,1.64);
		}
		bow(g.local(0,-57,0,1.1),c,a);
	});

	define('Wreath','winter',(g,a,b,c) => {
		g.oval(a,0,0,77,77,122,1.99,5.43);
		g.oval(b,0,0,60,60,83,1.99,5.43);
		for(let i=0;i<18;i++) {
			const p=g.local(0,0,2.05 + i*0.3);
			for (const side of sides) {
				p.line(a,[76,-12,76+side*16,5,76+side*13,15,76,0],5.6);
			}
			if (i%3===1) {
				p.oval(c,90,-9,6,6,13);
				p.oval(c,81,-2,4,4,9);
				p.dot(88,-12,COLOR.White);
			}
		}
		bow(g.local(0,67,0,1.18),c,b);
		g.jewel(b,0,0,26,5,0.46);
	});

	define('Reindeer','gold',(g,a,b,c) => {
		for (const side of sides) {
			const p=g.local(0,0,0,side,1);
			p.curve(a,[0,84,35,82,20,48,36,22,46,3,20,-12,0,-10],2.5);
			p.curve(b,[34,8,47,-15,64,1,79,-4,71,17,57,33,36,20],2.5);
			p.curve(a,[18,-6,20,-42,81,-32,88,-81],2.3);
			p.curve(a,[39,-28,58,-54,26,-60,45,-92],2.6);
			p.curve(b,[59,-38,81,-58,55,-61,67,-81],3);
			p.curve(b,[26,-17,11,-34,24,-56,15,-62],3);
			p.oval(COLOR.White,19,26,4,6,13);
			p.curve(a,[0,47,29,44,27,75,14,79],3.7);
			for(const [x,y] of [[88,-81],[45,-92],[15,-62]]) p.jewel(b,x,y,7);
		}
		g.oval(COLOR.Red,0,60,12,9,27);
		g.dot(-3,58,COLOR.White);
		g.oval(COLOR.Rose,0,60,7,5,16);
		g.jewel(c,0,10,10);
	});

	define('Snow Globe','winter',(g,a,b,c) => {
		g.oval(b,0,-13,84,84,162,2.21,5.0);
		g.oval(COLOR.White,0,-13,78,78,32,3.42,1.11);
		g.oval(c,0,55,56,8,82);
		g.line(a,[-55,55,-69,84,69,84,55,55],2.8);
		g.line(b,[-63,77,63,77],3);
		tree(g.local(0,5,0,0.51),a,b,c,true);
		for (let i=0;i<78;i++) {
			const t=tau*shellRandom(), r=74*sqrt(shellRandom());
			const s=g.dot(r*cos(t),r*sin(t)-16,COLOR.White,1730);
			delayed(s,530+shellRandom()*670,z=>Star.add(z.x,z.y,COLOR.White,0,0.84,760,0.16));
		}
	});

	define('Gift','spring',(g,a,b,c) => {
		g.line(a,[-69,-20,-69,76,69,76,69,-20,-69,-20],2.6);
		g.line(c,[-78,-45,78,-45,78,-20,-78,-20,-78,-45],2.6);
		for(const side of sides) {
			g.line(b,[side*11,-45,side*11,76],2.3);
			g.line(b,[side*11,18,side*69,18,side*69,34,side*11,34],2.6);
			g.jewel(b,side*40,55,10);
			g.jewel(c,side*39,-1,9);
		}
		bow(g.local(0,-54,0,1.35),b,a);
		for (let i=0;i<7;i++) {
			const x=(i-3)*26;
			const s=g.dot(x,-95+abs(x)*0.35,INVISIBLE);
			delayed(s,645+i*39,z=>{
				sparkle(z.x,z.y,[a,b,c,COLOR.Ice][i%4],28,1.4,790);
				BurstFlash.add(z.x,z.y,22);
			});
		}
	});

	define('Crystal Crown','sky',(g,a,b,c) => {
		for(const side of sides) {
			const p=g.local(0,0,0,side,1);
			p.line(a,[0,-80,24,-13,53,-54,65,-1,96,-35,72,57,0,62],2.6);
			p.line(b,[0,-60,0,14,24,-13,36,22,53,-54,65,24,96,-35],3.6);
			p.line(a,[0,62,0,74,72,69,72,57],2.8);
			p.line(c,[0,43,72,39],3.1);
			p.jewel(c,52,-59,8);
			p.jewel(c,96,-39,7);
			p.jewel(COLOR.White,47,13,12);
			for(let i=1;i<=7;i++) p.dot(i*9,51-i*0.6,c);
		}
		g.jewel(COLOR.White,0,-83,13);
		g.jewel(c,0,9,28,4,0.57);
		g.jewel(b,0,9,12,4);
	});

	// New Year
	function tassel(g,a,b) {
		g.oval(a,0,0,5,6,11);
		for (let i=-2;i<=2;i++) g.line(i%2 ? a : b,[i,7,i*3,33-abs(i)*2],3);
	}

	define('Red Lantern','spring',(g,a,b,c) => {
		g.oval(a,0,-10,77,57,146);
		for (const width of [25,54]) g.oval(c,0,-10,width,56,98);
		for (const side of sides) {
			const p=g.local(0,-10,0,1,side);
			p.line(b,[-32,51,-32,63,32,63,32,51,-32,51],2.4);
			p.curve(b,[-63,32,-36,49,36,49,63,32],3);
		}
		g.line(b,[0,-73,0,-96],3);
		g.jewel(b,0,-10,19);
		tassel(g.local(0,60),b,a);
	});

	define('Chinese Knot','spring',(g,a,b,c) => {
		// Alternating gaps let the two strands pass over and under one another.
		const p=g.local(0,-12,PI/4);
		for(let i=0;i<4;i++) {
			const q=p.local(0,0,i*PI/2);
			for(const x of [-36,-12,12,36]) {
				q.curve(a,[x-6,-40,x-6,-73,x+6,-73,x+6,-40],2.8);
				q.line(c,[x-6,-40,x+6,-40],4);
			}
		}
		for(let j=0;j<2;j++) {
			const q=p.local(0,0,j*PI/2);
			for(let i=0;i<8;i++) {
				const x=-42+i*12;
				for(let k=0;k<8;k++) {
					const y=-42+k*12;
					const gap=(i+k+j)%2 ? 2.5 : 0;
					q.line(i%2?a:c,[x,y-6+gap,x,y+6-gap],2.25);
				}
			}
		}
		for(const side of sides) tassel(g.local(side*19,61),b,a);
		g.oval(b,0,-91,8,9,18);
	});

	define('Koi','spring',(g,a,b,c) => {
		for(let i=0;i<2;i++) {
			const p=g.local(0,0,i*PI);
			const tint=i?a:b;
			p.curve(tint,[-68,16,-91,-22,-31,-89,51,-59,0,-62,-16,-21,-28,7,-38,26,-58,30,-68,16],2.5);
			p.curve(tint,[50,-59,71,-81,90,-83,98,-67,74,-68,87,-34,73,-22,69,-40,57,-49,50,-59],3);
			p.curve(c,[-39,-50,-44,-73,-20,-90,7,-90,-3,-74,14,-66,19,-63],3);
			p.curve(c,[-28,-30,-6,-41,8,-23,13,-14,1,-18,-9,-4,-31,-2],3);
			p.curve(COLOR.White,[-69,-9,-56,1,-45,-2,-29,-10],3.7);
			p.oval(COLOR.White,-58,7,4,4,10);
			p.oval(tint,-44,-30,10,8,14);
			p.oval(c,-19,-51,10,6,12);
			p.curve(tint,[-56,24,-67,24,-75,31,-75,44],3.6);
		}
		g.jewel(COLOR.White,0,0,9);
	});

	define('Ingot','gold',(g,a,b,c) => {
		for(const side of sides) {
			const p=g.local(0,0,0,side,1);
			p.curve(a,[0,64,75,67,88,6,99,-35,76,-24,65,0,0,1],2.1);
			p.curve(b,[0,53,62,59,74,14,90,-17],3.1);
			p.curve(a,[0,-60,43,-62,52,-23,51,-6],2.5);
			p.curve(COLOR.White,[0,-49,13,-49,24,-44,30,-37],3);
			p.line(b,[50,-26,98,-35],3.3);
			p.jewel(c,47,23,9);
			p.jewel(a,79,-69,12);
		}
		g.oval(c,0,25,23,21,46);
		g.line(a,[-8,17,8,17,8,33,-8,33,-8,17],2.6);
		for(let i=0;i<26;i++) {
			const s=g.dot((shellRandom()-0.5)*157,50+shellRandom()*15,b);
			delayed(s,790+shellRandom()*340,z=>Star.add(z.x,z.y,a,0,2.8,720,0.4));
		}
	});

	// Roman numerals on the clock face.
	define('Midnight','gold',(g,a,b,c) => {
		g.oval(a,0,0,91,91,170);
		g.oval(b,0,0,85,85,72);
		const dial=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
		for(let i=0;i<12;i++) {
			const p=g.local(0,0,i*tau/12);
			const text=dial[i];
			for(let k=0;k<text.length;k++) {
				const q=p.local(10*(k-(text.length-1)/2),-68);
				if(text[k]==='I') q.line(a,[0,-7,0,8],2.5);
				if(text[k]==='V') q.line(a,[-4,-7,0,7,4,-7],2.5);
				if(text[k]==='X') {
					q.line(a,[-4,-7,4,7],2.5);
					q.line(a,[4,-7,-4,7],2.5);
				}
			}
			p.line(c,[0,-97,0,-104],3);
			for(let k=1;k<5;k++) p.dot(96*sin(k*tau/60),-96*cos(k*tau/60),b);
		}
		g.oval(c,0,0,8,8,17);
		g.line(COLOR.White,[0,14,0,-55,-5,-45,5,-45,0,-55],2.2);
		g.line(b,[0,0,-12,-40,-15,-30,-12,-40,-5,-34],2.5);
		for (const ms of [300,620,940]) {
			delayed(g.dot(0,0,INVISIBLE),ms,z=>{
				for(let i=0;i<48;i++) Star.add(z.x,z.y,b,tau*i/48,1.82,660,0,-0.26);
			});
		}
	});

	const numerals = [
		[-13,-31,13,-31,19,-24,19,24,13,31,-13,31,-19,24,-19,-24,-13,-31],
		[-10,-22,0,-31,0,31,-13,31,13,31],
		[-19,-20,-12,-31,12,-31,19,-23,19,-10,-19,25,-19,31,19,31],
		[-18,-31,12,-31,19,-23,19,-6,11,0,-6,0,11,0,19,8,19,23,11,31,-18,31],
		[12,31,12,-31,-20,10,21,10],
		[19,-31,-17,-31,-17,-2,10,-2,19,7,19,23,11,31,-18,31],
		[17,-31,-11,-31,-19,-22,-19,23,-11,31,11,31,19,23,19,5,11,-3,-19,-3],
		[-19,-31,19,-31,-8,31],
		[-12,0,-19,-7,-19,-23,-12,-31,12,-31,19,-23,19,-7,12,0,-12,0,-19,8,-19,23,-12,31,12,31,19,23,19,8,12,0],
		[19,3,-12,3,-19,-5,-19,-23,-12,-31,12,-31,19,-23,19,23,12,31,-17,31]
	];
	define('New Year','gold',(g,a,b,c) => {
		// Celebrate the coming year in December and the current year otherwise (UTC+8).
		const date=new Date(Date.now()+8*3600000);
		const year=date.getUTCFullYear()+(date.getUTCMonth()===11 ? 1 : 0);
		Array.from(String(year)).forEach((digit,i)=>{
			const p=g.local((i-1.5)*52,0);
			p.line(a,numerals[digit],2.1);
			p.local(2.8,2.8).line(b,numerals[digit],3.4);
		});
		for(const side of sides) {
			const p=g.local(0,0,0,1,side);
			p.curve(c,[-90,47,-37,69,37,69,90,47],3.6);
			p.jewel(a,0,77,10);
			for (const x of [-47,47]) p.jewel(b,x,70,6);
		}
		for(let i=0;i<36;i++) {
			delayed(g.dot(-90+5*i,37,INVISIBLE),1110+shellRandom()*210,z=>{
				const s=Star.add(z.x,z.y,COLOR.Gold,0,1+shellRandom()*2,740);
				s.sparkFreq=58;
				s.sparkSpeed=0.2;
			});
		}
	});

	define('Fortune','spring',(g,a,b,c) => {
		g.line(a,[0,-108,108,0,0,108,-108,0,0,-108],2.4);
		g.line(c,[0,-98,98,0,0,98,-98,0,0,-98],4.5);
		// Stroke paths for 福 keep the same proportions without depending on fonts.
		const strokes=[
			[-37,-39,-25,-30],[-48,-18,-19,-20,-32,1,-53,17],
			[-32,0,-32,40],[-31,1,-16,12],
			[-9,-45,38,-47],[-5,-33,-4,-12,35,-12,35,-34,-5,-33],
			[-10,-1,-9,42,39,41,41,-2,-10,-1],[16,0,16,40],[-9,19,39,19]
		];
		for (const stroke of strokes) {
			g.line(b,stroke,2.3);
			g.local(2,1.5).line(b,stroke,3.4);
		}
		g.jewel(b,0,67,8);
		g.jewel(b,0,-70,8);
	});

	define('Sky Lanterns','spring',(g,a,b,c) => {
		for (const [x,y,r] of [[0,1,1],[-68,-47,0.58],[65,-56,0.48],[68,43,0.48],[-62,59,0.34]]) {
			// Hand the finished outline to a new set of drifting embers.
			const p=brush((dx,dy,tint)=>{
				const star=g.dot(x+r*dx,y+r*dy,tint);
				delayed(star,820,s=>{
					const ember=Star.add(s.x,s.y,tint,PI,1.25+r*0.23,1270,0.25);
					ember.heavy=true;
				});
				return star;
			});
			const step=3/r;
			for (const side of sides) {
				const q=p.local(0,0,0,side,1);
				q.curve(a,[0,-51,36,-50,36,-43,33,-20,31,1,27,21,20,38],step);
				q.line(c,[11,-49,8,38],step*1.4);
			}
			p.oval(b,0,39,21,6,ceil(38*r));
			p.oval(b,0,-38,33,8,ceil(42*r));
			p.curve(b,[0,34,-15,25,1,14,-1,6,4,18,13,25,0,34],step);
			for (let i=0;i<11;i++) {
				const ember=g.dot(x+r*(shellRandom()*28-14),y+r*(34-shellRandom()*15),b);
				delayed(ember,720+shellRandom()*490,z=>Star.add(z.x,z.y,b,PI,1.4,960));
			}
		}
	});

	// Romantic fantasy
	define('Rose','dream',(g,a,b,c) => {
		for (let layer=0;layer<4;layer++) {
			const count=layer+4;
			for(let i=0;i<count;i++) {
				const p=g.local(0,0,tau*i/count+layer*0.77);
				const r=29+layer*21;
				p.curve(layer%2 ? a : b,[-0.47*r,-0.39*r, -0.65*r,-r,0.08*r,-1.14*r,0.54*r,-0.74*r,
					0.41*r,-0.6*r,0.15*r,-0.5*r,-0.06*r,-0.47*r],3.6);
			}
		}
		for (let i=0;i<63;i++) {
			const t=i*0.15,r=1+i*0.29;
			g.dot(r*cos(t),r*sin(t),c,1530);
		}
		for (const side of sides) g.jewel(c,side*75,side*68,7);
	});

	define('Angel Wings','dream',(g,a,b,c) => {
		heart(g.local(0,19,0,0.56),a,4.5);
		g.oval(c,0,-40,24,6,45);
		for(const side of sides) {
			const p=g.local(0,0,0,side,1);
			p.curve(c,[15,-4,20,-54,79,-27,105,-75,112,-31,68,-14,42,-11],2.9);
			for(let i=0;i<6;i++) {
				const q=p.local(0,0,0,1-i*0.074,1);
				const y=-39+i*21;
				q.curve(i%2?a:b,[33,6+i*6,53,0+i*7,81,y+34,103,y,102,y+19,78,y+44,43,17+i*6],3.7);
			}
			p.jewel(c,60,-58,8);
		}
	});

	define('Promise Rings','gold',(g,a,b,c)=>{
		for(const side of sides) {
			const p=g.local(36*side,11,side*0.48);
			p.oval(side===1 ? a : b,0,0,53,60,122);
			p.oval(c,0,0,46,53,91);
			for(let k=0;k<26;k++) {
				const t=tau*k/26;
				p.dot(49*cos(t),56*sin(t),COLOR.White);
			}
			p.line(c,[0,-57,-23,-78,-14,-89,14,-89,23,-78,0,-57],2.7);
			p.line(a,[-23,-78,23,-78,0,-89,-8,-78,0,-57,8,-78],2.9);
			p.jewel(COLOR.White,13,-91,10);
		}
		heart(g.local(0,-41,0,0.29),b,6);
	});

	define('Infinity','dream',(g,a,b,c) => {
		for(let i=0;i<312;i++) {
			const t=tau*i/312;
			const x=98*sin(t), y=43*sin(2*t);
			const tint=cos(t)>0?a:b;
			const twist=6*sin(7*t);
			g.dot(x+twist*sin(t),y+twist*cos(t),tint,1790);
			if(i%3) g.dot(x-twist*sin(t),y-twist*cos(t),c,1520,tint);
			if(i%4===0) g.dot(0.86*x,0.67*y,COLOR.White,1450,c);
		}
		for(const side of sides) {
			heart(g.local(side*61,0,0,0.38),side>0?b:a,5.4);
			g.jewel(c,side*32,side*56,8);
		}
		g.jewel(COLOR.White,0,0,11);
	});

	define('Dreamcatcher','dream',(g,a,b,c) => {
		const p=g.local(0,-31);
		p.oval(a,0,0,66,66,131);
		for(let j=0;j<10;j++) {
			const h=p.local(0,0,tau*j/10);
			h.curve(b,[0,-65,45,-32,21,-11,0,-13,-26,-14,-40,-32,0,-65],4.2);
			h.oval(c,0,-65,4,4,7);
		}
		p.jewel(c,0,0,12);
		for(const side of [-1,0,1]) {
			const q=g.local(side*43,side ? 18 : 35,side*0.09);
			q.line(a,[0,0,0,65],3);
			q.oval(c,0,11,4,5,9);
			for(let k=0;k<10;k++) {
				const t=PI*(k+1)/11;
				const y=18+k*4;
				q.line(k%2 ? a : b,[-12*sin(t),y,0,y+8,12*sin(t),y],4);
			}
		}
	});

	define('Hydrangea','dream',(g,a,b,c) => {
		// A sunflower distribution packs the florets into a rounded cluster.
		for(let i=0;i<23;i++) {
			const t=i*2.399963, r=82*sqrt(i/22);
			const p=g.local(r*cos(t),r*sin(t),t);
			const tint=[a,b,c][i%3];
			for(let k=0;k<30;k++) {
				const u=tau*k/30, d=(13+4*cos(5*u))*(1-r/390);
				p.dot(d*cos(u),d*sin(u),tint,1400+350*(1-r/83),i%2 ? a : b);
			}
			p.oval(COLOR.White,0,0,3,3,5);
		}
	});

	define('Magic Circle','sky',(g,a,b,c) => {
		for (const [radius,count,tint] of [[100,170,a],[80,133,b],[42,80,c],[22,42,a]]) {
			g.oval(tint,0,0,radius,radius,count);
		}
		for(let k=0;k<6;k++) {
			const p=g.local(0,0,k*PI/3);
			p.line(a,[0,-79,68,39],3.6);
			p.jewel(c,0,-90,9,4,0.46);
			p.line(b,[-12,-38,0,-57,12,-38],3.8);
			const q=g.local(0,0,(k+0.5)*PI/3);
			q.line(c,[-9,-94,-5,-86,0,-94,5,-86,9,-94],3.2);
			q.dot(0,-103,COLOR.White);
		}
		g.jewel(COLOR.White,0,0,18,6);
	});

	return { create, names: Object.keys(designs) };
})();

// The relay uses exactly the same names as the browser without loading the renderer.
if (typeof module !== 'undefined') module.exports = SpecialShells.names;
