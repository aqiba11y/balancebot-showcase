// main.js - our app in the browser. Left: the window of the app. Right: the 3D scene (CoppeliaSim in the laptop app).
// The notice board "data", the buttons and the robot loop are a copy of balancebot_app.py,
// the window is a copy of app_window.py.
import { Robot, DriveControl, balance, limit, FALL_ANGLE } from './robot.js';
import { GestureCamera, countOpenFingers, decide, handTilt } from './gestures.js';
import { World, HOUSES } from './world3d.js';
import { BalancePage } from './page_balance.js';
import { GesturePage, GESTURES, SHOW, CAMERA, CARDS, COMMAND_CARD, RULE_CARD } from './page_gestures.js';
import { WIDTH, HEIGHT, NIGHT, INK, SOFT, GREEN, RED, BLUE, ORANGE, CYAN, QUIET, TITLE, COMMAND_COLORS, Smooth, Spring,
         blend, contains, dot, drawHand, easeOut, edgeLight, faded, glass, glow, gradient, loadPictures, noise, putPicture,
         rounded, text } from './draw.js';

const PUSH_FORCE = 5.0, PUSH_TIME = 0.1, WORLD_END = 15.0;
const HAND_HINT = 'Open hand = stop, fist = forward. To turn, tilt the whole forearm.';
const KEYS_HINT = 'The camera is off. Drive with the arrow keys.';
const STEP = { LCS: 0.005, RSP: 0.010 };            // 200 and 100 steps per second, like in the two scenes

// ------------------------------------------------------------------ the notice board
const data = {
  part: 'LCS', balanceOn: true, slowMotion: false, cameraOn: true, key: null, push: false, pushForce: PUSH_FORCE,
  newScene: true, newStart: false,
  time: 0, state: [0, 0, 0, 0], volts: [0, 0], place: [0, 0, 0], history: [], command: 'STOP', reason: 'no gesture',
  seen: null, ready: false, fallen: false, timeFactor: null, message: '', error: false, cameraLive: false,
};
let camera = null;

// ------------------------------------------------------------------ what the buttons do
function chooseLCS() { Object.assign(data, { part: 'LCS', balanceOn: true, slowMotion: false, newScene: true }); stopCamera(); }
function chooseRSP() {
  Object.assign(data, { part: 'RSP', balanceOn: true, slowMotion: false, newScene: true });
  if (data.cameraOn) startCamera();
}
function switchController() {
  data.balanceOn = !data.balanceOn;
  data.message = 'The controller is on.';
  if (data.balanceOn && data.fallen) data.newStart = true;
  if (!data.balanceOn) data.message = 'The motors are off. The robot cannot stand by itself, it falls.';
}
function pushRobot() {
  data.pushForce = -data.pushForce;
  data.push = true;
  data.message = `Push with ${PUSH_FORCE.toFixed(0)} N for ${PUSH_TIME} s.`;
  if (data.balanceOn && !data.fallen) data.message += ' The robot catches itself.';
}
function newStart() { data.newStart = true; }
function extra() {
  if (data.part === 'LCS') { data.slowMotion = !data.slowMotion; data.newStart = true; return; }
  data.cameraOn = !data.cameraOn;
  if (data.cameraOn) { startCamera(); data.message = HAND_HINT; } else { stopCamera(); data.message = KEYS_HINT; }
}
function key(command) { data.key = command; }
const BUTTONS = { LCS: chooseLCS, RSP: chooseRSP, balance: switchController, push: pushRobot, start: newStart, extra, key };

// ------------------------------------------------------------------ camera and command
function startCamera() {
  if (!camera) camera = new GestureCamera(keepHand);
}
function stopCamera() {
  if (camera) { camera.stop(); camera = null; data.seen = null; data.cameraLive = false; }
}
function keepHand(width, height, points, name) {
  if (!points) data.seen = [width, height, null, 'NONE', 0, 0];
  else data.seen = [width, height, points, decide(points, name), countOpenFingers(points), handTilt(points)];
  win.pages.RSP.newPicture(...data.seen);
}
function getCommand() {
  data.cameraLive = !!(camera && camera.running && camera.pictureTime > 0);
  if (data.key !== null) { data.reason = 'keyboard'; return data.key; }
  let gesture = 'NONE';
  if (camera) gesture = camera.getCommand();
  if (gesture === 'NONE') { data.reason = 'no gesture'; return 'STOP'; }
  data.reason = 'hand gesture';
  return gesture;
}
function checkCamera() {
  const problem = data.part === 'RSP' && camera !== null && camera.problem;
  if (problem) data.message = camera.message;
  else if (data.error) data.message = data.cameraOn ? HAND_HINT : KEYS_HINT;
  data.error = problem;
}

