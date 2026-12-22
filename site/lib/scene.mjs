// The kitchen, drawn as isometric solids with the anatomy kit (vendor/anatomy, MIT) and moved with
// calm, time-based motion. One bench, one camera; every slide puts its own objects on the bench.
// figure(scene, state) returns the framed plate markup and a start(root) that runs the motion.

import * as k from '../vendor/anatomy/iso-kit.mjs';

const WIDTH = 780;
const HEIGHT = 430;
const BENCH = { x: -164, y: -50, w: 328, d: 100, r: 8 };
const PLATE_H = 10;
const FOOT_H = 5;
const RAIL_Y = -22;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const follow = (value, target, dt, tau) => value + (target - value) * (1 - Math.exp(-dt / tau));

function loop(step) {
  if (still()) { step(0, 0, true); return () => {}; }
  let id = 0, last = 0, on = true, clock = 0;
  const tick = now => {
    if (!on) return;
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
    last = now; clock += dt;
    if (!document.hidden) step(dt, clock, false);
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => { on = false; cancelAnimationFrame(id); };
}

function world() {
  const P = k.fitProjection(k.boxCorners(BENCH, -PLATE_H - FOOT_H, 58), WIDTH, HEIGHT, { pad: 22, azimuth: 60 });
  const [vx, vy] = k.towardViewer(P);
  const at = point => k.iso(point, P);
  const S = (paths, style) => k.solidSvg(paths, style);
  const L = (d, style) => k.lineSvg(d, style);
  const D = (points, style) => k.dotsSvg(points, style);
  const tone = lit => ({ tone: lit ? 'hi' : 'mid', lit });
  const slab = (plan, z, h, style = {}, bevel = 0.5) => S(k.slabOf(plan, z, h, P, 4, bevel), { tone: 'mid', ...style });
  const cyl = (x, y, r, z, h, style = {}, bevel = 0) => S(k.cylinder(x, y, r, z, h, P, 30, bevel), { tone: 'mid', ...style });
  const front = plan => (vy > 0 ? plan.y + plan.d + 0.03 : plan.y - 0.03);
  const items = [];
  const put = (x, y, svg) => items.push({ depth: k.depthOf([x, y, 0], P), svg: [].concat(svg).join('') });

  function bench() {
    const out = [`<path class="iso-halo" d="${k.haloOf(BENCH, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
    const feet = k.corners(BENCH, 22).sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
    for (const [x, y] of feet) {
      out.push(cyl(x, y, 7, -PLATE_H - FOOT_H, 1.6, { tone: 'lo' }));
      out.push(cyl(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6));
    }
    out.push(S(k.slabOf(BENCH, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: 'mid' }));
    out.push(L(k.planOutline(k.insetPlan(BENCH, 5), 0, P), { tone: 'lo' }));
    const screws = k.corners(BENCH, 10);
    out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(''), { tone: 'lo' }));
    out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
    const strip = { x: BENCH.x + 18, y: BENCH.y + BENCH.d - 13, w: BENCH.w - 36, d: 6, r: 1 };
    out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: 'lo', crease: 'none' }));
    const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.8, 0.6, [1.8, 3.2], P);
    out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
    return out.join('');
  }

  // A cook as a turned peg with a toque: body, neck, head, hat band and puff.
  function cook(x, y, { lit = false } = {}) {
    const st = tone(lit);
    return [
      cyl(x, y, 9.4, 0, 1.2, { tone: 'lo' }),
      cyl(x, y, 8, 1.2, 20, st, 1),
      L(k.sideArc(x, y, 8, 12, P, 22), { tone: 'lo' }),
      cyl(x, y, 3.2, 22.2, 1.6, { ...st, crease: 'none' }),
      cyl(x, y, 5.6, 23.8, 8, st, 1.6),
      cyl(x, y, 5.2, 31.8, 3.4, st),
      cyl(x, y, 7.6, 35.2, 6.5, st, 2.4),
      D([at([x + vx * 8.05, y + vy * 8.05, 16.5]), at([x + vx * 8.05, y + vy * 8.05, 8])], { size: 0.6, tone: 'hi' })
    ];
  }

  function printer(x, y, { lit = false } = {}) {
    const body = { x: x - 13, y: y - 11, w: 26, d: 22, r: 3 };
    return [
      slab(body, 0, 15, tone(lit), 1),
      L(k.planOutline(k.insetPlan(body, 3), 15, P), { tone: 'faint' }),
      L(k.lineOnTop([x - 7, y], [x + 7, y], 15, P), { tone: 'hi' }),
      slab({ x: x - 5, y: y - 0.5, w: 10, d: 1, r: 0.2 }, 15, 7, { tone: 'mid', crease: 'none' }, 0),
      D(k.corners(body, 3).map(([px, py]) => at([px, py, 15])), { size: 0.4 })
    ];
  }

  // A slip is built at x = 0 and moved along the rail with translateAlong.
  function slip({ lit = false } = {}) {
    const plan = { x: -4.4, y: RAIL_Y - 0.5, w: 8.8, d: 1, r: 0.3 };
    const fy = front(plan);
    const rules = [26.5, 23.5, 20.5].map((z, i) => k.segment([-2.6, fy, z], [i === 2 ? 0.4 : 2.6, fy, z], P)).join('');
    return slab(plan, 13.4, 18, { ...tone(lit), crease: 'none' }, 0) + L(rules, { tone: 'lo' }) + D([at([0, fy, 29.6])], { size: 0.45, tone: 'hi' });
  }

  function rail(x0, x1, slips, { lit = false } = {}) {
    const st = tone(lit);
    const out = [];
    for (const x of [x0, x1]) {
      out.push(cyl(x, RAIL_Y, 3.6, 0, 1.4, { tone: 'lo' }));
      out.push(cyl(x, RAIL_Y, 1.8, 1.4, 31, { ...st, crease: 'none' }));
    }
    out.push(`<g data-part="slips">${slips}</g>`);
    out.push(slab({ x: x0 - 4, y: RAIL_Y - 1.5, w: x1 - x0 + 8, d: 3, r: 1.2 }, 32.4, 2.4, st, 0.4));
    out.push(D([at([x0, RAIL_Y, 34.8]), at([x1, RAIL_Y, 34.8])], { size: 0.5 }));
    return out;
  }

  function logbook(x, y, pages, { lit = false } = {}) {
    const cover = { x: x - 15, y: y - 11, w: 30, d: 22, r: 1.6 };
    const block = k.insetPlan(cover, 1.2);
    const seams = [];
    for (let z = 3.2; z < 1.4 + pages - 0.6; z += 2) seams.push(k.sideSeam(block, z, P));
    return [
      slab(cover, 0, 1.4, { tone: 'mid' }, 0.3),
      slab(block, 1.4, pages, { ...tone(lit), crease: 'none' }, 0),
      L(seams.join(''), { tone: 'faint' }),
      `<g data-part="cover">${slab(cover, 1.4 + pages, 1.4, { tone: 'mid' }, 0.3)}${L(k.planOutline(k.insetPlan(cover, 3.5), 2.8 + pages, P), { tone: 'faint' })}${D([at([x, y, 2.8 + pages])], { size: 0.5 })}</g>`
    ];
  }

  function tray(x, y, count, step = 1.15) {
    const base = { x: x - 13, y: y - 9, w: 26, d: 18, r: 1.5 };
    const out = [slab(base, 0, 1.2, { tone: 'lo' }, 0.2)];
    for (let i = 0; i < count; i++) {
      out.push(`<g data-part="page" style="display:none">${slab(k.insetPlan(base, 2.2), 1.2 + i * step, Math.min(0.9, step * 0.8), { tone: 'hi', lit: true, crease: 'none' }, 0)}</g>`);
    }
    return out;
  }

  function counter(x, { bell = true, lit = false } = {}) {
    const plan = { x: x - 8, y: -36, w: 16, d: 72, r: 2 };
    const out = [slab(plan, 0, 18, { tone: 'mid' }, 0.8), L(k.planOutline(k.insetPlan(plan, 2.5), 18, P), { tone: 'faint' })];
    if (bell) {
      out.push(`<g data-part="bell">${cyl(x, 24, 5.2, 18, 1, { tone: 'lo' })}${cyl(x, 24, 4.2, 19, 3.2, tone(lit), 1.8)}${cyl(x, 24, 0.9, 22.2, 1.2, { tone: 'hi' })}</g>`);
    }
    return out;
  }

  function sign(x, y, text, { lit = false, on = true } = {}) {
    const board = { x: x - 25, y: y - 1.2, w: 50, d: 2.4, r: 0.8 };
    return [
      cyl(x, y, 4.2, 0, 1.4, { tone: 'lo' }),
      cyl(x, y, 1.6, 1.4, 28.6, { tone: 'mid', crease: 'none' }),
      `<g data-part="sign">${slab(board, 30, 16, { tone: 'hi', lit }, 0.3)}<g class="${lit ? 'kd-on' : on ? 'kd-ink' : 'kd-off'}">${k.faceTextSvg(k.sideMatrix([x, front(board)], 35.2, P, 'left'), text, { size: text.length > 4 ? 7.4 : 9, tone: 'hi', anchor: 'middle' })}</g></g>`
    ];
  }

  // A small bookcase. The recipe book belongs on the top shelf; a missing book is a dashed outline.
  function shelves(x, y, { top = 'book', bottom = 'none', litTop = false, litBottom = false } = {}) {
    const out = [];
    const deep = 12;
    const boardY = vy > 0 ? y + 1.2 : y - 1.2 - deep;
    const back = { x: x - 28, y: y - 1.2, w: 56, d: 2.4, r: 0.5 };
    const board = { x: x - 28, y: boardY, w: 56, d: deep, r: 0.6 };
    const cheek = px => slab({ x: px, y: boardY, w: 2, d: deep, r: 0.4 }, 0, 46, { tone: 'mid' }, 0.2);
    const book = { x: x - 4, y: boardY + 2, w: 6, d: deep - 4, r: 0.5 };
    const drawBook = (z, lit) => slab(book, z, 12.5, tone(lit), 0.3) + L(k.sideSeam(book, z + 9.5, P), { tone: 'lo' });
    const ghost = z => L(k.slabOf(book, z, 12.5, P, 4, 0).outline, { tone: 'mid', dashed: true });
    const far = vx > 0 ? x - 28 : x + 26;
    const near = vx > 0 ? x + 26 : x - 28;
    out.push(slab(back, 0, 46, { tone: 'mid' }, 0.2), cheek(far));
    out.push(slab(board, 12, 1.6, { tone: 'mid' }, 0.2));
    if (bottom === 'book') out.push(drawBook(13.6, litBottom));
    out.push(slab(board, 29, 1.6, { tone: 'mid' }, 0.2));
    out.push(top === 'book' ? drawBook(30.6, litTop) : ghost(30.6));
    out.push(slab({ ...board, y: boardY - (vy > 0 ? 0 : 0) }, 44.4, 1.6, { tone: 'mid' }, 0.2), cheek(near));
    return out;
  }

  function ticket(x, y, text, { lit = false, pop = false } = {}) {
    const plan = { x, y, w: 22, d: 36, r: 1.4 };
    const rules = [6, 11, 16].map((dy, i) => k.lineOnTop([x + 4, y + dy], [x + (i === 2 ? 13 : 18), y + dy], 0.9, P)).join('');
    return [
      slab(plan, 0, 0.9, { tone: 'mid', crease: 'none' }, 0),
      L(rules, { tone: 'lo' }),
      `<g class="${lit ? 'kd-on' : 'kd-ink'}${pop ? ' kd-pop' : ''}">${k.faceTextSvg(k.topMatrix([x + 11, y + 30], 0.92, P, 'x'), text, { size: 9.5, tone: 'hi', anchor: 'middle' })}</g>`
    ];
  }

  const DIALS = [[38, -16], [60, -16], [38, 8], [60, 8]];
  const needle = (index, turn) => {
    const [x, y] = DIALS[index];
    const angle = turn * Math.PI * 2;
    return k.lineOnTop([x, y], [x + Math.sin(angle) * 6.4, y - Math.cos(angle) * 6.4], 8.25, P);
  };
  function gauges({ changed = false } = {}) {
    const plan = { x: 24, y: -30, w: 50, d: 52, r: 3 };
    const out = [slab(plan, 0, 6, { tone: 'mid' }, 0.8), L(k.planOutline(k.insetPlan(plan, 2.5), 6, P), { tone: 'faint' })];
    DIALS.forEach(([x, y], index) => {
      const lit = changed && index === 3;
      out.push(cyl(x, y, 8.4, 6, 2.2, tone(lit), 0.5));
      const ticks = k.radialTicks(x, y, 7.2, 20, 5, 8.2, [0.9, 1.8], P);
      out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
      out.push(`<path data-part="needle" data-index="${index}" class="iso-line${lit ? ' kd-line-on' : ''}" data-tone="hi" d="${needle(index, 0.12)}" style="stroke-width:1.1"/>`);
      out.push(D([at([x, y, 8.25])], { size: 0.55, tone: 'hi' }));
    });
    // the alarm lamp: it needs two of four gauges to move, so it stays dark
    out.push(cyl(49, 18, 3.6, 6, 1.2, { tone: 'lo' }), cyl(49, 18, 2.8, 7.2, 3.4, { tone: 'mid' }, 1.4));
    return out;
  }

  // 653 answers as 653 dots on a tray; three of them changed.
  function answers({ changed = false } = {}) {
    const plan = { x: 86, y: -42, w: 66, d: 84, r: 3 };
    const points = [];
    for (let i = 0; i < 653; i++) points.push([plan.x + 3.4 + (i % 23) * 2.69, plan.y + 3.2 + Math.floor(i / 23) * 2.69, 2.02]);
    const flips = [58, 77, 78];
    const rest = points.filter((_, i) => !changed || !flips.includes(i));
    const out = [slab(plan, 0, 2, { tone: 'mid' }, 0.6), D(rest.map(at), { size: 0.62, tone: 'mid' })];
    if (changed) out.push(`<g class="kd-on">${D(flips.map(i => at(points[i])), { size: 1.5, tone: 'hi', pulse: true })}</g>`);
    return out;
  }

  function phone(x, y, { lit = false } = {}) {
    const base = { x: x - 13, y: y - 8, w: 26, d: 16, r: 2.5 };
    return [
      slab(base, 0, 4.5, tone(lit), 0.8),
      L(k.planOutline(k.insetPlan(base, 2.5), 4.5, P), { tone: 'faint' }),
      D(k.dotGrid(x - 4, y - 2, 3, 3, 3.2, 4.5, P), { size: 0.5, tone: 'hi' }),
      `<g data-part="handset">${cyl(x - 9, y - 4, 3.4, 5.4, 2.6, tone(lit), 0.8)}${cyl(x + 9, y - 4, 3.4, 5.4, 2.6, tone(lit), 0.8)}${slab({ x: x - 10, y: y - 6.2, w: 20, d: 4.4, r: 2 }, 8, 2.4, tone(lit), 0.6)}</g>`
    ];
  }

  const ghost = (plan, z, h) => L(k.slabOf(plan, z, h, P, 4, 0).outline, { tone: 'mid', dashed: true });
  const body = () => bench() + items.sort((a, b) => a.depth - b.depth).map(item => item.svg).join('');
  return { P, at, put, body, ghost, slab, cyl, cook, printer, slip, rail, logbook, tray, counter, sign, shelves, ticket, gauges, needle, answers, phone, tone };
}

const part = (root, name) => root.querySelector(`[data-part="${name}"]`);
const parts = (root, name) => [...root.querySelectorAll(`[data-part="${name}"]`)];
const setLit = (group, on) => group?.querySelectorAll('.iso-solid').forEach(solid => solid.toggleAttribute('data-lit', on));
const say = (root, text) => { const node = root.querySelector('[data-readout]'); if (node && node.textContent !== text) node.textContent = text; };

function plate({ fig, title, hint, readout, keys, caption, label, svgBody }) {
  const svg = k.figureSvg({ width: WIDTH, height: HEIGHT, label, body: svgBody });
  return `<div class="iso kd-fig" data-theme="light">${k.plateHtml({ fig, title, hint, readout, keys, caption, body: `<div class="iso-stage">${svg}</div>` })}</div>`;
}

/* ---------------------------------------------------------------- the kitchen: the whole flow */
function kitchen(state) {
  if (state === 'summary') return fourNumbers();
  const w = world();
  const lit = name => state === name;
  w.put(-142, 0, w.printer(-142, 0, { lit: lit('orders') }));
  const slips = Array.from({ length: 6 }, () => `<g data-part="slip">${w.slip({ lit: lit('rail') })}</g>`).join('');
  w.put(-60, RAIL_Y, w.rail(-112, -8, slips, { lit: lit('rail') }));
  w.put(20, 6, w.cook(20, 6, { lit: lit('cook') }));
  w.put(50, 10, w.logbook(50, 10, 6, { lit: lit('cook') }));
  w.put(86, 0, w.counter(86, { bell: false }));
  w.put(86.2, 0, `<g data-part="card" style="opacity:0">${w.slab({ x: 14, y: -6, w: 9, d: 12, r: 1 }, 24, 0.8, { tone: 'hi', lit: true, crease: 'none' }, 0)}</g>`);
  w.put(116, 6, w.cook(116, 6, { lit: lit('chef') }));
  w.put(148, 0, [w.cyl(148, 0, 6.4, 0, 1.4, { tone: 'lo' }), `<g data-part="bell">${w.cyl(148, 0, 5.4, 1.4, 5, w.tone(lit('chef')), 2.6)}${w.cyl(148, 0, 1.1, 6.4, 1.4, { tone: 'hi' })}</g>`]);
  const html = plate({
    fig: 'Fig 1', title: 'The kitchen', hint: 'Slips move left to right', readout: 'orders in · summary to the chef · answer out',
    keys: [{ mark: 'lit', label: 'The station being described' }, { mark: 'raised', label: 'Order machine, ticket rail, prep cook and logbook, pass, chef, bell' }],
    caption: 'Orders print on the left and hang on the rail. The prep cook reads each one, writes a summary and keeps a logbook. The chef reads the summary and rings the bell when a busy spell is coming.',
    label: 'An isometric kitchen bench: an order machine, a ticket rail with slips, a prep cook beside a logbook, a pass counter, a chef and a bell.',
    svgBody: w.body()
  });
  const start = root => {
    const slipsEls = parts(root, 'slip'), card = part(root, 'card'), bell = part(root, 'bell');
    return loop((dt, t, frozen) => {
      slipsEls.forEach((node, i) => {
        const u = ((t * 0.13 + i / slipsEls.length) % 1 + 1) % 1;
        node.setAttribute('transform', k.translateAlong(w.P, [-106 + u * 92, 0, 0]));
        node.style.opacity = frozen ? 1 : Math.min(1, u * 8, (1 - u) * 8);
      });
      const c = (t % 3.2) / 3.2;
      const go = Math.min(1, Math.max(0, (c - 0.15) / 0.5));
      const eased = go * go * (3 - 2 * go);
      card.setAttribute('transform', k.translateAlong(w.P, [eased * 86, 0, 0]));
      card.style.opacity = frozen ? 0 : Math.min(1, go * 6, (1 - go) * 6 + (go >= 1 ? 0 : 0.2));
      setLit(bell, state === 'chef' || (!frozen && c > 0.66 && c < 0.86));
    });
  };
  return { html, start };
}

/* ---------------------------------------------------------------- B1: the queue on the rail */
const B1 = {
  early: { pages: 4, service: 0.15, label: 'adds 25 lines to a thin logbook', fix: false, rest: 2 },
  late: { pages: 30, service: 0.64, label: 'recopies the whole logbook', fix: false, rest: 34 },
  nolog: { pages: 0, service: 0.035, label: 'logbook taken away', fix: false, rest: 0, nolog: true },
  open: { pages: 30, service: 0.1, label: 'writes on, never closes the book', fix: false, rest: 1, open: true },
  fixed: { pages: 30, service: 0.11, label: 'adds one new page', fix: true, rest: 2 },
  bind: { pages: 30, service: 0.11, label: 'adds one new page', fix: true, rest: 2, bind: true }
};
const PILE = 160;   // loose pages before the binder steps in
function b1(state) {
  const mode = B1[state] || B1.early;
  const w = world();
  const POOL = 15, HEAD = 46, GAP = 10.4, LEFT = -108;
  w.put(-142, 0, w.printer(-142, 0));
  const slips = Array.from({ length: POOL + 1 }, () => `<g data-part="slip" style="display:none">${w.slip({ lit: state === 'late' })}</g>`).join('');
  w.put(-30, RAIL_Y, w.rail(-116, 56, slips));
  w.put(84, 6, w.cook(84, 6));
  if (mode.nolog) w.put(122, -8, w.ghost({ x: 107, y: -19, w: 30, d: 22, r: 1.6 }, 0, 12));
  else w.put(122, -8, w.logbook(122, -8, mode.pages, { lit: state === 'late' }));
  if (mode.fix) w.put(124, 30, w.tray(124, 30, mode.bind ? PILE : 12, mode.bind ? 1 : 1.15));
  if (mode.bind) {
    // the binder: a spine up the front of the pile and a top board, then the bound volume goes on the shelf
    w.put(124, 30.5, [
      `<g data-part="spine" style="display:none">${w.slab({ x: 113.2, y: 36.8, w: 21.6, d: 1.3, r: 0.3 }, 1.2, PILE, { tone: 'hi', lit: true }, 0)}</g>`,
      `<g data-part="topcover" style="display:none">${w.slab({ x: 111, y: 21, w: 26, d: 18, r: 1.5 }, 1.2 + PILE, 1.6, { tone: 'hi', lit: true }, 0.3)}</g>`
    ]);
    w.put(151, 26, [0, 1, 2].map(i => `<g data-part="volume" style="display:none">${w.slab({ x: 142.5 + i * 6.6, y: 16, w: 5.6, d: 20, r: 0.5 }, 0, 24, { tone: 'hi', lit: true }, 0.3)}</g>`));
  }
  // the reader: whoever needs the logbook later (training, monitoring)
  if ((mode.open || mode.fix) && !mode.bind) w.put(152, 24, w.cook(152, 24, { lit: !!mode.open }));
  const html = plate({
    fig: 'Fig 2', title: 'Ticket rail and logbook', hint: mode.bind ? 'The view rises with the pile' : 'Slips arrive at a steady pace', readout: mode.bind ? 'loose pages 0 · bound volumes 0' : `waiting ${mode.rest} · ${mode.label}`,
    keys: state === 'late' ? [{ mark: 'lit', label: 'The thick logbook, and the slips it leaves waiting' }]
      : state === 'nolog' ? [{ mark: 'dashed', label: 'Where the logbook was: taken away for the test' }]
      : state === 'open' ? [{ mark: 'lit', label: 'The reader who needs the logbook: it is never closed, so they wait' }]
      : state === 'fixed' ? [{ mark: 'lit', label: 'New loose pages: one per batch, nothing recopied; the reader can take them any time' }]
      : state === 'bind' ? [{ mark: 'lit', label: 'The pile of loose pages, the binder’s spine, and the bound volumes on the shelf' }]
      : [{ mark: 'raised', label: 'A thin logbook: recopying it costs almost nothing' }],
    caption: mode.bind ? 'Loose pages are quick to add, so the pile climbs faster and faster. Binding turns a tall pile into one volume on the shelf.' : 'Slips arrive at the same pace in every situation. Only the logbook work per batch changes.',
    label: 'A ticket rail with slips waiting in front of a prep cook, who keeps a logbook. With a thick logbook the queue grows; with loose pages it stays short.',
    svgBody: `<g data-part="camera">${w.body()}</g>`
  });
  const start = root => {
    const nodes = parts(root, 'slip'), cover = part(root, 'cover'), pages = parts(root, 'page');
    let queue = [], leaving = [], overflow = 0, free = nodes.slice(), tArrive = 0, tService = 0, stacked = 0, drop = 0;
    const camera = part(root, 'camera'), spine = part(root, 'spine'), topcover = part(root, 'topcover'), volumes = parts(root, 'volume');
    let loose = 0, bound = 0, phase = 'grow', tPhase = 0, tAdd = 0, lift = 0;
    const spawn = () => { const node = free.pop(); if (!node) { overflow++; return; } node.style.display = ''; node.style.opacity = 1; queue.push({ node, x: LEFT }); };
    const paint = () => {
      queue.forEach(item => item.node.setAttribute('transform', k.translateAlong(w.P, [item.x, 0, 0])));
      leaving.forEach(item => { item.node.setAttribute('transform', k.translateAlong(w.P, [item.x, 0, 0])); item.node.style.opacity = item.alpha; });
      const waiting = queue.length + overflow;
      say(root, mode.bind ? `loose pages ${loose} · bound volumes ${bound}` : `waiting ${waiting >= 60 ? '60+' : waiting} · ${mode.label}`);
    };
    if (still()) { for (let i = 0; i < Math.min(mode.rest, POOL); i++) { spawn(); queue[i].x = HEAD - i * GAP; } overflow = Math.max(0, mode.rest - POOL); pages.slice(0, mode.bind ? 60 : mode.fix ? 5 : 0).forEach(p => { p.style.display = ''; }); if (mode.bind) { loose = 60; bound = 1; volumes[0].style.display = ''; camera.setAttribute('transform', k.translateAlong(w.P, [0, 0, -15])); } if (mode.open) cover?.setAttribute('transform', k.translateAlong(w.P, [0, 0, 5])); paint(); return () => {}; }
    spawn(); spawn(); queue.forEach((item, i) => { item.x = HEAD - i * GAP; });
    return loop(dt => {
      tArrive += dt;
      while (tArrive >= 0.3) { tArrive -= 0.3; if (queue.length + overflow < 60) { if (queue.length < POOL) spawn(); else overflow++; } }
      if (queue.length) {
        tService += dt;
        if (tService >= mode.service) {
          tService = 0;
          const head = queue.shift(); leaving.push({ node: head.node, x: head.x, alpha: 1 });
          if (overflow > 0 && free.length) { overflow--; spawn(); }
          if (mode.fix && !mode.bind) { stacked = (stacked % pages.length) + 1; if (stacked === 1) pages.forEach(p => { p.style.display = 'none'; }); pages[stacked - 1].style.display = ''; drop = 9; }
        }
      } else tService = 0;
      queue.forEach((item, i) => { item.x = follow(item.x, HEAD - i * GAP, dt, 0.16); });
      leaving = leaving.filter(item => { item.x = follow(item.x, 66, dt, 0.12); item.alpha -= dt * 5; if (item.alpha <= 0) { item.node.style.display = 'none'; free.push(item.node); return false; } return true; });
      // the cover lifts while he works: slowly on a thick book, briskly on a thin one
      const work = queue.length ? Math.sin(Math.min(1, tService / mode.service) * Math.PI) : 0;
      cover?.setAttribute('transform', k.translateAlong(w.P, [0, 0, mode.fix ? 0 : mode.open ? 5 + work * 1.4 : work * 3.2]));
      if (mode.fix && stacked) { drop = follow(drop, 0, dt, 0.07); pages[stacked - 1].setAttribute('transform', k.translateAlong(w.P, [0, 0, drop])); }
      if (mode.bind) {
        // pages land faster and faster; the view rises with the pile; then the binder turns it into one volume
        if (phase === 'grow') {
          tAdd += dt;
          const every = Math.max(0.012, 0.09 - loose * 0.0012);
          while (tAdd >= every && loose < pages.length) { tAdd -= every; pages[loose].style.display = ''; loose++; }
          if (loose >= pages.length) { phase = 'bind'; tPhase = 0; spine.style.display = ''; topcover.style.display = ''; }
        } else if (phase === 'bind') {
          tPhase += dt;
          if (tPhase > 1.1) {
            phase = 'shelve'; tPhase = 0; loose = 0;
            pages.forEach(p => { p.style.display = 'none'; }); spine.style.display = 'none'; topcover.style.display = 'none';
            if (bound >= volumes.length) { volumes.forEach(v => { v.style.display = 'none'; }); bound = 0; }
            volumes[bound].style.display = ''; bound++;
          }
        } else { tPhase += dt; if (tPhase > 1.2) { phase = 'grow'; tAdd = 0; } }
        lift = follow(lift, Math.max(0, 1.2 + loose - 46), dt, phase === 'shelve' ? 0.3 : 0.14);
        camera.setAttribute('transform', k.translateAlong(w.P, [0, 0, -lift]));
      }
      paint();
    });
  };
  return { html, start };
}

/* ---------------------------------------------------------------- B2: the sign and the shelf */
const B2 = {
  works: { sign: 'OPEN', on: true, top: 'book', bottom: 'none', serve: true, probe: false, readout: 'sign: OPEN · customers served' },
  broken: { sign: 'OPEN', on: true, top: 'ghost', bottom: 'book', serve: false, probe: false, readout: 'sign: OPEN · every customer turned away' },
  honest: { sign: 'CLOSED', on: false, top: 'ghost', bottom: 'book', serve: false, probe: true, readout: 'sign: CLOSED · no recipe book on that shelf' },
  repaired: { sign: 'OPEN', on: true, top: 'book', bottom: 'none', serve: true, probe: true, readout: 'sign: OPEN · test dish cooked' }
};
function b2(state) {
  const mode = B2[state] || B2.works;
  const w = world();
  w.put(-128, 26, w.sign(-128, 26, mode.sign, { lit: state === 'broken' || state === 'repaired', on: mode.on }));
  w.put(-52, -34, w.shelves(-52, -34, { top: mode.top, bottom: mode.bottom, litTop: state === 'repaired', litBottom: false }));
  w.put(24, 4, w.cook(24, 4, { lit: state === 'honest' }));
  w.put(84, 0, w.counter(84, { lit: mode.serve }));
  w.put(84.1, 0, `<g data-part="dish" style="opacity:0">${w.cyl(84, -8, 5.4, 18, 1.1, { tone: 'hi', lit: true }, 0.4)}${w.cyl(84, -8, 3, 19.1, 1.6, { tone: 'hi', lit: true }, 0.8)}</g>`);
  w.put(140, -8, `<g data-part="order" style="opacity:0">${w.slab({ x: 132, y: -14, w: 9, d: 12, r: 1 }, 0, 0.8, { tone: 'hi', lit: state === 'broken', crease: 'none' }, 0)}</g>`);
  w.put(24.1, 4, `<g data-part="probe" style="opacity:0">${w.cyl(24, 4, 3.4, 44, 1, { tone: 'hi', lit: true }, 0.3)}</g>`);
  const html = plate({
    fig: 'Fig 3', title: 'The sign and the shelf', hint: mode.probe ? 'A test dish every few seconds' : 'Watch the pass', readout: mode.readout,
    keys: state === 'broken' ? [{ mark: 'lit', label: 'The lit sign, and the orders it lets in' }, { mark: 'dashed', label: 'Where he was told the recipe book is' }]
      : state === 'honest' ? [{ mark: 'lit', label: 'The chef and his test dish' }, { mark: 'dashed', label: 'The shelf he was told to use: still empty' }]
      : state === 'repaired' ? [{ mark: 'lit', label: 'The book on the right shelf, the test dish, the sign' }]
      : [{ mark: 'raised', label: 'Recipe book on the top shelf, chef, pass with a bell' }],
    caption: 'The sign is the health check. The recipe book is the model file. The shelf he was told to use is the configured path.',
    label: 'A door sign on a post, a small bookcase with a recipe book, a chef, and a pass counter with a bell where dishes leave.',
    svgBody: w.body()
  });
  const start = root => {
    const dish = part(root, 'dish'), order = part(root, 'order'), probe = part(root, 'probe'), bell = part(root, 'bell');
    return loop((dt, t, frozen) => {
      if (mode.serve && !frozen) {
        const u = (t % 2.6) / 2.6;
        dish.setAttribute('transform', k.translateAlong(w.P, [u * 62, 0, 0]));
        dish.style.opacity = Math.min(1, u * 8, (1 - u) * 5);
        setLit(bell, u < 0.18);
      }
      if (state === 'broken' && !frozen) {
        const u = (t % 2.8) / 2.8;
        const inward = u < 0.45 ? u / 0.45 : u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45;
        const eased = inward * inward * (3 - 2 * inward);
        order.setAttribute('transform', k.translateAlong(w.P, [-eased * 36, 0, 0]));
        order.style.opacity = 1;
      }
      if (mode.probe && !frozen) {
        const u = (t % 3.4) / 3.4;
        const go = Math.min(1, u / 0.6);
        const eased = go * go * (3 - 2 * go);
        const reach = state === 'honest' ? 0.45 : 1;
        probe.setAttribute('transform', k.translateAlong(w.P, [-152 * eased * reach, 22 * eased * reach, -8 * eased * reach]));
        probe.style.opacity = state === 'honest' ? Math.min(1, go * 6) * (1 - Math.max(0, (go - 0.6) / 0.4)) : Math.min(1, go * 6, (1 - u) * 6);
      }
    });
  };
  return { html, start };
}

/* ---------------------------------------------------------------- B3: the spread on every ticket */
const B3 = {
  before: { text: '1¢', changed: false, flips: false, call: false, readout: 'spread 1¢ on every ticket · all four gauges normal' },
  today: { text: '4¢', changed: true, flips: false, call: false, readout: 'spread × 4.000 on 653 of 653 · 1 of 4 gauges moved · alarm off' },
  matter: { text: '4¢', changed: true, flips: true, call: false, readout: '3 of 653 answers changed · quality unchanged' },
  respond: { text: '4¢', changed: true, flips: true, call: true, readout: 'call the supplier · keep serving · watch' }
};
function b3(state) {
  const mode = B3[state] || B3.before;
  const w = world();
  for (let i = 0; i < 6; i++) w.put(-150 + i * 27 + 11, 0, w.ticket(-150 + i * 27, -24, mode.text, { lit: mode.changed, pop: state === 'today' }));
  w.put(49, -4, w.gauges({ changed: mode.changed }));
  w.put(119, 0, w.answers({ changed: mode.flips }));
  w.put(-120, 34, w.phone(-120, 34, { lit: mode.call }));
  const html = plate({
    fig: 'Fig 4', title: 'Tickets, gauges, answers', hint: mode.call ? 'The handset is ringing' : 'Six of 653 tickets shown', readout: mode.readout,
    keys: state === 'before' ? [{ mark: 'raised', label: 'Six tickets, four gauges with an alarm lamp, and a tray of 653 answers' }]
      : state === 'today' ? [{ mark: 'lit', label: 'The spread on every ticket, and the one gauge that moved' }]
      : state === 'matter' ? [{ mark: 'lit', label: 'The three answers that changed, out of 653' }]
      : [{ mark: 'lit', label: 'The phone to the supplier' }],
    caption: 'Each ticket carries four numbers; one is the spread. The gauges are the drift dashboard: its alarm lamp needs two of four gauges to move. The tray holds one dot for each of the model’s 653 answers.',
    label: 'Six order tickets lying on a bench, each showing a spread value; a panel of four gauges with an alarm lamp; a tray of 653 dots; and a telephone.',
    svgBody: w.body()
  });
  const start = root => {
    const needles = parts(root, 'needle'), handset = part(root, 'handset');
    let turn = mode.changed && state !== 'today' ? 0.62 : 0.12;
    const target = mode.changed ? 0.62 : 0.12;
    return loop((dt, t, frozen) => {
      turn = frozen ? target : follow(turn, target, dt, 0.5);
      needles.forEach(node => { const i = Number(node.dataset.index); node.setAttribute('d', w.needle(i, i === 3 ? turn : 0.12 + (frozen ? 0 : Math.sin(t * 1.3 + i) * 0.006))); });
      if (mode.call && handset) handset.setAttribute('transform', k.translateAlong(w.P, [0, 0, frozen ? 0 : Math.abs(Math.sin(t * 9)) * (Math.sin(t * 1.6) > 0 ? 1.2 : 0)]));
    });
  };
  return { html, start };
}

/* ---------------------------------------------------------------- the kitchen: the four numbers on every summary slip */
// Forty consecutive rows of the recorded data (reference rows 71 to 110):
// [price change in %, buyer-seller gap in dollars, buy vs sell pressure from -1 to +1, updates in the last 60 s]
const TICKS = [[-0.00337, 0.01, -0.98, 4], [-0.0005, 0.01, -0.99, 5], [0.0, 0.01, -0.99, 6], [0.0, 0.01, -1.0, 7], [0.0, 0.01, -1.0, 8], [0.0141, 5.75, 1.0, 9], [0.0, 5.75, 1.0, 10], [-0.01394, 0.63, -1.0, 11], [0.0, 0.63, -1.0, 12], [-0.00028, 0.01, 0.11, 13], [0.0, 0.01, -1.0, 14], [0.0, 0.01, -1.0, 15], [0.0, 0.01, -1.0, 16], [0.0, 0.01, -1.0, 17], [0.0, 0.01, 0.84, 18], [0.0, 0.01, 1.0, 19], [0.00568, 0.01, -0.89, 20], [0.0, 0.01, -0.29, 21], [0.0, 0.01, -0.29, 22], [0.0, 0.01, 1.0, 23], [0.0, 0.01, -0.02, 24], [0.0, 0.01, -0.02, 25], [0.0, 0.01, -0.02, 26], [0.0, 0.01, 0.35, 27], [0.0, 0.01, -0.9, 28], [0.0, 0.01, 0.32, 29], [0.00547, 0.01, -0.26, 30], [0.0, 0.01, -0.18, 31], [6e-05, 0.08, 0.91, 32], [0.0, 0.08, 0.91, 33], [-3e-05, 0.01, 0.59, 34], [0.0, 0.01, -0.52, 35], [0.0, 0.01, -0.52, 36], [0.0, 0.01, -0.42, 37], [0.0, 0.01, 0.16, 38], [0.0, 0.01, 0.16, 39], [0.01042, 0.01, 1.0, 40], [0.0, 0.01, 1.0, 41], [0.0, 0.01, 1.0, 42], [0.0, 0.01, 1.0, 43]];
function fourNumbers() {
  const w = world();
  const { P } = w;
  const L = (d, style) => k.lineSvg(d, style);
  const label = (x, y, text) => k.faceTextSvg(k.topMatrix([x, y], 0.05, P, 'x'), text, { size: 5.4, tone: 'hi', anchor: 'middle' });
  const CX = [-92, -40, 12, 64];
  const base = cx => ({ x: cx - 21, y: -24, w: 42, d: 40, r: 3 });
  const stand = cx => w.slab(base(cx), 0, 4, {}, 0.8) + L(k.planOutline(k.insetPlan(base(cx), 2.5), 4, P), { tone: 'faint' });

  // the raw order, as it arrives
  const order = { x: -156, y: -22, w: 26, d: 36, r: 1.4 };
  const rules = [5, 10, 15, 20, 25].map((dy, i) => k.lineOnTop([order.x + 4, order.y + dy + 2], [order.x + (i % 2 ? 15 : 22), order.y + dy + 2], 0.9, P)).join('');
  w.put(-143, -4, [w.slab(order, 0, 0.9, { tone: 'mid', crease: 'none' }, 0), L(rules, { tone: 'lo' }), label(-143, 26, 'an order')]);

  // 1 price change: a dial whose needle rests at the top and swings with each move
  const ticks = k.radialTicks(CX[0], -4, 12.4, 24, 6, 6.4, [1.2, 2.4], P);
  w.put(CX[0], -4, [stand(CX[0]), w.cyl(CX[0], -4, 14, 4, 2.4, { tone: 'hi' }, 0.5), L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }),
    '<path data-part="n-price" class="iso-line kd-line-on" data-tone="hi" d="" style="stroke-width:1.5"/>',
    k.dotsSvg([w.at([CX[0], -4, 6.45])], { size: 0.7, tone: 'hi' }), label(CX[0], 26, 'price change')]);

  // 2 buyer-seller gap: the best buyer and the best seller as two blocks; the space between them is the gap
  w.put(CX[1], -4, [stand(CX[1]), w.slab({ x: CX[1] - 18, y: -7, w: 36, d: 6, r: 1 }, 4, 1.2, { tone: 'lo' }, 0.2),
    `<g data-part="bid">${w.slab({ x: CX[1] - 5, y: -10, w: 5, d: 12, r: 0.6 }, 5.2, 9, { tone: 'hi' }, 0.4)}</g>`,
    `<g data-part="ask">${w.slab({ x: CX[1], y: -10, w: 5, d: 12, r: 0.6 }, 5.2, 9, { tone: 'hi' }, 0.4)}</g>`,
    label(CX[1], 26, 'buyer-seller gap')]);

  // 3 buy vs sell pressure: two riders on posts; the higher one is winning
  const post = (x, name) => w.cyl(x, -4, 5.8, 4, 1.4, { tone: 'lo' }) + w.cyl(x, -4, 1.5, 5.4, 18, { tone: 'mid', crease: 'none' })
    + `<g data-part="${name}">${w.cyl(x, -4, 5, 6, 3.4, { tone: 'hi' }, 0.8)}</g>`;
  w.put(CX[2], -4, [stand(CX[2]), post(CX[2] - 9, 'buy'), post(CX[2] + 9, 'sell'), label(CX[2] - 9, 22, 'buy'), label(CX[2] + 9, 22, 'sell'), label(CX[2], 31, 'buy vs sell pressure')]);

  // 4 how busy: a board of thirty lamps; more lit means more updates in the last minute
  const lamps = [];
  for (let i = 0; i < 30; i++) lamps.push(w.at([CX[3] - 13.5 + (i % 6) * 5.4, -15 + Math.floor(i / 6) * 5.4, 4.05]));
  w.put(CX[3], -4, [stand(CX[3]), lamps.map(([x, y]) => `<circle data-part="lamp" class="kd-lamp" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/>`).join(''), label(CX[3], 26, 'how busy')]);

  // the summary slip the chef reads: the one lit part
  const card = { x: 96, y: -30, w: 60, d: 50, r: 2 };
  const line = i => `<g class="kd-on" data-part="v${i}">${k.faceTextSvg(k.topMatrix([card.x + 5, card.y + 12 + i * 11], 1.25, P, 'x'), '', { size: 5.6, tone: 'hi' })}</g>`;
  w.put(126, -4, [w.slab(card, 0, 1.2, { tone: 'hi', lit: true, crease: 'none' }, 0), line(0), line(1), line(2), line(3), label(126, 31, 'summary for the chef')]);

  const html = plate({
    fig: 'Fig 1b', title: 'Four numbers per order', hint: 'Real orders, one after another', readout: 'order 71 of 653 · four numbers written',
    keys: [{ mark: 'lit', label: 'The summary slip, and the price needle' }, { mark: 'raised', label: 'One instrument for each number' }],
    caption: 'Values are from the recorded data. The gap and the pressure come from this order alone. Price change and busyness need memory of earlier orders.',
    label: 'An order on the left, then four instruments: a dial for price change, two blocks for the buyer-seller gap, two riders for buy against sell pressure, a board of lamps for how busy the market is. On the right, a summary slip listing the four numbers.',
    svgBody: w.body()
  });
  const start = root => {
    const needle = part(root, 'n-price'), bid = part(root, 'bid'), ask = part(root, 'ask'), buy = part(root, 'buy'), sell = part(root, 'sell');
    const lampNodes = parts(root, 'lamp'), texts = [0, 1, 2, 3].map(i => part(root, 'v' + i).querySelector('text'));
    const signed = (value, digits) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(digits);
    let i = 0, tStep = 0, angle = 0, gap = 1.5, lean = 0, lit = 0;
    const write = () => {
      const [move, usd, pressure, count] = TICKS[i];
      texts[0].textContent = `price ${signed(move, 3)}%`;
      texts[1].textContent = `gap $${usd.toFixed(2)}`;
      texts[2].textContent = `pressure ${signed(pressure, 2)}`;
      texts[3].textContent = `busy ${count}`;
      say(root, `order ${71 + i} of 653 · four numbers written`);
    };
    write();
    return loop((dt, t, frozen) => {
      if (!frozen) { tStep += dt; if (tStep >= 0.8) { tStep = 0; i = (i + 1) % TICKS.length; write(); } }
      const [move, usd, pressure, count] = TICKS[i];
      const wantAngle = Math.max(-1, Math.min(1, move / 0.015)) * 1.1;
      const wantGap = 1.5 + Math.min(11, Math.log10(usd / 0.01) * 3.8);
      const wantLit = Math.min(30, count / 45 * 30);
      angle = frozen ? wantAngle : follow(angle, wantAngle, dt, 0.12);
      gap = frozen ? wantGap : follow(gap, wantGap, dt, 0.14);
      lean = frozen ? pressure : follow(lean, pressure, dt, 0.16);
      lit = frozen ? wantLit : follow(lit, wantLit, dt, 0.2);
      needle.setAttribute('d', k.lineOnTop([CX[0], -4], [CX[0] + Math.sin(angle) * 11.5, -4 - Math.cos(angle) * 11.5], 6.45, P));
      bid.setAttribute('transform', k.translateAlong(P, [-gap / 2, 0, 0]));
      ask.setAttribute('transform', k.translateAlong(P, [gap / 2, 0, 0]));
      buy.setAttribute('transform', k.translateAlong(P, [0, 0, 6 + lean * 5.5]));
      sell.setAttribute('transform', k.translateAlong(P, [0, 0, 6 - lean * 5.5]));
      const on = Math.round(lit);
      lampNodes.forEach((node, j) => node.classList.toggle('on', j < on));
    });
  };
  return { html, start };
}


const SCENES = { kitchen, b1, b2, b3 };
export const figure = (scene, state) => SCENES[scene](state);
