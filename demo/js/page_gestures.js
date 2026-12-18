// page_gestures.js - part 2: camera with the shining hand, command, gesture cards, map and motors. A copy of page_gestures.py.
import { R_WHEEL } from './robot.js';
import { COMMAND_COLORS, CYAN, INK, NIGHT, QUIET, RED, SOFT, TITLE, VIOLET, Smooth, Spring, Word, arrow, bar, blend, dot,
         drawHand, faded, glass, glow, gradient, graph, line, rounded, roundedPath, runningLight, signed, text } from './draw.js';
import { HandLight, zones } from './hand_light.js';
import { drawRobot } from './page_balance.js';

export const GESTURES = {
  LEFT: ['orange', 'Hand tilted left', 0, -32], FORWARD: ['green', 'Closed fist', 1, 0],
  STOP: ['red', 'Open hand', 0, 0], RIGHT: ['blue', 'Hand tilted right', 0, 32],
};
const START_TURN = 25, END_TURN = 15;
const TURN_RULE = `a turn starts at ${START_TURN}°, ends at ${END_TURN}°`;
const RULES = { LEFT: TURN_RULE, RIGHT: TURN_RULE, FORWARD: 'one open finger or less = fist', STOP: 'open hand, upright' };
export const SHOW = ['STOP', 'FORWARD', 'LEFT', 'RIGHT'];
const BAR_VOLT = 6;

export const CAMERA = [20, 72, 600, 450];
export const COMMAND_CARD = [634, 72, 306, 212], RULE_CARD = [634, 298, 306, 224];
export const CARDS = Object.fromEntries(Object.keys(GESTURES).map((name, i) => [name, [20 + 233.5 * i, 536, 219.5, 146]]));
const LOW = 696;
const MAP = [20, LOW, 453, 190];
const PIXEL_PER_METRE = 62;
const center = ([x, y, w, h]) => [x + w / 2, y + h / 2];

function closedPart(points) {
  let total = 0;
  for (const [tip, joint] of [[8, 6], [12, 10], [16, 14], [20, 18]]) {
    total += Math.hypot(points[0][0] - points[tip][0], points[0][1] - points[tip][1]) /
             Math.hypot(points[0][0] - points[joint][0], points[0][1] - points[joint][1]);
  }
  return Math.max(0, Math.min(1, (1.33 - total / 4) / 0.50));
}

export class GesturePage {
  constructor() {
    this.video = null;                 // the camera picture (a <video>), drawn like a mirror
    this.hand = null;
    this.gesture = 'NONE'; this.fingers = 0; this.tilt = 0;
    this.light = new HandLight();
    this.closed = new Smooth(0, 0.05); this.turn = new Smooth(0, 0.06);
    this.showClosed = new Smooth(0, 0.08); this.showTurn = new Smooth(0, 0.10);
    this.cards = Object.fromEntries(Object.keys(GESTURES).map(n => [n, new Spring()]));
    this.motors = [new Smooth(0, 0.05), new Smooth(0, 0.05)];
    this.lean = new Smooth(0, 0.03);
    this.drives = new Smooth(0, 0.12);
    this.word = new Word();
    this.track = []; this.time = 0;
    this.command = null; this.commandAge = 9;
    this.clock = 0;
  }

  status(d) {
    if (!d.ready) return d.error ? ['WAITING', 'for the 3D scene', RED] : ['STARTING', 'please wait', CYAN];
    if (d.fallen) return ['FALLEN', 'the motors are off', RED];
    if (!d.balanceOn) return ['MOTORS OFF', 'nothing holds the robot', RED];
    if (d.reason === 'no gesture') {
      let small = d.cameraOn ? 'no hand' : 'no key';
      if (this.hand) small = 'gesture not clear';
      return ['STOP', small, QUIET];
    }
    return [d.command, d.reason, COMMAND_COLORS[d.command]];
  }

