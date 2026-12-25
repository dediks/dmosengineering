/**
 * Amplifier Technology Hero Motion Graphic Engine (Slide 2: DMO-R4800-DANTE).
 *
 * Pure zero-dependency 2D Canvas renderer dynamically imported ONLY when the
 * target hero slide becomes active — zero impact on initial page load or LCP.
 *
 * Visualizes:
 * - Dual redundant Dante PRI / AES67 SEC Gigabit audio bus packet flow
 * - Central 96 kHz FIR DSP silicon core with subtle clock telemetry
 * - 4-Channel Class-D asymmetric power-sharing output bank (Lo-Z & 70V/100V)
 * - Real-time coupled harmonic audio envelope + 480 kHz Class-D PWM duty-cycle train
 *
 * Automatically pauses when the slide is inactive, the carousel is paused,
 * the hero scrolls offscreen, or the tab is hidden; paints a single crisp static
 * architectural frame under `prefers-reduced-motion` or `Save-Data`.
 */

const TOTAL_SHARED_WATTS = 4800;
const STATIC_GOLDEN_TIME_SEC = 4.25;
const MAX_DPR = 2;
const MAX_DELTA_SEC = 0.05;

interface ChannelSpec {
  readonly code: string;
  readonly mode: string;
  readonly phase: number;
  readonly weight: number;
}

const CHANNELS: readonly ChannelSpec[] = [
  { code: 'CH 1', mode: 'Lo-Z 4Ω', phase: 0.0, weight: 1.15 },
  { code: 'CH 2', mode: 'Lo-Z 4Ω', phase: 1.45, weight: 1.05 },
  { code: 'CH 3', mode: '70V', phase: 2.95, weight: 0.92 },
  { code: 'CH 4', mode: '100V', phase: 4.35, weight: 0.88 },
];

export interface AsymmetricPowerFrame {
  readonly shares: readonly [number, number, number, number];
  readonly watts: readonly [number, number, number, number];
  readonly totalWatts: number;
}

/**
 * Computes smoothly evolving asymmetric power allocation across 4 channels
 * while conserving the shared PFC envelope within the 4800 W ceiling.
 */
export function computeAsymmetricChannelShares(timeSec: number): AsymmetricPowerFrame {
  const raw0 =
    CHANNELS[0]!.weight *
    (0.56 + 0.34 * Math.sin(timeSec * 0.72 + CHANNELS[0]!.phase) + 0.1 * Math.cos(timeSec * 1.48));
  const raw1 =
    CHANNELS[1]!.weight *
    (0.54 + 0.32 * Math.sin(timeSec * 0.66 + CHANNELS[1]!.phase) + 0.12 * Math.sin(timeSec * 1.31 + 0.6));
  const raw2 =
    CHANNELS[2]!.weight *
    (0.52 + 0.34 * Math.sin(timeSec * 0.58 + CHANNELS[2]!.phase) + 0.1 * Math.cos(timeSec * 1.19 + 1.2));
  const raw3 =
    CHANNELS[3]!.weight *
    (0.5 + 0.33 * Math.sin(timeSec * 0.62 + CHANNELS[3]!.phase) + 0.11 * Math.sin(timeSec * 1.27 + 2.1));

  const sum = Math.max(0.001, raw0 + raw1 + raw2 + raw3);
  const s0 = raw0 / sum;
  const s1 = raw1 / sum;
  const s2 = raw2 / sum;
  const s3 = raw3 / sum;

  // Dynamic system load glides smoothly between ~72% and ~88% of 4800 W total PFC budget.
  const loadFactor = 0.8 + 0.08 * Math.sin(timeSec * 0.43 + 0.4);
  const budget = TOTAL_SHARED_WATTS * loadFactor;
  const w0 = Math.round(s0 * budget);
  const w1 = Math.round(s1 * budget);
  const w2 = Math.round(s2 * budget);
  const w3 = Math.round(s3 * budget);

  return {
    shares: [s0, s1, s2, s3],
    watts: [w0, w1, w2, w3],
    totalWatts: w0 + w1 + w2 + w3,
  };
}

/**
 * Evaluates the normalized multi-harmonic audio reference waveform [-1, 1]
 * smoothly windowed at both ends so the ribbon enters/exits organically.
 */