// ------------------------------------------------------------------ the robot loop
const robot = new Robot();
let world = null, run = null, loading = false;

function startRun() {
  data.newStart = data.fallen = data.push = data.error = false;
  data.history = [];
  let angle = 1;
  data.message = data.part === 'RSP' && !data.cameraOn ? KEYS_HINT : HAND_HINT;
  if (data.part === 'LCS' && data.balanceOn) { angle = 5; data.message = 'Start with 5 degrees. The controller catches the robot.'; }
  if (!data.balanceOn) { angle = 2; data.message = 'Start with 2 degrees and without controller. The robot falls.'; }
  if (data.part === 'RSP' && camera && camera.problem) { data.message = camera.message; data.error = true; }
  const dt = STEP[data.part];
  robot.start(angle);
  robot.walls = data.part === 'RSP' ? HOUSES : [];
  run = { dt, drive: new DriveControl(dt), count: 0, pushEnd: 0, fallCount: 0, simTime: 0, realTime: 0,
          second: performance.now() / 1000, steps: 0 };
  data.ready = true;
}

async function openScene() {
  data.newScene = false; data.ready = false; data.fallen = false;
  data.message = 'Loading the scene ...';
  data.state = [0, 0, 0, 0]; data.volts = [0, 0]; data.place = [0, 0, 0]; data.time = 0;
  loading = true;
  run = null;
  try {
    await world.open(data.part === 'LCS' ? 'studio' : 'city');
    loading = false;
    startRun();
  } catch (error) {
    loading = false;
    data.message = 'The 3D scene could not be loaded. Please reload the page.';
    data.error = true;
  }
}

function robotStep(realDt) {
  if (data.newScene && !loading) { openScene(); return; }
  if (!run || loading) return;
  if (data.newStart) { startRun(); return; }
  const dt = run.dt;
  run.realTime += Math.min(0.1, realDt) / (data.slowMotion ? 4 : 1);
  let command = data.command;
  while (run.simTime + dt <= run.realTime) {
    run.simTime += dt;
    // 1. PERCEPTION
    const state = robot.readState(dt);
    const [x, speed, theta, thetaDot, heading] = state;
    command = 'STOP';
    if (data.part === 'RSP') command = getCommand();
    // 2. DECISION
    let vLeft, vRight;
    if (data.fallen || !data.balanceOn) vLeft = vRight = 0;
    else if (data.part === 'LCS') vLeft = vRight = balance(x, speed, theta, thetaDot);
    else [vLeft, vRight] = run.drive.voltages(command, state);
    // 3. ACTUATION
    robot.setVoltage(vLeft, vRight);
    if (data.push) {
      data.push = false;
      run.pushEnd = run.count + Math.round(PUSH_TIME / dt);
      world.showPush(robot, data.pushForce);
    }
    robot.force = run.count < run.pushEnd ? data.pushForce : 0;
    robot.step(dt);
    // 4. values for the window
    data.state = [x, speed, theta, thetaDot];
    data.volts = [limit(vLeft), limit(vRight)];
    data.place = [robot.px, robot.py, heading];
    data.command = command;
    data.time = run.count * dt;
    run.count += 1; run.steps += 1;
    if (run.count % Math.round(0.020 / dt) === 1) {
      data.history.push([theta * 180 / Math.PI, data.volts[0]]);
      if (data.history.length > 500) data.history.shift();
    }
    // 5. Is everything fine?
    if (Math.abs(theta) > FALL_ANGLE && !data.fallen) {
      data.fallen = true;
      run.fallCount = run.count;
      data.message = 'The robot has fallen.';
      if (!data.balanceOn) data.message += ' Switch the controller on.';
    }
    if (data.fallen && data.balanceOn && (run.count - run.fallCount) * dt > 3) { data.newStart = true; break; }
    if (Math.hypot(robot.px, robot.py) > WORLD_END) { data.newStart = true; break; }
  }
  if (data.part === 'RSP' && run.simTime === 0) data.command = getCommand();
  const now = performance.now() / 1000;
  if (now - run.second > 1) {
    data.timeFactor = run.steps * dt / (now - run.second);
    run.second = now; run.steps = 0;
    checkCamera();
  }
  world.update(robot, data.part === 'RSP' ? data.command : 'STOP', data.part === 'RSP', realDt);
}

