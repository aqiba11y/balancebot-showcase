// draw.js - the painting tools of the window: a copy of drawing.py for the HTML canvas.
// All sizes are planned for 960 x 988 pixels, like in the laptop app.

export const WIDTH = 960, HEIGHT = 988;
export const NIGHT = '#070B17';
export const INK = '#F4F7FF', SOFT = '#BDC8E2', FAINT = '#95A3C9';
export const GREEN = '#2FE6A0', RED = '#FF4F6D', BLUE = '#4AA8FF', ORANGE = '#FFB13B', CYAN = '#5FE0F2';
export const VIOLET = '#B79BFF';
export const QUIET = '#8FA6E8';
export const COMMAND_COLORS = { STOP: RED, FORWARD: GREEN, LEFT: ORANGE, RIGHT: BLUE, NONE: QUIET };
export const TITLE = 'Sora', TEXT = 'Manrope';

// ------------------------------------------------------------------ colours
const rgbCache = new Map();
export function rgb(color) {
  let c = rgbCache.get(color);
  if (!c) {
    const h = color.replace('#', '');
    c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    rgbCache.set(color, c);
  }
  return c;
}
export function faded(color, alpha) {
  const [r, g, b] = rgb(color);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}
export function blend(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function hslFromHex(color) {
  let [r, g, b] = rgb(color).map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const d = max - min;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h /= 6; if (h < 0) h += 1;
  }
  return h;
}
function hexFromHsl(h, s, l) {
  const f = n => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
}
export function deep(color) {
  const strong = color === COMMAND_COLORS.NONE ? 0.3 : 1.0;
  return hexFromHsl(hslFromHex(color), strong, 0.45);
}

// ------------------------------------------------------------------ letters
export function signed(value, digits) {
  if (Number(value.toFixed(digits)) === 0) return (0).toFixed(digits);
  const s = value.toFixed(digits);
  return value > 0 ? '+' + s : s.replace('-', '−');
}

export function text(p, x, y, words, size, color = INK, weight = 500, align = 'left', family = TEXT, spacing = 0) {
  p.font = `${weight} ${size}px ${family}`;
  p.letterSpacing = spacing ? `${(size * spacing / 100 * 0.62).toFixed(2)}px` : '0px';
  p.textAlign = align === 'center' ? 'center' : align;
  p.textBaseline = 'middle';
  if (Array.isArray(color)) {
    const g = p.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    g.addColorStop(0, color[0]); g.addColorStop(1, color[1]);
    p.fillStyle = g;
  } else p.fillStyle = color;
  p.fillText(words, x, y + size * 0.04);
  p.letterSpacing = '0px';
}

// ------------------------------------------------------------------ shapes and light
export function gradient(p, x1, y1, x2, y2, ...colors) {
  const g = p.createLinearGradient(x1, y1, x2, y2);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}

export function roundedPath(p, x, y, w, h, r) {
  p.beginPath();
  p.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

export function rounded(p, x, y, w, h, r, fill, edge = null, edgeWidth = 1) {
  roundedPath(p, x, y, w, h, r);
  if (fill) { p.fillStyle = fill; p.fill(); }
  if (edge) { p.strokeStyle = edge; p.lineWidth = edgeWidth; p.stroke(); }
}

export function glass(p, x, y, w, h, r = 20, light = 1.0) {
  const fill = gradient(p, 0, y, 0, y + h, faded('#93A9EC', 0.125 * light), faded('#93A9EC', 0.050 * light));
  const edge = gradient(p, x, y, x + 0.6 * w, y + h, faded('#DCE6FF', 0.32), faded('#DCE6FF', 0.12), faded('#DCE6FF', 0.15));
  rounded(p, x + 0.5, y + 0.5, w - 1, h - 1, r, fill, edge, 1.2);
}

const lights = new Map();
function lightPicture(color) {
  let c = lights.get(color);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 256;
    const q = c.getContext('2d');
    const g = q.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [place, alpha] of [[0, 1], [0.2, 0.62], [0.4, 0.30], [0.6, 0.12], [0.8, 0.03], [1, 0]]) g.addColorStop(place, faded(color, alpha));
    q.fillStyle = g;
    q.fillRect(0, 0, 256, 256);
    lights.set(color, c);
  }
  return c;
}

export function glow(p, x, y, radius, color, strength = 1.0) {
  const s = Math.max(0, Math.min(1, strength));
  if (s <= 0.001 || radius <= 0) return;
  const before = p.globalAlpha;
  p.globalAlpha = before * s;
  p.drawImage(lightPicture(color), x - radius, y - radius, 2 * radius, 2 * radius);
  p.globalAlpha = before;
}

export function strokePath(p, path, style, width, cap = 'round') {
  p.strokeStyle = style; p.lineWidth = width; p.lineCap = cap; p.lineJoin = 'round';
  p.stroke(path);
}

export function neon(p, path, color, width = 2.5, strength = 1.0) {
  for (const [wide, alpha] of [[5.5, 0.08], [2.8, 0.16], [1, 1]]) strokePath(p, path, faded(color, alpha * strength), wide * width);
}

