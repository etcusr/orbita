/* One beat clock drives both the orrery and all export formats. */
(function (root) {
  'use strict';
  const names = ['Ио', 'Рея', 'Лира', 'Мира', 'Атлас', 'Оберон', 'Веста', 'Эхо'];
  const voices = ['Пианино', 'Арфа', 'Стекло', 'Виолончель', 'Маримба', 'Флейта', 'Контрабас', 'Вибрафон',
    'Электропиано', 'Кларнет', 'Скрипка', 'Калимба', 'Тёплый пэд', 'Синт-бас', 'Синт-лид', 'Ударные',
    'Флюгельгорн', 'Тенор-саксофон', 'Гитара', 'Челеста'];
  const drums = [36,38,42,46,37,39,45,51];
  const drumNames = ['Бочка','Малый','Хэт','Открытый хэт','Обод','Хлопок','Том','Райд'];
  const notes = ['До', 'До♯', 'Ре', 'Ми♭', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Ля♭', 'Ля', 'Си♭', 'Си'];
  const pitches = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const scales = [
    { name: 'минор', intervals: [0, 2, 3, 5, 7, 8, 10] },
    { name: 'мажор', intervals: [0, 2, 4, 5, 7, 9, 11] },
    { name: 'дорийский', intervals: [0, 2, 3, 5, 7, 9, 10] },
    { name: 'лидийский', intervals: [0, 2, 4, 6, 7, 9, 11] }
  ];
  const periods = [4, 6, 8, 12, 16, 20, 24, 32];
  const loopLengths = [4, 8, 16, 24, 32, 48, 64, 72, 96, 128, 144, 160, 192];
  const loopGrids = [0, .25, .5, 1];
  const maxLoopNotes = 1024;
  const byTime = (a,b) => a.beat - b.beat || a.id - b.id;
  const mod = (x, y) => ((x % y) + y) % y;
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
  const clone = obj => JSON.parse(JSON.stringify(obj));
  const base = [
    // timbre, scale degree, number of beats, initial position in beats, volume
    [2, 11, 8, 2.875, 45], [0, 9, 12, 7.5, 66], [1, 6, 16, 1.5, 68],
    [0, 4, 16, 6, 76], [1, 0, 24, 22.5, 81], [0, -7, 32, 18, 83],
    [2, 7, 12, 9, 52], [1, 2, 16, 2, 60]
  ];
  function createPlanet(id) {
    const [voice, degree, period, offset, volume] = base[id];
    return { id, name: names[id], voice, degree, period, offset, volume, muted: false, hits: [0, period / 2] };
  }
  function preset(name, bpm, key, scale, space, tracks) {
    return { name, bpm, key, scale, space, planets: tracks.map(([id, hits, degree, voice, offset, period, volume]) => {
      const p = createPlanet(id);
      p.degree = degree ?? p.degree;
      p.voice = voice ?? p.voice;
      p.period = period ?? p.period;
      p.offset = mod(offset ?? p.offset, p.period);
      p.hits = hits;
      p.volume = volume ?? (p.voice === 2 ? Math.min(48, p.volume) : Math.max(60, p.volume));
      return p;
    }) };
  }
  const presets = [
    preset('Кассиопея', 72, 2, 0, 62, [
      [0, [4, 7]], [1, [1, 5, 8]], [2, [0, 4, 10, 13]], [3, [0, 3, 7, 11, 15]],
      [4, [1, 6, 11, 15, 20]], [5, [2, 8, 14, 18, 26]]
    ]),
    preset('Лунный сад', 60, 5, 1, 78, [
      [1, [0, 5], 13, 2, 6.5, 8], [6, [1, 4, 7, 11], 11, 1, 2],
      [3, [0, 2, 5, 9, 14], 9, 0, 7.5], [7, [1, 4, 6, 10, 13], 4, 1, 14],
      [5, [1, 7, 13, 19], 0, 0, 1, 24]
    ]),
    preset('Персеиды', 112, 9, 2, 45, [
      [7, [0, 3, 4], 7, 1, 1, 6], [0, [1, 6], 12, 2, 4.5],
      [5, [1, 4, 5, 8, 11], 9, 0, 9.5, 12], [2, [0, 2, 6, 9, 13], 4, 1, 6],
      [4, [0, 6, 10, 15], -3, 0, 15, 16], [6, [1, 5, 9, 13, 15, 19], -7, 1, 11, 20]
    ]),
    preset('Иней', 48, 0, 3, 88, [
      [5, [1, 4, 7], 10, 2, 5, 8], [2, [2, 5, 8, 10], 8, 0, 11.5, 12],
      [3, [1, 6, 9, 13], 4, 2, 2], [6, [2, 4, 8, 12, 16], 0, 0, 2, 20]
    ]),
    preset('Затмение', 84, 4, 0, 72, [
      [0, [0, 5], 7, 0, 6], [1, [2, 6, 9], 6, 1, 2],
      [7, [1, 3, 5, 9, 14], 2, 0, 3], [4, [2, 6, 12, 16, 21], -3, 1, 13.5],
      [3, [0, 6, 10, 16, 22, 27], -7, 0, 30, 32]
    ]),
    preset('Гелиос', 96, 7, 1, 51, [
      [6, [0, 3], 11, 1, 2.5, 6], [7, [0, 4, 6], 13, 2, 5, 8],
      [1, [0, 4, 5, 9], 9, 0, 10.5], [0, [0, 3, 6, 9], 7, 1, 1, 12],
      [3, [2, 6, 10, 15], 4, 0, 10], [4, [1, 4, 7, 12, 18, 21], 0, 1, 21],
      [2, [1, 9, 17, 25], -7, 0, 12, 32]
    ]),
    preset('Первый свет', 68, 5, 1, 77, [
      [0, [6, 11], 11, 2, 4.5, 12, 41], [1, [0, 4, 8, 13], 8, 0, 10.25, 16, 69],
      [2, [1, 5, 11, 13, 16], 5, 1, 2, 20, 58], [3, [2, 5, 7, 10, 14], 2, 0, 6.5, 16, 66],
      [4, [0, 4, 10, 12, 16, 20, 23], 0, 1, 23, 24, 70], [5, [3, 11, 16, 22, 26, 30], -3, 0, 18, 32, 72]
    ]),
    preset('После полуночи', 64, 2, 2, 73, [
      [0, [1, 7], 11, 2, 5.25, 16, 39], [6, [12], 9, 0, 9, 16, 68],
      [1, [15], 8, 0, 1.5, 16, 63], [2, [2, 14], 7, 1, 7.5, 16, 55],
      [3, [0], 5, 0, 11, 16, 61], [4, [0, 4], 4, 1, 7.5, 8, 51],
      [7, [7, 15], -4, 0, 3, 16, 77], [5, [1, 9], -7, 0, 9, 16, 79]
    ])
  ];
  // The keyboard part repeats once every 30 seconds. Slots are shown as
  // physical key numbers here and converted to stable planet ids on load.
  const midnight=presets[7];
  midnight.loop={...createLoop(),length:32};
  for (const [beat,key] of [
    [0,4], [1,3], [2.5,6], [3.75,3], [4,5], [5.5,4], [6.25,1], [7.5,3],
    [8,2], [9,4], [9.75,3], [10.5,6], [11.5,8], [12,4], [13,5], [14.5,6],
    [16,3], [16.75,2], [17.25,3], [18,4], [20,1], [20.75,5], [21.5,3], [23,6],
    [24,2], [25,3], [25.5,4], [27,8], [27.5,6], [28,5], [29.25,4], [30,6], [30,8], [31,4]
  ]) putNote(midnight.loop,midnight.planets[key-1].id,beat);

  // Scale degrees use Euclidean division so descending octaves also stay in key.
  function midi(score, degree) {
    return 48 + score.key + Math.floor(degree / 7) * 12 + scales[score.scale].intervals[mod(degree, 7)];
  }
  function namedPitch(n) {
    return pitches[n % 12] + (Math.floor(n / 12) - 1);
  }
  function pitch(score, degree) { return namedPitch(midi(score,degree)); }
  function sounding(score,p,n={}) {
    if (p.voice===15) return n.drum ?? p.drum ?? drums[p.id];
    return clamp(midi(score,p.degree)+(n.shift??0),24,96);
  }
  function noteLabel(score,p,n) {
    const key=sounding(score,p,n);
    return p.voice===15 ? drumNames[drums.indexOf(key)] : namedPitch(key);
  }
  function angleAt(p, beat) {
    return mod(p.offset + beat, p.period) / p.period;
  }
  function setPeriod(p, period, beat) {
    const turn = angleAt(p, beat);
    p.hits = [...new Set(p.hits.map(step => Math.round(step * period / p.period) % period))].sort((a,b) => a-b);
    p.offset = mod(turn * period - beat, period);
    p.period = period;
  }
  function toggle(p, step) {
    if (p.hits.includes(step)) p.hits = p.hits.filter(s => s !== step);
    else p.hits = [...p.hits, step].sort((a,b) => a-b);
  }
  function note(score, p, beat, turn = angleAt(p, beat), n={}) {
    const accent = .9 + .09 * Math.cos(turn * Math.PI * 4);
    const hit = { id: p.id, beat, midi: sounding(score,p,n), voice: p.voice,
      velocity: p.volume / 100 * accent, pan: .57 * Math.cos(2 * Math.PI * turn) };
    if (n.strength) hit.velocity*=n.strength/100;
    if (n.gate!==undefined) {
      hit.gate=n.gate;
      hit.hold=n.gate*60/score.bpm;
    }
    // Give each featured player a stable seat within the moving orrery.
    // In particular, keep the low end and a lead melody near the centre.
    if (p.voice===15 || p.voice===13) hit.pan*=.18;
    else if (n.gate!==undefined) hit.pan=.22*hit.pan+[0,.24,-.31,.2,-.18,.03,-.15,.22][p.id];
    return hit;
  }

  function createLoop() {
    return { length: 8, grid: .25, muted: false, solo: false, notes: [] };
  }
  // Distances wrap too: a key pressed just before the seam may already be on beat 0.
  function phaseGap(a, b, length) {
    const gap = a - b;
    return Math.abs(gap - Math.round(gap / length) * length);
  }
  function matchingNote(loop,id,beat) {
    return loop.notes.find(n=>n.id===id && phaseGap(n.beat,beat,loop.length)<1/64-1e-10);
  }
  function duplicate(loop,id,beat) { return !!matchingNote(loop,id,beat); }
  function snapBeat(loop,absoluteBeat) {
    // Free timing still round-trips exactly through a 960 PPQ MIDI file.
    const ticks = loop.grid ? 1 / loop.grid : 960;
    return mod(Math.round(absoluteBeat * ticks), loop.length * ticks) / ticks;
  }
  // Store relative intervals so changing the planet or transposing a piece
  // also moves its melody. A drum assignment survives a temporary voice swap.
  function expression(n,to) {
    if (!n || typeof n!=='object') return false;
    if (n.shift!==undefined) {
      if (!Number.isInteger(n.shift)||Math.abs(n.shift)>48) return false;
      to.shift=n.shift;
    }
    if (n.gate!==undefined) {
      if (!Number.isFinite(n.gate)||n.gate<1/32||n.gate>16) return false;
      to.gate=n.gate;
    }
    if (n.drum!==undefined) {
      if (!drums.includes(n.drum)) return false;
      to.drum=n.drum;
    }
    return true;
  }
  function putNote(loop, id, absoluteBeat, strength=100, detail={}) {
    if (loop.notes.length >= maxLoopNotes || !Number.isFinite(absoluteBeat) ||
      !Number.isInteger(strength) || strength<1 || strength>100 ||
      !Number.isInteger(id) || id < 0 || id >= names.length) return null;
    const beat=snapBeat(loop,absoluteBeat);
    if (!Number.isFinite(beat) || duplicate(loop, id, beat)) return null;
    const added = { id, beat };
    if (!expression(detail,added)) return null;
    if (strength!==100) added.strength=strength;
    loop.notes.push(added);
    loop.notes.sort(byTime);
    return added;
  }
  function setLoopLength(loop, length) {
    if (!loopLengths.includes(length)) throw new RangeError('Недопустимая длина петли.');
    const old = loop.length;
    loop.length = length;
    if (length >= old) return;
    // Keep the first pass when folding. Do not apply a newly chosen grid.
    const original = loop.notes;
    loop.notes = [];
    for (const n of original) {
      const beat = n.beat % length;
      if (!duplicate(loop, n.id, beat)) loop.notes.push({ ...n, beat });
    }
    loop.notes.sort(byTime);
  }
  function quantizeLoop(loop) {
    const original = loop.notes;
    loop.notes = [];
    for (const n of original) putNote(loop, n.id, n.beat, n.strength, n);
  }

  // Half-open windows let the audio scheduler ask for arbitrary adjacent slices.
  function events(score, begin, end) {
    const out = [];
    if (!Number.isFinite(begin) || !Number.isFinite(end) || begin >= end) return out;
    function repeat(first, period, visit) {
      // Check actual beat positions against [begin,end), even at a cut right
      // through an event. Avoid accumulating rounding error over many cycles.
      const start = Math.floor((begin - first) / period);
      const last = Math.floor((end - first) / period);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(last)) return;
      for (let cycle = start; cycle <= last; cycle++) {
        const beat = first + cycle * period;
        if (beat >= begin && beat < end) visit(beat);
      }
    }
    const loop = score.loop;
    const recorded = loop && !loop.muted ? loop.notes : [];
    for (const p of score.planets) {
      if (p.muted || !p.volume) continue;
      const keys = recorded.filter(n => n.id === p.id);
      for (const n of keys) {
        repeat(n.beat, loop.length, b => {
          const hit=note(score,p,b,undefined,n);
          out.push({ ...hit, loop: true, loopBeat: n.beat });
        });
      }
      if (loop?.solo) continue;
      for (const step of p.hits) {
        repeat(step - p.offset, p.period, b => {
          // A played unison replaces this orbit hit, never its nearby neighbours.
          if (keys.some(n => phaseGap(b, n.beat, loop.length) < 1e-10)) return;
          out.push(note(score, p, b, step / p.period));
        });
      }
    }
    return out.sort(byTime);
  }

  function generate(random = Math.random) {
    const choose = a => a[Math.floor(random() * a.length)];
    const adjective = choose(['Белая', 'Синяя', 'Янтарная', 'Тихая', 'Дальняя', 'Ночная', 'Летняя', 'Медная']);
    const noun = choose(['дельта', 'гавань', 'лагуна', 'искра', 'комета', 'волна', 'заря', 'дымка']);
    const ids = names.map((_,i) => i);
    const count = choose([4, 5, 5, 6, 6, 7]);
    const tracks = [];
    const degrees = [13, 11, 9, 7, 4, 2, 0, -3, -7];
    for (let i=0; i<count; i++) {
      const id = ids.splice(Math.floor(random()*ids.length), 1)[0];
      const last = i === count-1;
      const degree = last ? choose([-7, 0]) : degrees[Math.round(i*6/(count-1)) + choose([0,1])];
      const period = periods[Math.min(7, 1 + i + choose([0, 1, 2]))];
      const beats = Math.max(2, Math.round(period / choose([3,4,5,6])));
      const hits = Array.from({length: beats}, (_, k) => Math.floor(k*period/beats + random() * 1.4));
      // Separate neighbouring planets on first view. Fractional offsets keep
      // the rhythms interleaved even if two periods happen to be equal.
      let offset = 0;
      if (!last) {
        const fraction=choose([0,0,.5,.75]);
        let bestGap=-1;
        const angles=[0,...tracks.map(track=>track[4]/track[5])];
        for (let attempt=0;attempt<6;attempt++) {
          const candidate=Math.floor(random()*period)+fraction;
          const gaps=angles.map(a=>Math.abs(a-candidate/period));
          const gap=Math.min(...gaps.map(d=>Math.min(d,1-d)));
          if (gap>bestGap) { offset=candidate; bestGap=gap; }
        }
      }
      if (last) hits[0] = 0;
      const family=degree<0?[0,1,3,4,6,8,13]:degree<6?[0,0,1,3,4,7,8,9,12]:[0,1,2,4,5,7,8,10,11,14];
      tracks.push([id,hits,degree,choose(family),offset,period]);
    }
    return preset(adjective + ' ' + noun, choose([54, 60, 64, 72, 80, 90, 100, 108]),
      choose([0, 2, 3, 5, 7, 9]), choose([0,1,2,3]), choose([44,55,66,77]), tracks);
  }

  // Copy only documented fields from files or browser storage.
  function validate(s) {
    function require(valid) { if (!valid) throw new Error('Файл не содержит системы «Орбиты».'); }
    function int(n, min, max) { require(Number.isInteger(n) && n >= min && n <= max); return n; }
    function label(value, max) {
      require(typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f]/.test(value));
      return value.trim();
    }
    require(s && Array.isArray(s.planets) && s.planets.length > 0 && s.planets.length <= 8);
    const ids = new Set();
    const planets = s.planets.map(p => {
      require(p && !ids.has(p.id) && periods.includes(p.period) &&
        Number.isFinite(p.offset) && p.offset >= 0 && p.offset < p.period &&
        typeof p.muted === 'boolean' && Array.isArray(p.hits) && p.hits.length <= p.period);
      ids.add(p.id);
      const hits = p.hits.map(h => int(h, 0, p.period-1)).sort((a,b) => a-b);
      require(new Set(hits).size === hits.length);
      if (p.drum!==undefined) require(drums.includes(p.drum));
      return { id:int(p.id,0,7), name:label(p.name,16), voice:int(p.voice,0,voices.length-1),
        ...(p.drum===undefined?{}:{drum:p.drum}),
        degree:int(p.degree,-7,14), period:p.period, offset:p.offset, volume:int(p.volume,0,100),
        muted:p.muted, hits };
    });
    const score = { name:label(s.name,36), bpm:int(s.bpm,40,160), key:int(s.key,0,11),
      scale:int(s.scale,0,scales.length-1), space:int(s.space,0,100), planets };
    if (s.meter!==undefined) score.meter=int(s.meter,3,4);
    if (s.seed!==undefined) score.seed=int(s.seed,0,0xffffffff);
    if (s.loop !== undefined) {
      const l = s.loop;
      require(l && loopLengths.includes(l.length) && loopGrids.includes(l.grid) &&
        typeof l.muted === 'boolean' && typeof l.solo === 'boolean' &&
        Array.isArray(l.notes) && l.notes.length <= maxLoopNotes);
      const loop = { length:l.length, grid:l.grid, muted:l.muted, solo:l.solo, notes:[] };
      for (const n of l.notes) {
        require(n && ids.has(n.id) && Number.isFinite(n.beat) && n.beat >= 0 && n.beat < l.length);
        const key={ id:n.id, beat:n.beat };
        require(expression(n,key));
        if (n.strength!==undefined) key.strength=int(n.strength,1,100);
        loop.notes.push(key);
      }
      loop.notes.sort(byTime);
      // On a circular timeline a collision must involve adjacent notes on
      // the same line. Checking the seam as well avoids a quadratic scan
      // when opening a queue containing many complete performances.
      const first=[], last=[];
      for (const n of loop.notes) {
        const prev=last[n.id];
        if (prev) require(n.beat-prev.beat>=1/64-1e-10);
        else first[n.id]=n;
        last[n.id]=n;
      }
      first.forEach((start,id)=>require(l.length-last[id].beat+start.beat>=1/64-1e-10));
      score.loop = loop;
    }
    return score;
  }
  // Postcards are data on import. Do not mount, parse as a DOM or run the HTML.
  function parseFile(source) {
    let data=source.trim();
    if (data.startsWith('<!doctype html>')) {
      const marker='<script id="letter" type="application/json">';
      const start=data.indexOf(marker);
      const end=data.indexOf('</scr'+'ipt>',start+marker.length);
      if (start<0 || end<0) throw new Error('В открытке нет системы.');
      data=data.slice(start+marker.length,end);
    }
    if (data.length>262144) throw new Error('Слишком большой файл.');
    const obj=JSON.parse(data);
    if (obj?.orbita!==1) throw new Error('Неизвестный формат системы.');
    return validate(obj.score);
  }
  const api = { names, voices, notes, pitches, scales, periods, presets, mod, clamp, clone, createPlanet,
    loopLengths, loopGrids, maxLoopNotes, createLoop, snapBeat, matchingNote, duplicate, putNote, setLoopLength, quantizeLoop,
    midi, pitch, sounding, noteLabel, drums, drumNames, namedPitch, angleAt, setPeriod, toggle, note, events, generate, validate, parseFile };
  if (typeof module !== 'undefined') module.exports = api;
  else root.OrbitaScore = api;
})(globalThis);