export function evaluateAudioWave(u: number, timeSec: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  const envelope = Math.pow(Math.sin(Math.PI * clamped), 1.35);
  const composite =
    Math.sin(clamped * Math.PI * 3.6 - timeSec * 1.55) * 0.56 +
    Math.sin(clamped * Math.PI * 7.2 - timeSec * 2.35 + 1.15) * 0.28 +
    Math.sin(clamped * Math.PI * 11.4 - timeSec * 0.95 + 2.4) * 0.16;
  return composite * envelope;
}

/**
 * Maps an audio sample [-1, 1] to a Class-D PWM switching duty cycle [0.14, 0.86].
 */
export function computePwmDutyCycle(audioSample: number): number {
  const clamped = Math.max(-1, Math.min(1, audioSample));
  return 0.5 + clamped * 0.36;
}

interface CopySafeArea {
  readonly copyRight: number | null;
  readonly copyTop: number | null;
}

interface StageBounds {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly compact: boolean;
  readonly desktop: boolean;
  readonly shortViewport: boolean;
}

function computeStageBounds(width: number, height: number, safeArea: CopySafeArea): StageBounds {
  const desktop = width >= 1024;
  const compact = width < 640;

  if (desktop) {
    const rightPad = Math.max(40, width * 0.04);
    const minStageW = Math.min(460, width * 0.44);
    const idealLeft = Math.max(width * 0.495, safeArea.copyRight !== null ? safeArea.copyRight + 32 : 0);
    const x = Math.min(idealLeft, width - rightPad - minStageW);
    const w = Math.max(320, width - rightPad - x);
    const y = Math.max(92, height * 0.14);
    const h = Math.min(height * 0.7, height - y - 108);
    return { x, y, w, h: Math.max(320, h), compact: w < 540, desktop: true, shortViewport: false };
  }

  const topClearance = 76;
  const bottomLimit =
    safeArea.copyTop !== null
      ? Math.max(topClearance + 96, safeArea.copyTop - 16)
      : Math.max(topClearance + 140, height * 0.46);
  const availableH = Math.max(96, bottomLimit - topClearance);

  if (!compact) {
    // Tablet (640px - 1023px): upper half cleanly above bottom-anchored copy
    const x = width * 0.06;
    const w = width * 0.88;
    const h = Math.min(310, availableH);
    const y = topClearance + Math.max(0, (availableH - h) * 0.45);
    return { x, y, w, h, compact: false, desktop: false, shortViewport: availableH < 210 };
  }

  // Mobile (< 640px): guaranteed zero-overlap window strictly above the eyebrow
  const x = Math.max(14, width * 0.04);
  const w = width - x * 2;
  const shortViewport = availableH < 205;
  const h = Math.min(286, availableH);
  const y = topClearance + Math.max(0, (availableH - h) * 0.45);
  return { x, y, w, h, compact: true, desktop: false, shortViewport };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function samplePolyline(
  points: readonly { readonly x: number; readonly y: number }[],
  progress: number,
): { readonly x: number; readonly y: number } {
  const p = Math.max(0, Math.min(1, progress));
  let total = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segLengths.push(len);
    total += len;
  }
  if (total <= 0) return points[0] ?? { x: 0, y: 0 };

  let target = p * total;
  for (let i = 0; i < segLengths.length; i += 1) {
    const len = segLengths[i]!;
    const a = points[i]!;
    const b = points[i + 1]!;
    if (target <= len || i === segLengths.length - 1) {
      const ratio = len > 0 ? target / len : 0;
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio,
      };
    }
    target -= len;
  }
  return points[points.length - 1]!;
}

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i]!.x, points[i]!.y);
  }
  ctx.stroke();
}

