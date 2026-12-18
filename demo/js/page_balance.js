// page_balance.js - part 1: the robot on its stage, the controller and two graphs. A copy of page_balance.py.
import { K, R_WHEEL, V_MAX, limit } from './robot.js';
import { CYAN, FAINT, GREEN, INK, NIGHT, ORANGE, RED, SOFT, TITLE, VIOLET, Smooth, Word, arrow, bar, dot, faded, glass,
         glow, gradient, graph, line, neon, putPicture, rounded, signed, text } from './draw.js';

const METRE = 1150;
const MIDDLE = 480, GROUND = 436;
const AXLE = GROUND - R_WHEEL * METRE;
const ARC = 276;
const SENSORS = [['distance', 'm'], ['speed', 'm/s'], ['lean angle', 'rad'], ['lean speed', 'rad/s']];
const CARD_2 = 474, CARD_3 = 712;
const ROWS = [0, 1, 2, 3].map(i => CARD_2 + 90 + 32 * i);
const SUM = [752, CARD_2 + 138];
const BAR_VOLT = 15;
const START = '#22C7CE';
const LIGHT_RED = '#FF8699';
const rad = d => d * Math.PI / 180;

function onArc(angle, radius) {
  const a = rad(angle);
  return [MIDDLE + radius * Math.sin(a), AXLE - radius * Math.cos(a)];
}

export function drawRobot(p, x, axle, lean, wheelAngle, color, scale = METRE) {
  const k = scale / 2700;
  p.save();
  p.translate(x, axle);
  p.save();
  p.beginPath(); p.rect(-400, -400, 800, 400 + R_WHEEL * scale); p.clip();
  p.rotate(rad(lean));
  const before = p.globalAlpha;
  p.globalAlpha = before * 0.35;
  putPicture(p, 'robot_aura.png', -255 * k, -633 * k, 481 * k, color);
  p.globalAlpha = before;
  putPicture(p, 'robot_body.png', -189 * k, -567 * k, 349 * k);
  p.restore();
  p.rotate(rad(wheelAngle));
  putPicture(p, 'robot_wheel.png', -118 * k, -118 * k, 236 * k);
  p.restore();
}

class LastTest {
  constructor(name = 'start', time = 0, x = 0) {
    this.name = name; this.time = time; this.x = x;
    this.lean = this.volt = this.distance = this.settling = 0;
  }
  add(time, x, history) {
    this.distance = Math.max(this.distance, Math.abs(x - this.x));
    const age = time - this.time;
    const count = Math.min(history.length, Math.floor(age / 0.02) + 1);
    for (let i = 0; i < count; i++) {
      const [lean, volt] = history[history.length - 1 - i];
      if (Math.abs(lean) > Math.abs(this.lean)) this.lean = lean;
      if (Math.abs(volt) > Math.abs(this.volt)) this.volt = volt;
      if (Math.abs(lean) > 0.1) this.settling = Math.max(this.settling, age - 0.02 * i);
    }
  }
}

export class BalancePage {
  constructor() {
    this.lean = new Smooth(0, 0.025); this.x = new Smooth(0, 0.025);
    this.bars = [0, 1, 2, 3, 4].map(() => new Smooth(0, 0.05));
    this.flow = [0, 0, 0, 0];
    this.numbers = null; this.numbersAge = 9;
    this.pushForce = null; this.pushAge = 9;
    this.word = new Word();
    this.calm = 0;
    this.peak = 0; this.peakAge = 9;
    this.time = 0; this.fallAge = 0;
    this.test = new LastTest();
  }

  status(d) {
    this.calm += 1;
    if (Math.abs(d.state[2] * 180 / Math.PI) > 0.7) this.calm = 0;
    if (d.error) return ['Waiting', 'for the 3D scene', RED];
    if (!d.ready) return ['Starting', 'please wait', CYAN];
    if (d.fallen) return ['Fallen', 'the motors are off', RED];
    if (!d.balanceOn) return ['Motors off', 'nothing holds the robot', RED];
    if (this.calm < 15) return ['Correcting', 'the controller brings it upright', ORANGE];
    return ['Balanced', 'the controller holds it upright', GREEN];
  }

