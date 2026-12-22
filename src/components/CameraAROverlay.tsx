import { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Armchair,
  CameraOff,
  Check,
  DoorOpen,
  Loader2,
  Lock,
  ScanSearch,
  Trash2,
  Unlock
} from 'lucide-react';
import {
  headingToDirection,
  type DraftObject,
  type DraftObjectKind,
  type FloorPin,
  type FullAnalysis,
  type OfficePins,
  type RoomBounds
} from '../engine/fengshui';
import {
  normalizeDeg,
  shortestAngleDelta,
  subscribeStableCompass
} from '../engine/compass';
import { StarIcon } from './Icons';

interface CameraAROverlayProps {
  analysis: FullAnalysis;
  bounds: RoomBounds;
  pins: OfficePins;
  draftObjects: DraftObject[];
  headingDeg: number;
  avatarPos: FloorPin;
  onHeadingChange: (deg: number) => void;
  onDetectObject: (obj: Omit<DraftObject, 'id'>) => void;
  onDropPinAtBearing: (kind: 'door' | 'desk' | 'window', pos: FloorPin) => void;
  onClearDraft: () => void;
  onClose: () => void;
}

interface CocoPrediction {
  bbox: [number, number, number, number];
  class: string;
  score: number;
}

interface CocoModel {
  detect: (
    img: HTMLVideoElement,
    maxNumBoxes?: number,
    minScore?: number
  ) => Promise<CocoPrediction[]>;
}

const OFFICE_CLASS_MAP: Record<
  string,
  { kind: DraftObjectKind; label: string; realH: number }
> = {
  'dining table': { kind: 'desk', label: '枱', realH: 0.76 },
  chair: { kind: 'chair', label: '椅', realH: 0.86 },
  couch: { kind: 'chair', label: '座', realH: 0.82 },
  bench: { kind: 'chair', label: '座', realH: 0.55 },
  laptop: { kind: 'screen', label: '機', realH: 0.28 },
  tv: { kind: 'screen', label: '屏', realH: 0.45 },
  keyboard: { kind: 'desk', label: '枱', realH: 0.14 },
  'potted plant': { kind: 'plant', label: '植', realH: 0.65 },
  vase: { kind: 'plant', label: '植', realH: 0.35 },
  refrigerator: { kind: 'storage', label: '櫃', realH: 1.65 },
  book: { kind: 'storage', label: '書', realH: 0.26 },
  backpack: { kind: 'storage', label: '物', realH: 0.45 },
  suitcase: { kind: 'storage', label: '櫃', realH: 0.65 }
};

const DIR_LABELS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' }
];

