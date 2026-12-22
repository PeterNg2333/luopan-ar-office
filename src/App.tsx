import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Armchair,
  Box,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  DoorOpen,
  Footprints,
  Grid2x2,
  Layers,
  MessageSquare,
  MousePointer2,
  Navigation,
  RotateCcw,
  Ruler,
  Scan,
  ShieldAlert,
  Sparkles,
  User
} from 'lucide-react';
import {
  computeFullAnalysis,
  ELEMENT_LABEL,
  type DirectionKey,
  type DraftObject,
  type FloorPin,
  type OfficePins,
  type RoomBounds,
  type UserProfile
} from './engine/fengshui';
import { buildGeminiPrompt } from './engine/promptBuilder';
import {
  SpatialStage,
  type ActiveTool,
  type CameraView,
  type LayerMode
} from './components/SpatialStage';
import { CameraAROverlay } from './components/CameraAROverlay';
import { CompassRose } from './components/CompassRose';
import { ElementIcon, StarIcon } from './components/Icons';

const DEFAULT_BOUNDS: RoomBounds = {
  minX: -2.4,
  maxX: 2.4,
  minZ: -1.8,
  maxZ: 1.8
};

const DEFAULT_PINS: OfficePins = {
  door: { x: 0.0, z: 1.75 },
  desk: { x: 1.4, z: -1.1 },
  window: { x: -1.6, z: -1.75 }
};

const PROFILE_STORAGE_KEY = 'luopan_profile_v1';

