/* A miniature software renderer. The spinning maps are generated once, in
   longitude/latitude space. Sphere normals, the ring plane and the light
   direction all use the same local coordinates (+z points at the viewer). */
(() => {
  'use strict';
  const Relief = reliefFactory();
  const { TAU, clamp, ease, smooth, mix, random, ramp } = Relief.math;

  // Accent, pole tilt, projected flattening of the equator, spin period,
  // texture resolution, sprite resolution, atmospheric scatter, and albedo.
  const bodies = [
    ['#efbf74', .09, .27, 73, 256, 96, .22, '672d1d 9b4524 d88335 f4b75d ffe4a6'],
    ['#ff8861', .25, .16, 58, 256, 112, .37, '371522 711f19 ae3013 e95a22 ff9956 ffc88e'],
    ['#68e0d1', -.18, .13, 61, 256, 144, .82, '093748 00626d 1da9b2 62ddd4 acf3dc'],
    ['#80baff', .26, -.25, 82, 512, 176, 1, '041940 063074 0454af 308bdb 57b3e8'],
    ['#f8cb90', -.37, .237, 49, 512, 224, .52, '773227 a14d2c c67a45 e9ab71 f8cf96 f6e4bc fff4d7'],
    ['#c5b9e8', -.14, .18, 123, 256, 144, .08, '443e5c 605573 8c849e bcb4cd dfd9ec f6edf3'],
    ['#88daba', .39, .18, 45, 256, 152, .72, '0f4841 2a7b6e 68b193 8fd8be 9de1cf c5efcd f7f4c9'],
    ['#ed9cb3', -.28, .10, -70, 256, 128, .11, '50233f 813550 af4c6a da7692 f4a3b0 fbc6b5'],
  ].map(([accent, tilt, s, period, w, d, haze, palette]) => ({ accent, tilt, s, period, w, d, haze, palette }));
  window.OrbitaMiniatures?.register(bodies);
  const cache = new Map(), miniatures = new Map(), materials = new Map();

  const lattice = Float32Array.from({ length: 65536 }, random(4431));
  // Wrap the first axis to make a seamless map. sx is a power of two.
  function noise(x, y, sx, sy, salt) {
    x *= sx;
    y *= sy;
    const i = Math.floor(x), j = Math.floor(y);
    const tx = x - i, ty = y - j;
    const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
    const row = salt + j * 547;
    const a = ((i & (sx - 1)) + row) & 65535;
    const b = (((i + 1) & (sx - 1)) + row) & 65535;
    const top = lattice[a], bottom = lattice[(a + 547) & 65535];
    const above = top + u * (lattice[b] - top);
    const below = bottom + u * (lattice[(b + 547) & 65535] - bottom);
    return above + v * (below - above) - .5;
  }
  function field(x, y, sx, sy, salt) {
    return noise(x, y, sx, sy, salt) + .55 * noise(x, y, 2 * sx, 2 * sy, salt + 19)
      + .3 * noise(x, y, 4 * sx, 4 * sy, salt + 117) + .16 * noise(x, y, 8 * sx, 8 * sy, salt + 307);
  }

  function* craters(kind, w, heights, albedo) {
    const rng = random(201 + kind * 544);
    const moon = kind === 5;
    const num = moon ? 500 : 170;
    const h = w / 2;
    for (let i = 0; i < num; i++) {
      const r = (moon ? 1 : .72) * (1.25 + 15 / Math.sqrt(i + 1)) * (.6 + .6 * rng());
      const cx = rng() * w;
      const cy = (.1 + .8 * rng()) * h;
      const stretch = Math.sin(Math.PI * cy / h);
      const depth = r * (moon ? .14 : .085);
      for (let y = Math.max(0, Math.floor(cy - 1.4 * r)); y < Math.min(h, cy + 1.4 * r); y++) {
        for (let x = Math.floor(cx - 1.4 * r / stretch); x < cx + 1.4 * r / stretch; x++) {
          const dx = (x - cx) * stretch, dy = y - cy;
          const d = Math.sqrt(dx * dx + dy * dy) / r;
          if (d >= 1.4) continue;
          const p = y * w + (x & (w - 1));
          const rim = (1 - smooth(0, .35, Math.abs(d - 1))) * (.32 + .3 * rng());
          const floor = 1 - smooth(.34, 1, d);
          heights[p] += (rim - floor) * depth;
          albedo[p] += rim * .26 - floor * .055;
        }
      }
      if (i < 9 || !(i & 15)) yield;
    }
  }

  // Filter scalar terrain before applying the colour ramp. Only rocks need
  // relief. Ocean maps carry a cloud mask which also softens the reflection.
  function* buildMap(kind, w) {
    const h = w / 2, n = w * h;
    const tint = new Float32Array(n);
    const gas = kind === 4 || kind === 6;
    const sea = kind === 2 || kind === 3;
    const rock = !gas && !sea;
    const height = rock ? new Float32Array(n) : null;
    const stride = gas ? 1 : sea ? 2 : 4;
    const tex = new Float32Array((n + n / 4 + n / 16) * stride);
    const seed = 5381 * (kind + 2);
    for (let j = 0; j < h; j++) {
      const v = (j + .5) / h;
      for (let i = 0; i < w; i++) {
        const u = i / w, p = j * w + i;
        const warp = field(u, v, 8, 4, seed);
        const fold = field(u, v, 16, 8, seed + 271);
        const x = u + .07 * warp;
        const y = v + .09 * fold;
        const grit = noise(x, y, 256, 128, seed + 1643);
        if (gas) {
          // Zonal winds with turbulent shear at the edges of the belts.
          const turbulence = field(u + .13 * warp, v + .04 * fold, 32, 24, seed + 789);
          let latitude = v, storm = 0;
          if (kind === 4) {
            const dx = (u - .443) / .046, dy = (v - .355) / .038;
            const r = Math.sqrt(dx * dx + dy * dy);
            if (r < 2) {
              const angle = 3.8 * (1 - smooth(0, 2, r));
              latitude = .355 + .038 * (dy * Math.cos(angle) - dx * Math.sin(angle));
              storm = .14 * (1 - smooth(0, .35, Math.abs(r - .96))) - .22 * (1 - smooth(.4, 1, r));
            }
          }
          const polar = smooth(.32, .49, Math.abs(v - .5));
          const jetShear = (1 - .92 * polar) * (.017 * fold + .012 * turbulence);
          const z = .5 + .5 * Math.sin((latitude - .5) * Math.PI) + jetShear;
          const jet = Math.sin(z * 70 + 1.8 * Math.sin(z * 15));
          const bands = field(u, z, 2, 17, seed + 161);
          const streaks = field(u, z, 16, 89, seed + 1129);
          const flow = .38 * bands + .29 * streaks + .10 * turbulence + .07 * grit;
          tint[p] = .57 + .22 * jet + (1 - .84 * polar) * flow - .16 * polar + storm;
        } else if (sea) {
          const waves = field(x, y, 16, 8, seed + 463);
          const cloud = field(u + .12 * fold, v + .065 * waves, 16, 15, seed + 893);
          const streaks = field(x + .04 * cloud, y - .11 * waves, 64, 42, seed + 1229);
          const poles = smooth(.30, .49, Math.abs(v - .5));
          tint[p] = .53 + .49 * warp + .38 * waves + .16 * streaks;
          const coverage = smooth(.01, .52, .78 * cloud + .31 * waves + .31 * streaks + .1 * grit + .5 * poles);
          tex[p * stride + 1] = coverage;
        } else {
          const bed = field(x, y, 8, 4, seed + 775);
          const stone = field(x + .04 * bed, y, 32, 16, seed + 1133);
          const dust = field(u, v, 64, 32, seed + 57);
          const fissure = kind === 1 ? 1 - smooth(.005, .045, Math.abs(.3 * warp + bed + .31 * stone)) : 0;
          height[p] = .60 * bed + .41 * stone + .15 * dust + .14 * grit;
          tint[p] = .57 + .44 * bed + .3 * stone + .2 * dust + .15 * grit + fissure * .23;
          if (kind === 7) {
            // A belt of eroded rose-coloured plateaus with branching scarps.
            const ridge = field(u + .08 * fold, v + .12 * warp + .04 * stone, 4, 8, seed + 731);
            const rim = 1 - smooth(.01, .12, Math.abs(ridge));
            const mesa = smooth(-.12, .05, ridge);
            height[p] = .69 * height[p] + .42 * mesa + .17 * rim;
            tint[p] = .47 + .42 * bed + .23 * stone + .14 * dust + .26 * mesa - .16 * rim;
          }
          tex[p * stride + 3] = fissure * smooth(-.24, .12, fold);
        }
      }
      if (j % 2 === 1) yield;
    }
    if (rock && kind !== 1) yield* craters(kind, w, height, tint);
    for (let p = 0; p < n; p++) {
      const offset = p * stride;
      tex[offset] = clamp(tint[p]) * 1023;
      if (rock) {
        const x = p & (w - 1), row = p - x;
        tex[offset + 1] = .7 * (height[row + ((x - 1) & (w - 1))] - height[row + ((x + 1) & (w - 1))]);
        tex[offset + 2] = .7 * (height[p < w ? p : p - w] - height[p + w < n ? p + w : p]);
      }
      if ((p & 2047) === 2047) yield;
    }
    // At high latitudes the meridians converge. Average adjacent longitudes
    // with a progressively wider footprint, wrapping at the antimeridian.
    const scan = new Float32Array(w * stride);
    for (let j = 0; j < h; j++) {
      const span = .74 / Math.sin(Math.PI * (j + .5) / h);
      if (span <= 1) continue;
      const end = Math.ceil(span), row = j * w * stride;
      scan.fill(0);
      for (let k = 1 - end; k < end; k++) {
        const weight = (span - Math.abs(k)) / (span + (end - 1) * (2 * span - end));
        for (let x = 0; x < w; x++) {
          const p = row + ((x + k) & (w - 1)) * stride;
          for (let c = 0; c < stride; c++) scan[stride * x + c] += weight * tex[p + c];
        }
      }
      tex.set(scan, row);
      yield;
    }
    // Two smaller levels limit texture shimmer at grazing view angles.
    let src = 0, dest = n * stride;
    for (const width of [w, w / 2]) {
      const start = dest;
      for (let y = 0; y < width / 2; y += 2) {
        for (let x = 0; x < width; x += 2) {
          const a = src + (y * width + x) * stride, b = a + width * stride;
          for (let c = 0; c < stride; c++) {
            tex[dest++] = (tex[a + c] + tex[b + c] + tex[a + c + stride] + tex[b + c + stride]) * .25;
          }
        }
        if (!(y & 15)) yield;
      }
      src = start;
    }
    return { tex, stride, colors: ramp(bodies[kind].palette) };
  }

  // A visit can be interrupted at any row. A manual cut, a photograph
  // or a film then finishes precisely the same texture on demand.
  const pending = new Map();
  function prime(ids, until) {
    for (const id of ids) {
      const w = bodies[id].w, key = 8 * w + id;
      if (materials.has(key)) continue;
      if (!pending.has(id)) pending.set(id, buildMap(id, w));
      const steps = pending.get(id);
      while (true) {
        if (performance.now() >= until) return false;
        const part = steps.next();
        if (part.done) {
          materials.set(key, part.value);
          pending.delete(id);
          break;
        }
      }
    }
    return true;
  }
  // Atlas has two moons. They share their surfaces with the orbital view.
  function warmMoons() {
    if (document.hidden || window.OrbitaMiniatures?.close()) return;
    if (!prime([5, 7], performance.now() + 3)) window.setTimeout(warmMoons, 7);
  }
  if (window.document && window.setTimeout) window.setTimeout(warmMoons, 980);

  function texture(kind, w) {
    const job = w === bodies[kind].w && pending.get(kind);
    if (job) pending.delete(kind);
    const steps = job || buildMap(kind, w);
    let part;
    do part = steps.next(); while (!part.done);
    return part.value;
  }

  function image(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    return { canvas, ctx, pixels: ctx.createImageData(w, h) };
  }

  const inner = 1.16, outer = 2.19, samples = 512 / (outer - inner);
  function integral(profile, x) {
    if (x <= 0) return 0;
    if (x >= 512) return profile[512];
    const i = x | 0;
    return mix(profile[i], profile[i + 1], x - i);
  }
  function opacity(profile, r, spread) {
    const centre = (r - inner) * samples, half = spread * samples;
    return (integral(profile, centre + half) - integral(profile, centre - half)) / (2 * half);
  }
  // A concentric optical-depth profile shared by the visible rings and
  // the shadow they cast. Gaps are transparent geometry, not painted lines.
  function rings(size, s, c) {
    const w = 2 * Math.ceil(size * outer / 2 + 1), h = 2 * Math.ceil(size * outer * s / 2 + 1);
    const sprite = image(w, h);
    const profile = new Float32Array(513);
    const rng = random(209);
    for (let i = 0; i < 512; i++) {
      const r = i / 512 * (outer - inner) + inner;
      const a = r < 1.36 ? .22 : r < 1.77 ? .94 : r < 1.85 ? .018 : r < 2.10 ? .73 : .14;
      const depth = a * (.78 + .13 * Math.sin(r * 101) + .18 * rng() + .13 * Math.cos(r * 48));
      profile[i + 1] = profile[i] + Math.min(1, depth);
    }
    let count = 0;
    const coords = new Float32Array(w * h * 7), data = sprite.pixels.data;
    for (let y = 0; y < h; y++) {
      const yy = (2 * y + 1 - h) / size, z = yy / s * c;
      for (let x = 0; x < w; x++) {
        const xx = (2 * x + 1 - w) / size;
        const projected = xx * xx + yy * yy;
        if (yy < 0 && projected < 1 - 2 / size) continue;
        const r2 = projected + z * z;
        const r = Math.sqrt(r2);
        if (r <= inner - .04 || r >= outer + .04) continue;
        const slope = yy / (s * s);
        const spread = Math.sqrt(xx * xx + slope * slope) / (r * size);
        const density = opacity(profile, r, spread);
        if (density < .002) continue;
        const p = (y * w + x) * 4;
        const visible = yy < 0 ? clamp(.5 + (projected - 1) * size / 4) : 1;
        data[p + 3] = 255 * density * visible;
        const ice = .67 + .36 * density + .07 * rng();
        const tint = .91 + .08 * Math.cos((r - 1.55) * 11) + .13 * smooth(1.86, 2.08, r);
        coords[count++] = p;
        coords[count++] = xx;
        coords[count++] = yy;
        coords[count++] = z;
        coords[count++] = r2;
        coords[count++] = ice;
        coords[count++] = tint;
      }
    }
    return { ...sprite, profile, coords: coords.subarray(0, count) };
  }

  function create(kind, config = bodies[kind], existing) {
    const { tilt, s, period, w, d, haze, accent } = config;
    const c = Math.sqrt(1 - s * s);
    // A clear two-pixel gutter keeps the transformed outline round: otherwise
    // the browser clamps the outer texel at the four sides of the sprite.
    const sprite = image(d + 4, d + 4);
    const key = 8 * w + kind;
    const surface = existing || materials.get(key) || texture(kind, w);
    if (w === bodies[kind].w) materials.set(key, surface);
    const ring = kind === 4 ? rings(d, s, c) : null;
    const points = disk(d, w, c, s, sprite.pixels.data);
    return { canvas: sprite.canvas, ctx: sprite.ctx, pixels: sprite.pixels,
      kind, surface, ring, s, c, tilt, period, d, haze, accent,
      mobile: !!config.mobile, close: !!config.close || d > 256,
      spin: NaN, lx: NaN, ly: NaN, lz: NaN, points };
  }

  // Keep the numeric projection loop independent of canvas access and of
  // the different option objects used for close-ups and miniatures.
  function disk(d, w, c, s, data) {
    const points = new Float32Array(d * d * 12);
    let count = 0;
    for (let j = 0; j < d; j++) {
      const py = (2 * j + 1 - d) / d;
      for (let i = 0; i < d; i++) {
        const px = (2 * i + 1 - d) / d;
        const r = Math.sqrt(px * px + py * py);
        if (r > 1 + 1 / d) continue;
        // Shade the covered part of each boundary pixel at its midpoint.
        const radius = r > 1 - 1 / d ? (r + 1 - 1 / d) / 2 : r;
        const adjust = radius === r ? 1 : radius / r;
        const x = px * adjust, y = py * adjust;
        const z = Math.sqrt(Math.max(0, 1 - radius * radius));
        const ny = c * y - s * z;
        const nz = s * y + c * z;
        const level = z < .135 ? 2 : z < .32 ? 1 : 0;
        const width = w >> level, start = level === 0 ? 0 : level === 1 ? w * w / 2 : w * w * .625;
        const u = (.5 + Math.atan2(x, nz) / TAU) * width + .5 * (width / w - 1);
        const v = Math.max(0, Math.min(width / 2 - 1.001, (.5 + Math.asin(ny) / Math.PI) * width / 2 - .5));
        const p = ((j + 2) * (d + 4) + i + 2) * 4;
        data[p + 3] = 255 * clamp(.5 + (1 - r) * d / 2);
        points[count++] = p;
        points[count++] = x;
        points[count++] = y;
        points[count++] = z;
        points[count++] = u;
        points[count++] = start + (v | 0) * width;
        points[count++] = v % 1;
        points[count++] = ny;
        points[count++] = nz;
        points[count++] = 1 / Math.max(.18, Math.sqrt(1 - ny * ny));
        const depth = 1 - z;
        points[count++] = depth * depth * depth;
        points[count++] = width;
      }
    }
    return points.subarray(0, count);
  }

  function shadeRings(ring, lx, ly, lz, north) {
    const data = ring.pixels.data, coords = ring.coords;
    const iceLight = .71 + .295 * Math.sqrt(Math.abs(north));
    for (let i = 0; i < coords.length; i += 7) {
      const p = coords[i] | 0;
      const proj = coords[i + 1] * lx + coords[i + 2] * ly + coords[i + 3] * lz;
      const light = proj > 0 ? 1 : smooth(.86, 1.2, coords[i + 4] - proj * proj);
      const k = coords[i + 5] * (.11 + iceLight * light);
      const tint = coords[i + 6];
      data[p] = 255 * k;
      data[p + 1] = (162 + 68 * tint) * k;
      data[p + 2] = 198 * tint * k + 5;
    }
    ring.ctx.putImageData(ring.pixels, 0, 0);
  }

  function projectSurface(data, points, tex, stride, colors, profile, kind, haze, c, s, lx, ly, lz, spin) {
    const ring = kind === 4;
    const north = c * ly - s * lz, front = s * ly + c * lz;
    const sea = kind === 2 || kind === 3;
    const rock = !ring && !sea && kind !== 6;
    const shineScale = 1 / Math.sqrt(2 + 2 * lz);
    const incidence = Math.abs(north);
    const shadowStrength = .84 * smooth(.008, .135, incidence);
    for (let n = 0; n < points.length; n += 12) {
      const p = points[n] | 0, x = points[n + 1], y = points[n + 2], z = points[n + 3];
      const w = points[n + 11] | 0, pitch = stride * w;
      const u = points[n + 4] + spin * w, row = points[n + 5] | 0, ty = points[n + 6];
      const ny = points[n + 7], nz = points[n + 8], inv = points[n + 9], rim = points[n + 10];
      const a = (row + ((u | 0) & (w - 1))) * stride;
      const b = (row + (((u | 0) + 1) & (w - 1))) * stride;
      const f = u - (u | 0);
      const wa = (1 - f) * (1 - ty), wb = f * (1 - ty), wc = (1 - f) * ty, wd = f * ty;
      const lower = a + pitch, other = b + pitch;
      const tint = 3 * ((wa * tex[a] + wb * tex[b] + wc * tex[lower] + wd * tex[other] + .5) | 0);
      let red = colors[tint], green = colors[tint + 1], blue = colors[tint + 2];
      const cos = x * lx + y * ly + z * lz;
      let diffuse = cos, direct = 1;
      if (rock) {
        const east = wa * tex[a + 1] + wb * tex[b + 1] + wc * tex[lower + 1] + wd * tex[other + 1];
        const high = wa * tex[a + 2] + wb * tex[b + 2] + wc * tex[lower + 2] + wd * tex[other + 2];
        const slope = east * (nz * lx - x * front) + high * (north - ny * cos);
        diffuse += slope * inv * smooth(-.24, .12, cos);
      } else if (ring && north * ny < 0 && cos > -.21) {
        // Intersect the ray to the sun with the equatorial plane. The sun
        // subtends a finite angle, so the penumbra grows away from the rings.
        const t = -ny / north;
        const r2 = 1 + t * (2 * cos + t);
        if (r2 < (outer + 1) * (outer + 1)) {
          const r = Math.sqrt(r2);
          const spread = Math.min(1, (.008 + .027 * t) / (.03 + incidence) + .005);
          const depth = opacity(profile, r, spread);
          direct -= shadowStrength * depth / (.51 + .49 * (incidence + depth * (1 - incidence)));
        }
      }
      const day = smooth(-.21, .18, cos);
      const light = day * direct;
      const illum = .09 + .03 * z + Math.sqrt(Math.max(.009, diffuse + .074)) * .915 * light;
      let shine = 0, fire = 0;
      if (sea || kind === 1) {
        const j = stride - 1;
        const mask = wa * tex[a + j] + wb * tex[b + j] + wc * tex[lower + j] + wd * tex[other + j];
        if (sea) {
          red = mix(red, 255, mask);
          green = mix(green, 247, mask);
          blue = mix(blue, kind === 2 ? 214 : 237, mask);
          let glint = clamp((cos + z) * shineScale);
          if (glint > .80) {
            // A broad glimmer on the waves surrounds the brighter sun disk.
            for (let i = 0; i < 4; i++) glint *= glint;
            const core = glint * glint;
            shine = (1 - .8 * mask) * (16 * glint + 70 * core * core);
          }
        } else {
          fire = mask * (194 - 115 * day);
        }
      }
      const hazeLight = 13 * rim + haze * (rim * (46 + 120 * light) + 21 * light * (1 - z));
      data[p] = red * illum + hazeLight * .69 + shine + fire;
      data[p + 1] = green * illum + hazeLight * .90 + shine * .97 + fire * .28 + 2;
      data[p + 2] = blue * illum + hazeLight + shine * .89 + fire * .07 + 8;
    }
  }

  const noIce = new Float32Array(1);
  function shade(body, lx, ly, lz, spin) {
    const { kind, ring, haze, c, s, points } = body;
    const { tex, stride, colors } = body.surface;
    if (ring) shadeRings(ring, lx, ly, lz, c * ly - s * lz);
    projectSurface(body.pixels.data, points, tex, stride, colors,
      ring ? ring.profile : noIce, kind, haze, c, s, lx, ly, lz, spin);
    body.ctx.putImageData(body.pixels, 0, 0);
  }

  function draw(ctx, kind, x, y, radius, lightX, lightY, timeSeconds = 0, live = false) {
    let body;
    if (live) {
      const m = live === true ? ctx.getTransform() : null;
      const px = radius * (m ? Math.hypot(m.a, m.b) : live);
      const full = bodies[kind];
      const d = Math.max(kind === 4 ? 80 : 40, Math.ceil(px * (kind === 4 ? 2.54 : 2.22) / 16) * 16);
      if (d < full.d) {
        const key = d * 8 + kind;
        body = miniatures.get(key);
        if (!body) {
          if (miniatures.size >= 16) miniatures.delete(miniatures.keys().next().value);
          body = create(kind, { ...full, d, mobile: true });
        } else miniatures.delete(key);
        miniatures.set(key, body);
      }
    }
    if (!body) {
      if (!cache.has(kind)) cache.set(kind, create(kind));
      body = cache.get(kind);
    }
    drawBody(ctx, body, x, y, radius, lightX, lightY, timeSeconds / body.period);
  }

  function drawBody(ctx, body, x, y, radius, lightX, lightY, turns, lz = .36 + .20 * lightY) {
    const { ring, tilt } = body;
    const k = Math.sqrt(1 - lz * lz);
    const lx = k * (Math.cos(tilt) * lightX + Math.sin(tilt) * lightY);
    const ly = k * (Math.cos(tilt) * lightY - Math.sin(tilt) * lightX);
    // Keep even the coarsest level's half-texel offset positive across a
    // full retrograde turn, so integer truncation always rounds down.
    const spin = 2 + turns % 1;
    if (body.spin !== spin || body.lx !== lx || body.ly !== ly || body.lz !== lz) {
      shade(body, lx, ly, lz, spin);
      body.spin = spin;
      body.lx = lx;
      body.ly = ly;
      body.lz = lz;
    }
    ctx.save();
    ctx.translate(x, y);
    // Thin sunward scattering outside the physical limb.
    const close = body.close, drift = radius * (close ? .047 : .12);
    const dx = lightX * drift, dy = lightY * drift;
    const glow = ctx.createRadialGradient(dx, dy, radius * (close ? .945 : .87), dx, dy, radius * (close ? 1.069 : 1.28));
    glow.addColorStop(0, body.accent + 'a7');
    glow.addColorStop(.12, body.accent + '46');
    glow.addColorStop(.42, body.accent + '10');
    glow.addColorStop(1, body.accent + '00');
    ctx.fillStyle = glow;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha *= .15 + body.haze * .85;
    const sky = radius * (close ? 1.12 : 1.4);
    ctx.fillRect(-sky, -sky, sky * 2, sky * 2);
    ctx.globalAlpha = alpha;
    ctx.rotate(tilt);
    const scale = 2 * radius / body.d;
    ctx.imageSmoothingQuality = close || body.mobile ? 'low' : 'medium';
    const reach = radius + 2 * scale;
    ctx.drawImage(body.canvas, -reach, -reach, 2 * reach, 2 * reach);
    if (ring) {
      const w = ring.canvas.width * scale, h = ring.canvas.height * scale;
      ctx.drawImage(ring.canvas, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  // A close view uses the same axis, phase, palette and ring plane as the
  // miniature. Bake one seamless world map per body. Only its projection
  // and lighting need to change while the camera and planet are moving.
  // The worker and the synchronous path share the very same material
  // functions. Nothing here needs a WebGL context, a score or a DOM.
  function reliefFactory() {
    const TAU = 2 * Math.PI;
    const clamp = v => Math.max(0, Math.min(1, v));
    const mix = (a, b, t) => a + (b - a) * t;
    const ease = t => t * t * (3 - 2 * t);
    const smooth = (a, b, value) => ease(clamp((value - a) / (b - a)));

    function random(seed) {
      return () => {
        seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
        return seed / 4294967296;
      };
    }
    function ramp(hex) {
      const stops = hex.split(' ').map(str => parseInt(str, 16));
      const values = new Float32Array(1024 * 3);
      for (let i = 0; i < 1024; i++) {
        const t = i / 1023 * (stops.length - 1);
        const n = Math.min(t | 0, stops.length - 2);
        for (let c = 0; c < 3; c++) {
          const shift = 16 - 8 * c;
          values[i * 3 + c] = mix((stops[n] >> shift) & 255, (stops[n + 1] >> shift) & 255, t - n);
        }
      }
      return values;
    }

    function impacts(width) {
      const rng = random(6973);
      const height = width / 2;
      const pixels = new Uint8ClampedArray(width * height * 2);
      pixels.fill(128);
      // Impact basins and their smaller satellites at several longitudes.
      const debris = new Float32Array(64);
      const basins = [[.211, .478, .032], [.17, .243, .017], [.137, .694, .015], [.895, .601, .036],
        [.513, .524, .026], [.426, .331, .013], [.643, .326, .026], [.732, .659, .019]];
      for (let i = 0; i < 4200; i++) {
        const [x0p, y0p, radius] = basins[i] || [rng(), .5 + .31 * Math.asin(1.86 * rng() - .93),
          .035 / (i + 1) ** .46 * (.69 + .5 * rng())];
        const r = width * radius, cx = x0p * width, cy = y0p * height;
        const stretch = Math.sin(Math.PI * cy / height);
        const depth = 19 * Math.min(4.5, (r * 155 / width) ** .76);
        const age = rng(), limit = (r < 3.5 ? 1.54 : 1.51 + 1.48 * age) * r;
        for (let j = 0; j < debris.length; j++) debris[j] = rng();
        const y1 = Math.min(height, cy + limit);
        const rim = .54 + .12 * age, bound = limit / r, scale = smooth(5, 25, r);
        // Scan the ellipse itself. Avoid evaluating both smoothstep
        // shoulders on samples that lie on just one side of the rim.
        for (let y = Math.max(0, Math.floor(cy - limit)); y < y1; y++) {
          const v = (y - cy) / r;
          if (v * v >= bound * bound) continue;
          const span = Math.sqrt(bound * bound - v * v) * r / stretch;
          for (let x = Math.ceil(cx - span); x < cx + span; x++) {
            const u = (x - cx) * stretch / r;
            const d = Math.sqrt(u * u + v * v);
            const p = 2 * (y * width + (x + width) % width);
            let light = 0;
            if (d < 1.41) {
              const wall = d <= .75 ? 0 : d < .99 ? ease((d - .75) / .24) : d <= 1 ? 1 : 1 - ease((d - 1) / .41);
              const bowl = d <= rim ? 1 : d < .96 ? 1 - ease((d - rim) / (.96 - rim)) : 0;
              const peak = scale && d < .263 ? scale * (1 - smooth(.038, .263, d)) : 0;
              pixels[p] += depth * (.47 * wall - bowl + .55 * peak);
              light = 38 * wall - 17 * bowl + 22 * peak;
            }
            if (d > .93) {
              const ejecta = (d <= 1 ? 1 : 1 - ease((d - 1) * .5)) * (d >= 1.06 ? 1 : ease((d - .93) / .13));
              const ray = debris[(Math.atan2(u, v) / TAU * 64 + 64) & 63];
              light += 68 * ejecta * ray * ray * age;
            }
            pixels[p + 1] += light;
          }
        }
      }
      return new Uint8Array(pixels.buffer);
    }

    function iceProfile(inner, outer) {
      const rng = random(209), data = new Uint8ClampedArray(1024 * 4);
      for (let i = 0; i < 1024; i++) {
        const r = 1 + (i + .5) * 1.25 / 1024;
        if (r < inner || r > outer) continue;
        const band = r < 1.36 ? .22 : r < 1.77 ? .94 : r < 1.85 ? .018 : r < 2.10 ? .73 : .14;
        const depth = band * (.79 + .15 * Math.sin(r * 101) + .21 * rng() + .12 * Math.cos(r * 48));
        const gap = smooth(0, .014, Math.abs(r - 2.033)) * smooth(0, .009, Math.abs(r - 1.555));
        const tint = .91 + .08 * Math.cos((r - 1.55) * 11) + .13 * smooth(1.86, 2.08, r);
        const frost = .66 + .3 * depth + .11 * rng();
        data[4 * i] = 255 * frost;
        data[4 * i + 1] = (162 + 68 * tint) * frost;
        data[4 * i + 2] = 198 * tint * frost;
        data[4 * i + 3] = 255 * depth * gap;
      }
      return new Uint8Array(data.buffer);
    }

    function atmosphere() {
      const rng = random(31913), volume = new Uint8Array(32 ** 3 * 4);
      for (let i = 0; i < volume.length; i++) volume[i] = rng() * 256;
      return volume;
    }

    return class Relief {
      static math = { TAU, clamp, ease, smooth, mix, random, ramp };
      static atmosphere = atmosphere;
      static iceProfile = iceProfile;
      static impacts = impacts;
      build(inner, outer, palettes) {
        const colors = new Uint8Array(1024 * 3 * palettes.length);
        palettes.forEach((value, i) => colors.set(ramp(value), i * 3072));
        this.maps = { volume: atmosphere(), ice: iceProfile(inner, outer), colors, pits: impacts(1280) };
      }
      tiles(transfer) {
        for (const map of Object.values(this.maps)) transfer.push(map.buffer);
        return this.maps;
      }
    };
  }

  function device(width=300, height=150) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat:true,
      stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl || !gl.createShader) return null;
    // Baking a high-resolution relief map in emulated WebGL can block
    // the audio scheduler. The canvas renderer has a much cheaper startup.
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    if (info&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    return gl;
  }

  let pendingDevice;
  function closeup(tiles) {
    const gl = pendingDevice ?? device();
    pendingDevice = null;
    if (!gl) return null;
    const canvas = gl.canvas;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const resolution = gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 16384 ? 2560 : 1536;
    const image2D = gl.TEXTURE_2D, image3D = gl.TEXTURE_3D;
    function bind(unit, target, tex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, tex);
    }
    function make(unit, volume, mipmaps, wrap) {
      const target = volume ? image3D : image2D, tex = gl.createTexture();
      bind(unit, target, tex);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, volume ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    }
    // Each map keeps its own complete target. Validate it once when
    // allocating, before a camera cut can force a synchronous GPU wait.
    function target() {
      const texture = make(4, false, true, true);
      gl.texImage2D(image2D, 0, gl.RGBA8, resolution, resolution / 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, image2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Planet map');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { texture, framebuffer };
    }
    const maps = new Map();
    let firstTarget = target();
    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    }
    const vertex = compile(gl.VERTEX_SHADER, `#version 300 es
      out vec2 uv;
      void main() {
        uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(uv * 2. - 1., 0., 1.);
      }`);
    function program(source, uniforms) {
      const fragment = compile(gl.FRAGMENT_SHADER, source);
      const p = gl.createProgram();
      gl.attachShader(p, vertex);
      gl.attachShader(p, fragment);
      gl.linkProgram(p);
      gl.deleteShader(fragment);
      return { p, uniforms };
    }
    // Query only after both shader pairs and the texture uploads are queued.
    function resolve(program) {
      const { p, uniforms } = program;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const logs = gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s));
        throw Error(logs.join(' ') + ' ' + gl.getProgramInfoLog(p));
      }
      for (const name of uniforms.split(' ')) program[name] = gl.getUniformLocation(p, name);
    }
    const bake = program(`#version 300 es
      precision highp float;
      precision highp sampler3D;
      in vec2 uv;
      out vec4 map;
      uniform sampler3D volume;
      uniform sampler2D pits;
      uniform int kind;
      const float pi = 3.14159265;

      vec4 field(vec3 p) {
        vec3 q = fract(p);
        q = q * q * (3. - 2. * q);
        return textureLod(volume, (floor(p) + q + .5) / 32., 0.) * 2. - 1.;
      }
      vec3 sphere(vec2 t) {
        vec2 a = (t - .5) * vec2(2. * pi, pi);
        return vec3(sin(a.x) * cos(a.y), sin(a.y), cos(a.x) * cos(a.y));
      }
      vec4 octave(vec3 p) {
        return field(p) + .55 * field(p.yzx * 2.13) + .31 * field(p.zxy * 4.27);
      }
      float sq(float x) { return x * x; }

      // Tangential displacement around the eye, tapering to zero at the rim.
      float cyclone(inout vec2 t, vec2 eye, vec2 radius, float turns) {
        vec2 q = vec2(fract(t.x - eye.x + .5) - .5, t.y - eye.y) / radius;
        float r = length(q);
        if (r < 2.) {
          float a = turns * sq(1. - smoothstep(.05, 2., r));
          t = eye + radius * mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
        }
        return r;
      }

      void main() {
        vec3 seed = vec3(9.4, 7.3, 5.1) * float(kind + 2);
        if (kind == 4 || kind == 6) {
          bool giant = kind == 4;
          vec2 t = uv;
          vec4 gust = octave(sphere(t) * 58. + seed);
          t += vec2(.00067, .0011) * gust.xy;
          float eye = giant ? cyclone(t, vec2(.443, .355), vec2(.046, .044), -4.7)
                            : cyclone(t, vec2(.513, .547), vec2(.038, .049), 5.3);
          float v1 = cyclone(t, vec2(.783, .636), vec2(.03, .038), 4.8);
          float v2 = cyclone(t, vec2(.099, .410), vec2(.016, .024), -4.6);
          float v3 = cyclone(t, vec2(.389, .640), vec2(.011, .017), 4.);
          float fleck = min(v1, min(v2, v3));
          vec3 n = sphere(t), p = n * 4.1 + seed;
          vec4 curls = octave(p), wind = octave(p * 4.7 + 1.7 * curls.xyz);
          vec4 flow = octave(p * 16.8 + 1.2 * wind.xyz);
          float y = .5 + .5 * n.y + (1. - abs(n.y) * .81)
            * (.011 * curls.y + .006 * wind.z + .0022 * flow.w);
          vec3 bands = vec3(2.8 * n.x, 19. * y, 2.8 * n.z) + seed;
          float jet = sin(y * (giant ? 70. : 53.) + 1.8 * sin(15. * y));
          float low = octave(bands).x;
          float silk = octave(bands * vec3(3.2, 5.8, 3.2)).y;
          float wisps = octave(bands * vec3(7.5, 15., 7.5)).z;
          float storm = 1. - smoothstep(.46, 1.05, eye);
          float crest = 1. - smoothstep(.02, .26, abs(eye - 1.));
          float haze = smoothstep(.73, 1., abs(n.y));
          float tint = .57 + .218 * jet + .179 * low + .129 * silk + .074 * wisps
            + .055 * wind.x + .038 * flow.y + .14 * crest + .24 * (1. - smoothstep(.15, .95, fleck));
          tint = mix(tint, .284 + .141 * curls.z + .172 * silk + .078 * flow.z + gust.z * .066, .68 * storm);
          map = vec4(mix(tint, .39 + .043 * wind.y, haze * .66), storm, .5 + .36 * wisps, crest);
        } else if (kind == 2 || kind == 3) {
          bool ocean = kind == 3;
          vec2 t = uv;
          vec4 jet = octave(sphere(t) * 45. + seed);
          t += jet.xy * vec2(.00082, .00148);
          float a = cyclone(t, ocean ? vec2(.522, .482) : vec2(.442, .375),
            vec2(.038, .078), ocean ? 5.5 : -5.9);
          float b = cyclone(t, vec2(.241, .584), vec2(.046, .082), -4.3);
          cyclone(t, vec2(.81, .335), vec2(.032, .059), 3.2);
          float turn = min(a, b);
          vec3 s = sphere(uv), n = sphere(t);
          vec3 p = s * 3.4 + seed;
          vec4 rocks = octave(p);
          vec4 bed = octave(3.5 * p + .85 * rocks.xyz);
          vec4 reef = octave(19. * p + 1.9 * bed.xyz);
          float shelf = .53 * rocks.x + .27 * bed.z + .11 * reef.w;
          float tint = .41 + .49 * shelf + .16 * bed.x + .08 * reef.z;
          tint += .35 * (1. - smoothstep(.03, .143, abs(shelf - .319)));
          float land = smoothstep(.38, .447, shelf);
          vec3 q = n * 4.1 + .83 * seed;
          vec4 wind = octave(q), billow = octave(q * 3.5 + 1.28 * wind.xyz);
          vec4 plume = octave(q * 12.72 + 1.4 * wind.zxy + 1.1 * billow.yzw);
          vec4 vapor = octave(q * 41.3 + .83 * plume.xyz);
          float pole = smoothstep(.86, 1., abs(s.y));
          float air = .49 * wind.x + .43 * billow.y + .29 * plume.z + .14 * vapor.x + .63 * pole;
          float eyewall = 1. - smoothstep(.016, .25, abs(turn - .231));
          float spiral = sin(33. * (t.x + t.y) + 1.3 * wind.z);
          air += .34 * eyewall + (.21 + .23 * spiral) * (1. - smoothstep(.15, .95, turn)) + .046 * jet.z;
          float cover = smoothstep(-.075, .72, air) * smoothstep(.035, .143, turn);
          float clouds = cover * (.84 + .12 * vapor.y + .09 * plume.x);
          float silk = smoothstep(.21, .94, wind.z + .53 * plume.w + .24 * vapor.z);
          map = vec4(tint, clouds, land, .27 * silk);
        } else {
          vec3 s = sphere(uv), p = s * 3.43 + seed;
          vec4 base = octave(p);
          vec4 rock = octave(p * 3.2 + base.xyz * .93);
          vec4 bed = octave(p * 11.6 + rock.yzw * .91);
          vec4 grit = octave(p * 41.5 + bed.zwx * .71);
          float shelf = .62 * base.x + .33 * rock.z + .145 * bed.y + .062 * grit.z;
          float ridge = .71 * base.z + .38 * rock.x + .16 * bed.z + .061 * grit.w;
          float folds = 1. - abs(rock.w + .43 * bed.z + .122 * grit.x);
          float h = .46 + .15 * shelf + .076 * folds + .066 * bed.x + .029 * grit.y;
          float tint = .552 + .346 * shelf + .148 * rock.y + .099 * bed.y + .087 * grit.w;
          float glow = 0., heat = 0.;
          if (kind == 1) {
            float lava = abs(ridge) + .065 * max(-.11 - base.w, 0.);
            float fork = abs(.41 * shelf + .24 * rock.x + .08 * bed.y);
            float vent = min(lava, fork + .16 * abs(ridge) + .15 * max(0., -rock.y));
            float size = max(.26, .83 + .67 * base.x + .34 * rock.x);
            glow = exp2(-vent * 39. / size);
            heat = exp2(-vent * 8.) * (.68 + .28 * base.x);
            h += .046 * abs(bed.z) - .126 * heat;
            tint -= .052 + .31 * glow;
          } else {
            float stretch = max(.18, length(s.xz));
            vec2 at = uv + vec2(.137 * float(kind), 0.)
              + (.0021 * rock.xy + .00095 * bed.zw + .00026 * grit.xw) / vec2(2. * stretch, 1.);
            vec2 bowls = texture(pits, at).rg - .502;
            float impact = (kind == 5 ? 1. : kind == 0 ? .79 : .29) * smoothstep(.16, .36, stretch);
            float basin = 1. - smoothstep(-.34, -.07, shelf);
            if (kind == 5) {
              float plains = 1. - smoothstep(-.194, -.048, shelf + .119 * base.y);
              float ejecta = .95 - .75 * max(plains, smoothstep(.03, .14, abs(bowls.x)));
              h = .46 + .106 * shelf + .07 * folds + (.045 * bed.x + .014 * grit.y) * ejecta;
              tint = .586 + .156 * shelf + .062 * rock.z + .115 * bed.y + .073 * grit.w - .146 * plains;
            } else if (kind == 7) {
              float mesa = smoothstep(-.08, .11, ridge);
              float cliff = 1. - smoothstep(.01, .144, abs(ridge));
              h = h * .57 + .192 + .152 * mesa - .081 * cliff;
              tint = .68 * tint + .285 * mesa - .147 * cliff + .034 * sin(41. * ridge);
            } else {
              float dunes = .5 + .5 * sin(21. * (shelf - .16 * bed.z) + 1.9 * sin(8. * ridge));
              tint += .089 * dunes - .154 * basin;
              h = .46 + .177 * shelf + .049 * rock.z + .026 * bed.y + .009 * grit.y + .038 * dunes;
            }
            h += impact * bowls.x;
            tint += impact * bowls.y;
          }
          map = vec4(tint, h, glow, heat);
        }
      }`, 'kind volume pits');
    const view = program(`#version 300 es
      precision highp float;
      precision highp sampler3D;
      in vec2 uv;
      out vec4 color;
      uniform sampler2D world, palette, ice;
      uniform sampler3D volume;
      uniform int kind;
      uniform vec3 light, phase, size, air;
      uniform vec2 axis;
      uniform float haze;
      uniform vec4 satellite;
      uniform vec2 weather;
      const float tau = 6.283185307;
      float sat(float v) { return clamp(v, 0., 1.); }
      vec3 toAxis(vec3 v) {
        return vec3(v.x, v.y * axis.y - v.z * axis.x, dot(v.yz, axis));
      }
      vec2 coords(vec3 n) {
        return vec2(atan(n.x, n.z) / tau + phase.x, asin(clamp(n.y, -1., 1.)) * 2. / tau) + .5;
      }
      vec4 ring(float r, float width) {
        return textureLod(ice, vec2((r - 1.) * .8, .5), log2(max(1., 819.2 * width)));
      }

      // Follow the same moon in the sky and in the rays from the sun.
      // The penumbra widens with distance from the receiving surface.
      float eclipse(vec3 p) {
        vec3 ray = satellite.xyz - p;
        float along = dot(ray, light);
        if (along <= 0.) return 1.;
        float edge = .012 + .06 * along;
        float d = length(ray - light * along);
        return .073 + .927 * smoothstep(satellite.w - edge, satellite.w + edge, d);
      }

      // Each narrow tube of the aurora rises above the same magnetic
      // latitude. Intersect the viewing ray with the resulting cone to
      // recover the height of the light above the surface.
      vec3 aurora(vec2 at) {
        vec3 point = vec3(at, sqrt(max(0., 1.125 - dot(at, at))));
        vec3 p = normalize(point);
        vec3 n = toAxis(p);
        float night = 1. - smoothstep(-.49, .19, dot(p, light));
        if (abs(n.y) < .57 || night <= 0.) return vec3(0.);
        vec2 cord = n.xz / max(.03, length(n.xz));
        vec2 pole = mat2(phase.z, -phase.y, phase.y, phase.z) * cord;
        float time = weather.x * .058;
        vec4 a = textureLod(volume, vec3(.128 * pole, time), 0.) - .5;
        vec4 b = textureLod(volume, vec3(.437 * pole, time + .18 * a.w), 0.) - .5;
        vec4 c = textureLod(volume, vec3(2.12 * pole, time * 1.35), 0.) - .5;
        float base = .811 + .053 * pole.x + .079 * a.y + .031 * b.x + .008 * c.z;
        float k = base * base - axis.x * axis.x;
        float y = axis.y * at.y;
        float delta = y * y - k * dot(at, at);
        float z = (base * sqrt(max(0., delta)) - y * axis.x) / k;
        float height = length(vec3(at, z)) - 1.016;
        float fade = smoothstep(.57, .724, abs(n.y)) * smoothstep(-.012, .033, delta) * (1. - smoothstep(1.015, 1.061, length(at)));
        float ribbon = exp2(-abs(height) * 84.);
        float veil = exp2(-abs(height) * (height < 0. ? 31. : 13.));
        float threads = .83 + .84 * b.z + 1.19 * c.x;
        float intensity = (sat(.54 + .64 * a.z + .42 * b.w) + .18) * (.98 + .65 * weather.y);
        vec3 oxygen = kind == 2 ? vec3(.053, .62, .98) : vec3(.082, .96, .64);
        vec3 nitrogen = kind == 6 ? vec3(.31, .49, .94) : vec3(.55, .19, .94);
        vec3 hue = mix(oxygen, nitrogen, smoothstep(.025, .09, height));
        return fade * night * intensity * (kind == 3 ? 1.08 : .78)
          * (hue * veil * (.32 + .51 * threads) + oxygen * ribbon * .52);
      }

      // A hierarchy of coastal settlements and small point sources. All
      // texture coordinates turn with the globe, including the night side.
      vec3 cities(vec3 xyz, vec4 tex, vec4 grain, float cloud, float mu) {
        float land = max(tex.b, .84 * smoothstep(.51, .77, tex.r));
        if (mu > .043 || land < .01) return vec3(0.);
        vec4 zone = textureLod(volume, xyz * .322, 0.) - .5;
        vec4 town = textureLod(volume, xyz * 1.98, 0.) - .5;
        float density = smoothstep(-.14, .33, zone.w + .52 * town.y + .29 * town.z);
        float city = .34 + .6 * town.x + grain.x + .7 * grain.z;
        float lamp = smoothstep(.37, .711, city);
        float road = exp2(-abs(town.w + .27 * grain.z) * 42.);
        float strength = land * density * (1. - cloud * .69) * (1. - smoothstep(-.27, .034, mu));
        float wave = .5 + .5 * sin(xyz.x * 17. + xyz.z * 12. + xyz.y * 8. + weather.x * 1.82);
        strength *= 1.04 + 1.15 * wave * wave + .93 * weather.y;
        vec3 glow = vec3(1., .42, .084) * (.115 + .64 * road);
        return strength * (glow + vec3(1.65, .923, .329) * lamp);
      }


      // Both shadows follow the same finite light source. Intersect the ray
      // through the atmosphere with the equatorial plane to sample its opacity.
      float shadeRing(vec3 n, float mu, float north) {
        float angle = abs(north);
        if (mu < -.18 || north * n.y >= 0. || angle < .004) return 1.;
        float t = -n.y / north;
        if (t > 3.) return 1.;
        float r = sqrt(max(0., 1. + t * (2. * mu + t)));
        float penumbra = min(.94, (.004 + (satellite.w > 0. ? .018 : .033) * t) / (.03 + angle));
        // The border mip texels contain ice. Taper their footprint explicitly
        // so edge clamping never extends the shadow beyond the outer ring.
        float falloff = smoothstep(1.16 - .5 * penumbra, 1.16, r)
          * (1. - smoothstep(2.19, 2.19 + .52 * penumbra, r));
        float mask = ring(r, penumbra).a * falloff;
        return 1. - .89 * smoothstep(.005, .125, angle) * mask / (.43 + .57 * (angle + mask * (1. - angle)));
      }

      vec4 rings(vec2 at, float north) {
        vec3 p = vec3(at, at.y * axis.y / axis.x);
        float r = length(p);
        if (r < 1.1 || r > 2.225) return vec4(0.);
        float width = size.z * length(vec2(at.x, at.y / (axis.x * axis.x))) / r;
        vec4 dust = ring(r, width);
        float d = dot(p, light);
        float edge = .013 + .024 * max(0., -d);
        float day = d > 0. ? 1. : smoothstep(1. - edge, 1. + edge, length(p - d * light));
        if (satellite.w > 0.) day = .093 + .907 * day * eclipse(p);
        vec3 flux = vec3(.083, .084, .103) + day * (.625 + .376 * sqrt(abs(north)));
        float grains = textureLod(volume, p * 13.6, 0.).x;
        vec3 tint = dust.rgb * flux * (.891 + .224 * grains);
        if (satellite.w > 0.) {
          vec3 q = p;
          q.xz = mat2(phase.z, -phase.y, phase.y, phase.z) * q.xz;
          vec3 chips = textureLod(volume, q * 1.81, 0.).xyz;
          float ridge = .5 + .5 * sin(r * 171. + 2. * chips.x);
          float angle = dot(normalize(p), light);
          float backlight = smoothstep(.47, .90, angle) * day;
          tint *= vec3(1.09, 1., .89) * (.824 + .213 * ridge + .16 * chips.z);
          tint += vec3(.4, .216, .12) * backlight * (.5 + chips.y);
          tint += vec3(.54, .62, .77) * day * smoothstep(.74, .968, grains) * (.21 + weather.y);
        }
        return vec4(tint * dust.a, dust.a);
      }

      vec3 shade(vec3 p, float north) {
        vec3 n = toAxis(p), sun = toAxis(light);
        vec2 at = coords(n);
        float stretch = max(.022, length(n.xz));
        float resolution = float(textureSize(world, 0).x);
        float lod = max(0., log2(resolution * size.z / (tau * max(.015, min(stretch, p.z)))));
        vec4 tex = textureLod(world, at, lod);
        vec3 east = vec3(n.z, 0., -n.x) / stretch, up = cross(n, east);
        vec3 xyz = vec3(dot(n.xz, phase.zy), n.y, n.z * phase.z - n.x * phase.y);
        vec4 grain = textureLod(volume, xyz * 15., max(0., log2(size.z * 420.))) - .5;
        float mu = dot(p, light), diffuse = mu;
        float day = smoothstep(-.135, .129, mu);
        float direct = kind == 4 ? shadeRing(n, mu, north) : 1.;
        if (satellite.w > 0.) direct *= eclipse(p);
        float tint = tex.r;
        bool sea = kind == 2 || kind == 3;
        bool gas = kind == 4 || kind == 6;
        float cloud = 0., silk = 0., shine = 0., occult = 1.;
        vec3 fire = vec3(0.);
        if (sea) {
          // Separate intersections with ocean and cloud deck give parallax at
          // the limb. A short ray toward the star places the cloud shadow.
          vec3 deck = toAxis(vec3(p.xy, sqrt(p.z * p.z + .01405)) / 1.007);
          vec4 cover = textureLod(world, coords(deck), lod);
          vec2 shift = vec2(dot(east, sun) / stretch, 2. * dot(up, sun)) * .007 / (tau * max(.12, mu));
          float shadow = textureLod(world, at + shift, lod + .62).g;
          cloud = sat(cover.g * 1.18 + grain.z * .134 * cover.g);
          silk = cover.a;
          occult = 1. - .52 * shadow;
          tint = mix(tint, .36 + .41 * tint + .08 * grain.x, tex.b);
          float h = sat(dot(p, normalize(light + vec3(0., 0., 1.))));
          float sunDisk = pow(h, 92.) + .74 * pow(h, 470.);
          shine = (1. - .96 * tex.b) * (.79 + .42 * grain.y) * (.138 * pow(h, 17.) + .57 * sunDisk);
        } else if (gas) {
          tint += .024 * grain.y + .012 * (tex.b - .5);
          if (kind == 6) tint -= .138 * tex.g;
        } else {
          // Sample both slopes and a short horizon ray. The latter lets the
          // crater wall shadow its floor instead of shading the floor as a bump.
          vec2 d = vec2(max(1.42, exp2(lod)) / resolution, 0.);
          float x0 = textureLod(world, at - d, lod).g, x1 = textureLod(world, at + d, lod).g;
          float y0 = textureLod(world, at - 2. * d.yx, lod).g, y1 = textureLod(world, at + 2. * d.yx, lod).g;
          vec2 slope = vec2(x0 - x1, y0 - y1) * (kind == 5 ? 5.2 : 3.21) + grain.xy * .148;
          vec3 normal = normalize(n + east * slope.x + up * slope.y);
          diffuse = dot(normal, sun);
          float cavity = max(0., (x0 + x1 + y0 + y1) * .25 - tex.g);
          occult = (1. - min(.46, 3.9 * cavity)) * (.68 + .32 * smoothstep(-.2, .28, diffuse));
          if (kind != 1) {
            vec2 ray = vec2(dot(east, sun) / stretch, 2. * dot(up, sun)) / tau;
            float nearWall = textureLod(world, at + .013 * ray, max(lod, 1.)).g;
            float farWall = textureLod(world, at + .052 * ray, max(lod, 2.)).g;
            float horizon = max(nearWall - tex.g, (farWall - tex.g) * .25);
            occult *= .39 + .61 * smoothstep(-.068, .092, mu + .065 - 1.53 * horizon);
          }
          tint += .119 * grain.w;
          if (kind == 1) {
            float coals = tex.b * (1.64 + .43 * grain.z);
            fire = vec3(.57, .091, .009) * tex.a + vec3(1., .314, .022) * coals
              + vec3(.35, .43, .22) * coals * coals;
          }
        }

        vec3 base = textureLod(palette, vec2(tint, (float(kind) + .5) / 8.), 0.).rgb;
        if (kind == 4) base *= vec3(1. + .04 * tex.g, 1. - .26 * tex.g, 1. - .22 * tex.g);
        if (sea) {
          vec3 land = kind == 3 ? vec3(.26, .527, .534) : vec3(.47, .836, .67);
          base = mix(base, land * (.68 + tex.r * .46), tex.b);
          base = base * occult + vec3(1., .969, .86) * shine;
          vec3 vapor = kind == 3 ? vec3(1., .996, .968) : vec3(1., .96, .827);
          base = mix(base, vapor, cloud);
          base = mix(base, vec3(.885, .967, 1.), silk * .65);
          occult = 1.;
        }

        float ambient = .086 + .032 * p.z;
        float energy = sqrt(max(.003, diffuse + .067));
        float flux = (.96 * energy + .023) * day * direct * occult;
        vec3 night = base * vec3(.80, .91, 1.12) * ambient + vec3(.002, .007, .023);
        vec3 dusk = vec3(1.07, .74, .55) * (1. - smoothstep(-.045, .28, mu));
        vec3 surface = night + base * flux * (vec3(.973, .989, 1.) + dusk * vec3(.105, -.06, -.19));
        float rim = 1. - p.z, edge = rim * rim * rim;
        float scatter = .096 * rim * day + edge * (.17 + .517 * day) + .13 * edge * edge;
        vec3 atmosphere = mix(vec3(.37, .646, 1.), air, .445);
        if (satellite.w > 0.) {
          if (kind == 3) fire += cities(xyz, tex, grain, cloud, mu);
          if (kind == 1) {
            float pulse = .5 + .5 * sin(7.7 * xyz.z - weather.x * 1.84 + 6. * xyz.x);
            fire *= .8 + .63 * pulse * pulse + .57 * weather.y;
          }
          if (kind == 4) surface *= vec3(1.015, .945, .86);
          float forward = smoothstep(.14, .94, mu);
          float brightness = (.29 + haze) * (.115 + .43 * forward);
          surface += (vec3(.19, .45, .87) + .43 * air) * rim * rim * brightness;
          surface += vec3(1., .87, .64) * edge * edge * forward * .69;
        }
        return surface + fire + atmosphere * ((.118 + .877 * haze) * scatter * (.48 + .52 * direct));
      }

      void main() {
        vec2 at = (uv - .5) * size.xy * size.z * vec2(1., -1.);
        float r = length(at), north = toAxis(light).y;
        color = vec4(0.);
        if (r < 1.12) {
          float sun = smoothstep(-.3, .92, dot(at, light.xy));
          float altitude = max(0., r - 1.);
          float halo = .73 * exp(-altitude / (.001 + .009 * haze)) + .24 * exp(-altitude / .033);
          float alpha = halo * (.083 + .74 * sun) * (.228 + .76 * haze) * (1. - smoothstep(.068, .119, altitude));
          if (satellite.w > 0.) {
            alpha += (.076 + .33 * sun) * exp2(-altitude * 36.) * (1. - smoothstep(.052, .114, altitude));
            alpha = min(1., alpha);
          }
          color = vec4(mix(air, vec3(.51, .722, 1.), .36) * alpha, alpha);
          if (r < 1. + size.z * .5) {
            vec3 p = vec3(at, sqrt(max(.00001, 1. - r * r)));
            float coverage = clamp((1. - r) / size.z + .5, 0., 1.);
            color = mix(color, vec4(shade(p, north), 1.), coverage);
          }
        }
        if (satellite.w > 0. && abs(at.y) > .27 && r < 1.11 && (kind == 2 || kind == 3 || kind == 6)) {
          vec3 glow = aurora(at);
          color.rgb += glow;
          color.a = max(color.a, max(glow.r, max(glow.g, glow.b)));
        }
        if (kind == 4 && abs(at.y) < .758) {
          vec4 ring = rings(at, north);
          color = at.y > 0. ? ring + color * (1. - ring.a) : color + ring * (1. - color.a);
        }
      }`, 'kind volume world palette ice light axis phase size haze air satellite weather');
    gl.deleteShader(vertex);
    gl.flush();

    // Volumetric noise follows the rotating surface, including both poles.
    make(0, true, true, true);
    const volume = tiles?.volume ?? Relief.atmosphere();
    gl.texImage3D(image3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, volume);
    gl.generateMipmap(image3D);
    const craters = make(1, false, false, true);
    gl.texImage2D(image2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, null);
    make(2, false, true, false);
    gl.texImage2D(image2D, 0, gl.RGBA8, 1024, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, tiles?.ice ?? Relief.iceProfile(inner, outer));
    gl.generateMipmap(image2D);
    make(3, false, false, false);
    const colors = tiles?.colors ?? new Uint8Array(1024 * 3 * bodies.length);
    if (!tiles) bodies.forEach((b, i) => colors.set(ramp(b.palette), i * 3072));
    gl.texImage2D(image2D, 0, gl.RGB8, 1024, 8, 0, gl.RGB, gl.UNSIGNED_BYTE, colors);
    let ready = false, preview, previewTime, lastMove, lastKind, deadline = 0, reveal = 0;
    function finish() {
      resolve(bake);
      resolve(view);
      gl.useProgram(bake.p);
      gl.uniform1i(bake.volume, 0);
      gl.uniform1i(bake.pits, 1);
      gl.useProgram(view.p);
      gl.uniform1i(view.volume, 0);
      gl.uniform1i(view.ice, 2);
      gl.uniform1i(view.palette, 3);
      gl.uniform1i(view.world, 4);
      ready = true;
    }
    let terrain = false, pits = tiles?.pits;
    function activate(kind) {
      if (!terrain && (kind === 0 || kind === 5 || kind === 7)) {
        bind(1, image2D, craters);
        gl.texImage2D(image2D, 0, gl.RG8, 1280, 640, 0, gl.RG, gl.UNSIGNED_BYTE, pits ?? Relief.impacts(1280));
        pits = null;
        terrain = true;
      }
      let map = maps.get(kind);
      if (!map) {
        if (maps.size === 2) {
          const first = maps.keys().next().value;
          map = maps.get(first);
          maps.delete(first);
        } else {
          map = firstTarget ?? target();
          firstTarget = null;
        }
        bind(4, image2D, map.texture);
        gl.bindFramebuffer(gl.FRAMEBUFFER, map.framebuffer);
        gl.viewport(0, 0, resolution, resolution / 2);
        gl.useProgram(bake.p);
        gl.uniform1i(bake.kind, kind);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.generateMipmap(image2D);
      } else {
        maps.delete(kind);
        bind(4, image2D, map.texture);
      }
      maps.set(kind, map);
    }

    let current, previousX, previousY, previousTurn, previousD, previousWeather, previousBlend;
    let limit = 1280, slow = 0;
    function drawSheet(ctx,x,y,radius) {
      const k = radius/224;
      ctx.drawImage(preview.sheet.canvas, x-512*k, y-300*k, 1024*k, 600*k);
    }
    function lowDetail(ctx, kind, x, y, radius, lightX, lightY, turns, weather) {
      previewTime = weather.time;
      if (weather.small) {
        // A single CPU preview can fade over the first hardware frames.
        const b = preview?.sheet || layer(1024, 600);
        b.clearRect(0,0,1024,600);
        chart(b,kind,512,300,224,lightX,lightY,turns,weather);
        preview = {kind, sheet:b};
        drawSheet(ctx,x,y,radius);
        return true;
      }
      if (preview?.kind !== kind || preview?.sheet) {
        preview = cache.get(kind) || create(kind, { ...bodies[kind], w: 128, d: kind === 4 ? 160 : 112 });
      }
      drawBody(ctx, preview, x, y, radius, lightX, lightY, turns, weather.depth);
      return true;
    }
    return function render(ctx, kind, x, y, radius, lightX, lightY, turns, fixed, weather) {
      if (gl.isContextLost()) return false;
      // Only a live camera transition guarantees another draw. Keep the
      // current planet, orientation and light while Metal links the programs.
      // Direct entries and fixed exports always resolve the full frame.
      const entering = !fixed && weather?.entering;
      const movingClock = !fixed && weather && preview && weather.time !== previewTime;
      if (!ready) {
        if (parallel && !fixed && weather && (entering || deadline)) {
          // Poll both programs independently. A completion hint that never
          // becomes true must not permanently disable a working GPU.
          const status = parallel.COMPLETION_STATUS_KHR;
          const baked = gl.getProgramParameter(bake.p, status);
          const linked = gl.getProgramParameter(view.p, status);
          const now = performance.now();
          if (!deadline) deadline = now + 2200;
          if ((!baked || !linked) && now < deadline) {
            if (previewTime !== weather.time || kind !== lastKind) lastMove = now;
            lastKind = kind;
            // A paused or stalled camera may never request another frame.
            if ((!entering && !movingClock) || now - lastMove > 275) {
              preview = null;
              return false;
            }
            return lowDetail(ctx, kind, x, y, radius, lightX, lightY, turns, weather);
          }
        }
        // Check the actual link state once after the grace period. A
        // genuine linker failure still falls back to the software renderer.
        finish();
        if (movingClock && preview.kind === kind) reveal = performance.now() + 150;
      }
      const blend = movingClock && preview.kind === kind ? smooth(0, 150, reveal - performance.now()) : 0;
      if (!blend) preview = null;
      else previewTime = weather.time;
      const body = bodies[kind], { tilt, haze, s } = body;
      const m = ctx.getTransform(), px = radius * Math.hypot(m.a, m.b);
      const changed = blend !== previousBlend || weather?.time !== previousWeather?.time || weather?.pulse !== previousWeather?.pulse ||
        weather?.moon.x !== previousWeather?.moon.x || weather?.moon.y !== previousWeather?.moon.y;
      const moving = current === kind && (changed || turns !== previousTurn || lightX !== previousX || lightY !== previousY);
      // Project close to physical size. Rounding a 324-pixel disk up to
      // 384 pixels also enlarged its offscreen rings and each GPU copy.
      const live = !fixed && weather;
      const wanted = live ? Math.max(224, Math.round(px / 16) * 32) : Math.max(384, Math.ceil(px / 96) * 192);
      const d = Math.min(moving && !fixed ? limit : 1280, wanted);
      const sample = moving && !fixed && d === previousD && d > (live ? 224 : 384);
      const start = sample ? performance.now() : 0;
      const w = Math.ceil((kind === 4 ? 1.11 : .56) * d) * 2, h = Math.ceil(.56 * d) * 2;
      const resize = fixed && (canvas.width !== w || canvas.height !== h);
      if (current !== kind || d !== previousD || moving || resize) {
        if (current !== kind) activate(kind);
        // A live camera reuses its backing store through a zoom. Fixed
        // exports use the exact same grid regardless of the previous shot.
        if (canvas.width < w || canvas.width > 2.5 * w || resize && canvas.width !== w) canvas.width = w;
        if (canvas.height < h || canvas.height > 2.5 * h || resize && canvas.height !== h) canvas.height = h;
        if ((current !== kind || d !== previousD) && (canvas.width !== w || canvas.height !== h))
          gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(0, 0, w, h);
        gl.useProgram(view.p);
        const lz = weather?.depth ?? (.36 + .20 * lightY), k = Math.sqrt(1 - lz * lz);
        const lx = k * (Math.cos(tilt) * lightX + Math.sin(tilt) * lightY);
        const ly = k * (Math.cos(tilt) * lightY - Math.sin(tilt) * lightX);
        const rgb = parseInt(body.accent.slice(1), 16);
        gl.uniform1i(view.kind, kind);
        gl.uniform1f(view.haze, haze);
        gl.uniform3f(view.air, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
        const opening = kind === 4 && weather ? mix(.239 + .059 * Math.sin(weather.time * .18 - .44), s, blend) : s;
        gl.uniform2f(view.axis, opening, Math.sqrt(1 - opening * opening));
        gl.uniform3f(view.light, lx, ly, lz);
        if (weather) {
          const m = weather.moon;
          gl.uniform4f(view.satellite, m.x * Math.cos(tilt) + m.y * Math.sin(tilt),
            m.y * Math.cos(tilt) - m.x * Math.sin(tilt), m.z, m.size);
          gl.uniform2f(view.weather, weather.time, weather.pulse);
        } else gl.uniform4f(view.satellite, 0, 0, 0, 0);
        gl.uniform3f(view.phase, turns, Math.sin(TAU * turns), Math.cos(TAU * turns));
        gl.uniform3f(view.size, w, h, 2 / d);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        current = kind;
        previousD = d;
        previousTurn = turns;
        previousX = lightX;
        previousY = lightY;
        previousWeather = weather;
        previousBlend = blend;
      }
      const scale = 2 * radius / d;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      // GL viewports start at the lower left, Canvas rectangles at the top.
      const width = w * scale, height = h * scale;
      if (canvas.width === w && canvas.height === h)
        ctx.drawImage(canvas, -width / 2, -height / 2, width, height);
      else ctx.drawImage(canvas, 0, canvas.height - h, w, h, -width / 2, -height / 2, width, height);
      ctx.restore();
      if (blend) {
        ctx.save();
        ctx.globalAlpha *= blend;
        if (preview.sheet) drawSheet(ctx,x,y,radius);
        else drawBody(ctx, preview, x, y, radius, lightX, lightY, turns, weather.depth);
        ctx.restore();
      }
      // Software WebGL can block on drawImage. Only reduce the moving
      // projection after repeated slow blits. Paused frames stay full-size.
      if (sample) {
        const elapsed = performance.now() - start;
        if (elapsed < 9) slow = 0;
        else if (++slow >= 3) {
          limit = Math.max(live ? 224 : 384, Math.round(d * Math.sqrt(7 / elapsed) / 32) * 32);
          slow = 0;
        }
      }
      return true;
    };
  }

  // Project the shadow cone onto the local tangent plane. This is cheaper
  // than another per-pixel pass on devices that have no accelerated WebGL.
  function shadow(ctx, m, x, y, z) {
    const k = Math.sqrt(1 - z * z), a = x * k, b = y * k;
    const d = a * m.x + b * m.y + z * m.z;
    if (d <= 0) return;
    const dx = m.x - a * d, dy = m.y - b * d, dz = m.z - z * d;
    const offset = dx * dx + dy * dy + dz * dz;
    if (offset >= 1.18) return;
    const t = Math.sqrt(Math.max(.004, 1 - offset));
    const u = dx + a * t, v = dy + b * t, w = dz + z * t;
    if (w <= -.15) return;
    const h = Math.max(.39, t), da = (v * x - u * y) / h, db = (z * (u * x + v * y) - k * w) / h;
    const edge = .012 + .06 * (d - t), size = m.size + edge;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.clip();
    ctx.transform(-y - a * da, x - b * da, x * z - a * db, y * z - b * db, u, v);
    const cone = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    cone.addColorStop(0, '#060a18eb');
    cone.addColorStop(clamp(1 - 2 * edge / size), '#060a18cb');
    cone.addColorStop(1, '#060a1800');
    ctx.fillStyle = cone;
    ctx.globalAlpha = smooth(-.15, .16, w) * (1 - smooth(.82, 1.18, offset));
    ctx.fillRect(-size, -size, size * 2, size * 2);
    ctx.restore();
  }

  function column(kind) {
    const layer = document.createElement('canvas');
    layer.width = 96;
    layer.height = 32;
    const c = layer.getContext('2d');
    c.translate(25, 16);
    c.scale(1, .32);
    const fog = c.createRadialGradient(17, 0, 0, 17, 0, 48);
    fog.addColorStop(0, '#837becc0');
    fog.addColorStop(1, '#7653f100');
    c.fillStyle = fog;
    c.fillRect(-25, -50, 96, 100);
    c.globalCompositeOperation = 'lighter';
    const emission = c.createRadialGradient(0, 0, 0, 0, 0, 28);
    emission.addColorStop(0, kind === 2 ? '#40caff' : '#50ffbb');
    emission.addColorStop(1, '#14ec7e00');
    c.fillStyle = emission;
    c.fillRect(-25, -50, 96, 100);
    return layer;
  }


  function afterDark(ctx, body, lightX, lightY, turns, weather) {
    const { kind, tilt, s, c } = body;
    const { depth, pulse, time } = weather;
    shadow(ctx, weather.moon, lightX, lightY, depth);
    if (kind !== 2 && kind !== 3 && kind !== 6) return;
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'lighter';
    const k = Math.sqrt(1 - depth * depth);
    const lx = k * (lightX * Math.cos(tilt) + lightY * Math.sin(tilt));
    const ly = k * (lightY * Math.cos(tilt) - lightX * Math.sin(tilt));
    function spot(longitude, latitude) {
      const axis = Math.sqrt(1 - latitude * latitude), a = longitude - turns * TAU;
      const x = Math.sin(a) * axis, h = Math.cos(a) * axis;
      const y = c * latitude + s * h, z = c * h - s * latitude;
      const night = 1 - smooth(-.48, .04, lx * x + ly * y + depth * z);
      return { x, y, night: night * smooth(-.04, .16, z) };
    }
    if (kind === 3) {
      const rng = random(7527);
      ctx.fillStyle = '#ffb84e';
      for (let i = 0; i < 144; i++) {
        const a = rng() * TAU, v = rng() * 1.38 - .69;
        const wave = .77 + .26 * Math.sin(a * 7 - time * 1.82 + v * 8) + .47 * pulse;
        for (let j = 0; j < 17; j++) {
          const {x,y,night} = spot(a + (rng() - .5) * .119, v + (rng() - .5) * .075);
          if (!night) continue;
          ctx.globalAlpha = clamp(wave * night * .82);
          const size = j ? .0065 : .012;
          ctx.fillRect(x, y, size, size);
        }
      }
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 318; i++) {
        const a = TAU * i / 318, field = 1.3 * Math.sin(4 * a + .63 * time);
        const fold = .051 * Math.sin(3 * a + .39 * time) + .022 * Math.sin(11 * a - time * .58 + field);
        const {x,y,night} = spot(a, sign * (.82 + fold + .009 * Math.sin(33 * a + field)));
        if (!night) continue;
        const flux = (.58 + .28 * Math.sin(8 * a + time) + .14 * Math.sin(46 * a + field)) * night * (.81 + .58 * pulse);
        ctx.save();
        ctx.globalAlpha = clamp(.31 * flux);
        ctx.transform(x, y, -y, x, x, y);
        ctx.drawImage(body.beam ??= column(kind), -.037, -.021, .142, .042);
        ctx.restore();
      }
    }
  }

  // The atlas already has a colour map for each world. On mobile a
  // fallback must avoid generating and lighting hundreds of thousands
  // of texels in JS per frame. Project by meridian, then by
  // parallel. The two native resampling passes cost O(diameter) draws.
  function layer(w,h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas.getContext('2d');
  }
  let longitudes, globe, bands, ice, terrain, lightMap, terrainId, evening;
  function projection(kind, turns, inclination) {
    const d = 512, r = d / 2;
    const source = window.OrbitaMiniatures.image;
    if (!source) return null;
    const field = longitudes ??= layer(d, 384);
    const result = globe ??= layer(d, d);
    const atlas = terrain ??= layer(768, 468);
    if (terrainId !== kind) {
      terrainId = kind;
      const col = 256 * (kind % 4), row = 128 * (kind >> 2);
      // Isolate the crop before magnifying the surface.
      const tile = layer(256,128);
      tile.drawImage(source,col,row+1,256,126,0,0,256,128);
      // Chroma subsampling can contaminate the outer texel of a crop.
      // Continue the map through the seam between the last intact pair.
      for (let i=0; i<2; i++) {
        const x = i ? 0 : 255;
        tile.globalAlpha = 1;
        tile.drawImage(source,col+254,row+1,1,126,x,0,1,128);
        tile.globalAlpha = (i+1)/3;
        tile.drawImage(source,col+1,row+1,1,126,x,0,1,128);
      }
      atlas.drawImage(tile.canvas,0,42,768,384);
      atlas.drawImage(tile.canvas,0,0,256,1,0,0,768,42);
      atlas.drawImage(tile.canvas,0,127,256,1,0,426,768,42);
      const grit = layer(96,96), dust = grit.createImageData(96,96);
      const values = new Uint32Array(dust.data.buffer);
      for (let i=0; i<values.length; i++) values[i] = 0xff000000 + 0x10101*(lattice[i]*256|0);
      grit.putImageData(dust,0,0);
      atlas.save();
      atlas.globalCompositeOperation = 'overlay';
      atlas.globalAlpha = kind===4 || kind===6 ? .105 : .19;
      atlas.fillStyle = atlas.createPattern(grit.canvas,'repeat');
      atlas.fillRect(0,0,768,468);
      atlas.restore();
    }
    const offset = Math.asin(inclination)*384/Math.PI;
    for (let i = 0; i < d; i++) {
      const a = Math.asin((i + .5 - r) / r);
      const u = (2.5 + turns + a / TAU) % 1;
      field.drawImage(atlas.canvas,766*u,42-offset*Math.cos(a),2,384,i,0,1,384);
    }
    result.clearRect(0, 0, d, d);
    for (let i = 0; i < d; i++) {
      const y = (i + .5 - r) / r;
      const v = .5 + Math.asin(y) * 2 / TAU;
      const half = Math.ceil(1+r*Math.sqrt(1-y*y));
      result.drawImage(field.canvas,0,382*v,d,2,r-half,i,2*half,1);
    }
    return result.canvas;
  }
  // Diffuse lighting varies much more slowly than the surface. Keep
  // a separate coarse irradiance map, including the ring shadow.
  function twilight(c, lx, ly, lz, s, rings) {
    const n = 88;
    if (!lightMap) {
      const ctx = layer(n,n), frame = ctx.createImageData(n,n);
      const opacity = Uint8ClampedArray.from({length:1025}, (_,i)=>{
        const dot = i/512-1;
        return 234-239*Math.sqrt(Math.max(.012,.08+dot))*smooth(-.23,.14,dot);
      });
      const heights = Float32Array.from({length:n*n},(_,i)=>{
        const x = (2*(i%n)+1)/n-1, y = (2*(i/n|0)+1)/n-1;
        return Math.sqrt(Math.max(0,1-x*x-y*y));
      });
      new Uint32Array(frame.data.buffer).fill(0x00120501);
      lightMap = {ctx,frame,opacity,heights};
    }
    const {ctx,frame,opacity,heights} = lightMap;
    const cos = Math.sqrt(1-s*s), axis = cos*ly-s*lz;
    const cast = rings && .54*smooth(.018,.19,Math.abs(axis));
    for(let i=0,p=0;i<n;i++) {
      const y = (2*i+1)/n-1;
      for(let j=0;j<n;j++,p++) {
        const x = (2*j+1)/n-1, z = heights[p];
        const mu = x*lx+y*ly+z*lz;
        let a = mu<=-1 ? 234 : mu>=1 ? 0 : opacity[512+512*mu|0];
        if (cast && mu>-.08) {
          const t = (s*z-cos*y)/axis;
          if(t>0) {
            const r = Math.sqrt(1+t*(2*mu+t));
            const shade = cast*smooth(-.08,.22,mu)*smooth(1.09,1.58,r)*(1-smooth(1.68,2.29,r));
            a += (236-a)*shade;
          }
        }
        frame.data[4*p+3] = a;
      }
    }
    ctx.putImageData(frame,0,0);
    c.drawImage(ctx.canvas,-1,-1,2,2);
  }
  function jewels(c, s, lx, ly, lz) {
    const a = 2.2, w = 1152, h = 352;
    if (!bands) {
      bands = layer(w,h);
      bands.setTransform(w/(2*a),0,0,h/(2*a),w/2,h/2);
      const g = bands.createRadialGradient(0,0,1,0,0,2.25);
      const data = Relief.iceProfile(inner, outer);
      for (let i=0; i<1024; i+=3) {
        const k = 4*i;
        g.addColorStop(i/1024, `rgba(${data[k]},${data[k+1]},${data[k+2]},${data[k+3]/255})`);
      }
      bands.fillStyle = g;
      bands.fillRect(-a,-a,2*a,2*a);
    }
    const b = ice ??= layer(w,h);
    b.globalCompositeOperation = 'copy';
    b.drawImage(bands.canvas,0,0);
    // The planetary shadow is a cylinder intersecting the ring plane.
    const k = Math.sqrt(1-s*s), north = Math.abs(k*ly-s*lz);
    b.save();
    b.setTransform(w/(2*a),0,0,h/(2*a),w/2,h/2);
    b.rotate(Math.atan2(s*ly+k*lz,lx));
    b.scale(1/Math.max(.01,north),1);
    b.globalCompositeOperation = 'source-atop';
    const g = b.createRadialGradient(0,0,.91,0,0,1.08);
    g.addColorStop(0,'#040617e8');
    g.addColorStop(1,'#04061700');
    b.fillStyle = g;
    b.fillRect(-1.1,-1.1,1.1,2.2);
    b.restore();
    c.drawImage(b.canvas,-a,-a*s,2*a,2*a*s);
    return () => c.drawImage(b.canvas,0,h/2,w,h/2,-a,0,2*a,a*s);
  }
  function chart(c, kind, x, y, radius, lightX, lightY, turns, weather) {
    const body = bodies[kind], {tilt,haze,accent} = body;
    const depth = weather.depth, k = Math.sqrt(1 - depth*depth);
    const s = kind === 4 ? .239 + .059 * Math.sin(weather.time * .18 - .44) : body.s;
    const angle = Math.atan2(lightY,lightX) - tilt;
    const map = projection(kind,turns,s);
    c.save();
    c.translate(x,y);
    c.scale(radius,radius);
    c.save();
    c.rotate(tilt);
    const front = kind === 4 && jewels(c,s,k*Math.cos(angle),k*Math.sin(angle),depth);
    const halo = c.createRadialGradient(0,0,.98,0,0,1.069);
    halo.addColorStop(0,accent+'98');
    halo.addColorStop(.4,accent+'1d');
    halo.addColorStop(1,accent+'00');
    c.fillStyle = halo;
    c.fillRect(-1.07,-1.07,2.14,2.14);
    c.save();
    c.beginPath();
    c.arc(0,0,1,0,TAU);
    c.clip();
    if (map) c.drawImage(map,-1,-1,2,2);
    else { c.fillStyle = accent; c.fillRect(-1,-1,2,2); }
    twilight(c,k*Math.cos(angle),k*Math.sin(angle),depth,s,kind===4);
    if (kind===2 || kind===3) {
      const x = Math.sqrt(.5-.5*depth);
      c.rotate(angle);
      const g = c.createRadialGradient(x,0,0,x,0,.24);
      g.addColorStop(0,'#fff2c25a');
      g.addColorStop(.42,'#fff3d922');
      g.addColorStop(1,'#ffe9bd00');
      c.fillStyle=g;c.fillRect(-1,-1,2,2);
    }
    const air = c.createRadialGradient(0,0,.65,0,0,1);
    air.addColorStop(0,'#b5e1ff00');
    air.addColorStop(.68,accent+'13');
    air.addColorStop(.94,'#b5e1ff33');
    air.addColorStop(1,'#d7eaff95');
    c.globalAlpha = .23+.74*haze;
    c.fillStyle=air;c.fillRect(-1,-1,2,2);
    c.globalAlpha = 1;
    if(front)front();
    c.restore();
    c.restore();
    if (evening?.kind !== kind) evening = {...body,kind,s,c:Math.sqrt(1-s*s)};
    afterDark(c,evening,lightX,lightY,turns,weather);
    c.restore();
    return true;
  }

  let gpu, cpuBody;
  const globeMaps = {
    factory: reliefFactory,
    args: () => [inner, outer, bodies.map(b => b.palette)],
    ready: () => gpu !== undefined || !window.WebGL2RenderingContext,
    reserve(width, height) {
      if (gpu !== undefined || pendingDevice) return;
      try { pendingDevice = device(width, height); } catch { gpu = null; }
      if (!pendingDevice) gpu = null;
    },
    install(maps) {
      if (gpu !== undefined) return;
      try { gpu = closeup(maps); }
      catch { gpu = null; }
    }
  };
  // Radius is the globe, in caller units. The atmosphere fades by 1.12 R.
  // Atlas has an inclined equatorial ring out to 2.19 R. Positive phase
  // (radians) carries a surface feature leftward along the local equator.
  function portrait(ctx, kind, x, y, radius, lightX, lightY, rotation = 0, fixed = false, weather) {
    if (!(radius > 0) || !bodies[kind]) return;
    const length = Math.hypot(lightX, lightY);
    lightX = length ? lightX / length : -1;
    lightY = length ? lightY / length : 0;
    const turns = rotation / TAU % 1;
    try {
      if (gpu === undefined) gpu = closeup();
      if (gpu && gpu(ctx, kind, x, y, radius, lightX, lightY, turns, fixed, weather)) return;
    } catch (error) {
      console.warn('Using the software planet renderer', error);
      gpu = null;
    }
    if (weather?.small) return chart(ctx, kind, x, y, radius, lightX, lightY, turns, weather);
    let d = 416;
    if (weather && !fixed) {
      const m = ctx.getTransform(), px = radius * Math.hypot(m.a, m.b);
      d = Math.min(416, Math.max(224, Math.round(px / 32) * 64));
    }
    if (cpuBody?.kind !== kind || cpuBody.d !== d) {
      // A pinch changes the projected disk, never the underlying terrain.
      const surface = cpuBody?.kind === kind ? cpuBody.surface : null;
      cpuBody = create(kind, { ...bodies[kind], d, w: 512, close: true }, surface);
    }
    drawBody(ctx, cpuBody, x, y, radius, lightX, lightY, turns, weather?.depth);
    if (weather) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(radius, radius);
      afterDark(ctx, cpuBody, lightX, lightY, turns, weather);
      ctx.restore();
    }
  }


  window.PlanetArt = { draw, prime, portrait, materials: globeMaps, color: kind => bodies[kind].accent };
})();
