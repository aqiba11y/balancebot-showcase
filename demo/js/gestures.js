// gestures.js - four hand gestures from the laptop camera. The same rules as gestures.py.
//
//     open hand, upright      -> STOP        open hand, tilted right -> RIGHT
//     closed fist             -> FORWARD     open hand, tilted left  -> LEFT
//     no hand, or two fingers -> NONE        (the robot stops, too)
//
// MediaPipe finds the 21 points of the hand. In the laptop app this is the Python MediaPipe,
// here it is the MediaPipe of Google for the browser. Everything after the 21 points is our own code.

const WRIST = 0, MIDDLE_BASE = 9;
const TIPS = [8, 12, 16, 20], JOINTS = [6, 10, 14, 18];

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function countOpenFingers(points) {
  let count = 0;
  for (let i = 0; i < 4; i++) {
    if (distance(points[WRIST], points[TIPS[i]]) > 1.1 * distance(points[WRIST], points[JOINTS[i]])) count += 1;
  }
  return count;
}

export function handTilt(points) {
  const right = points[MIDDLE_BASE][0] - points[WRIST][0];
  const up = points[WRIST][1] - points[MIDDLE_BASE][1];
  return Math.atan2(right, up) * 180 / Math.PI;
}

export function decide(points, last) {
  const tilt = handTilt(points);
  if (Math.abs(tilt) > 90) return 'NONE';
  const fingers = countOpenFingers(points);
  if (fingers <= 1) return 'FORWARD';
  if (fingers === 2) return 'NONE';
  if (tilt > 25) return 'RIGHT';
  if (tilt < -25) return 'LEFT';
  if (last === 'RIGHT' && tilt > 15) return 'RIGHT';
  if (last === 'LEFT' && tilt < -15) return 'LEFT';
  return 'STOP';
}

class Steady {
  constructor() { this.last = []; this.winner = 'NONE'; }
  add(name) {
    this.last.push(name);
    if (this.last.length > 5) this.last.shift();
    if (this.last.filter(n => n === name).length >= 3) this.winner = name;
    return this.winner;
  }
}

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
let landmarkerPromise = null;

async function makeLandmarker() {
  const vision = await import(`${VISION}/vision_bundle.mjs`);
  const files = await vision.FilesetResolver.forVisionTasks(`${VISION}/wasm`);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { return await vision.HandLandmarker.createFromOptions(files, options('GPU')); }
  catch (e) { return await vision.HandLandmarker.createFromOptions(files, options('CPU')); }
}

// GestureCamera: reads the camera all the time. The robot loop only asks getCommand().
export class GestureCamera {
  constructor(onPicture) {
    this.onPicture = onPicture;              // called after every camera picture (like keep_hand in the app)
    this.gesture = 'NONE';
    this.pictureTime = 0;
    this.message = 'Camera is starting ...';
    this.problem = false;
    this.running = true;
    this.video = document.createElement('video');
    this.video.muted = true; this.video.playsInline = true;
    this.steady = new Steady();
    this.lastVideoTime = -1;
    this.start();
  }

  getCommand() {
    if (performance.now() / 1000 - this.pictureTime > 0.5) return 'NONE';
    return this.gesture;
  }

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
      if (!this.running) return this.release();
      this.video.srcObject = this.stream;
      await this.video.play();
      this.message = 'Loading the hand finder ...';
      landmarkerPromise = landmarkerPromise || makeLandmarker();
      this.finder = await landmarkerPromise;
      if (!this.running) return this.release();
      this.message = 'Camera is ready.';
      this.work();
    } catch (error) {
      landmarkerPromise = null;
      this.problem = true;
      this.message = error && error.name === 'NotAllowedError'
        ? 'The browser may not use the camera. Allow the camera, or drive with the arrow keys.'
        : 'No camera picture. Is the camera switched on? Then start the camera again.';
      this.running = false;
      this.release();
    }
  }

  work() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const width = v.videoWidth, height = v.videoHeight;
      const result = this.finder.detectForVideo(v, performance.now());
      let points = null, name = 'NONE';
      if (result.landmarks && result.landmarks.length) {
        // like a mirror (cv2.flip in the app): my right is right
        points = result.landmarks[0].map(l => [(1 - l.x) * width, l.y * height]);
        name = decide(points, this.gesture);
      }
      this.gesture = this.steady.add(name);
      this.pictureTime = performance.now() / 1000;
      if (this.onPicture) this.onPicture(width, height, points, this.gesture);
    }
    this.frame = requestAnimationFrame(() => this.work());
  }

  release() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.gesture = 'NONE';
    this.release();
  }
}
