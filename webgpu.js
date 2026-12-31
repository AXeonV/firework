'use strict';

// Only drawing changes. The two Stage objects retain their original input,
// simulation, high-DPI sizing and Canvas 2D fallback.
const webgpuShader = /* wgsl */ `
struct Frame {
	size: vec2f,
	scale: f32,
	fade: f32,
	starWidth: f32,
	sparkWidth: f32,
	squareCaps: f32,
	pad: f32,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var backdrop: texture_2d<f32>;

fn corner(i: u32) -> vec2f {
	return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0;
}

fn clip(p: vec2f) -> vec4f {
	return vec4f(p / frame.size * vec2f(2,-2) + vec2f(-1,1), 0, 1);
}

@vertex fn screen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(corner(i), 0, 1);
}

@fragment fn fade() -> @location(0) vec4f {
	return vec4f(0, 0, 0, frame.fade);
}

struct Flash {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
}

@vertex fn flash(@builtin(vertex_index) i: u32, @location(0) circle: vec4f) -> Flash {
	let uv = corner(i);
	return Flash(clip((circle.xy + circle.z * uv) * frame.scale), uv);
}

// Same four stops as createRadialGradient in the Canvas renderer.
@fragment fn glow(in: Flash) -> @location(0) vec4f {
	let d = length(in.uv);
	let gold = vec4f(1, 160.0/255, 20.0/255, 0.2);
	let orange = vec4f(1, 140.0/255, 20.0/255, 0.11);
	let edge = vec4f(1, 120.0/255, 20.0/255, 0);
	if (d < 0.125) {
		return mix(vec4f(1), gold, saturate((d - 0.024) / 0.101));
	}
	if (d < 0.32) {
		return mix(gold, orange, (d - 0.125) / 0.195);
	}
	return mix(orange, edge, saturate((d - 0.32) / 0.68));
}

struct Segment {
	@location(0) endpoints: vec4f,
	@location(1) color: vec4f,
}

struct Stroke {
	@builtin(position) position: vec4f,
	@location(0) local: vec2f,
	@location(1) @interpolate(flat) halfSize: vec2f,
	@location(2) @interpolate(flat) color: vec3f,
}

// A tightly fitting oriented quad with a one-pixel antialiasing margin.
// All distances below are physical pixels. Avoid normalizing zero velocity.
fn line(i: u32, a: vec2f, b: vec2f, width: f32, extra: f32, tint: vec3f) -> Stroke {
	let delta = (b - a) * frame.scale;
	let len = length(delta);
	let axis = select(vec2f(1,0), delta / max(len, 0.00001), len > 0.00001);
	let halfSize = vec2f(len + extra * width, width) * 0.5;
	let local = corner(i) * (halfSize + vec2f(1));
	let p = (a + b) * (0.5 * frame.scale) + axis * local.x + vec2f(-axis.y, axis.x) * local.y;
	return Stroke(clip(p), local, halfSize, tint);
}

@vertex fn star(@builtin(vertex_index) i: u32, s: Segment) -> Stroke {
	return line(i, s.endpoints.xy, s.endpoints.zw, frame.starWidth, 1, s.color.rgb);
}
@vertex fn spark(@builtin(vertex_index) i: u32, s: Segment) -> Stroke {
	return line(i, s.endpoints.xy, s.endpoints.zw, frame.sparkWidth, 0, s.color.rgb);
}

fn rectCoverage(s: Stroke) -> f32 {
	let delta = s.halfSize - abs(s.local);
	let coverage = clamp(delta + vec2f(0.5), vec2f(0), min(2 * s.halfSize, vec2f(1)));
	return coverage.x * coverage.y;
}

// Canvas applies stroke coverage *after* lightening. Multiplying the colour
// by coverage before max() would erase dim, subpixel sparks on existing trails.
fn lighten(s: Stroke, coverage: f32) -> vec4f {
	let dst = textureLoad(backdrop, vec2i(s.position.xy), 0);
	// Until the first fades have filled the canvas, the sky still shows through.
	let ink = max(dst.rgb, s.color * dst.a) + s.color * (1.0 - dst.a);
	return mix(dst, vec4f(ink, 1), coverage);
}
@fragment fn starInk(s: Stroke) -> @location(0) vec4f {
	let r = s.halfSize.y;
	let d = vec2f(max(abs(s.local.x) - (s.halfSize.x - r), 0), s.local.y);
	let roundCoverage = saturate(r + 0.5 - length(d));
	let alpha = select(roundCoverage, rectCoverage(s), frame.squareCaps > 0);
	return lighten(s, alpha);
}

@fragment fn sparkInk(s: Stroke) -> @location(0) vec4f {
	return lighten(s, rectCoverage(s));
}

`;

