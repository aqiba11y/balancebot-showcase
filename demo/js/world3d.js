// world3d.js - the right half of the screen: our two CoppeliaSim scenes, exported to glTF, drawn with three.js.
// The camera, the lights, the lamps and the push arrow work like view.py and world.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { R_WHEEL, Y_WHEEL } from './robot.js';

THREE.ColorManagement.enabled = false;           // old OpenGL colours, like CoppeliaSim

const PICTURE_TIME = 0.030;
const WHITE = [1, 0.97, 0.85], RED = [1, 0.05, 0.05], DARK_RED = [0.45, 0.02, 0.02], ORANGE = [1, 0.45, 0];
const SCENES = {
  studio: { eye: [-0.34, -1.00, 0.38], target: [0.03, 0, 0.10], angle: 42,
            skyTop: [168, 184, 204], skyLow: [250, 251, 253], sun: 0.55, fill: 0.25, ambient: 0.45 },
  city: { eye: [-1.05, 0, 0.66], target: [0.55, 0, 0.10], angle: 60,
          skyTop: [116, 178, 238], skyLow: [252, 254, 255], sun: 0.62, fill: 0.25, ambient: 0.68 },
};
// houses of world.py: the robot cannot drive through them (x, y, width, depth)
export const HOUSES = [[0.40, -1.42, 0.95, 0.70], [1.50, -1.45, 0.80, 0.75], [2.62, -1.42, 1.00, 0.70], [3.75, -1.45, 0.85, 0.75],
  [4.93, 0.75, 0.55, 0.90], [4.93, 2.05, 0.55, 1.00], [4.93, 3.35, 0.55, 0.90], [3.10, 5.45, 1.00, 0.60],
  [1.70, 5.45, 1.10, 0.60], [0.20, 5.45, 1.00, 0.60]].map(([x, y, w, d]) => [x - w / 2, y - d / 2, x + w / 2, y + d / 2]);

