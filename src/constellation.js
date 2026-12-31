/* A note leaves a short stream of dust along its orbit. Every position and
   colour is evaluated from the score clock so seeking to a frame, pausing
   or exporting at a different frame rate doesn't change the animation. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const SEGMENTS = 32;
  const TRAIL_MS = 2560, LIVE_MS = 3160, LINK_MS = 2960;
  const clamp = t => Math.max(0, Math.min(1, t));
  function ease(t) {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  // Static, repeatable grain. Each strike uses its own slice of the field.
  let seed = 420231;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const grains = Array.from({length:256}, () => ({
    u:random(), v:random() + random() + random() - 1.5,
    speed:.14 + .28 * random(), phase:TAU * random(), freq:4 + 8 * random(),
    size:.70 + 1.22 * random() ** 2, brightness:.41 + .59 * random(),
  }));

  // Lighter blending lets all grains of a given colour share one
  // fillStyle. Refer to the original indices so size, speed, and
  // placement stay the same even when the point count changes.
  const LIVE_GRAINS = 169;
  const scattering = [[], [], [], []];
  for (let i = 0; i < LIVE_GRAINS; i++) {
    scattering[i % 17 === 0 ? 3 : Math.min(i % 5, 2)].push(i);
  }

  // The same nine soft lights recur dozens of times per frame. Rasterize
  // each once. The glint itself stays sharp at any scale or export size.
  const halos = new Map();
  function radial(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(.24, color + '88');
    g.addColorStop(1, color + '00');
    return g;
  }

  function halo(color) {
    let image = halos.get(color);
    if (!image) {
      image = typeof document === 'undefined' ? new OffscreenCanvas(96, 96) : document.createElement('canvas');
      image.width = image.height = 96;
      const c = image.getContext('2d');
      c.fillStyle = radial(c, 48, 48, 48, color);
      c.fillRect(0, 0, 96, 96);
      halos.set(color, image);
    }
    return image;
  }

  function glow(ctx, x, y, r, color, alpha) {
    if (alpha < .008) return;
    ctx.globalAlpha = alpha;
    if (ctx.drawImage && (typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined')) {
      ctx.drawImage(halo(color), x - r, y - r, 2 * r, 2 * r);
    } else {
      ctx.fillStyle = radial(ctx, x, y, r, color);
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }

  // Four-point glints remain distinct from the round score markers.
  function star(path, x, y, r) {
    const h = r * .19;
    path.moveTo(x, y - r);
    path.lineTo(x + h, y - h);
    path.lineTo(x + r * 1.3, y);
    path.lineTo(x + h, y + h);
    path.lineTo(x, y + r);
    path.lineTo(x - h, y + h);
    path.lineTo(x - r * 1.3, y);
    path.lineTo(x - h, y - h);
    path.closePath();
  }
  const spark = typeof Path2D === 'function' ? new Path2D() : null;
  if (spark) star(spark, 0, 0, 1);

  function glint(ctx, x, y, r, alpha) {
    if (alpha < .055) return;
    glow(ctx, x, y, 2.45 * r, '#ffb759', alpha * .50);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff5db';
    if (spark && ctx.transform) {
      ctx.save();
      ctx.transform(r, 0, 0, r, x, y);
      ctx.fill(spark);
      ctx.restore();
    } else {
      ctx.beginPath();
      star(ctx, x, y, r);
      ctx.fill();
    }
  }

  // Project the curved wake in the same sheared coordinates as the orbits.
  // Integrate in equal travel distances, so the stream does not bunch up
  // near an ellipse's narrow ends. Store normals for the ribbon and grains.
  function trace(path, body, cx, cy, length, growth, phase, scale) {
    const {x, y, r, orbit} = body;
    const fallback = !orbit || !Number.isFinite(body.a);
    const radius = Math.max(2 * r, Math.hypot(x - cx, y - cy));
    const rx = fallback ? radius : orbit.rx;
    const ry = fallback ? radius : orbit.ry;
    const shear = fallback ? 0 : orbit.slope || 0;
    const initial = fallback ? Math.atan2(y - cy, x - cx) : body.a * TAU;
    const cos = Math.cos(initial), sin = Math.sin(initial);
    const k=orbit?.k||0, start=1/(1-k*sin);
    const velocity=theta=>{
      const a=Math.cos(theta),b=Math.sin(theta),d=1-k*b;
      return Math.hypot(rx*(b-k),ry*a+shear*(b-k))/(d*d);
    };
    const step = Math.min(length, .62 * (rx + ry)) * growth / SEGMENTS;
    let angle = initial;
    for (let i = 0; i <= SEGMENTS; i++) {
      const dt = i ? step : r * .87;
      const limit = i ? .048 : .65;
      const speed = velocity(angle);
      const mid = angle - .5 * Math.min(limit, dt / Math.max(1, speed));
      const v = velocity(mid);
      angle -= Math.min(limit, dt / Math.max(1, v));
      const a = Math.cos(angle), b = Math.sin(angle);
      const tx = rx * (b-k), ty = -ry * a - shear * (b-k);
      const inv = 1 / Math.max(1, Math.hypot(tx, ty));
      const point = path[i];
      const m=1/(1-k*b),dx=a*m-cos*start;
      point.x = x + rx * dx;
      point.y = y + ry * (b*m-sin*start) - shear * dx;
      point.nx = -ty * inv;
      point.ny = tx * inv;
      const u = i / SEGMENTS;
      point.width = scale * (.74 + Math.sin(Math.PI * u)) * (1 - u ** 3);
      point.wave = scale * Math.sin(phase - u * 9) * (1 + u * 7) * growth;
      point.bow = scale * 18 * u * u * growth;
    }
  }

  function ribbon(ctx, path, width, tilt, ink, alpha, bias = 0) {
    if (alpha < .006) return;
    // Span eight trace samples with a cubic. Solve for its two controls
    // so it passes through the measured edge at t = 1/4 and t = 3/4.
    // The full-resolution path still drives all the individual grains.
    const step = ctx.bezierCurveTo ? 8 : 1;
    ctx.beginPath();
    for (let side = 1; side >= -1; side -= 2) {
      let x, y;
      const w = side * width;
      for (let j = 0; j <= SEGMENTS; j += step) {
        const k = side === 1 ? j : SEGMENTS - j;
        const p = path[k];
        const d = p.wave * tilt + p.width * w + p.bow * bias;
        const tx = p.x + d * p.nx, ty = p.y + d * p.ny;
        if (!j || step === 1) {
          ctx.lineTo(tx, ty);
        } else {
          const a = path[k - side * 6], b = path[k - side * 2];
          const da = a.wave * tilt + a.width * w + a.bow * bias;
          const db = b.wave * tilt + b.width * w + b.bow * bias;
          const ax = a.x + da * a.nx, ay = a.y + da * a.ny;
          const bx = b.x + db * b.nx, by = b.y + db * b.ny;
          ctx.bezierCurveTo(
            (24 * ax - 8 * bx - 10 * x + 3 * tx) / 9,
            (24 * ay - 8 * by - 10 * y + 3 * ty) / 9,
            (24 * bx - 8 * ax - 10 * tx + 3 * x) / 9,
            (24 * by - 8 * ay - 10 * ty + 3 * y) / 9, tx, ty);
        }
        x = tx;
        y = ty;
      }
    }
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha;
    ctx.fill();
  }

  // A note first catches the advancing limb. Short curved flecks turn
  // around it toward the wake; no free-flying particles need updating.
  function strike(ctx,body,note,now,scale) {
    const t=(now-note.start)/note.attack;
    if (t<0||t>=1) return;
    const {x,y,r,orbit,color}=body;
    const size=.49+.51*scale;
    const a=body.a*TAU;
    const heading=orbit&&Number.isFinite(a)
      ? Math.atan2(orbit.ry*Math.cos(a)+(orbit.slope||0)*(Math.sin(a)-(orbit.k||0)),orbit.rx*((orbit.k||0)-Math.sin(a)))
      : -Math.PI*.31;
    const energy=note.power*(1-t)*(1-t);
    const reach=1-(1-t)**3;
    const radius=r+size*(.84+reach*2.7);
    const hx=x+radius*Math.cos(heading),hy=y+radius*Math.sin(heading);
    glow(ctx,hx,hy,(note.live?31:21)*size,color,.78*energy);
    glint(ctx,hx,hy,(note.live?9.6:6.5)*size*(1-t*.54),energy);
    // A tapered arc, broken up by the little glints travelling along it.
    ctx.beginPath();
    for(let i=0;i<34;i++) {
      const u=(i>16?33-i:i)/8-1;
      const theta=heading+u*(.65+reach*1.52);
      const d=radius+size*(i>16?-1:1)*(1-u*u)*1.4;
      ctx.lineTo(x+d*Math.cos(theta),y+d*Math.sin(theta));
    }
    ctx.closePath();
    ctx.fillStyle='#ffedbf';
    ctx.globalAlpha=.78*energy;
    ctx.fill();
    const count=note.live?12:6;
    for(let i=0;i<count;i++) {
      const grain=grains[(note.fleck+i*37)&255];
      const u=t*(1.46-.61*grain.brightness);
      if (u>=1) continue;
      const turn=(i%2?-1:1)*(.13+.29*grain.u+(1-(1-u)**2)*(.48+grain.speed*4.8));
      const d=radius+size*reach*(2+grain.u*11+grain.v*3);
      const px=x+d*Math.cos(heading+turn),py=y+d*Math.sin(heading+turn);
      const alpha=note.power*(1-u*u)*(.58+.39*Math.sin(grain.phase+u*grain.freq));
      if (i%4===0) glint(ctx,px,py,(1.8+2.6*grain.u)*size,alpha);
      else {
        const w=grain.size*size*1.3;
        ctx.globalAlpha=alpha;
        ctx.fillStyle=i%3?'#ffe9b1':color;
        ctx.fillRect(px-w*.5,py-w*.5,w,w);
      }
    }
  }


  function comet(ctx, path, body, note, now, options, balance) {
    const {cx, cy, scale} = options;
    const {r, color} = body;
    const {live, start, born, offset} = note;
    const t = (now - start) / 1000;
    const age = (now - born) / 1000;
    const life = (now - start) / note.duration;
    const size = .32 + .68 * scale;
    const length = (live ? 332 : 275) * scale * (note.drum ? .73 : 1);
    const growth = .14 + .86 * (1 - (1 - clamp(age / .84)) ** 3);
    const shimmer = age * 3.2 + offset;
    const fade = (1 - life) ** 2;
    const bloom = Math.exp(-t * 5);
    trace(path, body, cx, cy, length, growth, shimmer, size);
    const head = path[0], end = path[SEGMENTS];
    const wash = ctx.createLinearGradient(head.x, head.y, end.x, end.y);
    wash.addColorStop(0, '#fff0bd');
    wash.addColorStop(.19, color);
    wash.addColorStop(.63, color + '72');
    wash.addColorStop(1, color + '00');
    const light = ctx.createLinearGradient(head.x, head.y, end.x, end.y);
    light.addColorStop(0, '#fff9df');
    light.addColorStop(.34, '#ffdf9a');
    light.addColorStop(.70, '#ffbe6e91');
    light.addColorStop(1, '#ffbf6900');

    const strength = fade * (live ? 1.18 : 1) * note.power * balance;
    glow(ctx, body.x, body.y, r + (live ? 54 : 36) * size, color, .38 * bloom);
    glow(ctx, head.x, head.y, (live ? 36 : 27) * size, color, .59 * fade * note.power);
    ribbon(ctx, path, 13.5, .23, wash, .036 * strength, .48);
    ribbon(ctx, path, 10.1, .32, wash, .043 * strength, .37);
    ribbon(ctx, path, 7, .19, wash, .064 * strength, .27);
    ribbon(ctx, path, 4.6, .08, wash, .094 * strength, .16);
    ribbon(ctx, path, 2.8, .03, wash, .18 * strength);
    ribbon(ctx, path, 1.2, 0, wash, .22 * strength);
    ribbon(ctx, path, .49, 0, light, .69 * strength);
    ribbon(ctx, path, .38, 1.08, light, .49 * strength, .62);
    ribbon(ctx, path, .35, -.96, wash, .56 * strength, -.22);
    if (live) ribbon(ctx, path, .34, -.22, light, .37 * strength, 1.63);

    // Independent velocities and lifetimes make the dust drift even if
    // playback stops at the exact moment the note is struck.
    const count = Math.ceil((live ? LIVE_GRAINS : 132) * Math.min(1, size));
    const tail = balance * note.power * (1 - life) * (1 - life * life) * (.13 + .87 * ease(age / .26));
    const spread = size * (live ? 1.3 : 1) * (.30 + .70 * ease(age / .48));
    if (tail < .025) return;
    for (let band = 0; band < scattering.length; band++) {
      const field = scattering[band];
      if (band < 3) ctx.fillStyle = band === 0 ? color : band === 1 ? '#fff7de' : '#ffba59';
      for (let j = 0; j < field.length && field[j] < count; j++) {
        const grain = grains[(field[j] + offset) & 255];
        const u = (grain.u + grain.speed * age) % 1;
        const wave = grain.phase + age * grain.freq;
        const sparkle = .5 + .5 * Math.sin(wave);
        const alpha = tail * grain.brightness * ease(u * 18) * ease((1 - u) * 2.4) * (.52 + .48 * sparkle);
        if (alpha < .025) continue;
        const n = Math.min(SEGMENTS - 1, (u * SEGMENTS) | 0);
        const a = path[n], b = path[n + 1], f = u * SEGMENTS - n;
        const scatter = spread * ((10 + 35 * u) * grain.v + 2.3 * Math.sin(.40 * wave)) + lerp(a.bow, b.bow, f) * .73;
        const x = lerp(a.x, b.x, f) + lerp(a.nx, b.nx, f) * scatter;
        const y = lerp(a.y, b.y, f) + lerp(a.ny, b.ny, f) * scatter;
        if (band === 3) {
          glint(ctx, x, y, (1.7 + 3.1 * sparkle) * size, alpha);
        } else {
          const d = grain.size * size;
          ctx.globalAlpha = alpha;
          ctx.fillRect(x - d * .5, y - d * .5, d, d);
        }
      }
    }
  }

  // Hide the middle of the thread when the star eclipses its path.
  function segment(ctx, x, y, tx, ty, d, cx, cy, radius) {
    const mx = cx - x, my = cy - y;
    const impact = mx * ty - my * tx;
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (Math.abs(impact) < radius) {
      const span = Math.sqrt(radius * radius - impact * impact);
      const along = mx * tx + my * ty;
      const before = along - span, after = along + span;
      if (after > 0 && before < d) {
        if (before > 0) ctx.lineTo(x + tx * before, y + ty * before);
        if (after >= d) return;
        ctx.moveTo(x + tx * after, y + ty * after);
      }
    }
    ctx.lineTo(x + d * tx, y + d * ty);
  }

  function link(ctx, a, b, event, now, options, balance) {
    const {cx, cy, radius, scale} = options;
    const size = .5 + .5 * scale;
    const dx = b.x - a.x, dy = b.y - a.y;
    const total = Math.hypot(dx, dy);
    const d = total - a.r - b.r - 3;
    if (d < 8 * size) return;
    const tx = dx / total, ty = dy / total;
    const x = a.x + (a.r + 1.5) * tx, y = a.y + (a.r + 1.5) * ty;
    const age = now - event.start;
    const travel = 220 + 400 * clamp(d / (770 * scale));
    const wave = clamp(age / travel);
    const alpha = (1 - ease((age - 160) / (LINK_MS - 160))) * ease(d / (55 * size));
    const power = alpha * balance * (event.live ? .96 : .79);
    const ink = ctx.createLinearGradient(x, y, x + d * tx, y + d * ty);
    ink.addColorStop(0, a.color);
    ink.addColorStop(.27, '#ffedba');
    ink.addColorStop(.73, '#ffe4ad');
    ink.addColorStop(1, b.color);
    ctx.strokeStyle = ink;
    segment(ctx, x, y, tx, ty, d, cx, cy, radius * 1.06);
    ctx.lineWidth = 3.8 * size;
    ctx.globalAlpha = power * .045;
    ctx.stroke();
    ctx.lineWidth = .92 * size;
    ctx.globalAlpha = power * (.19 + .43 * ease(wave));
    ctx.stroke();

    if (wave === 1) return;
    const distance = d * (1 - (1 - wave) ** 1.45);
    const px = x + tx * distance, py = y + ty * distance;
    const starClear = ease((Math.hypot(px - cx, py - cy) - radius) / (20 * size));
    const nearBody = Math.min(distance, d - distance) / (26 * size);
    const shine = alpha * starClear * ease(nearBody) * ease(wave * 6) * ease((1 - wave) * 5);
    const length = Math.min(distance, 94 * size);
    if (shine < .01 || length < 1) return;
    const gx = px - tx * length, gy = py - ty * length;
    const gradient = ctx.createLinearGradient(gx, gy, px, py);
    gradient.addColorStop(0, '#ffbb5b00');
    gradient.addColorStop(1, '#fff5d5');
    segment(ctx, gx, gy, tx, ty, length, cx, cy, radius * 1.06);
    ctx.lineWidth = 1.27 * size;
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = shine;
    ctx.stroke();
    glint(ctx, px, py, (event.live ? 6.8 : 5.3) * size, shine);
  }

  class OrbitaLights {
    constructor() {
      this.path = Array.from({length:SEGMENTS + 1}, () => ({}));
      this.clear();
    }

    clear() {
      this.notes = new Map();
      this.links = [];
      this.last = null;
      this.strikes = 0;
      this.showLinks = true;
    }

    // Feed attacks in playback order, immediately before their first frame.
    // A retrigger adds light without resetting particles already in flight.
    flash(id, nowMs, live = false, event) {
      if (!Number.isInteger(id) || id < 0 || id >= 8 || !Number.isFinite(nowMs)) return;
      const old = this.notes.get(id);
      if (old?.live && Math.abs(nowMs - old.start) < 40) live = true;
      const continuous = old && nowMs >= old.start && nowMs - old.start < 1000;
      const drum = event?.voice === 15;
      const velocity = Number.isFinite(event?.velocity) ? clamp(event.velocity) : live ? .84 : .72;
      const gate = Number.isFinite(event?.gate) ? clamp(event.gate * .5) : .45;
      const note = {
        id, start:nowMs, live, drum, duration:drum ? 1790 : live ? LIVE_MS : TRAIL_MS,
        attack:(drum ? 260 : (live ? 405 : 316) + gate * 182),
        power:.47 + .53 * Math.sqrt(velocity),
        fleck:((event?.midi||0) * 7 + id * 31 + (old?.fleck||0) + 71) & 255,
        born:continuous ? old.born : nowMs,
        offset:continuous ? old.offset : (id * 59 + 31 * this.strikes++) & 255,
      };
      this.notes.set(id, note);
      const prev = this.last;
      if (prev && prev.id !== id && nowMs >= prev.start && nowMs - prev.start < prev.duration) {
        // Keep only the most recent pulse between a given pair. Rapid
        // repeated chords must not build up to a white sheet of light.
        this.links = this.links.filter(edge => nowMs - edge.start < LINK_MS &&
          !((edge.from === prev.id && edge.to === id) || (edge.from === id && edge.to === prev.id)));
        if (this.links.length >= 6) this.links.shift();
        this.links.push({from:prev.id, to:id, start:nowMs, live});
      }
      this.last = note;
    }

    active(nowMs) {
      for (const note of this.notes.values()) {
        const age = nowMs - note.start;
        if (age >= 0 && age < note.duration) return true;
      }
      return this.showLinks && this.links.some(edge => nowMs >= edge.start && nowMs - edge.start < LINK_MS);
    }

    draw(ctx, positions, nowMs, options) {
      if (options.reduce || options.mode === 'off') {
        if (this.last) this.clear();
        return;
      }
      this.showLinks = options.mode === 'constellation';
      if (!this.active(nowMs)) return;
      const body = id => positions.find(pos => pos.p.id === id);
      // Leave space between simultaneous voices without dimming a solo.
      let voices = 0;
      for (const note of this.notes.values()) {
        const age = nowMs - note.start;
        if (age >= 0 && age < note.duration) voices += (1 - age / note.duration) ** 2;
      }
      const balance = 1 / (1 + .097 * Math.max(0,voices - 1));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (this.showLinks) {
        for (const edge of this.links) {
          if (nowMs < edge.start || nowMs - edge.start >= LINK_MS) continue;
          const a = body(edge.from), b = body(edge.to);
          if (a && b) link(ctx, a, b, edge, nowMs, options, balance);
        }
      }
      for (const note of this.notes.values()) {
        if (nowMs < note.start || nowMs - note.start >= note.duration) continue;
        const obj = body(note.id);
        if (obj) {
          comet(ctx, this.path, obj, note, nowMs, options, balance);
          strike(ctx,obj,note,nowMs,options.scale);
        }
      }
      ctx.restore();
    }
  }

  if (typeof module !== 'undefined') module.exports = OrbitaLights;
  else root.OrbitaLights = OrbitaLights;
})(globalThis);