// ------------------------------------------------------------------ the window (app_window.py)
const TABS = { LCS: ['Part 1: balance (LCS)', [496, 14, 220, 40]], RSP: ['Part 2: gestures (RSP)', [716, 14, 220, 40]] };
const TAB_BOX = [492, 10, 448, 48];
const BUTTON_BOXES = Object.fromEntries(['balance', 'push', 'start', 'extra'].map((n, i) => [n, [20 + 233.5 * i, 900, 219.5, 52]]));
const KEYS = { ArrowLeft: 'LEFT', ArrowUp: 'FORWARD', ' ': 'STOP', ArrowDown: 'STOP', ArrowRight: 'RIGHT' };

class AppWindow {
  constructor(canvas) {
    this.canvas = canvas;
    this.p = canvas.getContext('2d');
    this.pages = { LCS: new BalancePage(), RSP: new GesturePage() };
    this.part = 'LCS';
    this.oldPage = null; this.pageAge = 9;
    this.fixed = new Map();
    this.color = CYAN; this.oldColor = CYAN;
    this.colorIn = new Smooth(1, 0.05);
    this.intro = new Smooth(1, 0.15);
    this.closed = new Smooth(0, 0.08); this.turn = new Smooth(0, 0.10);
    this.robotTurn = new Spring(0, 60, 7); this.robotUp = new Spring(0, 60, 9);
    this.pill = new Spring(TABS.LCS[1][0], 320, 27);
    this.hover = Object.fromEntries([...Object.keys(TABS), ...Object.keys(BUTTON_BOXES)].map(n => [n, new Smooth(0, 0.06)]));
    this.press = Object.fromEntries(Object.keys(BUTTON_BOXES).map(n => [n, new Spring(0, 700, 48)]));
    this.switches = { balance: new Spring(1, 420, 26), extra: new Spring(0, 420, 26) };
    this.lampX = new Smooth(480, 0.10); this.lampY = new Smooth(250, 0.10);
    this.mouse = [-1, -1]; this.held = null;
    this.keys = [];
    this.message = ''; this.messageAge = 9;
    this.clock = 0;
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.w = this.canvas.width; this.h = this.canvas.height;
    this.scale = Math.min(this.w / WIDTH, this.h / HEIGHT);
    this.left = (this.w - this.scale * WIDTH) / 2; this.top = (this.h - this.scale * HEIGHT) / 2;
    this.cssScale = dpr;
    this.fixed.clear();
  }

  prepare(p) { p.setTransform(this.scale, 0, 0, this.scale, this.left, this.top); }

  status(d) {
    const [word, small, color] = this.pages[d.part].status(d);
    d.word = word; d.small = small; d.color = color;
    if (color !== this.color) { this.oldColor = this.color; this.color = color; this.colorIn.now = 0; }
  }

  draw(dt) {
    dt = Math.max(0, Math.min(0.05, dt || 0));
    const p = this.p, d = data;
    this.clock += dt;
    if (d.part !== this.part) {
      this.oldPage = document.createElement('canvas');
      this.oldPage.width = this.w; this.oldPage.height = this.h;
      this.oldPage.getContext('2d').drawImage(this.canvas, 0, 0);
      this.pageAge = 0;
      this.pages.LCS.pushForce = null;
      this.part = d.part;
    }
    if (d.message !== this.message) { this.message = d.message; this.messageAge = 0; }
    this.status(d);
    if (d.ready && this.clock > 1.6) this.intro.target = 0;
    const intro = this.intro.step(dt);
    p.setTransform(1, 0, 0, 1, 0, 0);
    if (intro < 0.99) {
      this.drawFixed(p, Math.round(this.colorIn.step(dt, 1) * 10) / 10);
      this.prepare(p);
      this.pages[this.part].draw(p, d, dt);
      this.drawTabs(p, dt);
      this.drawButtons(p, d, dt);
      this.drawMessage(p, d, dt);
      this.drawEdgeLight(p, dt);
      this.drawOldPage(p, dt);
    }
    if (intro > 0.01) this.drawIntro(p, d, dt, intro);
  }