export function linePath(points) {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  return path;
}

export function runningLight(p, box, color, clock, strength) {
  if (strength < 0.01) return;
  const [x, y, w, h] = box;
  const g = p.createConicGradient((-90 * clock) * Math.PI / 180 * -1, x + w / 2, y + h / 2);
  g.addColorStop(0, faded(color, 0)); g.addColorStop(0.80, faded(color, 0)); g.addColorStop(1, faded(color, 1));
  const before = p.globalAlpha;
  p.globalAlpha = before * strength;
  rounded(p, x + 1, y + 1, w - 2, h - 2, 21, null, g, 2.6);
  p.globalAlpha = before;
}

export function edgeLight(p, x, y, color, boxes) {
  const g = p.createRadialGradient(x, y, 0, x, y, 430);
  g.addColorStop(0, faded('#FFFFFF', 0.95)); g.addColorStop(0.35, faded(color, 0.75)); g.addColorStop(1, faded(color, 0));
  for (const [[bx, by, bw, bh], r] of boxes) rounded(p, bx + 0.5, by + 0.5, bw - 1, bh - 1, r, null, g, 1.6);
}

export function dot(p, x, y, r, color) {
  p.beginPath(); p.arc(x, y, Math.max(0, r), 0, 2 * Math.PI); p.fillStyle = color; p.fill();
}

export function arrow(p, x, y, angle, size, color) {
  p.save();
  p.translate(x, y);
  p.rotate(-angle * Math.PI / 180);
  p.beginPath();
  p.moveTo(size, 0); p.lineTo(-0.3 * size, -0.8 * size); p.lineTo(-0.3 * size, 0.8 * size); p.closePath();
  p.fillStyle = color; p.fill();
  p.restore();
}

export function bar(p, left, right, y, value, color) {
  const zero = (left + right) / 2;
  const end = zero + (right - left) / 2 * Math.max(-1, Math.min(1, value));
  if (Math.abs(end - zero) > 1) {
    rounded(p, Math.min(zero, end), y - 5, Math.abs(end - zero), 10, 3,
      gradient(p, zero, 0, end, 0, faded(color, 0.35), blend(color, '#FFFFFF', 0.25)));
    glow(p, end, y, 15, color, 0.75);
  }
  p.beginPath(); p.moveTo(zero, y - 9); p.lineTo(zero, y + 9);
  p.strokeStyle = faded('#FFFFFF', 0.75); p.lineWidth = 1.6; p.lineCap = 'butt'; p.stroke();
}

export function hline(p, x1, x2, y, color, width = 1, dash = null) {
  p.beginPath(); p.moveTo(x1, y); p.lineTo(x2, y);
  p.setLineDash(dash || []); p.strokeStyle = color; p.lineWidth = width; p.lineCap = 'butt'; p.stroke(); p.setLineDash([]);
}
export function line(p, x1, y1, x2, y2, color, width = 1, dash = null, cap = 'butt') {
  p.beginPath(); p.moveTo(x1, y1); p.lineTo(x2, y2);
  p.setLineDash(dash || []); p.strokeStyle = color; p.lineWidth = width; p.lineCap = cap; p.stroke(); p.setLineDash([]);
}

export function graph(p, left, right, middle, half, numbers, limits, color) {
  const biggest = Math.max(0, ...numbers.map(Math.abs));
  const scale = limits.find(v => v >= biggest) ?? limits[limits.length - 1];
  for (const [y, value] of [[middle - half, scale], [middle, 0], [middle + half, -scale]]) {
    hline(p, left, right, y, faded('#FFFFFF', value ? 0.12 : 0.30), 1);
    text(p, left - 10, y, signed(value, 0), 15, SOFT, 600, 'right');
  }
  if (numbers.length < 2) return;
  const every = Math.max(1, Math.floor(500 / (right - left)));
  const picked = [];
  for (let i = numbers.length - 1; i >= 0; i -= every) picked.push(numbers[i]);
  picked.reverse();
  const step = every * (right - left) / 500;
  const first = right - step * (picked.length - 1);
  const points = picked.map((n, i) => [first + step * i, middle - half * Math.max(-1, Math.min(1, n / scale))]);
  const area = new Path2D();
  area.moveTo(first, middle);
  for (const [x, y] of points) area.lineTo(x, y);
  area.lineTo(right, middle); area.closePath();
  p.fillStyle = gradient(p, 0, middle - half, 0, middle + half, faded(color, 0.38), faded(color, 0), faded(color, 0.38));
  p.fill(area);
  strokePath(p, linePath(points), color, 2.2);
  neon(p, linePath(points.slice(-Math.floor(50 / every))), color, 2.2);
  const [lx, ly] = points[points.length - 1];
  glow(p, lx, ly, 18, color, 0.95);
  dot(p, lx, ly, 4, '#FFFFFF');
}

