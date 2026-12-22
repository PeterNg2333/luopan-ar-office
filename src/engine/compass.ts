/**
 * Stabilized, tilt-compensated browser compass engine.
 * Fixes the 3 classic mobile WebAR compass bugs:
 * 1. Never mixes `deviceorientationabsolute` with relative `deviceorientation`.
 * 2. Tilt-compensated rear-camera heading (no 180° gimbal flip when holding phone upright).
 * 3. Shortest-arc circular EMA smoothing across 359° <-> 0° + deadband.
 */

export interface CompassSubscriptionOptions {
  /** Smoothing factor in (0, 1]. Smaller = smoother, less jitter. Default 0.14 */
  smoothing?: number;
  /** Minimum degree change before emitting. Default 0.4 */
  deadbandDeg?: number;
  onHeading: (headingDeg: number) => void;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

/**
 * Computes true compass heading (0=N, 90=E, 180=S, 270=W) from a DeviceOrientationEvent.
 * Uses rear camera ray (0,0,-1) projected onto Earth horizontal plane when upright,
 * seamlessly falling back to top-edge heading when phone lies flat.
 */
export function extractTiltCompensatedHeading(e: DeviceOrientationEvent): number | null {
  const iosEvt = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
  if (
    typeof iosEvt.webkitCompassHeading === 'number' &&
    Number.isFinite(iosEvt.webkitCompassHeading) &&
    iosEvt.webkitCompassHeading >= 0
  ) {
    return normalizeDeg(iosEvt.webkitCompassHeading);
  }

  if (typeof e.alpha !== 'number' || !Number.isFinite(e.alpha)) {
    return null;
  }

  const alpha = e.alpha * DEG2RAD;
  const beta = (typeof e.beta === 'number' && Number.isFinite(e.beta) ? e.beta : 0) * DEG2RAD;
  const gamma = (typeof e.gamma === 'number' && Number.isFinite(e.gamma) ? e.gamma : 0) * DEG2RAD;

  // Rear camera forward vector (0, 0, -1) transformed by Rz(alpha) * Rx(beta) * Ry(gamma)
  const cA = Math.cos(alpha);
  const sA = Math.sin(alpha);
  const sB = Math.sin(beta);
  const cG = Math.cos(gamma);
  const sG = Math.sin(gamma);

  const vx = -sG * cA - sB * cG * sA; // East
  const vy = -sG * sA + sB * cG * cA; // North
  const horizLen = Math.hypot(vx, vy);

  // If phone is nearly flat on table, rear camera points down -> use top-of-phone (+Y) heading
  if (horizLen < 0.22) {
    return normalizeDeg(360 - e.alpha);
  }

  // Account for screen orientation (landscape vs portrait) if available
  const screenAngle =
    typeof window !== 'undefined' && typeof window.screen?.orientation?.angle === 'number'
      ? window.screen.orientation.angle
      : 0;

  const heading = Math.atan2(vx, vy) * RAD2DEG + screenAngle;
  return normalizeDeg(heading);
}

export function subscribeStableCompass({
  smoothing = 0.14,
  deadbandDeg = 0.4,
  onHeading
}: CompassSubscriptionOptions): () => void {
  let hasAbsoluteSource = false;
  let smoothed: number | null = null;
  let lastEmitted: number | null = null;

  const processEvent = (e: DeviceOrientationEvent, fromAbsoluteListener: boolean) => {
    const iosEvt = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    const isIosCompass = typeof iosEvt.webkitCompassHeading === 'number';
    const isAbsolute = fromAbsoluteListener || e.absolute === true || isIosCompass;

    if (fromAbsoluteListener) {
      hasAbsoluteSource = true;
    } else if (hasAbsoluteSource && !isIosCompass) {
      // Critical fix: NEVER mix relative `deviceorientation` once absolute stream exists
      return;
    }

    // Ignore uncalibrated relative events if we already locked to absolute
    if (!isAbsolute && hasAbsoluteSource) return;

    const raw = extractTiltCompensatedHeading(e);
    if (raw === null) return;

    if (smoothed === null) {
      smoothed = raw;
      lastEmitted = raw;
      onHeading(Math.round(smoothed));
      return;
    }

    const delta = shortestAngleDelta(smoothed, raw);

    // Reject single-frame magnetic glitch spikes (> 65 deg jump in 1 frame) softly
    const clampedDelta = Math.max(-35, Math.min(35, delta));
    smoothed = normalizeDeg(smoothed + clampedDelta * smoothing);

    if (
      lastEmitted === null ||
      Math.abs(shortestAngleDelta(lastEmitted, smoothed)) >= deadbandDeg
    ) {
      lastEmitted = smoothed;
      onHeading(Math.round(smoothed));
    }
  };

  const onAbs = (e: Event) => processEvent(e as DeviceOrientationEvent, true);
  const onStd = (e: Event) => processEvent(e as DeviceOrientationEvent, false);

  window.addEventListener('deviceorientationabsolute', onAbs, true);
  window.addEventListener('deviceorientation', onStd, true);

  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbs, true);
    window.removeEventListener('deviceorientation', onStd, true);
  };
}