  fixedPicture(part, color) {
    const key = part + color;
    if (!this.fixed.has(key)) {
      const c = document.createElement('canvas');
      c.width = this.w; c.height = this.h;
      const p = c.getContext('2d');
      this.drawBackground(p, color);
      if (part !== 'intro') {
        this.prepare(p);
        this.pages[part].drawFixed(p, color);
        putPicture(p, 'logo.png', 22, 11, 46);
        text(p, 76, 34, 'BalanceBot', 25, INK, 700, 'left', TITLE);
        glass(p, ...TAB_BOX, 24);
        for (const box of Object.values(BUTTON_BOXES)) glass(p, ...box, 18, 1.15);
      }
      this.fixed.set(key, c);
    }
    return this.fixed.get(key);
  }

  drawFixed(p, change) {
    p.setTransform(1, 0, 0, 1, 0, 0);
    p.drawImage(this.fixedPicture(this.part, change === 1 ? this.color : this.oldColor), 0, 0);
    if (change < 1) {
      p.globalAlpha = change;
      p.drawImage(this.fixedPicture(this.part, this.color), 0, 0);
      p.globalAlpha = 1;
    }
  }

  drawBackground(p, color) {
    const w = this.w, h = this.h;
    p.fillStyle = gradient(p, 0, 0, 0, h, '#0C1329', '#080D1D', '#050812');
    p.fillRect(0, 0, w, h);
    glow(p, 0.50 * w, 0.24 * h, 0.58 * w, color, 0.26);
    glow(p, 0.06 * w, 0.86 * h, 0.52 * w, '#5B4BFF', 0.24);
    glow(p, 0.98 * w, 0.70 * h, 0.46 * w, '#12B5D6', 0.15);
    p.fillStyle = p.createPattern(noise(), 'repeat');
    p.fillRect(0, 0, w, h);
  }

  drawEdgeLight(p, dt) {
    const hand = this.pages.RSP.hand;
    if (this.part !== 'RSP' || !hand) return;
    let boxes = [[TAB_BOX, 24], [CAMERA, 22], [COMMAND_CARD, 22], [RULE_CARD, 22]];
    boxes = boxes.concat(Object.entries(CARDS).filter(([n]) => n !== data.command).map(([, b]) => [b, 22]));
    edgeLight(p, this.lampX.step(dt, hand[9][0]), this.lampY.step(dt, hand[9][1]), this.color, boxes);
  }

  drawOldPage(p, dt) {
    this.pageAge += dt;
    if (this.pageAge < 0.3 && this.oldPage) {
      p.save();
      p.setTransform(1, 0, 0, 1, 0, 0);
      p.globalAlpha = (1 - this.pageAge / 0.3) ** 3;
      p.drawImage(this.oldPage, 0, 0);
      p.restore();
    }
  }

  drawTabs(p, dt) {
    const x = this.pill.step(dt, TABS[this.part][1][0]);
    rounded(p, x, 14, 220, 40, 20, gradient(p, 0, 14, 0, 54, '#FFFFFF', '#D5DFF5'));
    for (const [name, [words, box]] of Object.entries(TABS)) {
      const light = this.hover[name].step(dt, contains(box, ...this.mouse) ? 1 : 0);
      const chosen = Math.max(0, 1 - Math.abs(x - box[0]) / 150);
      const ink = blend(blend(SOFT, INK, Math.round(light * 10) / 10), NIGHT, Math.round(chosen * 10) / 10);
      text(p, box[0] + box[2] / 2, 34, words, 17, ink, 700, 'center');
    }
  }