// ------------------------------------------------------------------ pictures
const pictures = {};
export function loadPictures(names) {
  return Promise.all(names.map(name => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { pictures[name] = img; resolve(); };
    img.onerror = reject;
    img.src = 'assets/' + name;
  })));
}
const tinted = new Map();
function tintedPicture(name, color) {
  const key = name + color;
  let c = tinted.get(key);
  if (!c) {
    const img = pictures[name];
    c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const q = c.getContext('2d');
    q.drawImage(img, 0, 0);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = color; q.fillRect(0, 0, c.width, c.height);
    tinted.set(key, c);
  }
  return c;
}
export function putPicture(p, name, x, y, width, color = null) {
  const img = color ? tintedPicture(name, color) : pictures[name];
  if (!img) return;
  p.drawImage(img, x, y, width, width * img.height / img.width);
}

// hand_red.png and the others: 30 pictures of a closing hand, 6 in a row
export function drawHand(p, color, x, y, size, closed, angle, grow = 1.0) {
  const film = pictures[`hand_${color}.png`];
  if (!film) return;
  const number = Math.round(29 * Math.max(0, Math.min(1, closed)));
  const side = film.width / 6;
  p.save();
  p.translate(x, y + 0.4 * size);
  p.rotate(angle * Math.PI / 180);
  p.scale(grow, grow);
  p.drawImage(film, (number % 6) * side, Math.floor(number / 6) * side, side, side, -size / 2, -0.9 * size, size, size);
  p.restore();
}

let noiseTile = null;
export function noise() {
  if (!noiseTile) {
    noiseTile = document.createElement('canvas');
    noiseTile.width = noiseTile.height = 256;
    const q = noiseTile.getContext('2d');
    const img = q.createImageData(256, 256);
    let seed = 1;
    for (let i = 0; i < 256 * 256; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const g = seed >> 23;
      img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = g; img.data[4 * i + 3] = 8;
    }
    q.putImageData(img, 0, 0);
  }
  return noiseTile;
}

// ------------------------------------------------------------------ motion
export function easeOut(part) { return 1 - (1 - Math.max(0, Math.min(1, part))) ** 3; }

export class Smooth {
  constructor(value = 0, T = 0.12) { this.now = this.target = value; this.T = T; }
  step(dt, target = null) {
    if (target !== null && target !== undefined) this.target = Number(target);
    this.now = this.now + (this.target - this.now) * (1 - Math.exp(-dt / this.T));
    return this.now;
  }
}

export class Spring {
  constructor(value = 0, stiffness = 260, damping = 22) {
    this.now = this.target = value; this.speed = 0; this.stiffness = stiffness; this.damping = damping;
  }
  step(dt, target = null) {
    if (target !== null && target !== undefined) this.target = Number(target);
    for (let i = 0; i < 4; i++) {
      const force = this.stiffness * (this.target - this.now) - this.damping * this.speed;
      this.speed += force * dt / 4;
      this.now += this.speed * dt / 4;
    }
    return this.now;
  }
}

export class Word {
  constructor() { this.old = ['', INK]; this.new = ['', INK]; this.age = 9; }
  draw(p, dt, x, y, words, size, color, weight = 700, align = 'left') {
    if (words !== this.new[0]) { this.old = this.new; this.age = 0; }
    this.new = [words, color];
    this.age += dt;
    const before = p.globalAlpha;
    if (this.age < 0.08) {
      p.globalAlpha = before * (1 - this.age / 0.08);
      text(p, x, y, this.old[0], size, this.old[1], weight, align, TITLE);
    } else {
      const part = Math.min(1, (this.age - 0.08) / 0.14);
      p.globalAlpha = before * part;
      text(p, x, y + 8 * (1 - part) ** 2, words, size, color, weight, align, TITLE);
    }
    p.globalAlpha = before;
  }
}

export class Sparks {
  constructor() { this.sparks = []; }
  add(x, y, direction, spread, speed, color) {
    const angle = (direction + (Math.random() * 2 - 1) * spread) * Math.PI / 180;
    const v = speed * (0.35 + 0.65 * Math.random());
    const life = 0.8 * (0.6 + 0.6 * Math.random()), size = 1.5 + 2 * Math.random();
    this.sparks.push([x, y, v * Math.cos(angle), -v * Math.sin(angle), 0, life, size, color]);
    if (this.sparks.length > 120) this.sparks = this.sparks.slice(-120);
  }
  draw(p, dt) {
    const old = this.sparks;
    this.sparks = [];
    for (let [x, y, vx, vy, age, life, size, color] of old) {
      x += vx * dt; y += vy * dt; age += dt;
      vx *= 1 - 1.8 * dt; vy *= 1 - 1.8 * dt;
      const rest = 1 - age / life;
      if (rest > 0) {
        this.sparks.push([x, y, vx, vy, age, life, size, color]);
        glow(p, x, y, 4.5 * size, color, 0.85 * rest);
        dot(p, x, y, size * (0.4 + 0.6 * rest) / 2, faded('#FFFFFF', rest));
      }
    }
  }
}

export function contains([x, y, w, h], px, py) { return px >= x && px <= x + w && py >= y && py <= y + h; }