function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (
        typeof parsed.birthYear === 'number' &&
        typeof parsed.birthMonth === 'number' &&
        (parsed.gender === 'M' || parsed.gender === 'F')
      ) {
        return {
          birthYear: parsed.birthYear,
          birthMonth: parsed.birthMonth,
          gender: parsed.gender
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { birthYear: 1994, birthMonth: 11, gender: 'M' };
}

const LAYER_CYCLE: LayerMode[] = ['stars', 'bazhai', 'zodiac', 'score'];
const LAYER_SHORT: Record<LayerMode, string> = {
  stars: '飛星',
  bazhai: '八宅',
  zodiac: '生肖',
  score: '評分'
};

export default function App() {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [profile, setProfile] = useState<UserProfile>(loadProfile);

  const [bounds, setBounds] = useState<RoomBounds>(DEFAULT_BOUNDS);
  const [pins, setPins] = useState<OfficePins>(DEFAULT_PINS);
  const [draftObjects, setDraftObjects] = useState<DraftObject[]>([]);
  const [northOffsetDeg, setNorthOffsetDeg] = useState<number>(0);
  const [liveCompass, setLiveCompass] = useState<boolean>(false);
  const [cameraArOpen, setCameraArOpen] = useState<boolean>(false);

  const [selectedDir, setSelectedDir] = useState<DirectionKey>('SE');
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [layerMode, setLayerMode] = useState<LayerMode>('stars');
  const [cameraView, setCameraView] = useState<CameraView>('3d');

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [avatarPos, setAvatarPos] = useState<FloorPin>({ x: 0, z: 0 });
  const [walkTrail, setWalkTrail] = useState<FloorPin[]>([{ x: 0, z: 0 }]);

  const [openPopover, setOpenPopover] = useState<'none' | 'compass' | 'profile'>('none');
  const [copiedMode, setCopiedMode] = useState<'none' | 'copy' | 'gemini'>('none');

  const [xrSupported, setXrSupported] = useState<boolean>(false);
  const [xrActive, setXrActive] = useState<boolean>(false);
  const [xrRequestSignal, setXrRequestSignal] = useState<number>(0);
  const overlayRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage errors
    }
  }, [profile]);

  // Live browser compass listener (Chrome Android absolute orientation)
  useEffect(() => {
    if (!liveCompass) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      const anyEvt = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (typeof anyEvt.webkitCompassHeading === 'number') {
        setNorthOffsetDeg(Math.round(anyEvt.webkitCompassHeading));
      } else if (typeof e.alpha === 'number') {
        const heading = (360 - e.alpha) % 360;
        setNorthOffsetDeg(Math.round(heading));
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [liveCompass]);

  const analysis = useMemo(
    () => computeFullAnalysis(year, month, profile, bounds, pins, northOffsetDeg),
    [year, month, profile, bounds, pins, northOffsetDeg]
  );

  const selectedPalace = useMemo(
    () => analysis.palaces.find((p) => p.dir === selectedDir) ?? analysis.palaces[4],
    [analysis, selectedDir]
  );

  const expandBoundsWithPoint = useCallback((pt: FloorPin) => {
    setBounds((prev) => ({
      minX: Math.min(prev.minX, pt.x - 0.3),
      maxX: Math.max(prev.maxX, pt.x + 0.3),
      minZ: Math.min(prev.minZ, pt.z - 0.3),
      maxZ: Math.max(prev.maxZ, pt.z + 0.3)
    }));
  }, []);

  const handleAvatarMove = useCallback(
    (pt: FloorPin) => {
      setAvatarPos(pt);
      if (isScanning) {
        expandBoundsWithPoint(pt);
        setWalkTrail((prev) => {
          const last = prev[prev.length - 1];
          if (last && Math.hypot(last.x - pt.x, last.z - pt.z) < 0.14) return prev;
          return [...prev.slice(-160), pt];
        });
      }
    },
    [isScanning, expandBoundsWithPoint]
  );

  const handleToggleWalkScan = () => {
    if (isScanning) {
      setIsScanning(false);
      setActiveTool('select');
    } else {
      // Start fresh X/Y scan centered at current position
      setBounds({
        minX: avatarPos.x - 0.8,
        maxX: avatarPos.x + 0.8,
        minZ: avatarPos.z - 0.8,
        maxZ: avatarPos.z + 0.8
      });
      setWalkTrail([avatarPos]);
      setIsScanning(true);
      setActiveTool('walk');
    }
  };

  const handleResetBounds = () => {
    setIsScanning(false);
    setActiveTool('select');
    setBounds(DEFAULT_BOUNDS);
    setPins(DEFAULT_PINS);
    setDraftObjects([]);
    setAvatarPos({ x: 0, z: 0 });
    setWalkTrail([{ x: 0, z: 0 }]);
  };

  const handleOpenCameraAR = async () => {
    // Request iOS compass permission inside user gesture if needed
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOri?.requestPermission === 'function') {
      try {
        await devOri.requestPermission();
      } catch {
        // continue into camera AR even if compass denied
      }
    }
    setOpenPopover('none');
    setCameraArOpen(true);
  };

  const handleDetectObject = useCallback((incoming: Omit<DraftObject, 'id'>) => {
    setDraftObjects((prev) => {
      const idx = prev.findIndex(
        (o) => o.kind === incoming.kind && Math.hypot(o.x - incoming.x, o.z - incoming.z) < 0.9
      );
      if (idx >= 0) {
        const next = [...prev];
        const existing = next[idx];
        next[idx] = {
          ...existing,
          x: Number((existing.x * 0.78 + incoming.x * 0.22).toFixed(2)),
          z: Number((existing.z * 0.78 + incoming.z * 0.22).toFixed(2)),
          score: Math.max(existing.score, incoming.score)
        };
        return next;
      }
      if (prev.length >= 24) return prev;
      return [
        ...prev,
        {
          ...incoming,
          id: `${incoming.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        }
      ];
    });

    // Auto-expand Office Draft bounds around newly detected objects
    setBounds((prev) => ({
      minX: Math.min(prev.minX, incoming.x - 0.65),
      maxX: Math.max(prev.maxX, incoming.x + 0.65),
      minZ: Math.min(prev.minZ, incoming.z - 0.65),
      maxZ: Math.max(prev.maxZ, incoming.z + 0.65)
    }));

    // Auto-snap Desk pin if a workstation object is detected
    if (incoming.kind === 'desk' || incoming.kind === 'screen') {
      setPins((prev) => ({
        ...prev,
        desk: { x: incoming.x, z: incoming.z }
      }));
    }
  }, []);

  const handleDropPinFromAR = useCallback((kind: 'door' | 'desk' | 'window', pos: FloorPin) => {
    setPins((prev) => ({ ...prev, [kind]: pos }));
    setBounds((prev) => ({
      minX: Math.min(prev.minX, pos.x - 0.4),
      maxX: Math.max(prev.maxX, pos.x + 0.4),
      minZ: Math.min(prev.minZ, pos.z - 0.4),
      maxZ: Math.max(prev.maxZ, pos.z + 0.4)
    }));
  }, []);

  const handlePlacePin = useCallback((kind: 'door' | 'desk' | 'window', pos: FloorPin) => {
    setPins((prev) => ({ ...prev, [kind]: pos }));
    setActiveTool('select');
  }, []);

  const stepMonth = (delta: number) => {
    const next = month + delta;
    if (next < 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else if (next > 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth(next);
    }
  };

  const stepWalk = (dx: number, dz: number) => {
    const next = {
      x: Number((avatarPos.x + dx).toFixed(2)),
      z: Number((avatarPos.z + dz).toFixed(2))
    };
    handleAvatarMove(next);
  };

  const copyPromptToClipboard = async () => {
    const prompt = buildGeminiPrompt(analysis, profile, bounds, northOffsetDeg, draftObjects);
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = prompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    return prompt;
  };

  const handleOpenGemini = async () => {
    await copyPromptToClipboard();
    setCopiedMode('gemini');
    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
    window.setTimeout(() => setCopiedMode('none'), 1800);
  };

  const handleOpenChatGPT = async () => {
    const prompt = await copyPromptToClipboard();
    const url = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyOnly = async () => {
    await copyPromptToClipboard();
    setCopiedMode('copy');
    window.setTimeout(() => setCopiedMode('none'), 1600);
  };

  const widthM = (bounds.maxX - bounds.minX).toFixed(1);
  const depthM = (bounds.maxZ - bounds.minZ).toFixed(1);

  return (
    <div className={`app-root ${xrActive ? 'xr-active' : ''}`}>
      <SpatialStage
        analysis={analysis}
        bounds={bounds}
        pins={pins}
        draftObjects={draftObjects}
        northOffsetDeg={northOffsetDeg}
        selectedDir={selectedDir}
        onSelectDir={setSelectedDir}
        activeTool={activeTool}
        layerMode={layerMode}
        cameraView={cameraView}
        isScanning={isScanning}
        avatarPos={avatarPos}
        walkTrail={walkTrail}
        onAvatarMove={handleAvatarMove}
        onPlacePin={handlePlacePin}
        xrActive={xrActive}
        xrRequestSignal={xrRequestSignal}
        overlayRootRef={overlayRootRef}
        onXrStateChange={setXrActive}
        onXrSupportChange={setXrSupported}
        onXrBoundsSample={expandBoundsWithPoint}
      />

      {/* Minimal single-line HUD layer (also WebXR dom-overlay root) */}
      <div className="hud-layer" ref={overlayRootRef}>
        {/* TOP ROW */}
        <div className="hud-top">
          <div className="hud-top-left">
            <div className="hud-bar">
              <button
                type="button"
                className={`icon-btn ${openPopover === 'compass' ? 'active' : ''}`}
                onClick={() => setOpenPopover((p) => (p === 'compass' ? 'none' : 'compass'))}
                title="羅盤"
              >
                <Compass size={15} />
                <span className="mono">{String(Math.round(northOffsetDeg)).padStart(3, '0')}°</span>
              </button>
              <span className="sep" />
              <span className="chip mono">
                <Ruler size={13} />
                {widthM}×{depthM}m
              </span>
            </div>
          </div>

          <div className="hud-top-center">
            <div className="hud-bar">
              <button type="button" className="icon-btn" onClick={() => stepMonth(-1)} title="上月">
                <ChevronLeft size={15} />
              </button>
              <span className="mono" style={{ padding: '0 4px', fontWeight: 600 }}>
                {year}·{String(month).padStart(2, '0')}
              </span>
              <button type="button" className="icon-btn" onClick={() => stepMonth(1)} title="下月">
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="hud-top-right">
            <div className="hud-bar">
              <button
                type="button"
                className={`icon-btn ${openPopover === 'profile' ? 'active' : ''}`}
                onClick={() => setOpenPopover((p) => (p === 'profile' ? 'none' : 'profile'))}
                title="命盤"
              >
                <User size={15} />
                <span>
                  {analysis.zodiac}·{analysis.kuaName}
                </span>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  setLayerMode((prev) => LAYER_CYCLE[(LAYER_CYCLE.indexOf(prev) + 1) % LAYER_CYCLE.length])
                }
                title="圖層"
              >
                <Layers size={15} />
                <span>{LAYER_SHORT[layerMode]}</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setCameraView((v) => (v === '3d' ? 'top' : '3d'))}
                title="視角"
              >
                {cameraView === '3d' ? <Grid2x2 size={15} /> : <Box size={15} />}
              </button>

              <button
                type="button"
                className="icon-btn primary"
                onClick={handleOpenCameraAR}
                title="AR 相機自動草圖"
              >
                <Camera size={15} />
                <span>AR</span>
              </button>

              {xrSupported && (
                <button
                  type="button"
                  className={`icon-btn ${xrActive ? 'xr-on' : ''}`}
                  onClick={() => setXrRequestSignal((n) => n + 1)}
                  title="WebXR"
                >
                  <Scan size={15} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* COMPASS POPOVER (strictly single-line) */}
        {openPopover === 'compass' && (
          <div className="popover-row popover-left">
            <Compass size={14} />
            <input
              type="range"
              min={0}
              max={359}
              value={northOffsetDeg}
              onChange={(e) => {
                setLiveCompass(false);
                setNorthOffsetDeg(Number(e.target.value));
              }}
              className="range-slider"
            />
            <span className="mono">{Math.round(northOffsetDeg)}°</span>
            <button
              type="button"
              className={`icon-btn ${liveCompass ? 'active' : ''}`}
              onClick={() => setLiveCompass((v) => !v)}
              title="自動羅盤"
            >
              <Navigation size={14} />
            </button>
          </div>
        )}

        {/* PROFILE POPOVER (strictly single-line) */}
        {openPopover === 'profile' && (
          <div className="popover-row popover-right">
            <input
              type="number"
              min={1940}
              max={2025}
              value={profile.birthYear}
              onChange={(e) =>
                setProfile((p) => ({
                  ...p,
                  birthYear: Math.max(1940, Math.min(2025, Number(e.target.value) || 1994))
                }))
              }
              className="compact-input"
              aria-label="出生年份"
            />
            <select
              value={profile.birthMonth}
              onChange={(e) => setProfile((p) => ({ ...p, birthMonth: Number(e.target.value) }))}
              className="compact-select"
              aria-label="出生月份"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m}月
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`icon-btn ${profile.gender === 'M' ? 'active' : ''}`}
              onClick={() => setProfile((p) => ({ ...p, gender: 'M' }))}
            >
              男
            </button>
            <button
              type="button"
              className={`icon-btn ${profile.gender === 'F' ? 'active' : ''}`}
              onClick={() => setProfile((p) => ({ ...p, gender: 'F' }))}
            >
              女
            </button>
            <span className="sep" />
            <span className="chip">
              {analysis.fateTemp}·{analysis.luckyElements.map((e) => ELEMENT_LABEL[e]).join('')}
            </span>
          </div>
        )}

        {/* COMPASS ROSE */}
        <div className="hud-compass-wrap">
          <CompassRose
            northOffsetDeg={northOffsetDeg}
            onClick={() => setOpenPopover((p) => (p === 'compass' ? 'none' : 'compass'))}
          />
        </div>

        {/* LEFT PURE-ICON TOOL RAIL */}
        <div className="hud-rail">
          <button
            type="button"
            className={`icon-btn ${isScanning ? 'recording' : ''}`}
            onClick={handleToggleWalkScan}
            title="行 X/Y 掃描範圍"
          >
            <Footprints size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn ${activeTool === 'select' && !isScanning ? 'active' : ''}`}
            onClick={() => {
              setIsScanning(false);
              setActiveTool('select');
            }}
            title="點選宮位"
          >
            <MousePointer2 size={16} />
          </button>

          <div className="rail-divider" />

          <button
            type="button"
            className={`icon-btn ${activeTool === 'door' ? 'active' : ''}`}
            onClick={() => {
              setIsScanning(false);
              setActiveTool((t) => (t === 'door' ? 'select' : 'door'));
            }}
            title="標記大門"
          >
            <DoorOpen size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn ${activeTool === 'desk' ? 'active' : ''}`}
            onClick={() => {
              setIsScanning(false);
              setActiveTool((t) => (t === 'desk' ? 'select' : 'desk'));
            }}
            title="標記座位"
          >
            <Armchair size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn ${activeTool === 'window' ? 'active' : ''}`}
            onClick={() => {
              setIsScanning(false);
              setActiveTool((t) => (t === 'window' ? 'select' : 'window'));
            }}
            title="標記窗戶"
          >
            <AppWindow size={16} />
          </button>

          <div className="rail-divider" />

          <button type="button" className="icon-btn" onClick={handleResetBounds} title="重設空間">
            <RotateCcw size={15} />
          </button>
        </div>

        {/* WALK D-PAD (visible while walking X/Y in simulator) */}
        {isScanning && !xrActive && (
          <div className="hud-walkpad">
            <span />
            <button type="button" className="icon-btn" onClick={() => stepWalk(0, -0.6)}>
              <ChevronUp size={16} />
            </button>
            <span />
            <button type="button" className="icon-btn" onClick={() => stepWalk(-0.6, 0)}>
              <ChevronLeft size={16} />
            </button>
            <div className="walkpad-center">
              <Footprints size={14} />
            </div>
            <button type="button" className="icon-btn" onClick={() => stepWalk(0.6, 0)}>
              <ChevronRight size={16} />
            </button>
            <span />
            <button type="button" className="icon-btn" onClick={() => stepWalk(0, 0.6)}>
              <ChevronDown size={16} />
            </button>
            <span />
          </div>
        )}

        {/* BOTTOM SINGLE-LINE INSPECTOR + GEMINI PROMPT EXPORT */}
        <div className="hud-bottom">
          <div className="dock-scroll">
            <span className="chip">{selectedPalace.dirLabel}</span>

            <span className={`chip chip-${selectedPalace.tier}`}>
              <StarIcon num={selectedPalace.annualStar.num} size={13} />
              {selectedPalace.annualStar.label}
            </span>

            <span className="chip chip-muted">
              <Calendar size={12} />
              {selectedPalace.monthlyStar.label}
            </span>

            <span className={`chip ${selectedPalace.comboGood ? 'chip-good' : 'chip-bad'}`}>
              {selectedPalace.comboTag}
            </span>

            {selectedPalace.bazhai && (
              <span
                className={`chip ${selectedPalace.bazhai.auspicious ? 'chip-good' : 'chip-danger'}`}
              >
                {selectedPalace.bazhai.name}
              </span>
            )}

            {selectedPalace.zodiacTags.map((tag) => (
              <span key={tag} className="chip chip-peak">
                {tag}
              </span>
            ))}

            <span className="chip">
              <ElementIcon element={selectedPalace.remedyElement} size={13} />
              {ELEMENT_LABEL[selectedPalace.remedyElement]}
            </span>

            <span className={`chip mono chip-${selectedPalace.tier}`}>{selectedPalace.score}</span>

            {analysis.shaList.map((sha) => (
              <span key={sha.id} className="chip chip-danger">
                <ShieldAlert size={13} />
                {sha.label}
              </span>
            ))}
          </div>

          <div className="dock-actions">
            <button type="button" className="icon-btn" onClick={handleCopyOnly} title="複製 Prompt">
              {copiedMode === 'copy' ? <Check size={15} /> : <Copy size={15} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleOpenChatGPT}
              title="帶 Prompt 開啟 ChatGPT"
            >
              <MessageSquare size={15} />
            </button>
            <button
              type="button"
              className="icon-btn primary"
              onClick={handleOpenGemini}
              title="複製 Prompt 並開啟 Gemini"
            >
              {copiedMode === 'gemini' ? <Check size={15} /> : <Sparkles size={15} />}
              <span>Gemini</span>
            </button>
          </div>
        </div>
      </div>
      {cameraArOpen && (
        <CameraAROverlay
          analysis={analysis}
          bounds={bounds}
          pins={pins}
          draftObjects={draftObjects}
          headingDeg={northOffsetDeg}
          avatarPos={avatarPos}
          onHeadingChange={setNorthOffsetDeg}
          onDetectObject={handleDetectObject}
          onDropPinAtBearing={handleDropPinFromAR}
          onClearDraft={() => setDraftObjects([])}
          onClose={() => setCameraArOpen(false)}
        />
      )}
    </div>
  );
}