  drawFixed(p, color) {
    p.globalAlpha = 0.20;
    putPicture(p, 'light.png', MIDDLE - 330, -6, 660);
    p.globalAlpha = 1;
    glow(p, MIDDLE, 250, 250, color, 0.22);
    for (let angle = -40; angle <= 40; angle++) {
      const long = angle % 10 === 0 ? 13 : angle % 5 === 0 ? 8 : 4;
      const falls = Math.abs(angle) >= 35;
      const [x1, y1] = onArc(angle, ARC), [x2, y2] = onArc(angle, ARC + long);
      line(p, x1, y1, x2, y2, faded(falls ? RED : '#8C9CC6', falls || long === 13 ? 0.9 : 0.5), 1.6);
      if ([-30, -20, -10, 10, 20, 30].includes(angle)) {
        const [a, b] = onArc(angle, ARC + 26);
        text(p, a, b, `${Math.abs(angle)}°`, 15, SOFT, 600, 'center');
      }
    }
    for (const angle of [-39, 39]) {
      const [a, b] = onArc(angle, ARC + 26);
      text(p, a, b, 'falls', 15, LIGHT_RED, 700, 'center');
    }
    text(p, 28, 94, 'ROBOT', 15, SOFT, 700, 'left', undefined, 6);
    text(p, 932, 94, 'LEAN ANGLE', 15, SOFT, 700, 'right', undefined, 6);
    for (const [y, words] of [[268, 'speed'], [304, 'distance']]) text(p, 792, y, words, 18, SOFT, 500, 'right');
    for (const [y, words] of [[268, 'biggest lean'], [304, 'biggest distance'], [340, 'settling time']]) text(p, 126, y, words, 18, SOFT);

    const y = CARD_2;
    glass(p, 20, y, 920, 226, 22);
    text(p, 44, y + 30, 'Va = −K · state', 23, INK, 700, 'left', TITLE);
    text(p, 240, y + 31, 'our controller, 200 times per second', 17, SOFT);
    for (const [x, number, words, x2, small] of [[44, '1', 'PERCEPTION', 181, 'sensors'],
      [322, '2', 'DECISION', 432, 'gain × sensor = voltage'], [739, '3', 'ACTUATION', 866, 'motors']]) {
      text(p, x, y + 62, number, 17, CYAN, 800);
      text(p, x + 17, y + 62, words, 17, INK, 700, 'left', undefined, 4);
      text(p, x2, y + 62, small, 15, SOFT);
    }
    SENSORS.forEach(([name, unit], i) => {
      text(p, 44, ROWS[i], name, 20, INK);
      text(p, 238, ROWS[i], unit, 16, FAINT);
      text(p, 404, ROWS[i], `× ${(-K[i]).toFixed(3)}`, 20, INK, 500, 'right');
      rounded(p, 420, ROWS[i] - 5, 184, 10, 5, faded('#FFFFFF', 0.07));
      p.strokeStyle = faded(VIOLET, 0.22); p.lineWidth = 1.4; p.stroke(this.curveToSum(i));
    });
    text(p, 916, y + 92, 'motor voltage Va', 17, SOFT, 500, 'right');
    rounded(p, 792, y + 166, 124, 10, 5, faded('#FFFFFF', 0.07));

    glass(p, 20, CARD_3, 920, 174, 22);
    text(p, 784, CARD_3 + 21, 'Lean angle', 17, INK, 700);
    text(p, 784, CARD_3 + 99, 'Motor voltage', 17, INK, 700);
    text(p, 70, CARD_3 + 162, '10 s ago', 15, SOFT);
    text(p, 764, CARD_3 + 162, 'now', 15, SOFT, 500, 'right');
  }

