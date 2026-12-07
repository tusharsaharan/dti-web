const SAMPLE_INTERVAL_MS = 150;
const CALIBRATION_MS = 1_350;
const vendor = (path) => new URL(`./vendor/${path}`, import.meta.url).href;
const unknown = (source, detail) => ({ state: 'unknown', detail, source });

async function mediaStream(constraints) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera and microphone need HTTPS or localhost.');
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}

function median(values) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.floor(ordered.length / 2)];
}

function eyeGeometry(iris, outer, inner, top, bottom) {
  if (![iris, outer, inner, top, bottom].every(Boolean)) return null;
  const minX = Math.min(outer.x, inner.x);
  const width = Math.abs(outer.x - inner.x);
  const height = bottom.y - top.y;
  if (width < 0.012 || height < 0.001 || height / width < 0.12) return null;
  return { x: 2 * (iris.x - minX) / width - 1, y: 2 * (iris.y - top.y) / height - 1 };
}

// The eye boxes, head ratios and blendshape signs follow the existing legacy
// browser tracker in legacy/web/lib/features.ts and classifier.ts.
function gazeFeatures(result) {
  const faces = result.faceLandmarks;
  if (faces?.length !== 1 || faces[0].length < 478) return null;
  const face = faces[0];
  const scores = Object.fromEntries(
    (result.faceBlendshapes?.[0]?.categories ?? []).map(({ categoryName, score }) => [categoryName, score]),
  );
  if (Math.max(scores.eyeBlinkLeft ?? 0, scores.eyeBlinkRight ?? 0) > 0.55) return null;
  const left = eyeGeometry(face[468], face[33], face[133], face[159], face[145]);
  const right = eyeGeometry(face[473], face[263], face[362], face[386], face[374]);
  if (!left || !right) return null;
  const centerX = (face[133].x + face[362].x) / 2;
  const centerY = (face[133].y + face[362].y) / 2;
  const span = Math.abs(face[263].x - face[33].x);
  const chinSpan = face[199].y - centerY;
  if (span < 0.045 || chinSpan < 0.035) return null;
  const yaw = (face[1].x - centerX) / span;
  const pitch = (face[1].y - centerY) / chinSpan;
  const { eyeLookInLeft: li, eyeLookOutLeft: lo, eyeLookUpLeft: lu, eyeLookDownLeft: ld,
    eyeLookInRight: ri, eyeLookOutRight: ro, eyeLookUpRight: ru, eyeLookDownRight: rd } = scores;
  const trained = [li, lo, lu, ld, ri, ro, ru, rd].every(Number.isFinite);
  const x = trained ? (li + ro - lo - ri) / 2 : (left.x + right.x) / 2;
  const y = trained ? (lu + ru - ld - rd) / 2 : (left.y + right.y) / 2;
  const disagreement = trained ? Math.hypot(li - lo - ro + ri, lu - ld - ru + rd)
    : Math.hypot(left.x - right.x, (left.y - right.y) / 2);
  if (![yaw, pitch, x, y, disagreement].every(Number.isFinite)) return null;
  return { x, y, yaw, pitch, trained, disagreement };
}

export function classifyGaze(frame, baseline) {
  if (!frame || !baseline || frame.trained !== baseline.trained) return 'unknown';
  const yaw = frame.yaw - baseline.yaw;
  const pitch = frame.pitch - baseline.pitch;
  if (Math.abs(yaw) > 0.46 || Math.abs(pitch) > 0.42) return 'away';
  if (frame.disagreement > (frame.trained ? 0.62 : 0.9)) return 'unknown';
  const gazeX = frame.x - baseline.x + yaw * (frame.trained ? 1.7 : 3);
  const gazeY = frame.y - baseline.y - pitch * (frame.trained ? 0.9 : -1.6);
  const distance = Math.hypot(gazeX / (frame.trained ? 0.38 : 0.65), gazeY / (frame.trained ? 0.28 : 0.5));
  if (distance > 1.10) return 'away';
  return distance < 0.93 ? 'looking' : 'unknown';
}

