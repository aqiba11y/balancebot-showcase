// hand_light.js - the light on the hand in the camera picture. A copy of hand_light.py. It only paints, it decides nothing.
import { COMMAND_COLORS, NIGHT, Smooth, Sparks, blend, deep, dot, easeOut, faded, glow, linePath, rounded, signed, text,
         strokePath } from './draw.js';

const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
const TIPS = [4, 8, 12, 16, 20];
const DIRECTIONS = { FORWARD: 90, LEFT: 180, RIGHT: 0 };
const TRAIL_TIME = 0.4;

export function zones(left, right) {
  return [['LEFT', -90, -left], ['STOP', -left, right], ['RIGHT', right, 90]];
}

class OneEuro {
  constructor(x, y) { this.x = x; this.y = y; this.vx = 0; this.vy = 0; }
  step(x, y, dt = 1 / 30) {
    let k = this.part(4.0, dt);
    this.vx += k * ((x - this.x) / dt - this.vx);
    this.vy += k * ((y - this.y) / dt - this.vy);
    k = this.part(1.5 + 0.05 * Math.hypot(this.vx, this.vy), dt);
    this.x += k * (x - this.x);
    this.y += k * (y - this.y);
    return [this.x, this.y];
  }
  part(frequency, dt) { return 1 - Math.exp(-2 * Math.PI * frequency * dt); }
}

export class HandLight {
  constructor() {
    this.clock = 0;
    this.points = this.filters = null;
    this.seen = this.born = 0;
    this.name = 'NONE'; this.tilt = 0;
    this.last = [];
    this.trails = Object.fromEntries(TIPS.map(t => [t, []]));
    this.here = new Smooth(0, 0.10);
    this.x = new Smooth(0, 0.045); this.y = new Smooth(0, 0.045);
    this.radius = new Smooth(130, 0.10); this.angle = new Smooth(0, 0.06);
    this.fill = new Smooth(0, 0.05); this.open = new Smooth(0, 0.10);
    this.sparks = new Sparks(); this.rest = 0;
    this.command = 'NONE'; this.change = -9;
    this.flights = [];
  }

  newPoints(points, name, tilt) {
    this.name = name;
    this.last = [...this.last, name].slice(-5);
    if (!points) return;
    if (this.points === null) {
      this.filters = points.map(([x, y]) => new OneEuro(x, y));
      this.born = this.clock;
      this.trails = Object.fromEntries(TIPS.map(t => [t, []]));
      this.x.now = points[9][0]; this.y.now = points[9][1];
    }
    this.points = points.map(([x, y], i) => this.filters[i].step(x, y));
    this.seen = this.clock; this.tilt = tilt;
    for (const tip of TIPS) this.trails[tip] = [...this.trails[tip].slice(-20), [this.clock, ...this.points[tip]]];
  }

  placeOnBone() {
    const finger = FINGERS[Math.floor(Math.random() * FINGERS.length)];
    const i = Math.floor(Math.random() * (finger.length - 1)), part = Math.random();
    const [x1, y1] = this.points[finger[i]], [x2, y2] = this.points[finger[i + 1]];
    return [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part];
  }

  draw(p, dt, command, left, right) {
    this.clock += dt;
    const color = COMMAND_COLORS[command];
    if (this.points && this.clock - this.seen > 0.2) this.breakUp();
    this.here.step(dt, this.points ? 1 : 0);
    this.watchCommand(command);
    p.globalCompositeOperation = 'lighter';
    glow(p, this.x.now, this.y.now, 210, deep(color), 0.42 * this.here.now);
    p.globalCompositeOperation = 'source-over';
    if (this.points) {
      this.follow(dt);
      this.drawWave(p, color);
      this.drawRing(p, command, left, right);
      this.drawTrails(p, color);
      if (command in DIRECTIONS) {
        this.rest += 60 * dt;
        while (this.rest > 1) {
          this.rest -= 1;
          this.sparks.add(...this.placeOnBone(), DIRECTIONS[command], 9, 420, color);
        }
      }
    }
    this.sparks.draw(p, dt);
    if (this.points) this.drawBones(p, color);
  }

  breakUp() {
    for (let i = 0; i < 60; i++) {
      const [x, y] = this.placeOnBone();
      const away = Math.atan2(this.y.now - y, x - this.x.now) * 180 / Math.PI;
      this.sparks.add(x, y, away, 35, 190, COMMAND_COLORS[this.command]);
    }
    this.points = this.filters = null;
  }

  watchCommand(command) {
    if (command !== this.command && command !== 'NONE' && this.points) {
      if (this.clock - Math.max(this.born, this.change) > 0.4) {
        this.change = this.clock;
        this.flights = Array.from({ length: 18 }, (_, i) => [this.clock + 0.008 * i, ...this.placeOnBone(), (Math.random() * 2 - 1) * 110]);
      }
    }
    this.command = command;
  }

  follow(dt) {
    const [x, y] = this.points[9];
    const far = Math.max(...this.points.map(([a, b]) => Math.hypot(a - x, b - y)));
    this.x.step(dt, x); this.y.step(dt, y);
    this.radius.step(dt, Math.max(70, Math.min(185, far + 22)));
    this.angle.step(dt, Math.max(-75, Math.min(75, this.tilt)));
    this.fill.step(dt, Math.min(1, this.last.filter(n => n === this.name).length / 3));
    this.open.step(dt, this.name === 'FORWARD' || this.name === 'NONE' ? 0 : 1);
  }