  newPicture(width, height, points, gesture, fingers, tilt) {
    this.hand = null;
    if (points) this.hand = points.map(([x, y]) => [CAMERA[0] + x * CAMERA[2] / width, CAMERA[1] + y * CAMERA[3] / height]);
    this.gesture = gesture; this.fingers = fingers; this.tilt = tilt;
    this.light.newPoints(this.hand, gesture, tilt);
  }

  drawFixed(p, color) {
    glow(p, 320, 300, 420, color, 0.20);
    glass(p, CAMERA[0] - 1, CAMERA[1] - 1, CAMERA[2] + 2, CAMERA[3] + 2, 23);
    glass(p, ...COMMAND_CARD, 22);
    text(p, 656, 98, '2', 17, CYAN, 800);
    text(p, 674, 98, 'DECISION', 17, INK, 700, 'left', undefined, 4);
    glass(p, ...RULE_CARD, 22);
    text(p, 656, 324, 'HOW THE APP DECIDES', 14, SOFT, 700, 'left', undefined, 4);
    text(p, 656, 359, 'open fingers', 18, INK);
    text(p, 656, 403, 'hand tilt', 18, INK);
    for (const box of Object.values(CARDS)) glass(p, ...box, 22, 0.8);
    glass(p, ...MAP, 22);
    glass(p, 487, LOW, 453, 190, 22);
    text(p, 507, LOW + 26, '3', 17, CYAN, 800);
    text(p, 525, LOW + 26, 'ACTUATION', 17, INK, 700, 'left', undefined, 4);
  }

  draw(p, d, dt) {
    this.clock += dt;
    this.commandAge = d.command !== this.command ? 0 : this.commandAge + dt;
    this.command = d.command;
    this.followHand(d, dt);
    this.drawCamera(p, d, dt);
    this.drawCommand(p, d, dt);
    this.drawDecision(p, d);
    this.drawCards(p, d, dt);
    this.drawMap(p, d);
    this.drawMotors(p, d, dt);
    this.light.drawFlights(p, ...center(COMMAND_CARD));
  }

  limits(d) {
    return [d.command === 'LEFT' ? END_TURN : START_TURN, d.command === 'RIGHT' ? END_TURN : START_TURN];
  }

  followHand(d, dt) {
    if (!d.cameraLive) this.hand = null;
    let closed, turn;
    if (this.hand && d.reason !== 'keyboard') {
      closed = closedPart(this.hand); turn = Math.max(-60, Math.min(60, this.tilt));
    } else {
      [, , closed, turn] = GESTURES[d.command];
    }
    this.closed.step(dt, closed);
    this.turn.step(dt, turn);
  }

  drawCamera(p, d, dt) {
    const [cx, cy, cw, ch] = CAMERA;
    if (d.cameraLive && this.video && this.video.readyState >= 2) {
      p.save();
      roundedPath(p, cx, cy, cw, ch, 22);
      p.clip();
      const vw = this.video.videoWidth, vh = this.video.videoHeight;
      p.translate(cx + cw, cy);                                       // like a mirror: my right is right
      p.scale(-1, 1);
      p.drawImage(this.video, 0, 0, vw, vh, 0, 0, cw, ch);
      p.restore();
      p.save();
      roundedPath(p, cx, cy, cw, ch, 22);
      p.clip();
      p.globalCompositeOperation = 'multiply';                        // dark blue glass: so the hand can shine
      p.fillStyle = blend('#9FADCC', '#55617C', Math.round(this.light.here.now * 10) / 10);
      p.fillRect(cx, cy, cw, ch);
      p.restore();
    }
    p.save();
    p.beginPath(); p.rect(cx, cy, cw, ch); p.clip();
    const here = this.light.here.now;
    if (here < 0.98) this.drawInvitation(p, d, dt, 1 - here);
    this.light.draw(p, dt, d.reason === 'hand gesture' ? d.command : 'NONE', ...this.limits(d));
    p.restore();
    this.drawCorners(p, d.color);
    if (d.cameraLive) {
      rounded(p, 48, 92, 544, 26, 13, faded(NIGHT, 0.55));
      text(p, 580, 105, 'camera: ' + (this.hand ? '21 points on the hand' : 'no hand'), 16, INK, 500, 'right');
    }
    text(p, 60, 105, '1', 17, CYAN, 800);
    text(p, 78, 105, 'PERCEPTION', 17, INK, 700, 'left', undefined, 4);
  }