export async function startGaze(video, onSample) {
  if (!video) throw new Error('Camera preview is unavailable.');
  let stream;
  let landmarker;
  let animation = 0;
  let stopped = false;
  let lastAt = -Infinity;
  let lastVideo = -1;
  let baseline;
  let samples = [];
  let candidate = 'unknown';
  let candidateAt = 0;
  const camera = (state, detail) => onSample({ state, detail, source: 'camera' });
  const visibility = () => {
    for (const track of stream?.getTracks() ?? []) track.enabled = !document.hidden;
    candidate = 'unknown';
    candidateAt = performance.now();
    samples = [];
    if (document.hidden && !stopped) camera('unknown', 'Camera paused in background');
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(animation);
    document.removeEventListener('visibilitychange', visibility);
    for (const track of stream?.getTracks() ?? []) {
      track.removeEventListener('ended', ended);
      track.stop();
    }
    if (stream && video.srcObject === stream) video.srcObject = null;
    landmarker?.close();
  };
  const ended = () => {
    stop();
    camera('unknown', 'Camera disconnected');
  };
  try {
    stream = await mediaStream({
      video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
      audio: false,
    });
    if (!stream.getVideoTracks().some((track) => track.readyState === 'live')) {
      throw new Error('Camera disconnected.');
    }
    for (const track of stream.getVideoTracks()) track.addEventListener('ended', ended);
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    const { FaceLandmarker, FilesetResolver } = await import('./vendor/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks(vendor('wasm'));
    const model = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: vendor('face_landmarker.task'), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 2,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
    if (stopped) {
      model.close();
      throw new Error('Camera disconnected.');
    }
    landmarker = model;
    document.addEventListener('visibilitychange', visibility);
    visibility();
    const read = (now) => {
      if (stopped) return;
      animation = requestAnimationFrame(read);
      if (document.hidden || now - lastAt < SAMPLE_INTERVAL_MS) return;
      lastAt = now;
      if (video.readyState < 2 || video.currentTime === lastVideo) {
        camera('unknown', 'Waiting for camera');
        return;
      }
      lastVideo = video.currentTime;
      let frame;
      try {
        frame = gazeFeatures(landmarker.detectForVideo(video, now));
      } catch {
        camera('unknown', 'Camera reading unavailable');
        return;
      }
      if (!baseline) {
        const valid = frame && Math.abs(frame.yaw) <= 0.34 && frame.disagreement <= 0.6;
        if (valid) {
          const first = samples[0];
          if (first && (first.trained !== frame.trained || Math.abs(first.yaw - frame.yaw) > 0.12 ||
            now - samples.at(-1).at > 500 || Math.hypot(first.x - frame.x, first.y - frame.y) > 0.3)) samples = [];
          samples.push({ ...frame, at: now });
          if (samples.length >= 8 && now - samples[0].at >= CALIBRATION_MS) {
            baseline = Object.fromEntries(['x', 'y', 'yaw', 'pitch'].map((key) =>
              [key, median(samples.map((sample) => sample[key]))]));
            baseline.trained = frame.trained;
            samples = [];
          }
        }
        camera('unknown', valid ? 'Hold your gaze at the center' : 'Face the screen with both eyes visible');
        return;
      }
      const next = classifyGaze(frame, baseline);
      if (candidate !== next) {
        candidate = next;
        candidateAt = now;
      }
      const state = now - candidateAt >= 260 ? candidate : 'unknown';
      const detail = state === 'looking' ? 'Looking at screen' : state === 'away'
        ? 'Looking away' : 'Camera estimate uncertain';
      camera(state, detail);
    };
    camera('unknown', 'Look at the center of the screen');
    animation = requestAnimationFrame(read);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}

const toRadians = Math.PI / 180;

export function tiltFromOrientation(beta, gamma) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  const cosine = Math.cos(beta * toRadians) * Math.cos(gamma * toRadians);
  return Math.acos(Math.max(-1, Math.min(1, cosine))) / toRadians;
}

export async function startMotion(onSample) {
  const orientation = globalThis.DeviceOrientationEvent;
  const motion = globalThis.DeviceMotionEvent;
  if (!orientation && !motion) throw new Error('Motion sensing is unavailable in this browser.');
  const permission = typeof orientation?.requestPermission === 'function' ? orientation : motion;
  if (typeof permission?.requestPermission === 'function' && await permission.requestPermission() !== 'granted') {
    throw new Error('Motion permission was denied.');
  }
  let tilt = null;
  let orientationAt = -Infinity;
  let gravity = null;
  let gravityAt = -Infinity;
  let movement = null;
  let movementAt = -Infinity;
  let touchAt = -Infinity;
  const onOrientation = ({ beta, gamma }) => {
    const angle = tiltFromOrientation(beta, gamma);
    if (angle === null) return;
    tilt = angle;
    orientationAt = performance.now();
  };
  const onMotion = ({ acceleration, accelerationIncludingGravity, rotationRate }) => {
    const { x, y, z } = accelerationIncludingGravity ?? {};
    if ([x, y, z].every(Number.isFinite) && Math.hypot(x, y, z) > 1) {
      const cosine = Math.abs(z) / Math.hypot(x, y, z);
      gravity = Math.acos(Math.min(1, cosine)) / toRadians;
      gravityAt = performance.now();
    }
    const rates = [rotationRate?.alpha, rotationRate?.beta, rotationRate?.gamma].filter(Number.isFinite);
    const axes = [acceleration?.x, acceleration?.y, acceleration?.z].filter(Number.isFinite);
    if (rates.length || axes.length) {
      movement = Math.hypot(...rates) > 12 || Math.hypot(...axes) > 1.2 ? 'Moving' : 'Steady';
      movementAt = performance.now();
    }
  };
  const onTouch = ({ pointerType }) => {
    if (pointerType === 'touch' || pointerType === 'pen') touchAt = performance.now();
  };
  const read = () => {
    if (document.hidden) {
      onSample(unknown('motion', 'Motion paused in background'));
      return;
    }
    const now = performance.now();
    const withOrientation = now - orientationAt <= 2_000;
    const angle = withOrientation ? tilt : now - gravityAt <= 2_000 ? gravity : null;
    const motionStatus = now - movementAt <= 2_000 ? movement : null;
    if (angle === null) {
      onSample(unknown('motion', 'No motion readings from this device'));
      return;
    }
    const position = Math.round(angle);
    if (withOrientation && angle >= 155 && motionStatus === 'Steady') {
      onSample({ state: 'away', source: 'motion', detail: `Likely face down · ${position}°`, movement: motionStatus });
    } else if (angle >= 25 && angle <= 145 && now - touchAt <= 6_000) {
      onSample({ state: 'looking', source: 'motion', detail: `Likely in use · ${position}° tilt`, movement: motionStatus });
    } else {
      const detail = angle < 25 ? `Near flat · ${position}°` : `Device tilted · ${position}°`;
      onSample({ state: 'unknown', source: 'motion', detail, movement: motionStatus });
    }
  };
  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('devicemotion', onMotion);
  window.addEventListener('pointerdown', onTouch, { passive: true });
  document.addEventListener('visibilitychange', read);
  const interval = window.setInterval(read, 700);
  onSample(unknown('motion', 'Waiting for motion readings'));
  return () => {
    clearInterval(interval);
    window.removeEventListener('deviceorientation', onOrientation);
    window.removeEventListener('devicemotion', onMotion);
    window.removeEventListener('pointerdown', onTouch);
    document.removeEventListener('visibilitychange', read);
  };
}

// RMS with the microphone's DC offset removed. dBFS is relative to the device's
// digital input ceiling, so the same physical sound can differ between phones.
export function dbFromSamples(samples) {
  if (!samples.length) return -100;
  let total = 0;
  let squares = 0;
  for (const value of samples) {
    total += value;
    squares += value * value;
  }
  const rms = Math.sqrt(Math.max(0, squares / samples.length - (total / samples.length) ** 2));
  return Math.max(-100, 20 * Math.log10(rms));
}

export async function startAmbient(onSample) {
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContext) throw new Error('Microphone analysis is unavailable in this browser.');
  const context = new AudioContext();
  // Start resuming during the original click so Safari can accept the gesture.
  const active = context.resume().then(() => null, (error) => error);
  let stream;
  let graph;
  let interval;
  let stopped = false;
  let windowLevels = [];
  let chunks = 0;
  const visibility = () => {
    for (const track of stream?.getTracks() ?? []) track.enabled = !document.hidden;
    windowLevels = [];
    chunks = 0;
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(interval);
    document.removeEventListener('visibilitychange', visibility);
    for (const track of stream?.getTracks() ?? []) {
      track.removeEventListener('ended', stop);
      track.stop();
    }
    graph?.disconnect();
    if (context.state !== 'closed') void context.close().catch(() => {});
  };
  try {
    stream = await mediaStream({ audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false }, video: false });
    if (!stream.getAudioTracks().some((track) => track.readyState === 'live')) {
      throw new Error('Microphone disconnected.');
    }
    const resumeError = await active;
    if (resumeError) throw resumeError;
    graph = context.createMediaStreamSource(stream);
    const meter = context.createAnalyser();
    meter.fftSize = 4096;
    const buffer = new Float32Array(meter.fftSize);
    graph.connect(meter);
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', stop);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    interval = window.setInterval(() => {
      if (document.hidden || context.state !== 'running') return;
      meter.getFloatTimeDomainData(buffer);
      windowLevels.push(dbFromSamples(buffer));
      if (windowLevels.length > 8) windowLevels.shift();
      if (++chunks % 4 === 0) {
        const ordered = [...windowLevels].sort((a, b) => a - b);
        onSample({ db: ordered[Math.floor((ordered.length - 1) * 0.25)], source: 'microphone' });
      }
    }, 125);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
