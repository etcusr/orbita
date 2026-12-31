/* A miniature software renderer. The spinning maps are generated once, in
   longitude/latitude space. Sphere normals, the ring plane and the light
   direction all use the same local coordinates (+z points at the viewer). */
(() => {
  'use strict';
  const TAU = 2 * Math.PI;
  const clamp = v => Math.max(0, Math.min(1, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const smooth = (a, b, value) => ease(clamp((value - a) / (b - a)));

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
  const cache = new Map();

  function random(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
      return seed / 4294967296;
    };
  }
  const lattice = Float32Array.from({ length: 65536 }, random(4431));
  // Wrap the first axis to make a seamless map. sx is a power of two.
  function noise(x, y, sx, sy, salt) {
    x *= sx;
    y *= sy;
    const i = Math.floor(x), j = Math.floor(y);
    const u = ease(x - i), v = ease(y - j);
    const a = (((i & (sx - 1)) + salt + j * 547) & 65535);
    const b = ((((i + 1) & (sx - 1)) + salt + j * 547) & 65535);
    return mix(mix(lattice[a], lattice[b], u), mix(lattice[(a + 547) & 65535], lattice[(b + 547) & 65535], u), v) - .5;
  }
  function field(x, y, sx, sy, salt) {
    return noise(x, y, sx, sy, salt) + .55 * noise(x, y, 2 * sx, 2 * sy, salt + 19)
      + .3 * noise(x, y, 4 * sx, 4 * sy, salt + 117) + .16 * noise(x, y, 8 * sx, 8 * sy, salt + 307);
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

  function craters(kind, w, heights, albedo) {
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
          const d = Math.hypot((x - cx) * stretch, y - cy) / r;
          if (d >= 1.4) continue;
          const p = y * w + (x & (w - 1));
          const rim = (1 - smooth(0, .35, Math.abs(d - 1))) * (.32 + .3 * rng());
          const floor = 1 - smooth(.34, 1, d);
          heights[p] += (rim - floor) * depth;
          albedo[p] += rim * .26 - floor * .055;
        }
      }
    }
  }

  // Filter scalar terrain before applying the colour ramp. Only rocks need
  // relief. Ocean maps carry a cloud mask which also softens the reflection.
  function texture(kind, w) {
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
    }
    if (rock && kind !== 1) craters(kind, w, height, tint);
    for (let p = 0; p < n; p++) {
      const offset = p * stride;
      tex[offset] = clamp(tint[p]) * 1023;
      if (rock) {
        const x = p & (w - 1), row = p - x;
        tex[offset + 1] = .7 * (height[row + ((x - 1) & (w - 1))] - height[row + ((x + 1) & (w - 1))]);
        tex[offset + 2] = .7 * (height[p < w ? p : p - w] - height[p + w < n ? p + w : p]);
      }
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
      }
      src = start;
    }
    return { tex, stride, colors: ramp(bodies[kind].palette) };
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
    const coords = [];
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
        sprite.pixels.data[p + 3] = 255 * density * visible;
        const ice = .67 + .36 * density + .07 * rng();
        const tint = .91 + .08 * Math.cos((r - 1.55) * 11) + .13 * smooth(1.86, 2.08, r);
        coords.push(p, xx, yy, z, r2, ice, tint);
      }
    }
    return { ...sprite, profile, coords: Float32Array.from(coords) };
  }

  function create(kind) {
    const { tilt, s, period, w, d, haze, accent } = bodies[kind];
    const c = Math.sqrt(1 - s * s);
    // A clear two-pixel gutter keeps the transformed outline round: otherwise
    // the browser clamps the outer texel at the four sides of the sprite.
    const sprite = image(d + 4, d + 4);
    const surface = texture(kind, w);
    const ring = kind === 4 ? rings(d, s, c) : null;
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
        sprite.pixels.data[p + 3] = 255 * clamp(.5 + (1 - r) * d / 2);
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
    return { ...sprite, kind, surface, ring, s, c, tilt, period, d, haze, accent, points: points.subarray(0, count) };
  }

  function shadeRings(ring, lx, ly, lz, north) {
    const data = ring.pixels.data, coords = ring.coords;
    const iceLight = .71 + .295 * Math.sqrt(Math.abs(north));
    for (let i = 0; i < coords.length; i += 7) {
      const p = coords[i];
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

  function shade(body, lx, ly, lz, spin) {
    const { kind, ring, haze, c, s, points } = body;
    const { tex, stride, colors } = body.surface;
    const data = body.pixels.data;
    const north = c * ly - s * lz, front = s * ly + c * lz;
    const sea = kind === 2 || kind === 3;
    const rock = !ring && !sea && kind !== 6;
    const shineScale = 1 / Math.sqrt(2 + 2 * lz);
    const incidence = Math.abs(north);
    const shadowStrength = .84 * smooth(.008, .135, incidence);
    if (ring) shadeRings(ring, lx, ly, lz, north);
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
          const depth = opacity(ring.profile, r, spread);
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
    body.ctx.putImageData(body.pixels, 0, 0);
  }

  function draw(ctx, kind, x, y, radius, lightX, lightY, timeSeconds = 0) {
    if (!cache.has(kind)) cache.set(kind, create(kind));
    const body = cache.get(kind);
    const { ring, tilt } = body;
    const lz = .36 + .20 * lightY;
    const k = Math.sqrt(1 - lz * lz);
    const lx = k * (Math.cos(tilt) * lightX + Math.sin(tilt) * lightY);
    const ly = k * (Math.cos(tilt) * lightY - Math.sin(tilt) * lightX);
    // Keep even the coarsest level's half-texel offset positive across a
    // full retrograde turn, so integer truncation always rounds down.
    const spin = 2 + (timeSeconds / body.period) % 1;
    if (body.spin !== spin || body.lx !== lx || body.ly !== ly) {
      shade(body, lx, ly, lz, spin);
      body.spin = spin;
      body.lx = lx;
      body.ly = ly;
    }
    ctx.save();
    ctx.translate(x, y);
    // Thin sunward scattering outside the physical limb.
    const dx = lightX * radius * .12, dy = lightY * radius * .12;
    const glow = ctx.createRadialGradient(dx, dy, radius * .87, dx, dy, radius * 1.28);
    glow.addColorStop(0, body.accent + 'a7');
    glow.addColorStop(.12, body.accent + '46');
    glow.addColorStop(.42, body.accent + '10');
    glow.addColorStop(1, body.accent + '00');
    ctx.fillStyle = glow;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha *= .15 + body.haze * .85;
    ctx.fillRect(-radius * 1.4, -radius * 1.4, radius * 2.8, radius * 2.8);
    ctx.globalAlpha = alpha;
    ctx.rotate(tilt);
    const scale = 2 * radius / body.d;
    ctx.imageSmoothingQuality = 'medium';
    const reach = radius + 2 * scale;
    ctx.drawImage(body.canvas, -reach, -reach, 2 * reach, 2 * reach);
    if (ring) {
      const w = ring.canvas.width * scale, h = ring.canvas.height * scale;
      ctx.drawImage(ring.canvas, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  window.PlanetArt = { draw, color: kind => bodies[kind].accent };
})();