function drawTracePulse(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  progress: number,
  color: string,
  headRadius: number,
): void {
  const tailSteps = 7;
  const tailSpan = 0.09;
  for (let i = tailSteps; i >= 1; i -= 1) {
    const t = progress - (i / tailSteps) * tailSpan;
    if (t < 0 || t > 1) continue;
    const pos = samplePolyline(points, t);
    const alpha = (1 - i / (tailSteps + 1)) * 0.42;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, headRadius * (0.45 + 0.45 * (1 - i / tailSteps)), 0, Math.PI * 2);
    ctx.fill();
  }

  if (progress >= 0 && progress <= 1) {
    const head = samplePolyline(points, progress);
    // Subtle luminous halo
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headRadius * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bright packet core
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function renderAmplifierScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  safeArea: CopySafeArea,
): void {
  ctx.clearRect(0, 0, width, height);

  const stage = computeStageBounds(width, height, safeArea);
  const { x: sx, y: sy, w: sw, h: sh, compact, desktop, shortViewport } = stage;
  const cy = sy + sh * (shortViewport ? 0.42 : 0.46);
  const fontFamily = '"Lato", system-ui, -apple-system, sans-serif';

  // 1. Subtle Ambient Studio Glow anchored on the DSP & Output Core
  const glowX = sx + sw * 0.56;
  const glowY = cy;
  const glowR = Math.max(sw, sh) * 0.62;
  const ambientGrad = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, glowR);
  ambientGrad.addColorStop(0, 'rgba(41, 151, 255, 0.14)');
  ambientGrad.addColorStop(0.42, 'rgba(0, 113, 227, 0.045)');
  ambientGrad.addColorStop(1, 'rgba(9, 9, 10, 0)');
  ctx.fillStyle = ambientGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Calibrated Precision Engineering Micro-Grid (radially feathered, zero hard border)
  const gridStep = compact ? 28 : 38;
  const gridMinX = Math.floor((sx - sw * 0.08) / gridStep) * gridStep;
  const gridMaxX = Math.ceil((sx + sw * 1.06) / gridStep) * gridStep;
  const gridMinY = Math.floor((sy - sh * 0.12) / gridStep) * gridStep;
  const gridMaxY = Math.ceil((sy + sh * 1.12) / gridStep) * gridStep;

  ctx.save();
  ctx.lineWidth = 1;
  for (let gx = gridMinX; gx <= gridMaxX; gx += gridStep) {
    const dx = (gx - glowX) / (sw * 0.68);
    const fade = Math.max(0, 1 - dx * dx);
    if (fade <= 0.02) continue;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.036 * fade).toFixed(4)})`;
    ctx.beginPath();
    ctx.moveTo(gx + 0.5, Math.max(0, sy - sh * 0.08));
    ctx.lineTo(gx + 0.5, Math.min(height, sy + sh * 1.08));
    ctx.stroke();
  }
  for (let gy = gridMinY; gy <= gridMaxY; gy += gridStep) {
    const dy = (gy - glowY) / (sh * 0.72);
    const fade = Math.max(0, 1 - dy * dy);
    if (fade <= 0.02) continue;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.036 * fade).toFixed(4)})`;
    ctx.beginPath();
    ctx.moveTo(Math.max(0, sx - sw * 0.08), gy + 0.5);
    ctx.lineTo(Math.min(width, sx + sw * 1.04), gy + 0.5);
    ctx.stroke();
  }

  // Fiducial registration crosses at major grid intersections
  const majorStep = gridStep * 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  for (let gx = Math.ceil(sx / majorStep) * majorStep; gx <= sx + sw; gx += majorStep) {
    for (let gy = Math.ceil(sy / majorStep) * majorStep; gy <= sy + sh * 0.94; gy += majorStep) {
      const dist = Math.hypot((gx - glowX) / (sw * 0.62), (gy - glowY) / (sh * 0.65));
      if (dist > 0.95) continue;
      ctx.beginPath();
      ctx.moveTo(gx - 3, gy + 0.5);
      ctx.lineTo(gx + 4, gy + 0.5);
      ctx.moveTo(gx + 0.5, gy - 3);
      ctx.lineTo(gx + 0.5, gy + 4);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 3. Background Machined Toroidal Output Inductor CAD Geometry (calm architectural depth)
  const toroidX = sx + sw * 0.72;
  const toroidY = cy;
  const toroidR = Math.min(sw * 0.34, sh * 0.42);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(toroidX, toroidY, toroidR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(41, 151, 255, 0.11)';
  ctx.beginPath();
  ctx.arc(toroidX, toroidY, toroidR * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.beginPath();
  ctx.arc(toroidX, toroidY, toroidR * 0.52, 0, Math.PI * 2);
  ctx.stroke();

  // Precision radial copper-silver winding marks rotating imperceptibly slowly
  const windingCount = compact ? 36 : 56;
  const angleOffset = timeSec * 0.045;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < windingCount; i += 1) {
    const angle = angleOffset + (i / windingCount) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.moveTo(toroidX + cos * toroidR * 0.58, toroidY + sin * toroidR * 0.58);
    ctx.lineTo(toroidX + cos * toroidR * 0.94, toroidY + sin * toroidR * 0.94);
  }
  ctx.stroke();
  ctx.restore();

  // 4. Live Multi-Harmonic Class-D Reference Audio Ribbon (spans full stage behind PCB core)
  const waveStartX = sx + sw * 0.01;
  const waveEndX = sx + sw * 0.99;
  const waveSpanX = waveEndX - waveStartX;
  const waveAmp = sh * (compact ? 0.17 : 0.19);
  const waveSamples = compact ? 72 : 128;

  const drawWaveCurve = (
    timeOffset: number,
    ampScale: number,
    strokeStyle: string | CanvasGradient,
    lineWidth: number,
    fillAlpha: number,
  ): void => {
    ctx.beginPath();
    for (let i = 0; i <= waveSamples; i += 1) {
      const u = i / waveSamples;
      const px = waveStartX + u * waveSpanX;
      const py = cy - evaluateAudioWave(u, timeSec + timeOffset) * waveAmp * ampScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    if (fillAlpha > 0) {
      ctx.lineTo(waveEndX, cy);
      ctx.lineTo(waveStartX, cy);
      ctx.closePath();
      const fillGrad = ctx.createLinearGradient(0, cy - waveAmp, 0, cy + waveAmp);
      fillGrad.addColorStop(0, `rgba(41, 151, 255, ${fillAlpha})`);
      fillGrad.addColorStop(0.5, 'rgba(41, 151, 255, 0.01)');
      fillGrad.addColorStop(1, `rgba(41, 151, 255, ${fillAlpha * 0.7})`);
      ctx.fillStyle = fillGrad;
      ctx.fill();
    }
  };

  // Horizontal 0 dB center reference axis
  const axisGrad = ctx.createLinearGradient(waveStartX, 0, waveEndX, 0);
  axisGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  axisGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.12)');
  axisGrad.addColorStop(0.82, 'rgba(255, 255, 255, 0.12)');
  axisGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = axisGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(waveStartX, cy + 0.5);
  ctx.lineTo(waveEndX, cy + 0.5);
  ctx.stroke();

  // Ghost harmonic curves + luminous primary audio curve
  drawWaveCurve(-0.55, 0.72, 'rgba(255, 255, 255, 0.11)', 1, 0);
  drawWaveCurve(-0.24, 0.88, 'rgba(41, 151, 255, 0.30)', 1.25, 0);

  const primaryWaveGrad = ctx.createLinearGradient(waveStartX, 0, waveEndX, 0);
  primaryWaveGrad.addColorStop(0, 'rgba(41, 151, 255, 0)');
  primaryWaveGrad.addColorStop(0.15, 'rgba(41, 151, 255, 0.78)');
  primaryWaveGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.90)');
  primaryWaveGrad.addColorStop(0.85, 'rgba(41, 151, 255, 0.75)');
  primaryWaveGrad.addColorStop(1, 'rgba(41, 151, 255, 0)');
  drawWaveCurve(0, 1.0, primaryWaveGrad, compact ? 1.6 : 2.0, 0.085);

  // 5. Core 4-Channel Rack Architecture: Dual Dante Bus -> 96 kHz DSP Core -> 4 Asymmetric Channels
  const powerFrame = computeAsymmetricChannelShares(timeSec);

  if (!shortViewport) {
    const dspSize = compact ? 62 : desktop ? 98 : 82;
    const dspCx = sx + sw * (compact ? 0.33 : 0.34);
    const dspCy = cy;
    const dspLeft = dspCx - dspSize * 0.5;
    const dspRight = dspCx + dspSize * 0.5;
    const dspTop = dspCy - dspSize * 0.5;

    // Dual Redundant Dante PRI / AES67 SEC traces entering DSP from left
    const busStartX = sx + sw * 0.01;
    const priY = dspCy - (compact ? 24 : 36);
    const secY = dspCy + (compact ? 24 : 36);
    const bendX = dspLeft - (compact ? 18 : 34);

    const priTrace = [
      { x: busStartX, y: priY },
      { x: bendX, y: priY },
      { x: bendX + (compact ? 10 : 18), y: dspCy - dspSize * 0.16 },
      { x: dspLeft, y: dspCy - dspSize * 0.16 },
    ] as const;

    const secTrace = [
      { x: busStartX, y: secY },
      { x: bendX, y: secY },
      { x: bendX + (compact ? 10 : 18), y: dspCy + dspSize * 0.16 },
      { x: dspLeft, y: dspCy + dspSize * 0.16 },
    ] as const;

    const inTraceGrad = ctx.createLinearGradient(busStartX, 0, dspLeft, 0);
    inTraceGrad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    inTraceGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.22)');
    inTraceGrad.addColorStop(1, 'rgba(41, 151, 255, 0.52)');

    ctx.lineWidth = 1.25;
    ctx.strokeStyle = inTraceGrad;
    strokePolyline(ctx, priTrace);
    strokePolyline(ctx, secTrace);

    // Bus terminal badges
    ctx.font = `600 ${compact ? 9.5 : 10.5}px ${fontFamily}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(161, 161, 166, 0.85)';
    ctx.fillText(compact ? 'DANTE PRI' : 'DANTE PRI · 1GbE', busStartX + 4, priY - 6);
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(161, 161, 166, 0.65)';
    ctx.fillText(compact ? 'AES67 SEC' : 'AES67 SEC · REDUNDANT', busStartX + 4, secY + 6);

    // Traveling network packets along both redundant buses
    const priP1 = (timeSec * 0.42) % 1;
    const priP2 = (timeSec * 0.42 + 0.5) % 1;
    const secP1 = (timeSec * 0.42 + 0.25) % 1;
    const secP2 = (timeSec * 0.42 + 0.75) % 1;
    const dotR = compact ? 1.8 : 2.3;
    drawTracePulse(ctx, priTrace, priP1, '#2997FF', dotR);
    drawTracePulse(ctx, priTrace, priP2, '#2997FF', dotR);
    drawTracePulse(ctx, secTrace, secP1, '#A1A1A6', dotR * 0.9);
    drawTracePulse(ctx, secTrace, secP2, '#A1A1A6', dotR * 0.9);

    // 4-Channel Asymmetric Power Bank geometry
    const chStripX = sx + sw * (compact ? 0.55 : 0.56);
    const chStripW = sx + sw * 0.99 - chStripX;
    const chStripH = compact ? 25 : desktop ? 42 : 34;
    const chGap = compact ? 7 : desktop ? 14 : 11;
    const totalChH = CHANNELS.length * chStripH + (CHANNELS.length - 1) * chGap;
    const chTopY = cy - totalChH * 0.5;

    // Fan-out PCB traces + channel strips
    for (let i = 0; i < CHANNELS.length; i += 1) {
      const spec = CHANNELS[i]!;
      const share = powerFrame.shares[i]!;
      const watts = powerFrame.watts[i]!;
      const stripY = chTopY + i * (chStripH + chGap);
      const stripMidY = stripY + chStripH * 0.5;

      const dspPortY = dspCy + ((i - 1.5) / 1.5) * (dspSize * 0.3);
      const kneeRatio = i === 0 || i === 3 ? 0.28 : 0.42;
      const kneeX = dspRight + (chStripX - dspRight) * kneeRatio;
      const chamfer = Math.min(Math.abs(stripMidY - dspPortY) * 0.55, (chStripX - dspRight) * 0.24);

      const outTrace = [
        { x: dspRight, y: dspPortY },
        { x: kneeX, y: dspPortY },
        { x: kneeX + chamfer, y: stripMidY },
        { x: chStripX, y: stripMidY },
      ] as const;

      // Trace brightness reflects live asymmetric power share
      const activeIntensity = Math.min(1, share * 3.1);
      ctx.strokeStyle = `rgba(41, 151, 255, ${(0.18 + activeIntensity * 0.36).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      strokePolyline(ctx, outTrace);

      const pulseProgress = (timeSec * (0.48 + share * 0.65) + i * 0.27) % 1;
      drawTracePulse(ctx, outTrace, pulseProgress, '#2997FF', dotR);

      // Channel module glass housing
      drawRoundedRectPath(ctx, chStripX, stripY, chStripW, chStripH, compact ? 5 : 7);
      ctx.fillStyle = 'rgba(18, 18, 21, 0.84)';
      ctx.fill();
      ctx.strokeStyle =
        share > 0.28 ? 'rgba(41, 151, 255, 0.46)' : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Left vertical channel status bar
      drawRoundedRectPath(ctx, chStripX + 4, stripY + 5, 2.5, chStripH - 10, 1.5);
      ctx.fillStyle = share > 0.26 ? '#2997FF' : 'rgba(255, 255, 255, 0.42)';
      ctx.fill();

      // Channel code + mode label
      const padX = compact ? 12 : 15;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${compact ? 10 : 12}px ${fontFamily}`;
      ctx.fillStyle = '#F5F5F7';
      ctx.fillText(spec.code, chStripX + padX, stripMidY - (compact ? 0 : 6));

      if (!compact) {
        ctx.font = `400 10.5px ${fontFamily}`;
        ctx.fillStyle = 'rgba(161, 161, 166, 0.85)';
        ctx.fillText(spec.mode, chStripX + padX, stripMidY + 8);
      }

      // Asymmetric power allocation meter track
      const meterLeft = chStripX + (compact ? 42 : 76);
      const wattageColW = compact ? 42 : 60;
      const meterW = Math.max(24, chStripW - (meterLeft - chStripX) - wattageColW - 10);
      const meterH = compact ? 5 : 6;
      const meterY = stripMidY - meterH * 0.5;

      drawRoundedRectPath(ctx, meterLeft, meterY, meterW, meterH, meterH * 0.5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();

      // Normalized bar width against single-channel peak ceiling (~42% of shared 4800 W bus)
      const barFillRatio = Math.max(0.12, Math.min(1, share / 0.42));
      const fillW = Math.max(meterH, meterW * barFillRatio);
      const barGrad = ctx.createLinearGradient(meterLeft, 0, meterLeft + meterW, 0);
      barGrad.addColorStop(0, '#0071E3');
      barGrad.addColorStop(0.75, '#2997FF');
      barGrad.addColorStop(1, '#DCEEFF');
      drawRoundedRectPath(ctx, meterLeft, meterY, fillW, meterH, meterH * 0.5);
      ctx.fillStyle = barGrad;
      ctx.fill();

      // Crisp peak-headroom tick mark at end of live bar
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(meterLeft + fillW - 1.5, meterY - 1.5, 1.5, meterH + 3);

      // Live tabular wattage readout
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${compact ? 9.5 : 11.5}px ${fontFamily}`;
      ctx.fillStyle = 'rgba(245, 245, 247, 0.88)';
      ctx.fillText(`${watts}W`, chStripX + chStripW - (compact ? 7 : 12), stripMidY);
    }

    // 6. Central 96 kHz FIR DSP Core Silicon Die (drawn on top of trace endpoints)
    const ringCycle = (timeSec * 0.36) % 1;
    const ringRadius = dspSize * (0.56 + ringCycle * 0.48);
    const ringAlpha = (1 - ringCycle) * 0.26;
    ctx.strokeStyle = `rgba(41, 151, 255, ${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(dspCx, dspCy, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    const pinCount = compact ? 5 : 8;
    const pinSpan = dspSize * 0.64;
    const pinLen = compact ? 4 : 6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let p = 0; p < pinCount; p += 1) {
      const px = dspCx - pinSpan * 0.5 + (p / (pinCount - 1)) * pinSpan;
      ctx.moveTo(px, dspTop - pinLen);
      ctx.lineTo(px, dspTop);
      ctx.moveTo(px, dspTop + dspSize);
      ctx.lineTo(px, dspTop + dspSize + pinLen);
    }
    ctx.stroke();

    drawRoundedRectPath(ctx, dspLeft, dspTop, dspSize, dspSize, compact ? 8 : 11);
    ctx.fillStyle = 'rgba(15, 15, 18, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const innerInset = compact ? 8 : 13;
    drawRoundedRectPath(
      ctx,
      dspLeft + innerInset,
      dspTop + innerInset,
      dspSize - innerInset * 2,
      dspSize - innerInset * 2,
      compact ? 5 : 7,
    );
    ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
    ctx.fill();
    const pulseGlow = 0.42 + 0.22 * Math.sin(timeSec * 2.2);
    ctx.strokeStyle = `rgba(41, 151, 255, ${pulseGlow.toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${compact ? 11 : 14}px ${fontFamily}`;
    ctx.fillText('DSP', dspCx, dspCy - (compact ? 6 : 8));

    ctx.fillStyle = '#2997FF';
    ctx.font = `600 ${compact ? 8.5 : 10.5}px ${fontFamily}`;
    ctx.fillText('96 kHz', dspCx, dspCy + (compact ? 7 : 9));
  }

  // 7. Coupled 480 kHz Class-D PWM Carrier Switching Lane (Bottom of Stage)
  const pwmY = sy + sh * (shortViewport ? 0.85 : compact ? 0.9 : 0.91);
  const pwmH = shortViewport ? 11 : compact ? 13 : 18;
  const pwmStartX = sx + sw * 0.03;
  const pwmEndX = sx + sw * 0.97;
  const pwmSpan = pwmEndX - pwmStartX;
  const pulseCount = compact ? 34 : 56;
  const slotW = pwmSpan / pulseCount;

  // Baseline rail
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pwmStartX, pwmY + pwmH * 0.5 + 0.5);
  ctx.lineTo(pwmEndX, pwmY + pwmH * 0.5 + 0.5);
  ctx.stroke();

  // PWM pulses: each slot's duty width tracks the exact live audio wave above it!
  for (let i = 0; i < pulseCount; i += 1) {
    const u = (i + 0.5) / pulseCount;
    const sample = evaluateAudioWave(u, timeSec);
    const duty = computePwmDutyCycle(sample);
    const edgeFade = Math.pow(Math.sin(Math.PI * u), 0.7);
    const pulseW = Math.max(1.5, (slotW - 2.2) * duty);
    const pulseX = pwmStartX + i * slotW + (slotW - pulseW) * 0.5;
    const activePulse = Math.max(0, (duty - 0.48) / 0.38);

    ctx.fillStyle =
      activePulse > 0.15
        ? `rgba(41, 151, 255, ${((0.32 + activePulse * 0.62) * edgeFade).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.22 * edgeFade).toFixed(3)})`;
    ctx.fillRect(pulseX, pwmY - pwmH * 0.5, pulseW, pwmH);
  }

  // Subtle architectural telemetry captions along top & bottom edges (desktop/tablet)
  if (!compact) {
    ctx.font = `600 10.5px ${fontFamily}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(161, 161, 166, 0.68)';
    ctx.fillText('CLASS-D 480 kHz PWM MODULATION', pwmStartX, pwmY - pwmH * 0.5 - 6);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(161, 161, 166, 0.78)';
    ctx.fillText(`SHARED PFC POOL · ${powerFrame.totalWatts} / ${TOTAL_SHARED_WATTS} W`, pwmEndX, pwmY - pwmH * 0.5 - 6);

    // Subtle top architectural instrument header
    ctx.textBaseline = 'top';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(161, 161, 166, 0.55)';
    ctx.fillText('DMO-R4800-DANTE · 4-CH ASYMMETRIC TOPOLOGY', pwmEndX, sy + 2);
  }
}

export interface HeroAmpMotionController {
  readonly setActive: (active: boolean) => void;
  readonly setPaused: (paused: boolean) => void;
  readonly destroy: () => void;
}

function shouldUseStaticMode(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

/**
 * Mounts a single zero-LCP-impact Canvas 2D amplifier motion stage.
 * Renders cleanly at 60fps ONLY when active, unpaused, and tab-visible.
 */
export function mountHeroAmpMotion(stageEl: HTMLElement): HeroAmpMotionController | null {
  const canvas = stageEl.querySelector<HTMLCanvasElement>('[data-hero-amp-canvas]');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return null;

  const staticOnly = shouldUseStaticMode();
  let isActive = false;
  let isPaused = false;
  let isDestroyed = false;
  let rafId: number | null = null;
  let lastTimestamp: number | null = null;
  let elapsedSec = STATIC_GOLDEN_TIME_SEC;
  let width = 0;
  let height = 0;
  let safeArea: CopySafeArea = { copyRight: null, copyTop: null };
  let hasPaintedFirstFrame = false;

  const parentSlide = stageEl.closest<HTMLElement>('[data-hero-slide]');

  const measureCopySafeArea = (stageRect: DOMRect): CopySafeArea => {
    if (!parentSlide) return { copyRight: null, copyTop: null };
    const nameplate = parentSlide.querySelector<HTMLElement>('.dmo-hero-nameplate');
    const title = parentSlide.querySelector<HTMLElement>('.dmo-hero-title');
    const copyTop = nameplate ? Math.round(nameplate.getBoundingClientRect().top - stageRect.top) : null;

    let copyRight: number | null = null;
    if (title && typeof document.createRange === 'function') {
      const range = document.createRange();
      const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
      let maxRight = 0;
      let node = walker.nextNode();
      while (node) {
        if (node.textContent && node.textContent.trim().length > 0) {
          range.selectNodeContents(node);
          for (const r of Array.from(range.getClientRects())) {
            if (r.width > 0 && r.right > maxRight) {
              maxRight = r.right;
            }
          }
        }
        node = walker.nextNode();
      }
      if (maxRight > 0) {
        copyRight = Math.round(maxRight - stageRect.left);
      }
    }
    return { copyRight, copyTop };
  };

  const resizeCanvas = (): boolean => {
    const rect = stageEl.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width));
    const nextH = Math.max(1, Math.round(rect.height));
    const nextSafe = measureCopySafeArea(rect);
    const sameSafe =
      nextSafe.copyRight === safeArea.copyRight && nextSafe.copyTop === safeArea.copyTop;
    safeArea = nextSafe;
    if (nextW === width && nextH === height && sameSafe) return false;
    width = nextW;
    height = nextH;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  };

  const paintFrame = (timeSec: number): void => {
    if (width <= 1 || height <= 1) {
      resizeCanvas();
    }
    if (width <= 1 || height <= 1) return;
    renderAmplifierScene(ctx, width, height, timeSec, safeArea);
    if (!hasPaintedFirstFrame) {
      hasPaintedFirstFrame = true;
      stageEl.dataset.motionState = staticOnly ? 'static' : 'ready';
    }
  };

  const stopLoop = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTimestamp = null;
  };

  const tick = (now: number): void => {
    rafId = null;
    if (isDestroyed || !isActive || isPaused || document.hidden || staticOnly) {
      lastTimestamp = null;
      return;
    }
    if (lastTimestamp !== null) {
      const dt = Math.min(MAX_DELTA_SEC, Math.max(0, (now - lastTimestamp) / 1000));
      elapsedSec += dt;
    }
    lastTimestamp = now;
    paintFrame(elapsedSec);
    rafId = window.requestAnimationFrame(tick);
  };

  const syncPlayback = (): void => {
    if (isDestroyed) return;
    if (!isActive) {
      stopLoop();
      return;
    }
    resizeCanvas();
    paintFrame(elapsedSec);
    if (staticOnly || isPaused || document.hidden) {
      stopLoop();
      return;
    }
    if (rafId === null) {
      lastTimestamp = null;
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const onVisibilityChange = (): void => {
    syncPlayback();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => {
      if (resizeCanvas() && isActive) {
        paintFrame(elapsedSec);
      }
    });
    resizeObserver.observe(stageEl);
  }

  return {
    setActive(active: boolean) {
      if (isActive === active) return;
      isActive = active;
      syncPlayback();
    },
    setPaused(paused: boolean) {
      if (isPaused === paused) return;
      isPaused = paused;
      syncPlayback();
    },
    destroy() {
      isDestroyed = true;
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver?.disconnect();
    },
  };
}