  curveToSum(i) {
    const path = new Path2D();
    path.moveTo(700, ROWS[i]);
    path.bezierCurveTo(728, ROWS[i], 722, SUM[1], SUM[0] - 17, SUM[1]);
    return path;
  }
  pointOnCurve(i, t) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = [700, ROWS[i], 728, ROWS[i], 722, SUM[1], SUM[0] - 17, SUM[1]];
    const u = 1 - t;
    return [u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3];
  }

  draw(p, d, dt) {
    this.watchTest(d);
    this.drawStage(p, d, dt);
    this.drawWords(p, d, dt);
    this.drawController(p, d, dt);
    this.drawGraph(p, d, CARD_3 + 46, 0, [5, 10, 20, 45, 90], CYAN, this.test.lean, '°');
    this.drawGraph(p, d, CARD_3 + 124, 1, [12], VIOLET, this.test.volt, ' V');
  }

  watchTest(d) {
    if (d.time < this.time) {
      this.test = new LastTest();
      this.lean.now = this.peak = d.state[2] * 180 / Math.PI;
    }
    this.fallAge = d.fallen ? this.fallAge + d.time - this.time : 0;
    this.time = d.time;
    if (this.pushForce !== null && d.pushForce !== this.pushForce) {
      this.test = new LastTest('push', d.time, d.state[0]);
      this.pushAge = 0;
    }
    this.pushForce = d.pushForce;
    this.test.add(d.time, d.state[0], d.history);
  }

  drawWords(p, d, dt) {
    const [x, speed, theta] = d.state;
    const lean = theta * 180 / Math.PI;
    text(p, 932, 136, signed(lean, 1) + '°', 60, INK, 600, 'right', TITLE);
    const words = lean > 0.3 ? 'leans forward' : lean < -0.3 ? 'leans back' : 'upright';
    text(p, 932, 180, d.fallen ? 'on the floor' : words, 19, CYAN, 700, 'right');
    text(p, 932, 268, `${signed(speed, 2)} m/s`, 25, INK, 600, 'right');
    text(p, 932, 304, `${signed(100 * x, 0)} cm`, 25, INK, 600, 'right');
    this.word.draw(p, dt, 27, 134, d.word, 41, d.color);
    let small = d.small;
    if (d.fallen && d.balanceOn) small = `new start in ${Math.max(1, Math.ceil(3 - this.fallAge))} s`;
    text(p, 28, 177, small, 17, INK);
    text(p, 28, 232, `SINCE THE ${this.test.name.toUpperCase()}`, 15, SOFT, 700, 'left', undefined, 6);
    text(p, 28, 268, `${Math.abs(this.test.lean).toFixed(1)}°`, 25, INK, 600);
    text(p, 28, 304, `${(100 * this.test.distance).toFixed(0)} cm`, 25, INK, 600);
    text(p, 28, 340, d.fallen || !d.balanceOn ? '–' : `${this.test.settling.toFixed(1)} s`, 25, INK, 600);
    const realTime = d.timeFactor === null ? '...' : `${(100 * d.timeFactor).toFixed(0)} %`;
    text(p, 916, CARD_2 + 31, `real time ${realTime}`, 17, d.slowMotion ? ORANGE : SOFT, 600, 'right');
  }

  drawStage(p, d, dt) {
    const color = d.color, lean = this.lean.step(dt, d.state[2] * 180 / Math.PI);
    const x = this.x.step(dt, d.state[0]);
    for (let i = -12; i <= 12; i++) {
      const place = (Math.round(10 * x) + i) / 10;
      const screen = MIDDLE + (place - x) * METRE;
      const near = 1 - Math.abs(screen - MIDDLE) / 520;
      if (near > 0) {
        for (let k = 0; k < 3; k++) {
          const [a, b] = [k, k + 1].map(step => MIDDLE + (screen - MIDDLE) * (1 + 0.28 * step));
          line(p, a, GROUND + 11 * k, b, GROUND + 11 * k + 11, faded(color, (0.42 - 0.14 * k) * near), 1.2);
        }
        if (place !== 0 && Math.abs(screen - MIDDLE) < (Math.abs(x) < 0.36 ? 440 : 290)) {
          text(p, screen, GROUND + 16, signed(100 * place, 0), 15, faded(SOFT, Math.min(1, 2.5 * near)), 600, 'center');
        }
      }
    }
    this.drawStartPlace(p, MIDDLE - x * METRE, x);
    line(p, 30, GROUND, 930, GROUND, gradient(p, 30, 0, 930, 0, faded(color, 0), faded('#FFFFFF', 0.9), faded(color, 0)), 2);
    glow(p, MIDDLE, GROUND, 130, color, 0.40);
    line(p, MIDDLE, AXLE - 50, MIDDLE, AXLE - ARC + 6, faded('#FFFFFF', 0.45), 1.4, [5, 4]);
    if (!d.fallen) this.drawNeedle(p, lean, dt);
    drawRobot(p, MIDDLE, AXLE, lean, (x / R_WHEEL) * 180 / Math.PI, color);
    this.drawMotorArrow(p, this.bars[4].now);
    this.drawPush(p, d, dt);
    if (d.fallen) {
      const light = Math.min(1, this.fallAge / 0.12) * (0.35 + 0.65 * Math.max(0, 1 - this.fallAge) ** 2);
      rounded(p, 10, 66, 940, 398, 24, faded(RED, 0.12 * light), faded(RED, light), 2.5);
    }
  }

  drawStartPlace(p, screen, x) {
    if (Math.abs(x) < 0.36) {
      rounded(p, screen - 34, GROUND - 2, 68, 4, 2, START);
      text(p, screen, GROUND + 16, 'start', 16, START, 700, 'center');
      return;
    }
    const [edge, side, align] = x > 0 ? [34, 1, 'left'] : [926, -1, 'right'];
    arrow(p, edge, GROUND + 16, x > 0 ? 180 : 0, 9, START);
    text(p, edge + side * 16, GROUND + 16, `start ${Math.abs(100 * x).toFixed(0)} cm`, 16, START, 700, align);
  }

  drawNeedle(p, lean, dt) {
    lean = Math.max(-42, Math.min(42, lean));
    this.peakAge += dt;
    if (Math.abs(lean) >= Math.abs(this.peak)) { this.peak = lean; this.peakAge = 0; }
    else if (this.peakAge > 2) this.peak += (lean - this.peak) * Math.min(1, dt / 0.3);
    p.beginPath();
    p.moveTo(MIDDLE, AXLE);
    p.arc(MIDDLE, AXLE, ARC, rad(-90), rad(-90 + lean), lean < 0);
    p.closePath();
    p.fillStyle = faded(CYAN, 0.34); p.fill();
    const tip = onArc(lean, ARC), peak = onArc(this.peak, ARC);
    line(p, MIDDLE, AXLE, tip[0], tip[1], faded(CYAN, 0.95), 2.4, null, 'round');
    p.beginPath();
    p.arc(MIDDLE, AXLE, ARC, rad(-90), rad(-90 + this.peak), this.peak < 0);
    p.strokeStyle = faded(CYAN, 0.9); p.lineWidth = 2; p.stroke();
    p.beginPath(); p.arc(peak[0], peak[1], 5, 0, 2 * Math.PI); p.stroke();
    glow(p, tip[0], tip[1], 30, CYAN);
    dot(p, tip[0], tip[1], 6, '#FFFFFF');
  }

  drawMotorArrow(p, volt) {
    const strength = Math.min(1, Math.abs(volt) / V_MAX);
    if (strength < 0.03) return;
    const r = R_WHEEL * METRE + 17, sign = volt > 0 ? 1 : -1;
    const length = 20 + 100 * strength;
    // Qt: from 90 + sign*length/2 degrees (counter-clockwise from 3 o'clock), going -sign*length
    const a1 = -(90 + sign * length / 2), a2 = a1 + sign * length;
    const path = new Path2D();
    path.arc(MIDDLE, AXLE, r, rad(a1), rad(a2), sign < 0);
    const light = Math.min(1, 4 * strength);
    neon(p, path, VIOLET, 4, light);
    const end = rad(sign * length / 2);
    arrow(p, MIDDLE + r * Math.sin(end), AXLE - r * Math.cos(end), (sign > 0 ? 0 : 180) - sign * length / 2, 13, faded(VIOLET, light));
  }

  drawPush(p, d, dt) {
    this.pushAge += dt;
    if (this.pushAge > 0.9) return;
    const sign = d.pushForce > 0 ? 1 : -1;
    const light = Math.min(1, (0.9 - this.pushAge) / 0.5);
    const tip = MIDDLE - sign * (52 + 60 * Math.max(0, 1 - this.pushAge / 0.12));
    const y = GROUND - 0.12 * METRE;
    p.beginPath();
    [[130, -9], [34, -9], [34, -24], [0, 0], [34, 24], [34, 9], [130, 9]].forEach(([a, b], i) =>
      (i ? p.lineTo(tip - sign * a, y + b) : p.moveTo(tip - sign * a, y + b)));
    p.closePath();
    p.fillStyle = gradient(p, tip - sign * 130, 0, tip, 0, faded(RED, 0), faded(RED, light));
    p.fill();
    text(p, tip - sign * 84, y - 27, `${Math.abs(d.pushForce).toFixed(0)} N`, 20, faded(LIGHT_RED, light), 700, 'center');
    const ring = 20 + 240 * this.pushAge;
    p.beginPath(); p.arc(MIDDLE - sign * 45, y, ring, 0, 2 * Math.PI);
    p.strokeStyle = faded(RED, 0.7 * light); p.lineWidth = 3 * light; p.stroke();
  }

  drawController(p, d, dt) {
    let volts = [0, 1, 2, 3].map(i => -K[i] * d.state[i]);
    volts.push(limit(volts.reduce((a, b) => a + b, 0)));
    if (d.fallen || !d.balanceOn) volts = [0, 0, 0, 0, 0];
    this.numbersAge += dt;
    if (this.numbersAge > 0.15 || !this.numbers) { this.numbers = [d.state, volts]; this.numbersAge = 0; }
    const [state, shown] = this.numbers;
    for (let i = 0; i < 4; i++) {
      const y = ROWS[i], volt = this.bars[i].step(dt, volts[i]);
      text(p, 230, y, signed(state[i], 3), 20, INK, 600, 'right');
      text(p, 692, y, signed(shown[i], 1) + ' V', 20, INK, 700, 'right');
      bar(p, 420, 604, y, volt / BAR_VOLT, VIOLET);
      const strength = Math.min(1, Math.abs(volt) / 4);
      this.flow[i] = (this.flow[i] + dt * (0.5 + 1.6 * strength)) % 1;
      if (strength > 0.02) {
        for (let k = 0; k < 3; k++) {
          const [sx, sy] = this.pointOnCurve(i, (this.flow[i] + k / 3) % 1);
          glow(p, sx, sy, 10, VIOLET, strength);
          dot(p, sx, sy, 1.8, faded('#FFFFFF', strength));
        }
      }
    }
    const total = this.bars[4].step(dt, volts[4]);
    glow(p, SUM[0], SUM[1], 34, VIOLET, 0.2 + 0.6 * Math.min(1, Math.abs(total) / 6));
    rounded(p, SUM[0] - 16, SUM[1] - 16, 32, 32, 16, NIGHT, faded(VIOLET, 0.95), 1.8);
    text(p, SUM[0], SUM[1], 'Σ', 17, VIOLET, 700, 'center');
    text(p, 916, CARD_2 + 130, signed(shown[4], 1) + ' V', 38, VIOLET, 700, 'right', TITLE);
    const full = Math.abs(volts[4]) >= V_MAX;
    text(p, 916, CARD_2 + 198, full ? `limit reached: ${V_MAX} V` : `limit ${V_MAX} V`, 16, full ? INK : SOFT, full ? 700 : 500, 'right');
    bar(p, 792, 916, CARD_2 + 171, total / V_MAX, VIOLET);
  }

  drawGraph(p, d, middle, which, limits, color, biggest, unit) {
    graph(p, 70, 764, middle, 28, d.history.map(v => v[which]), limits, color);
    const age = d.time - this.test.time;
    if (this.test.name === 'push' && age < 10) {
      const x = 764 - 694 * age / 10;
      line(p, x, middle - 30, x, middle + 30, faded(LIGHT_RED, 0.9), 1.4, [5, 4]);
      if (which === 0 && x > 120) text(p, x - 8, middle - 22, 'push', 15, LIGHT_RED, 700, 'right');
    }
    text(p, 784, middle, signed(biggest, 1) + unit, 25, color, 700, 'left', TITLE);
    text(p, 784, middle + 23, `biggest since ${this.test.name}`, 15, INK);
  }
}