const loader = new GLTFLoader();
const cache = {};
function loadScene(name) {
  if (!cache[name]) cache[name] = loader.loadAsync(`scenes/${name}.glb`);
  return cache[name];
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const q = c.getContext('2d');
  const img = q.createImageData(96, 96);
  for (let j = 0; j < 96; j++) for (let i = 0; i < 96; i++) {
    const x = -1 + 2 * i / 95, y = -1 + 2 * j / 95;
    const a = 190 * Math.max(0, 1 - Math.hypot(x, y)) ** 0.8;
    img.data[4 * (j * 96 + i) + 3] = a;
  }
  q.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  return t;
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.01, 200);
    this.camera.up.set(0, 0, 1);
    this.scene = null;
    this.name = null;
    this.angle = 0;
    this.sinceRender = 0;
    this.blinkClock = 0;
    this.arrowUntil = 0;
  }

  async open(name) {
    const gltf = await loadScene(name);
    const setup = SCENES[name];
    this.name = name;
    const scene = new THREE.Scene();
    const root = gltf.scene.clone(true);
    scene.add(root);
    root.updateMatrixWorld(true);

    // materials: lit like OpenGL. Pictures that "ignore light" (ground, labels) stay flat.
    const parts = {};
    root.traverse(o => {
      const base = (o.name || '').split('__')[0];
      if (o.isCamera) o.visible = false;
      if (!o.isMesh) { if (o.name) parts[o.name] = o; return; }
      parts[o.name] = o;
      const m = o.material;
      const flat = base === 'Ground' || base === 'FarGround' || (m.map && base === 'shape');
      let mat;
      if (flat) mat = new THREE.MeshBasicMaterial({ map: m.map, color: m.color.clone(), side: THREE.DoubleSide });
      else mat = new THREE.MeshPhongMaterial({ color: m.color.clone(), map: m.map || null, emissive: m.emissive.clone(),
                                               specular: new THREE.Color(0.06, 0.06, 0.06), shininess: 30, side: THREE.DoubleSide });
      if (m.transparent || m.opacity < 1) { mat.transparent = true; mat.opacity = m.opacity; }
      if (mat.map) { mat.map.colorSpace = THREE.NoColorSpace; mat.map.anisotropy = 8; mat.color.setRGB(1, 1, 1); }
      if (base === 'Ground' || base === 'FarGround') mat.color.setRGB(1, 1, 1);
      o.material = mat;
    });

    // the robot: body (leans and turns) and two wheels (they roll)
    const top = root.getObjectByName('Root_node') || root;
    top.rotation.set(0, 0, 0);                                      // keep the CoppeliaSim directions: Z is up
    top.updateMatrixWorld(true);
    const body = new THREE.Group();
    const wheels = [];
    const findAll = prefix => Object.entries(parts).filter(([n]) => n.split('__')[0] === prefix).map(([, o]) => o)
      .filter(o => o.parent === top);
    for (const prefix of ['looks', 'plates', 'leftLamp', 'rightLamp', 'leftRear', 'rightRear']) {
      for (const o of findAll(prefix)) { top.remove(o); o.position.set(0, 0, 0); body.add(o); }
    }
    for (const o of findAll('tyreAndRim')) {
      const wheel = new THREE.Group();
      wheel.position.set(0, o.position.y > 0 ? Y_WHEEL : -Y_WHEEL, 0);
      top.remove(o); o.position.set(0, 0, 0); wheel.add(o);
      wheel.userData.left = o.position.y >= 0 && wheel.position.y > 0;
      body.add(wheel); wheels.push(wheel);
    }
    scene.add(body);
    this.lamps = ['leftLamp', 'rightLamp', 'leftRear', 'rightRear'].map(n => body.children.find(o => o.name.split('__')[0] === n))
      .map(o => {
        let mesh = null;
        o.traverse(m => { if (m.isMesh && !mesh) mesh = m; });
        if (mesh) mesh.material = mesh.material.clone();
        return mesh;
      });
    this.colours = [null, null, null, null];

    // the camera rig: camera and the soft shadow of the robot ride on it
    const rig = new THREE.Group();
    scene.add(rig);
    const shadowOld = findAll('RobotShadow')[0];
    if (shadowOld) top.remove(shadowOld);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.39),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    shadow.position.set(0.01, 0.005, 0.002);
    rig.add(shadow);

    // the push arrow: red, hidden until a push (build_push_arrow in build_scenes.py)
    const red = new THREE.MeshPhongMaterial({ color: new THREE.Color(235 / 255, 50 / 255, 45 / 255),
                                              emissive: new THREE.Color(0.5 * 235 / 255, 0.5 * 50 / 255, 0.5 * 45 / 255) });
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.10, 16), red);
    shaft.rotation.z = -Math.PI / 2; shaft.position.x = -0.10;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.0225, 0.05, 20), red);
    head.rotation.z = -Math.PI / 2; head.position.x = -0.025;
    arrow.add(shaft, head);
    arrow.visible = false;
    scene.add(arrow);

    // light: one sun from behind on the right, one weak light from the left, and ambient light
    const k = Math.PI;                                              // three.js light units -> old OpenGL light
    scene.add(new THREE.AmbientLight(0xffffff, setup.ambient * k));
    const sun = new THREE.DirectionalLight(0xffffff, setup.sun * k);
    sun.position.set(-3, -2.5, 3.3);
    const fill = new THREE.DirectionalLight(0xffffff, setup.fill * k);
    fill.position.set(1, 3, 1);
    scene.add(sun, fill);

    const [t, b] = [setup.skyTop, setup.skyLow].map(c => `rgb(${c.join(',')})`);
    this.canvas.style.background = `linear-gradient(${t}, ${b})`;

    Object.assign(this, { scene, body, wheels, rig, arrow, setup, root });
    this.angle = 0;
    this.camera.fov = setup.angle;
    this.arrowUntil = 0;
    this.resize();
    return this;
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // CoppeliaSim: the view angle is for the bigger side of the picture
    const angle = (this.setup ? this.setup.angle : 42) * Math.PI / 180;
    this.camera.fov = w > h ? 2 * Math.atan(Math.tan(angle / 2) * h / w) * 180 / Math.PI : angle * 180 / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  // view.update(): the camera follows the robot, the lamps show the command
  update(robot, command, cameraTurns, dt) {
    if (!this.scene) return;
    this.body.position.set(robot.px, robot.py, R_WHEEL);
    this.body.rotation.set(0, 0, 0);
    this.body.rotateZ(robot.heading);
    this.body.rotateY(robot.theta);
    for (const wheel of this.wheels) {
      const angle = wheel.position.y > 0 ? robot.wheelL : robot.wheelR;
      wheel.rotation.set(0, angle - robot.theta, 0);
    }
    if (cameraTurns) {
      const difference = Math.atan2(Math.sin(robot.heading - this.angle), Math.cos(robot.heading - this.angle));
      this.angle += (1 - Math.pow(1 - 0.07, dt / PICTURE_TIME)) * difference;
    }
    this.rig.position.set(robot.px, robot.py, 0);
    this.rig.rotation.set(0, 0, this.angle);
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const turn = ([x, y, z]) => new THREE.Vector3(robot.px + c * x - s * y, robot.py + s * x + c * y, z);
    this.camera.position.copy(turn(this.setup.eye));
    this.camera.lookAt(turn(this.setup.target));
    this.blinkClock += dt;
    this.setLamps(command);
    if (this.arrowUntil && this.blinkClock > this.arrowUntil) { this.arrowUntil = 0; this.arrow.visible = false; }
  }

  setLamps(command) {
    const rear = command === 'FORWARD' ? DARK_RED : RED;
    const wanted = [WHITE, WHITE, rear, rear];
    const blinkOn = this.blinkClock % 0.7 < 0.4;
    if ((command === 'LEFT' || command === 'RIGHT') && blinkOn) {
      const side = command === 'LEFT' ? 0 : 1;
      wanted[side] = wanted[side + 2] = ORANGE;
    }
    wanted.forEach((w, i) => {
      if (w !== this.colours[i] && this.lamps[i]) {
        this.colours[i] = w;
        this.lamps[i].material.color.setRGB(...w);
        this.lamps[i].material.emissive.setRGB(...w);
      }
    });
  }

  // view.show_push(): the red arrow for half a second next to the robot
  showPush(robot, force) {
    let angle = robot.heading;
    if (force < 0) angle += Math.PI;
    const x = robot.px - 0.09 * Math.cos(angle), y = robot.py - 0.09 * Math.sin(angle);
    this.arrow.position.set(x, y, 0.12);
    this.arrow.rotation.set(0, 0, angle);
    this.arrow.visible = true;
    this.arrowUntil = this.blinkClock + 0.5;
  }

  render() {
    if (this.scene) this.renderer.render(this.scene, this.camera);
  }
}
