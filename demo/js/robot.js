// robot.js - the BalanceBot in the browser: the same numbers, the same controller as our Python app.
//
// In the laptop app CoppeliaSim (MuJoCo) moves the robot. In the browser this file does it:
// a wheeled inverted pendulum with the masses, inertias and motor numbers of build_robot.py.
// The controller (balance, DriveControl) is a line-by-line copy of controller.py.
//
// Units: metre, second, radian, volt, newton.  theta: 0 = upright, plus = leans forward.

// ---------- numbers from our LCS report (build_robot.py) ----------
export const R_WHEEL = 0.0425;
const W_WHEEL = 0.020;
export const Y_WHEEL = 0.095;
const M_WHEEL = 0.050;
const I_WHEEL = 5.381e-5;
const M_BODY = 0.85453;
const L_BODY = 0.076674;
const I_PITCH = 0.0048073;
const I_YAW = 0.0024;
const RA = 5.0, KT = 0.2355063, KE = 0.3226114, B = 0.001387708, JR = 0.0009;
const DAMPING = KT * KE / RA + B;               // back-EMF + friction, like the joint damping in CoppeliaSim
const G = 9.81;

// ---------- robot.py ----------
export const V_MAX = 11.1;
export const TORQUE_PER_VOLT = 0.0471;
export const FALL_ANGLE = 35 * Math.PI / 180;
const GROUND_ANGLE = 1.527;                     // here the top plate touches the floor (about 87.5 degrees)

// ---------- controller.py ----------
export const K = [-1.078, -20.923, -116.310, -7.636];
export const COMMANDS = {
  STOP: [0.00, 0], FORWARD: [0.35, 0], LEFT: [0.00, 60], RIGHT: [0.00, -60], NONE: [0.00, 0],
};
const T_DRIVE = 0.30, T_TURN = 0.15, VOLT_PER_SPEED = 8.28, LEAN_PER_ACC = 0.155, K_HEADING = 5.0, LEASH = 0.10;

export function limit(v) { return Math.max(-V_MAX, Math.min(V_MAX, v)); }

export function balance(x, speed, theta, thetaDot) {
  return -(K[0] * x + K[1] * speed + K[2] * theta + K[3] * thetaDot);
}

function soft(old, wanted, T, dt) { return old + (wanted - old) * dt / T; }

function remainder(a, b) { return a - b * Math.round(a / b); }   // Python math.remainder

export class DriveControl {
  constructor(dt) { this.dt = dt; this.reset(); }
  reset() {
    this.ramp = 0; this.targetSpeed = 0; this.targetX = 0;
    this.targetTurn = 0; this.targetHeading = 0; this.fallen = false;
  }
  voltages(command, state) {
    const [x, speed, theta, thetaDot, heading] = state;
    if (Math.abs(theta) > FALL_ANGLE) this.fallen = true;
    if (this.fallen) return [0, 0];
    let [wantedSpeed, wantedTurn] = COMMANDS[command];
    wantedTurn = wantedTurn * Math.PI / 180;
    const dt = this.dt;
    this.ramp = soft(this.ramp, wantedSpeed, T_DRIVE, dt);
    const newSpeed = soft(this.targetSpeed, this.ramp, T_DRIVE, dt);
    const acceleration = (newSpeed - this.targetSpeed) / dt;
    this.targetSpeed = newSpeed;
    this.targetX = this.targetX + this.targetSpeed * dt;
    this.targetX = Math.max(x - LEASH, Math.min(x + LEASH, this.targetX));
    const targetLean = LEAN_PER_ACC * acceleration;
    let Va = balance(x - this.targetX, speed - this.targetSpeed, theta - targetLean, thetaDot);
    Va = Va + VOLT_PER_SPEED * this.targetSpeed;
    this.targetTurn = soft(this.targetTurn, wantedTurn, T_TURN, dt);
    this.targetHeading = this.targetHeading + this.targetTurn * dt;
    const error = remainder(this.targetHeading - heading, 2 * Math.PI);
    const vTurn = VOLT_PER_SPEED * Y_WHEEL * this.targetTurn + K_HEADING * error;
    return [Va - vTurn, Va + vTurn];
  }
}

// ---------- the physics (what CoppeliaSim does in the laptop app) ----------
const I_SIDE = I_WHEEL / 2 + M_WHEEL * W_WHEEL ** 2 / 12;
const A11 = M_BODY + 2 * M_WHEEL + 2 * (I_WHEEL + JR) / R_WHEEL ** 2;
const A22 = I_PITCH + M_BODY * L_BODY ** 2 + 2 * JR;
const I_Z = I_YAW + 2 * (I_SIDE + M_WHEEL * Y_WHEEL ** 2) + 2 * (I_WHEEL + JR) * (Y_WHEEL / R_WHEEL) ** 2;