  drawWave(p, color) {
    const part = (this.clock - this.change) / 0.7;
    if (part >= 1) return;
    const radius = this.radius.now * (1 + 1.5 * easeOut(part));
    for (const [wide, strength] of [[20, 0.25], [4, 0.95]]) {
      p.beginPath(); p.arc(this.x.now, this.y.now, radius, 0, 2 * Math.PI);
      p.strokeStyle = faded(color, strength * (1 - part) ** 2); p.lineWidth = wide * (1 - part) + 1; p.stroke();
    }
  }

  drawRing(p, command, left, right) {
    const x = this.x.now, y = this.y.now, isOpen = this.open.now;
    const close = easeOut((this.clock - this.born) / 0.45);
    const radius = this.radius.now * (1.6 - 0.6 * close);
    const arc = (r, start, end, color, wide, strength) => {           // 0 degrees = up, plus = right
      if (end <= start) return;
      p.beginPath();
      p.arc(x, y, r, (start - 90) * Math.PI / 180, (end - 90) * Math.PI / 180);
      p.strokeStyle = faded(color, strength * close); p.lineWidth = wide; p.lineCap = 'butt'; p.stroke();
    };
    arc(radius, 0, 360, '#FFFFFF', 1.4, 0.30);
    for (const [name, start, end] of zones(left, right)) {
      arc(radius, Math.max(-75, start + 1), Math.min(75, end - 1), COMMAND_COLORS[name], 5, (name === command ? 1 : 0.40) * isOpen);
    }
    for (const [wide, strength] of [[10, 0.20], [3.5, 1]]) arc(radius + 12, 0, 360 * this.fill.now, COMMAND_COLORS[this.name], wide, strength);
    const turn = this.angle.now * Math.PI / 180;
    let a = x + radius * Math.sin(turn), b = y - radius * Math.cos(turn);
    glow(p, a, b, 28, '#FFFFFF', 0.8 * isOpen);
    dot(p, a, b, 6, faded('#FFFFFF', isOpen));
    a = x + (radius + 46) * Math.sin(turn); b = Math.max(140, y - (radius + 34) * Math.cos(turn));
    const before = p.globalAlpha;
    p.globalAlpha = before * isOpen * close;
    rounded(p, a - 30, b - 15, 60, 30, 15, faded(NIGHT, 0.75));
    text(p, a, b, signed(this.tilt, 0) + '°', 19, '#FFFFFF', 700, 'center');
    p.globalAlpha = before;
  }

  drawTrails(p, color) {
    p.globalCompositeOperation = 'lighter';
    const c = deep(color);
    for (const tip of TIPS) {
      const trail = this.trails[tip] = this.trails[tip].filter(place => this.clock - place[0] < TRAIL_TIME);
      for (let k = 0; k + 1 < trail.length; k++) {
        const [t1, x1, y1] = trail[k], [t2, x2, y2] = trail[k + 1];
        const count = Math.round(Math.hypot(x2 - x1, y2 - y1) / 5);
        for (let i = 0; i < count; i++) {
          const part = i / count;
          const young = 1 - (this.clock - t1 - (t2 - t1) * part) / TRAIL_TIME;
          if (young > 0) glow(p, x1 + (x2 - x1) * part, y1 + (y2 - y1) * part, 3 + Math.round(9 * young), c, 0.8 * young ** 2);
        }
      }
    }
    p.globalCompositeOperation = 'source-over';
  }

  drawBones(p, color) {
    let points = this.points;
    const age = this.clock - this.born;
    if (age < 0.6) {
      const [x0, y0] = points[0];
      points = points.map(([x, y], i) => {
        const part = easeOut((age - 0.05 * ((i - 1 + 4) % 4)) / 0.35);
        return [x0 + (x - x0) * part, y0 + (y - y0) * part];
      });
    }
    const bones = new Path2D();
    for (const finger of FINGERS) bones.addPath(linePath(finger.map(i => points[i])));
    p.globalCompositeOperation = 'lighter';
    const c = deep(color);
    for (const [wide, strength] of [[18, 0.16], [11, 0.26], [6.5, 0.55]]) strokePath(p, bones, faded(c, strength), wide);
    for (const tip of TIPS) glow(p, ...points[tip], 26, c, 0.9 * this.open.now);
    p.globalCompositeOperation = 'source-over';
    strokePath(p, bones, blend(color, '#FFFFFF', 0.35), 3);
    points.forEach(([x, y], i) => dot(p, x, y, TIPS.includes(i) ? 2.6 + 2.4 * this.open.now : 2.6, '#FFFFFF'));
  }

  drawFlights(p, x3, y3) {
    p.globalCompositeOperation = 'lighter';
    for (const [start, x1, y1, bend] of this.flights) {
      const away = Math.hypot(x3 - x1, y3 - y1) || 1;
      const x2 = (x1 + x3) / 2 + bend * (y3 - y1) / away, y2 = (y1 + y3) / 2 - bend * (x3 - x1) / away;
      for (let tail = 0; tail < 4; tail++) {
        const part = (this.clock - start - 0.012 * tail) / 0.42;
        if (part > 0 && part < 1) {
          const e = part * part * (3 - 2 * part);
          const x = (1 - e) ** 2 * x1 + 2 * e * (1 - e) * x2 + e * e * x3;
          const y = (1 - e) ** 2 * y1 + 2 * e * (1 - e) * y2 + e * e * y3;
          const strength = (1 - 0.25 * tail) * Math.min(1, 6 * part, 6 * (1 - part));
          glow(p, x, y, 14 - 2 * tail, COMMAND_COLORS[this.command], strength);
        }
      }
    }
    p.globalCompositeOperation = 'source-over';
  }
}