  drawButtons(p, d, dt) {
    const [extraWords, extraOn] = this.part === 'LCS' ? ['Slow motion', d.slowMotion] : ['Camera', d.cameraOn];
    const looks = { balance: ['Controller', d.balanceOn], push: ['Push the robot', null], start: ['New start', null], extra: [extraWords, extraOn] };
    for (const [name, [words0, on]] of Object.entries(looks)) {
      let words = words0;
      const box = BUTTON_BOXES[name];
      const [bx, by, bw, bh] = box;
      const light = this.hover[name].step(dt, contains(box, ...this.mouse) ? 1 : 0);
      const down = this.press[name].step(dt, this.held === name ? 1 : 0);
      p.save();
      p.translate(bx + bw / 2, by + bh / 2);
      p.scale(1 - 0.03 * down, 1 - 0.03 * down);
      p.translate(-(bx + bw / 2), -(by + bh / 2));
      if (light > 0.01) {
        p.save();
        p.beginPath(); p.rect(bx, by, bw, bh); p.clip();
        glow(p, this.mouse[0], this.mouse[1], 110, d.color, 0.45 * light);
        p.restore();
        rounded(p, bx + 0.5, by + 0.5, bw - 1, bh - 1, 18, faded('#FFFFFF', 0.05 * light), faded(d.color, 0.8 * light), 1.4);
      }
      const x = bx + 14, y = by + bh / 2;
      if (on === null) putPicture(p, `icon_${name}.png`, x + 9, y - 13, 26);
      else {
        this.drawSwitch(p, x, y, this.switches[name].step(dt, on ? 1 : 0));
        words += on ? ' ON' : ' OFF';
      }
      text(p, x + 50, y, words, 17, INK, 700);
      p.restore();
    }
  }

  drawSwitch(p, x, y, place) {
    const on = Math.round(Math.max(0, Math.min(1, place)) * 10) / 10;
    if (on) glow(p, x + 20, y, 34, GREEN, 0.55 * on);
    rounded(p, x, y - 11, 40, 22, 11, blend('#3A4563', GREEN, on));
    dot(p, x + 11 + 18 * place, y, 8, '#FFFFFF');
  }

  drawMessage(p, d, dt) {
    this.messageAge += dt;
    const come = Math.min(1, this.messageAge / 0.25);
    const color = d.error ? RED : d.color;
    const y = 970 + 8 * (1 - come);
    const before = p.globalAlpha;
    p.globalAlpha = before * come;
    glow(p, 32, y, 14, color, 0.8);
    dot(p, 32, y, 4, color);
    text(p, 46, y, this.message, 17, d.error ? '#FF9AA8' : INK, 600);
    p.globalAlpha = before;
    if (this.part === 'RSP' && d.cameraOn && !d.error) text(p, 936, 970, 'or hold an arrow key', 16, SOFT, 500, 'right');
  }

  drawIntro(p, d, dt, light) {
    const t = this.clock;
    p.save();
    p.setTransform(1, 0, 0, 1, 0, 0);
    p.globalAlpha = light;
    p.drawImage(this.fixedPicture('intro', CYAN), 0, 0);
    this.prepare(p);
    const big = 1 + 0.12 * (1 - light);
    p.translate(480, 430); p.scale(big, big); p.translate(-480, -430);
    const come = easeOut(t / 0.8);
    for (let i = 0; i < 3; i++) {
      const grow = (t / 3 + i / 3) % 1;
      p.beginPath();
      p.ellipse(378, 600, 120 + 240 * grow, 34 + 68 * grow, 0, 0, 2 * Math.PI);
      p.strokeStyle = faded(CYAN, 0.5 * (1 - grow) * come); p.lineWidth = 2; p.stroke();
    }
    const command = SHOW[Math.floor(Math.max(0, t) / 1.5) % 4];
    const color = COMMAND_COLORS[command];
    const [film, gesture, closed, turn] = GESTURES[command];
    p.globalAlpha = light * come;
    glow(p, 370, 400, 320, color, 0.35);
    p.save();
    p.translate(370, 640);
    p.rotate(this.robotTurn.step(dt, turn / 4) * Math.PI / 180);
    const size = 1 + 0.07 * this.robotUp.step(dt, command === 'FORWARD' ? 1 : 0);
    p.scale(size, size);
    putPicture(p, 'robot_hero.png', -195, -500 + 30 * (1 - come), 390);
    p.restore();
    glow(p, 730, 380, 190, color, 0.35);
    drawHand(p, film, 730, 380, 230, this.closed.step(dt, closed), this.turn.step(dt, turn));
    text(p, 730, 530, command, 30, ['#FFFFFF', color], 800, 'center', TITLE);
    text(p, 730, 564, gesture, 17, SOFT, 500, 'center');
    text(p, 480, 762, 'BalanceBot', 62, INK, 700, 'center', TITLE);
    text(p, 480, 812, 'It balances by itself. You drive it with your hand.', 19, SOFT, 500, 'center');
    const error = d.error;
    let full = 0.9 * (1 - Math.exp(-t / 3));
    if (light < 0.99) full = 1;
    rounded(p, 340, 862, 280, 4, 2, faded('#FFFFFF', 0.10));
    if (!error) {
      rounded(p, 340, 862, Math.max(4, 280 * full), 4, 2, CYAN);
      glow(p, 340 + 280 * full, 864, 30, CYAN, 0.8);
    }
    text(p, 480, 894, d.ready ? 'Ready.' : (d.message === 'Loading the scene ...' ? 'The 3D scene is loading ...' : d.message), 17,
         error ? '#FF9AA8' : INK, 600, 'center');
    p.restore();
  }