  drawInvitation(p, d, dt, light) {
    const command = d.reason === 'keyboard' ? d.command : SHOW[Math.floor(Math.max(0, this.clock) / 1.6) % 4];
    const [color, gesture, closed, turn] = GESTURES[command];
    this.showClosed.step(dt, closed);
    this.showTurn.step(dt, turn);
    let head = 'Show your hand to the camera';
    if (!d.cameraOn) head = 'The camera is off';
    else if (!d.cameraLive) head = d.error ? 'No camera picture' : 'The camera is starting ...';
    const [x, y] = center(CAMERA);
    const before = p.globalAlpha;
    p.globalAlpha = before * light;
    glow(p, x, y - 24, 170, COMMAND_COLORS[command], 0.30);
    drawHand(p, color, x, y - 24, 180, this.showClosed.now, this.showTurn.now);
    text(p, x, y + 106, head, 22, INK, 700, 'center');
    text(p, x, y + 138, d.cameraOn ? `${gesture} = ${command}` : 'Drive with the arrow keys', 18, SOFT, 600, 'center');
    p.globalAlpha = before;
  }

  drawCorners(p, color) {
    const [x0, y0] = center(CAMERA);
    p.strokeStyle = faded(color, 0.9); p.lineWidth = 2.4; p.lineCap = 'round';
    for (const sx of [1, -1]) for (const sy of [1, -1]) {
      const x = x0 - sx * 284, y = y0 - sy * 209;
      p.beginPath();
      p.moveTo(x, y + sy * 26); p.lineTo(x, y + sy * 9);
      p.quadraticCurveTo(x, y, x + sx * 9, y); p.lineTo(x + sx * 26, y);
      p.stroke();
    }
  }

  drawCommand(p, d, dt) {
    const x = center(COMMAND_CARD)[0], y = 157;
    const driving = ['FORWARD', 'LEFT', 'RIGHT'].includes(d.word);
    runningLight(p, COMMAND_CARD, d.color, this.clock, this.drives.step(dt, driving ? 1 : 0));
    glow(p, x, y, 150, d.color, 0.34);
    if (driving) this.drawArrows(p, x, y, d.word, d.color);
    const film = d.word === d.command && d.color !== QUIET ? GESTURES[d.command][0] : 'off';
    drawHand(p, film, x, y, 120, this.closed.now, this.turn.now);
    this.word.draw(p, dt, x, 235, d.word, 40, ['#FFFFFF', d.color], 800, 'center');
    text(p, x, 267, d.small, 17, INK, 500, 'center');
  }