async function createWebGPURenderer() {
	const adapter = await navigator.gpu.requestAdapter();
	if (!adapter || adapter.info?.isFallbackAdapter) throw new Error('No hardware WebGPU adapter');
	const device = await adapter.requestDevice();
	const canvas = document.createElement('canvas');
	const context = canvas.getContext('webgpu');
	const format = navigator.gpu.getPreferredCanvasFormat();
	const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
	const shader = device.createShaderModule({ code: webgpuShader });
	const frame = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
	const layout = device.createBindGroupLayout({
		entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }]
	});
	const bindings = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: frame } }] });
	const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
	const textureLayout = device.createBindGroupLayout({
		entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }]
	});
	const strokeLayout = device.createPipelineLayout({ bindGroupLayouts: [layout, textureLayout] });

	// Each instance holds the two endpoints and a packed RGBA colour.
	const words = 5;
	const stride = words * 4;
	const attributes = [
		{ shaderLocation: 0, offset: 0, format: 'float32x4' },
		{ shaderLocation: 1, offset: 16, format: 'unorm8x4' }
	];
	const over = {
		color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
		alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
	};
	const maximum = { operation: 'max', srcFactor: 'one', dstFactor: 'one' };
	const lighten = { color: maximum, alpha: maximum };
	function pipeline(vertex, fragment, blend) {
		const buffers = vertex === 'screen' ? [] : [{ arrayStride: stride, stepMode: 'instance', attributes }];
		return device.createRenderPipelineAsync({
			label: vertex,
			layout: blend === lighten ? strokeLayout : pipelineLayout,
			vertex: { module: shader, entryPoint: vertex, buffers },
			fragment: { module: shader, entryPoint: fragment, targets: [{ format, blend }] },
			primitive: { topology: 'triangle-strip' }
		});
	}

	let history, backdrop, vertices, floats, packed;
	const [fade, flash, star, spark] = await Promise.all([
		pipeline('screen', 'fade', over),
		pipeline('flash', 'glow', over),
		pipeline('star', 'starInk', lighten),
		pipeline('spark', 'sparkInk', lighten)
	]);
	context.configure({ device, format, usage, alphaMode: 'premultiplied' });

	const colors = COLOR_CODES.map(code => {
		const { r, g, b } = COLOR_TUPLES[code];
		return r | g << 8 | b << 16 | 255 << 24;
	});
	const uniforms = new Float32Array(8);

	// Stage resets its pixels even if only the simulation scale changed.
	function resize() {
		const { width, height } = trailsStage.canvas;
		// The browser can keep presenting the previous GPU frame until the next draw.
		canvas.remove();
		canvas.width = width;
		canvas.height = height;
		canvas.style.width = mainStage.canvas.style.width;
		canvas.style.height = mainStage.canvas.style.height;
		history?.destroy();
		if (!width || !height) return;
		history = device.createTexture({
			size: [width, height], format, usage: usage | GPUTextureUsage.TEXTURE_BINDING
		});
		backdrop = device.createBindGroup({
			layout: textureLayout, entries: [{ binding: 0, resource: history.createView() }]
		});
		// Preserve the first launches if the GPU initialises after someone clicks.
		device.queue.copyExternalImageToTexture(
			{ source: trailsStage.canvas }, { texture: history, premultipliedAlpha: true }, [width, height]
		);
	}

	function reserve(count) {
		if (vertices && vertices.size >= count * stride) return;
		const capacity = 2 ** Math.ceil(Math.log2(Math.max(1024, count)));
		vertices?.destroy();
		vertices = device.createBuffer({
			size: capacity * stride, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
		});
		floats = new Float32Array(capacity * words);
		packed = new Uint32Array(floats.buffer);
	}

	function draw(scale, opacity) {
		const { width, height } = trailsStage.canvas;
		if (!width || !height) return;
		const flashes = BurstFlash.active;
		let count = flashes.length;
		for (const code of COLOR_CODES) count += Star.active[code].length + Spark.active[code].length;
		reserve(count);

		let n = 0;
		for (let i = flashes.length - 1; i >= 0; i--) {
			const f = flashes[i];
			floats[n++] = f.x;
			floats[n++] = f.y;
			floats[n++] = f.radius;
			n += words - 3;
		}
		function packSegments(particles) {
			const start = n / words;
			for (let i = 0; i < colors.length; i++) {
				const group = particles.active[COLOR_CODES[i]];
				for (let j = 0; j < group.length; j++) {
					const s = group[j];
					if (particles === Star && !s.visible) continue;
					floats[n++] = s.x;
					floats[n++] = s.y;
					floats[n++] = s.prevX;
					floats[n++] = s.prevY;
					packed[n++] = colors[i];
				}
			}
			return start;
		}
		const starStart = packSegments(Star);
		const sparkStart = packSegments(Spark);
		const end = n / words;
		uniforms[0] = width;
		uniforms[1] = height;
		uniforms[2] = scale;
		uniforms[3] = opacity;
		uniforms[4] = Star.drawWidth * scale;
		uniforms[5] = Spark.drawWidth * scale;
		uniforms[6] = isLowQuality ? 1 : 0;
		device.queue.writeBuffer(frame, 0, uniforms);
		if (n) device.queue.writeBuffer(vertices, 0, floats, 0, n);

		const encoder = device.createCommandEncoder();
		function begin(texture) {
			const pass = encoder.beginRenderPass({
				colorAttachments: [{ view: texture.createView(), loadOp: 'load', storeOp: 'store' }]
			});
			pass.setBindGroup(0, bindings);
			pass.setVertexBuffer(0, vertices);
			return pass;
		}
		const trails = begin(history);
		trails.setPipeline(fade);
		trails.draw(4);
		if (starStart) {
			trails.setPipeline(flash);
			trails.draw(4, starStart);
		}
		trails.end();

		const output = context.getCurrentTexture();
		encoder.copyTextureToTexture({ texture: history }, { texture: output }, [width, height]);
		if (end > starStart) {
			const strokes = begin(output);
			strokes.setBindGroup(1, backdrop);
			if (sparkStart > starStart) {
				strokes.setPipeline(star);
				strokes.draw(4, sparkStart - starStart, 0, starStart);
			}
			if (end > sparkStart) {
				strokes.setPipeline(spark);
				strokes.draw(4, end - sparkStart, 0, sparkStart);
			}
			strokes.end();
			encoder.copyTextureToTexture({ texture: output }, { texture: history }, [width, height]);
		}
		device.queue.submit([encoder.finish()]);
		while (flashes.length) BurstFlash.returnInstance(flashes.pop());
		if (!canvas.isConnected) {
			canvas.style.pointerEvents = 'none';
			trailsStage.canvas.after(canvas);
			trailsStage.canvas.style.visibility = 'hidden';
		}
	}

	device.lost.then(() => {
		canvas.remove();
		trailsStage.ctx.clearRect(0, 0, trailsStage.canvas.width, trailsStage.canvas.height);
		trailsStage.canvas.style.visibility = '';
		gpuRenderer = null;
		document.documentElement.dataset.renderer = 'canvas';
	});
	resize();
	return { draw, resize };
}