export class Robot {
  constructor() { this.walls = []; this.start(0); }

  // robot.start(): put the robot at its start place, leaning by tiltDeg
  start(tiltDeg) {
    this.px = 0; this.py = 0;              // place on the floor
    this.v = 0;                            // driving speed
    this.theta = tiltDeg * Math.PI / 180; this.thetaDot = 0;
    this.heading = 0; this.headingDot = 0;
    this.travel = 0;                       // how far the axle has rolled (for the wheel pictures)
    this.wheelL = 0; this.wheelR = 0;      // wheel angles [rad]
    this.vL = 0; this.vR = 0;              // motor voltages
    this.force = 0;                        // push force along the heading [N]
    this.x = 0;                            // the sensor "distance" of read_state()
    this.onFloor = false;
    this.t = 0;
  }

  setVoltage(vLeft, vRight) { this.vL = limit(vLeft); this.vR = limit(vRight); }

  derivatives(s) {
    const [v, theta, thetaDot, , headingDot] = s;
    const kL = TORQUE_PER_VOLT * this.vL, kR = TORQUE_PER_VOLT * this.vR;
    const alphaDot = v / R_WHEEL - thetaDot;                        // motor speed (wheel against body)
    const sumTorque = kL + kR - 2 * DAMPING * alphaDot;
    const diffTorque = kR - kL - DAMPING * 2 * Y_WHEEL * headingDot / R_WHEEL;
    const s1 = Math.sin(theta), c1 = Math.cos(theta);
    const a12 = M_BODY * L_BODY * c1 - 2 * JR / R_WHEEL;
    const qx = sumTorque / R_WHEEL + M_BODY * L_BODY * thetaDot ** 2 * s1 + this.force;
    const qt = -sumTorque + M_BODY * G * L_BODY * s1 + this.force * L_BODY * c1;
    const det = A11 * A22 - a12 * a12;
    const vDot = (A22 * qx - a12 * qt) / det;
    const thetaDDot = (A11 * qt - a12 * qx) / det;
    const headingDDot = diffTorque * Y_WHEEL / R_WHEEL / I_Z;
    return [vDot, thetaDot, thetaDDot, headingDot, headingDDot];
  }

  // one step of the simulation (dt = 5 ms or 10 ms), done in small pieces of 1 ms (Runge-Kutta)
  step(dt) {
    const pieces = Math.max(1, Math.round(dt / 0.001));
    const h = dt / pieces;
    for (let k = 0; k < pieces; k++) this.piece(h);
    this.t += dt;
  }

  piece(h) {
    let s = [this.v, this.theta, this.thetaDot, this.heading, this.headingDot];
    if (this.onFloor) {                                          // lying on the floor: it slides to rest
      this.v *= Math.exp(-h * 9);
      this.headingDot *= Math.exp(-h * 9);
      this.move(h);
      return;
    }
    const d1 = this.derivatives(s);
    const s2 = s.map((x, i) => x + h / 2 * d1[i]);
    const d2 = this.derivatives(s2);
    const s3 = s.map((x, i) => x + h / 2 * d2[i]);
    const d3 = this.derivatives(s3);
    const s4 = s.map((x, i) => x + h * d3[i]);
    const d4 = this.derivatives(s4);
    s = s.map((x, i) => x + h / 6 * (d1[i] + 2 * d2[i] + 2 * d3[i] + d4[i]));
    [this.v, this.theta, this.thetaDot, this.heading, this.headingDot] = s;
    if (Math.abs(this.theta) >= GROUND_ANGLE) {                  // the body hits the floor
      this.theta = Math.sign(this.theta) * GROUND_ANGLE;
      this.thetaDot = 0;
      this.onFloor = true;
    }
    this.move(h);
  }

  move(h) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    let nx = this.px + this.v * c * h, ny = this.py + this.v * s * h;
    for (const [x1, y1, x2, y2] of this.walls) {                // houses: the robot cannot drive through them
      const r = 0.11;
      if (nx > x1 - r && nx < x2 + r && ny > y1 - r && ny < y2 + r) {
        nx = this.px; ny = this.py;
        this.v = 0;
      }
    }
    this.px = nx; this.py = ny;
    this.travel += this.v * h;
    this.wheelL = (this.travel - Y_WHEEL * this.heading) / R_WHEEL;
    this.wheelR = (this.travel + Y_WHEEL * this.heading) / R_WHEEL;
  }

  // read_state(): x, speed, theta, theta_dot, heading. x is the distance: speed * time, added up
  readState(dt) {
    this.x = this.x + this.v * dt;
    return [this.x, this.v, this.theta, this.thetaDot, this.heading];
  }
}