  drawArrows(p, x, y, command, color) {
    let places = Array.from({ length: 9 }, (_, i) => [x + 27 * (i - 4), y + 4]);
    let angle = command === 'LEFT' ? 180 : 0;
    if (command === 'LEFT') places.reverse();
    if (command === 'FORWARD') {
      angle = 90;
      places = [];
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) places.push([x + side * 92, y + 48 - 22 * i]);
    }
    places.forEach(([a, b], i) => {
      const step = command === 'FORWARD' ? Math.floor(i / 2) : i;
      const shine = Math.max(0, Math.sin(7 * this.clock - 0.9 * step)) ** 2;
      glow(p, a, b, 24, color, 0.7 * shine);
      arrow(p, a, b, angle, 9, faded(color, 0.22 + 0.78 * shine));
    });
  }

  drawDecision(p, d) {
    const seen = this.hand !== null;
    const before = p.globalAlpha;
    p.globalAlpha = before * (0.45 + 0.55 * this.light.here.now);
    for (let i = 0; i < 4; i++) {
      const on = seen && i < this.fingers;
      const x = 774 + 22 * i;
      if (on) glow(p, x + 7, 357, 22, d.color, 0.7);
      rounded(p, x, 344, 14, 26, 7, on ? d.color : faded('#FFFFFF', 0.12));
    }
    text(p, 918, 359, seen ? `${this.fingers} / 4` : '–', 21, INK, 700, 'right');
    text(p, 918, 403, seen ? `${signed(this.tilt, 0)}°` : '–', 21, INK, 700, 'right');
    const [left, right] = this.limits(d);
    for (const [name, a, b] of zones(left, right)) {
      const x1 = 787 + 131 * a / 90, x2 = 787 + 131 * b / 90;
      const inside = seen && this.fingers >= 3 && d.command === name;
      rounded(p, x1 + 1.5, 429, x2 - x1 - 3, 8, 4, faded(COMMAND_COLORS[name], inside ? 1 : 0.40));
    }
    for (const angle of [-left, right]) text(p, 787 + 131 * angle / 90, 454, `${signed(angle, 0)}°`, 15, SOFT, 600, 'center');
    if (seen) {
      const x = 787 + 131 * Math.max(-90, Math.min(90, this.light.angle.now)) / 90;
      glow(p, x, 433, 20, '#FFFFFF', 0.8);
      dot(p, x, 433, 8, '#FFFFFF');
    }
    p.globalAlpha = before;
    rounded(p, 648, 476, 278, 34, 12, faded(d.color, 0.16));
    text(p, 787, 493, this.explain(d), 17, INK, 600, 'center');
  }

  explain(d) {
    if (d.fallen || !d.balanceOn) return 'the robot cannot move now';
    if (d.reason === 'keyboard') return 'the keyboard comes first';
    if (!this.hand) return d.cameraOn ? 'no hand: the robot stops' : 'no key: the robot stops';
    if (d.reason === 'hand gesture') return RULES[d.command];
    if (Math.abs(this.tilt) > 90) return 'the hand hangs down';
    if (this.fingers === 2) return 'two open fingers: not clear';
    return '3 of 5 pictures must agree';
  }

  drawCards(p, d, dt) {
    for (const [name, [film0, gesture, closed0, turn0]] of Object.entries(GESTURES)) {
      const active = name === d.command && d.reason !== 'no gesture' && d.ready;
      const up = this.cards[name].step(dt, active ? 1 : 0), color = COMMAND_COLORS[name];
      const [bx, by, w, h] = CARDS[name];
      const x = bx, y = by - 5 * up;
      const light = Math.max(0, Math.min(1, up));
      if (light > 0.01) {
        glow(p, x + w / 2, y + 90, 170, color, 0.45 * light);
        const before = p.globalAlpha;
        p.globalAlpha = before * light;
        rounded(p, x, y, w, h, 22, gradient(p, x, y, x + w, y + h, faded(color, 0.40), faded(color, 0.12)), faded(color, 0.95), 1.8);
        p.globalAlpha = before;
        glow(p, x + w / 2, y + 48, 84, color, 0.55 * light);
      }
      const move = active ? Math.sin(Math.PI * Math.min(1, this.commandAge / 0.45)) : 0;
      let closed = closed0, turn = turn0;
      if (name === 'FORWARD') closed = 1 - 0.55 * move;
      if (name === 'STOP') closed = 0.45 * move;
      turn = turn * (1 + 0.5 * move);
      const film = light > 0.5 ? film0 : 'off';
      drawHand(p, film, x + w / 2 - 0.35 * turn, y + 45, 96, closed, turn, 1 + 0.08 * up);
      text(p, x + w / 2, y + 108, name, 20, INK, 800, 'center', TITLE);
      text(p, x + w / 2, y + 131, gesture, 16, blend(SOFT, INK, Math.round(light * 10) / 10), 500, 'center');
    }
  }

  rememberPlace(x, y, color) {
    if (this.track.length) {
      const [lx, ly] = this.track[this.track.length - 1];
      if (Math.hypot(x - lx, y - ly) < 0.05) return;
    }
    this.track = [...this.track.slice(-299), [x, y, color]];
  }

  drawMap(p, d) {
    const [x, y, heading] = d.place;
    if (d.time < this.time) this.track = [];
    this.time = d.time;
    this.rememberPlace(x, y, d.color);
    const [mx, my] = center(MAP);
    const cx = mx, cy = my + 8, k = PIXEL_PER_METRE;
    p.save();
    roundedPath(p, MAP[0] + 2, MAP[1] + 2, MAP[2] - 4, MAP[3] - 4, 20);
    p.clip();
    for (let i = -5; i <= 5; i++) {
      let l = cx - (Math.round(y) + i - y) * k;
      line(p, l, MAP[1], l, MAP[1] + MAP[3], faded('#8FA6E8', 0.16), 1);
      l = cy - (Math.round(x) + i - x) * k;
      line(p, MAP[0], l, MAP[0] + MAP[2], l, faded('#8FA6E8', 0.16), 1);
    }
    for (let i = 0; i + 1 < this.track.length; i++) {
      const [x1, y1] = this.track[i], [x2, y2, color] = this.track[i + 1];
      line(p, cx - (y1 - y) * k, cy - (x1 - x) * k, cx - (y2 - y) * k, cy - (x2 - x) * k, color, 3);
    }
    p.beginPath(); p.arc(cx + y * k, cy + x * k, 5, 0, 2 * Math.PI);
    p.strokeStyle = faded('#FFFFFF', 0.6); p.lineWidth = 1.5; p.stroke();
    glow(p, cx, cy, 46, d.color, 0.7);
    p.translate(cx, cy);
    p.rotate(-heading);
    rounded(p, -13, -8, 5, 16, 2.5, '#FFFFFF');
    rounded(p, 8, -8, 5, 16, 2.5, '#FFFFFF');
    rounded(p, -8, -6, 16, 12, 3, d.color);
    arrow(p, 0, -15, 90, 8, '#FFFFFF');
    p.restore();
    text(p, 40, LOW + 26, 'PATH OF THE ROBOT', 14, SOFT, 700, 'left', undefined, 4);
    text(p, 453, LOW + 27, `${signed(d.state[1], 2)} m/s`, 21, INK, 700, 'right');
    text(p, 453, LOW + 168, '1 square = 1 m', 15, SOFT, 500, 'right');
  }

  drawMotors(p, d, dt) {
    const lean = this.lean.step(dt, d.state[2] * 180 / Math.PI);
    const ground = LOW + 172, scale = 520;
    const axle = ground - R_WHEEL * scale;
    const wheel = 560 - 43 * Math.sin(lean * Math.PI / 180);
    glow(p, 553, axle - 45, 85, d.color, 0.30);
    line(p, 500, ground, 624, ground, faded('#FFFFFF', 0.45), 1.4);
    line(p, wheel, axle - 24, wheel, axle - 112, faded('#FFFFFF', 0.45), 1.3, [5, 4]);
    drawRobot(p, wheel, axle, lean, (d.state[0] / R_WHEEL) * 180 / Math.PI, d.color, scale);
    ['left', 'right'].forEach((name, i) => {
      const y = LOW + 28 + 30 * i;
      text(p, 637, y, name, 17, INK);
      text(p, 746, y, signed(d.volts[i], 1) + ' V', 18, INK, 700, 'right');
      rounded(p, 764, y - 5, 156, 10, 5, faded('#FFFFFF', 0.09));
      bar(p, 764, 920, y, this.motors[i].step(dt, d.volts[i]) / BAR_VOLT, VIOLET);
    });
    const middle = LOW + 128;
    graph(p, 676, 836, middle, 32, d.history.map(v => v[0]), [5, 10, 20, 45, 90], CYAN);
    text(p, 920, middle - 22, 'lean', 17, INK, 500, 'right');
    text(p, 920, middle + 4, signed(d.state[2] * 180 / Math.PI, 1) + '°', 22, CYAN, 700, 'right');
    text(p, 836, middle + 50, 'last 10 s', 15, SOFT, 500, 'right');
  }
}