  // -------------------------------------------------------------- mouse and keyboard
  place(event) {
    const r = this.canvas.getBoundingClientRect();
    const x = (event.clientX - r.left) * this.cssScale, y = (event.clientY - r.top) * this.cssScale;
    return [(x - this.left) / this.scale, (y - this.top) / this.scale];
  }
  find([x, y]) {
    if (this.intro.now > 0.5) return null;
    const boxes = { ...BUTTON_BOXES, LCS: TABS.LCS[1], RSP: TABS.RSP[1] };
    if (this.part === 'RSP') Object.assign(boxes, CARDS);
    for (const [name, box] of Object.entries(boxes)) if (contains(box, x, y)) return name;
    return null;
  }
  send(name, ...values) { BUTTONS[name](...values); }
  listen() {
    const c = this.canvas;
    c.addEventListener('pointermove', e => {
      this.mouse = this.place(e);
      c.style.cursor = this.find(this.mouse) ? 'pointer' : 'default';
    });
    c.addEventListener('pointerdown', e => {
      this.mouse = this.place(e);
      const name = this.find(this.mouse);
      if (!name || e.button !== 0) return;
      c.setPointerCapture(e.pointerId);
      this.held = name;
      if (name in GESTURES) this.send('key', name);
      else this.send(name);
    });
    const release = () => {
      if (this.held in GESTURES) this.send('key', null);
      this.held = null;
    };
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', release);
    c.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.mouse = [-1, -1]; });
    window.addEventListener('keydown', e => {
      if (e.key in KEYS) {
        e.preventDefault();
        if (e.repeat) return;
        this.keys.push(e.key);
        this.send('key', KEYS[e.key]);
      }
    });
    window.addEventListener('keyup', e => {
      if (e.key in KEYS && this.keys.includes(e.key)) {
        this.keys = this.keys.filter(k => k !== e.key);
        this.send('key', this.keys.length ? KEYS[this.keys[this.keys.length - 1]] : null);
      }
    });
    window.addEventListener('blur', () => { this.keys = []; this.send('key', null); });
  }
}

// ------------------------------------------------------------------ start
let win;
async function main() {
  await document.fonts.load('700 20px Sora');
  await Promise.all(['500 20px Manrope', '700 20px Manrope', '800 20px Sora', '600 20px Sora'].map(f => document.fonts.load(f)));
  await loadPictures(['hand_blue.png', 'hand_green.png', 'hand_off.png', 'hand_orange.png', 'hand_red.png', 'icon_push.png',
    'icon_start.png', 'light.png', 'logo.png', 'robot_aura.png', 'robot_body.png', 'robot_hero.png', 'robot_wheel.png']);
  win = new AppWindow(document.getElementById('app'));
  win.listen();
  world = new World(document.getElementById('world'));
  const resize = () => { win.resize(); world.resize(); };
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(document.getElementById('world'));
  let last = performance.now();
  const paint = dt => {
    robotStep(dt);
    win.pages.RSP.video = camera ? camera.video : null;
    data.cameraLive = !!(camera && camera.running && camera.pictureTime > 0);
    win.draw(dt);
    world.render();
  };
  let problems = 0;
  const frame = () => {
    const now = performance.now();                       // the frame time of the browser can be older than "last"
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    try { paint(dt); problems = 0; }
    catch (error) {
      console.error(error);
      if (++problems === 30) showProblem(error);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.balancebot = { data, robot, paint, buttons: BUTTONS };       // for testing in the browser console
}
function showProblem(error) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:560px;padding:10px 14px;border-radius:10px;' +
    'background:#3a0d16;color:#ffd5dc;font:13px/1.4 monospace;z-index:9;white-space:pre-wrap';
  box.textContent = 'The demo has a problem. Please reload the page.\n' + String(error && (error.stack || error)).slice(0, 600);
  document.body.appendChild(box);
}
main().catch(showProblem);