export function CameraAROverlay({
  analysis,
  bounds,
  pins,
  draftObjects,
  headingDeg,
  avatarPos,
  onHeadingChange,
  onDetectObject,
  onDropPinAtBearing,
  onClearDraft,
  onClose
}: CameraAROverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modelRef = useRef<CocoModel | null>(null);

  const [camState, setCamState] = useState<'loading' | 'live' | 'error'>('loading');
  const [detectorState, setDetectorState] = useState<'loading' | 'ready' | 'off'>('loading');
  const [autoMap, setAutoMap] = useState<boolean>(true);
  const [compassLocked, setCompassLocked] = useState<boolean>(false);
  const [liveCount, setLiveCount] = useState<number>(0);

  const headingRef = useRef<number>(headingDeg);
  headingRef.current = headingDeg;
  const visualHeadingRef = useRef<number>(headingDeg);
  const avatarRef = useRef<FloorPin>(avatarPos);
  avatarRef.current = avatarPos;
  const autoMapRef = useRef<boolean>(autoMap);
  autoMapRef.current = autoMap;
  const detectCbRef = useRef(onDetectObject);
  detectCbRef.current = onDetectObject;

  const lastPredictionsRef = useRef<
    Array<{ bbox: [number, number, number, number]; label: string; dist: number; score: number }>
  >([]);

  // Start rear camera
  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          if (active) setCamState('error');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCamState('live');
        }
      } catch {
        if (active) setCamState('error');
      }
    }

    startCamera();
    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Stabilized, tilt-compensated compass subscription (no dual-source jumping or 90-deg flip)
  useEffect(() => {
    if (compassLocked) return;
    return subscribeStableCompass({
      smoothing: 0.12,
      deadbandDeg: 0.5,
      onHeading: onHeadingChange
    });
  }, [compassLocked, onHeadingChange]);

  // Lazy-load pure-frontend TensorFlow.js COCO-SSD model
  useEffect(() => {
    let cancelled = false;
    async function loadDetector() {
      try {
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        const cocoSsd = await import('@tensorflow-models/coco-ssd');
        const loaded = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
        if (!cancelled) {
          modelRef.current = loaded as unknown as CocoModel;
          setDetectorState('ready');
        }
      } catch {
        if (!cancelled) setDetectorState('off');
      }
    }
    loadDetector();
    return () => {
      cancelled = true;
    };
  }, []);

  // Object detection loop (~4 fps to keep mobile cool & responsive)
  useEffect(() => {
    if (camState !== 'live' || detectorState !== 'ready') return;
    let stopped = false;
    let timer = 0;

    const runStep = async () => {
      if (stopped) return;
      const video = videoRef.current;
      const model = modelRef.current;

      if (video && model && video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const preds = await model.detect(video, 10, 0.38);
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const focalPx = vh * 1.15;
          const mapped: Array<{
            bbox: [number, number, number, number];
            label: string;
            dist: number;
            score: number;
          }> = [];

          for (const p of preds) {
            const info = OFFICE_CLASS_MAP[p.class];
            if (!info) continue;
            const [bx, , bw, bh] = p.bbox;
            const rawDist = (info.realH * focalPx) / Math.max(24, bh);
            const dist = Math.max(0.9, Math.min(4.6, Number(rawDist.toFixed(2))));

            mapped.push({
              bbox: p.bbox,
              label: info.label,
              dist,
              score: p.score
            });

            if (autoMapRef.current && p.score >= 0.44) {
              const cxRatio = (bx + bw / 2) / vw - 0.5;
              const bearingDeg = headingRef.current + cxRatio * 60;
              const rad = (bearingDeg * Math.PI) / 180;
              const worldX = Number((avatarRef.current.x + Math.sin(rad) * dist).toFixed(2));
              const worldZ = Number((avatarRef.current.z - Math.cos(rad) * dist).toFixed(2));

              detectCbRef.current({
                kind: info.kind,
                label: info.label,
                rawClass: p.class,
                x: worldX,
                z: worldZ,
                score: p.score
              });
            }
          }

          lastPredictionsRef.current = mapped;
          setLiveCount(mapped.length);
        } catch {
          // ignore transient inference error
        }
      }

      if (!stopped) {
        timer = window.setTimeout(runStep, 260);
      }
    };

    runStep();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [camState, detectorState]);

  // Draw AR Luo Pan reticle, compass tape & crisp warm-orange detection boxes
  useEffect(() => {
    let raf = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          // 1. Horizontal Compass Tape across upper viewport (smoothly interpolated at 60fps)
          const tapeY = 74;
          const pxPerDeg = w / 90;
          const stepDiff = shortestAngleDelta(visualHeadingRef.current, headingRef.current);
          visualHeadingRef.current = normalizeDeg(visualHeadingRef.current + stepDiff * 0.16);
          const heading = visualHeadingRef.current;

          ctx.strokeStyle = 'rgba(255, 251, 235, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(w * 0.16, tapeY);
          ctx.lineTo(w * 0.84, tapeY);
          ctx.stroke();

          ctx.font = '700 11px ui-monospace, monospace';
          ctx.textAlign = 'center';
          for (const d of DIR_LABELS) {
            let diff = d.deg - heading;
            while (diff > 180) diff -= 360;
            while (diff < -180) diff += 360;
            if (Math.abs(diff) > 42) continue;
            const x = w / 2 + diff * pxPerDeg;
            const isN = d.deg === 0;
            ctx.strokeStyle = isN ? '#EA580C' : 'rgba(254, 243, 199, 0.72)';
            ctx.lineWidth = isN ? 2 : 1.2;
            ctx.beginPath();
            ctx.moveTo(x, tapeY - 6);
            ctx.lineTo(x, tapeY + 6);
            ctx.stroke();
            ctx.fillStyle = isN ? '#FB923C' : '#FEF3C7';
            ctx.fillText(d.label, x, tapeY - 10);
          }

          // Center bearing caret
          ctx.fillStyle = '#EA580C';
          ctx.beginPath();
          ctx.moveTo(w / 2, tapeY + 9);
          ctx.lineTo(w / 2 - 5, tapeY + 16);
          ctx.lineTo(w / 2 + 5, tapeY + 16);
          ctx.closePath();
          ctx.fill();

          // 2. Center Luo Pan Optical Reticle
          const cx = w / 2;
          const cy = h / 2;
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, 34, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(234, 88, 12, 0.85)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - 12, cy);
          ctx.lineTo(cx - 4, cy);
          ctx.moveTo(cx + 4, cy);
          ctx.lineTo(cx + 12, cy);
          ctx.moveTo(cx, cy - 12);
          ctx.lineTo(cx, cy - 4);
          ctx.moveTo(cx, cy + 4);
          ctx.lineTo(cx, cy + 12);
          ctx.stroke();

          // 3. Object Detection Corner Brackets (object-fit: cover coordinate mapping)
          if (video && video.videoWidth > 0 && video.videoHeight > 0) {
            const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
            const drawW = video.videoWidth * scale;
            const drawH = video.videoHeight * scale;
            const offX = (w - drawW) / 2;
            const offY = (h - drawH) / 2;

            for (const pred of lastPredictionsRef.current) {
              const x = offX + pred.bbox[0] * scale;
              const y = offY + pred.bbox[1] * scale;
              const bw = pred.bbox[2] * scale;
              const bh = pred.bbox[3] * scale;
              const corner = Math.min(18, bw * 0.25, bh * 0.25);

              // Subtle warm tint fill
              ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
              ctx.fillRect(x, y, bw, bh);

              // Crisp orange-gold corner brackets
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(x, y + corner);
              ctx.lineTo(x, y);
              ctx.lineTo(x + corner, y);
              ctx.moveTo(x + bw - corner, y);
              ctx.lineTo(x + bw, y);
              ctx.lineTo(x + bw, y + corner);
              ctx.moveTo(x, y + bh - corner);
              ctx.lineTo(x, y + bh);
              ctx.lineTo(x + corner, y + bh);
              ctx.moveTo(x + bw - corner, y + bh);
              ctx.lineTo(x + bw, y + bh);
              ctx.lineTo(x + bw, y + bh - corner);
              ctx.stroke();

              // Single-line pill tag
              const tag = `${pred.label} ${pred.dist.toFixed(1)}m`;
              ctx.font = '700 11px -apple-system, sans-serif';
              const tw = ctx.measureText(tag).width + 14;
              const ty = Math.max(24, y - 24);
              ctx.fillStyle = '#EA580C';
              ctx.beginPath();
              ctx.roundRect(x, ty, tw, 20, 6);
              ctx.fill();
              ctx.fillStyle = '#FFFDF8';
              ctx.textAlign = 'left';
              ctx.fillText(tag, x + 7, ty + 14);
            }
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Current aimed palace from live heading
  const aimedDir = headingToDirection(headingDeg);
  const aimedPalace =
    analysis.palaces.find((p) => p.dir === aimedDir) ?? analysis.palaces[4];

  const dropAhead = (kind: 'door' | 'desk' | 'window') => {
    const dist = kind === 'desk' ? 1.8 : 2.6;
    const rad = (headingDeg * Math.PI) / 180;
    onDropPinAtBearing(kind, {
      x: Number((avatarPos.x + Math.sin(rad) * dist).toFixed(2)),
      z: Number((avatarPos.z - Math.cos(rad) * dist).toFixed(2))
    });
  };

  // Mini radar projection helper
  const roomW = Math.max(2, bounds.maxX - bounds.minX);
  const roomD = Math.max(2, bounds.maxZ - bounds.minZ);
  const toRadar = (pt: FloorPin) => ({
    x: 10 + ((pt.x - bounds.minX) / roomW) * 76,
    y: 10 + ((pt.z - bounds.minZ) / roomD) * 76
  });

  const userRadar = toRadar(avatarPos);
  const aimRad = (headingDeg * Math.PI) / 180;

  return (
    <div className="ar-cam-root">
      <video ref={videoRef} className="ar-cam-video" playsInline muted autoPlay />
      <canvas ref={canvasRef} className="ar-cam-canvas" />

      {camState === 'error' && (
        <div className="ar-cam-fallback">
          <CameraOff size={28} />
        </div>
      )}

      {/* Top Single-Line Live Aimed Palace Strip */}
      <div className="ar-top-strip">
        <div className="hud-bar">
          <span className="chip">{aimedPalace.dirLabel}</span>
          <span className={`chip chip-${aimedPalace.tier}`}>
            <StarIcon num={aimedPalace.annualStar.num} size={13} />
            {aimedPalace.annualStar.label}
          </span>
          {aimedPalace.bazhai && (
            <span
              className={`chip ${aimedPalace.bazhai.auspicious ? 'chip-good' : 'chip-danger'}`}
            >
              {aimedPalace.bazhai.name}
            </span>
          )}
          <span className={`chip mono chip-${aimedPalace.tier}`}>{aimedPalace.score}</span>
        </div>

        <div className="hud-bar">
          <button
            type="button"
            className={`icon-btn ${compassLocked ? 'active' : ''}`}
            onClick={() => setCompassLocked((v) => !v)}
            title="鎖定指南針"
          >
            {compassLocked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>
          <button
            type="button"
            className={`icon-btn ${autoMap ? 'active' : ''}`}
            onClick={() => setAutoMap((v) => !v)}
            title="AI 物件掃描"
          >
            {detectorState === 'loading' ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <ScanSearch size={15} />
            )}
            <span className="mono">{draftObjects.length || liveCount}</span>
          </button>
          <button
            type="button"
            className="icon-btn primary"
            onClick={onClose}
            title="完成草圖"
          >
            <Check size={15} />
          </button>
        </div>
      </div>

      {/* Live Mini Office Draft Radar (pure geometry, zero text) */}
      <div className="ar-radar">
        <svg viewBox="0 0 96 96" width="96" height="96">
          <rect
            x="10"
            y="10"
            width="76"
            height="76"
            rx="6"
            fill="rgba(255, 253, 248, 0.9)"
            stroke="#DFC8A2"
            strokeWidth="1.2"
          />
          {/* 3x3 Luo Shu Grid */}
          <line x1="35.3" y1="10" x2="35.3" y2="86" stroke="#E9D8B8" strokeWidth="0.9" />
          <line x1="60.6" y1="10" x2="60.6" y2="86" stroke="#E9D8B8" strokeWidth="0.9" />
          <line x1="10" y1="35.3" x2="86" y2="35.3" stroke="#E9D8B8" strokeWidth="0.9" />
          <line x1="10" y1="60.6" x2="86" y2="60.6" stroke="#E9D8B8" strokeWidth="0.9" />

          {/* Detected Draft Objects */}
          {draftObjects.map((o) => {
            const p = toRadar(o);
            const color =
              o.kind === 'plant'
                ? '#0F8A5F'
                : o.kind === 'desk' || o.kind === 'screen'
                  ? '#EA580C'
                  : '#D97706';
            return <circle key={o.id} cx={p.x} cy={p.y} r="3.2" fill={color} />;
          })}

          {/* Pins */}
          {pins.door && (
            <rect
              x={toRadar(pins.door).x - 3}
              y={toRadar(pins.door).y - 3}
              width="6"
              height="6"
              fill="#0F8A5F"
            />
          )}
          {pins.desk && (
            <rect
              x={toRadar(pins.desk).x - 3}
              y={toRadar(pins.desk).y - 3}
              width="6"
              height="6"
              fill="#EA580C"
            />
          )}

          {/* Camera Aim Ray & User Dot */}
          <line
            x1={userRadar.x}
            y1={userRadar.y}
            x2={userRadar.x + Math.sin(aimRad) * 20}
            y2={userRadar.y - Math.cos(aimRad) * 20}
            stroke="#EA580C"
            strokeWidth="1.6"
          />
          <circle cx={userRadar.x} cy={userRadar.y} r="3.8" fill="#1F1710" stroke="#F59E0B" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Bottom AR Quick Pin Bar (pure icons) */}
      <div className="ar-bottom-bar">
        <div className="hud-bar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => dropAhead('door')}
            title="標記大門"
          >
            <DoorOpen size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => dropAhead('desk')}
            title="標記座位"
          >
            <Armchair size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => dropAhead('window')}
            title="標記窗戶"
          >
            <AppWindow size={16} />
          </button>
          <span className="sep" />
          <button
            type="button"
            className="icon-btn"
            onClick={onClearDraft}
            title="清除草圖"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
