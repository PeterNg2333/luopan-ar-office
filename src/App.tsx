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
  ANALYSIS_YEAR_MAX,
  ANALYSIS_YEAR_MIN,
  commitBirthYearDraft,
  computeFullAnalysis,
  ELEMENT_LABEL,
  expandBoundsForPoint,
  parseCompleteBirthYear,
  sanitizeYearDraft,
  type DirectionKey,
  type DraftObject,
  type FloorPin,
  type OfficePins,
  type RoomBounds,
  type UserProfile
} from './engine/fengshui';
import {
  requestCompassPermissionIfNeeded,
  subscribeStableCompass
} from './engine/compass';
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

const ANALYSIS_YEARS = Array.from(
  { length: ANALYSIS_YEAR_MAX - ANALYSIS_YEAR_MIN + 1 },
  (_, i) => ANALYSIS_YEAR_MIN + i
);

export default function App() {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [profile, setProfile] = useState<UserProfile>(loadProfile);
  const [birthYearDraft, setBirthYearDraft] = useState<string>(() => String(profile.birthYear));

  const [bounds, setBounds] = useState<RoomBounds>(DEFAULT_BOUNDS);
  const [roomWDraft, setRoomWDraft] = useState<string>(() =>
    (DEFAULT_BOUNDS.maxX - DEFAULT_BOUNDS.minX).toFixed(1)
  );
  const [roomDDraft, setRoomDDraft] = useState<string>(() =>
    (DEFAULT_BOUNDS.maxZ - DEFAULT_BOUNDS.minZ).toFixed(1)
  );
  const [pins, setPins] = useState<OfficePins>(DEFAULT_PINS);
  const [draftObjects, setDraftObjects] = useState<DraftObject[]>([]);
  const [northOffsetDeg, setNorthOffsetDeg] = useState<number>(0);
  const [cameraHeadingDeg, setCameraHeadingDeg] = useState<number>(0);
  const [liveCompass, setLiveCompass] = useState<boolean>(false);
  const [cameraArOpen, setCameraArOpen] = useState<boolean>(false);

  const [selectedDir, setSelectedDir] = useState<DirectionKey>('SE');
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [layerMode, setLayerMode] = useState<LayerMode>('stars');
  const [cameraView, setCameraView] = useState<CameraView>('3d');

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [avatarPos, setAvatarPos] = useState<FloorPin>({ x: 0, z: 0 });
  const [walkTrail, setWalkTrail] = useState<FloorPin[]>([{ x: 0, z: 0 }]);

  const [openPopover, setOpenPopover] = useState<'none' | 'compass' | 'profile' | 'room'>('none');
  const [copiedMode, setCopiedMode] = useState<'none' | 'copy' | 'gemini'>('none');
  const [hudToast, setHudToast] = useState<string>('');

  const [xrSupported, setXrSupported] = useState<boolean>(false);
  const [xrActive, setXrActive] = useState<boolean>(false);
  const [xrRequestSignal, setXrRequestSignal] = useState<number>(0);
  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const arCornerSeededRef = useRef<boolean>(false);
  const hudToastTimerRef = useRef<number>(0);

  const showHudToast = useCallback((msg: string) => {
    setHudToast(msg);
    window.clearTimeout(hudToastTimerRef.current);
    hudToastTimerRef.current = window.setTimeout(() => setHudToast(''), 2800);
  }, []);

  useEffect(() => {
    return () => window.clearTimeout(hudToastTimerRef.current);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage errors
    }
  }, [profile]);

  // Keep room dimension drafts synced when room popover opens or bounds change outside editing
  useEffect(() => {
    if (openPopover !== 'room') {
      setRoomWDraft((bounds.maxX - bounds.minX).toFixed(1));
      setRoomDDraft((bounds.maxZ - bounds.minZ).toFixed(1));
    }
  }, [bounds, openPopover]);

  // Live stabilized browser compass listener (paused when CameraAROverlay owns the sensor)
  useEffect(() => {
    if (!liveCompass || cameraArOpen) return;
    return subscribeStableCompass({
      smoothing: 0.14,
      deadbandDeg: 0.5,
      onHeading: setNorthOffsetDeg
    });
  }, [liveCompass, cameraArOpen]);

  const analysis = useMemo(
    () => computeFullAnalysis(year, month, profile, bounds, pins, northOffsetDeg),
    [year, month, profile, bounds, pins, northOffsetDeg]
  );

  const selectedPalace = useMemo(
    () => analysis.palaces.find((p) => p.dir === selectedDir) ?? analysis.palaces[4],
    [analysis, selectedDir]
  );

  const expandBoundsWithPoint = useCallback((pt: FloorPin) => {
    setBounds((prev) => expandBoundsForPoint(prev, pt, 0.3));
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

  const startWalkScan = () => {
    setOpenPopover('none');
    setBounds({
      minX: avatarPos.x - 0.8,
      maxX: avatarPos.x + 0.8,
      minZ: avatarPos.z - 0.8,
      maxZ: avatarPos.z + 0.8
    });
    setWalkTrail([avatarPos]);
    setIsScanning(true);
    setActiveTool('walk');
  };

  const handleToggleWalkScan = () => {
    if (isScanning) {
      setIsScanning(false);
      setActiveTool('select');
    } else {
      startWalkScan();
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
    arCornerSeededRef.current = false;
  };

  const handleOpenCameraAR = async () => {
    await requestCompassPermissionIfNeeded();
    setOpenPopover('none');
    arCornerSeededRef.current = false;
    setCameraArOpen(true);
  };

  const handleToggleLiveCompass = async () => {
    if (!liveCompass) {
      await requestCompassPermissionIfNeeded();
    }
    setLiveCompass((v) => !v);
  };

  const handleBirthYearChange = (raw: string) => {
    const cleaned = sanitizeYearDraft(raw);
    setBirthYearDraft(cleaned);
    const complete = parseCompleteBirthYear(cleaned);
    if (complete !== null) {
      setProfile((p) => ({ ...p, birthYear: complete }));
    }
  };

  const commitBirthYear = () => {
    const committed = commitBirthYearDraft(birthYearDraft, profile.birthYear);
    setProfile((p) => ({ ...p, birthYear: committed }));
    setBirthYearDraft(String(committed));
  };

  const applyRoomDimensions = (nextWStr: string, nextDStr: string) => {
    const parsedW = Number(nextWStr);
    const parsedD = Number(nextDStr);
    const curW = bounds.maxX - bounds.minX;
    const curD = bounds.maxZ - bounds.minZ;
    const clampedW = Number.isFinite(parsedW) && parsedW > 0 ? Math.max(1.2, Math.min(30, parsedW)) : curW;
    const clampedD = Number.isFinite(parsedD) && parsedD > 0 ? Math.max(1.2, Math.min(30, parsedD)) : curD;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    setBounds({
      minX: Number((cx - clampedW / 2).toFixed(2)),
      maxX: Number((cx + clampedW / 2).toFixed(2)),
      minZ: Number((cz - clampedD / 2).toFixed(2)),
      maxZ: Number((cz + clampedD / 2).toFixed(2))
    });
    setRoomWDraft(clampedW.toFixed(1));
    setRoomDDraft(clampedD.toFixed(1));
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

    setBounds((prev) => expandBoundsForPoint(prev, { x: incoming.x, z: incoming.z }, 0.65));

    if (incoming.kind === 'desk' || incoming.kind === 'screen') {
      setPins((prev) => ({
        ...prev,
        desk: { x: incoming.x, z: incoming.z }
      }));
    }
  }, []);

  const handleScanCornerFromAR = useCallback(
    (pt: FloorPin) => {
      setBounds((prev) => {
        if (!arCornerSeededRef.current && draftObjects.length === 0) {
          arCornerSeededRef.current = true;
          const seed: RoomBounds = {
            minX: Math.min(avatarPos.x, pt.x) - 0.35,
            maxX: Math.max(avatarPos.x, pt.x) + 0.35,
            minZ: Math.min(avatarPos.z, pt.z) - 0.35,
            maxZ: Math.max(avatarPos.z, pt.z) + 0.35
          };
          return {
            minX: Math.min(seed.minX, avatarPos.x - 0.8),
            maxX: Math.max(seed.maxX, avatarPos.x + 0.8),
            minZ: Math.min(seed.minZ, avatarPos.z - 0.8),
            maxZ: Math.max(seed.maxZ, avatarPos.z + 0.8)
          };
        }
        return expandBoundsForPoint(prev, pt, 0.35);
      });
    },
    [avatarPos, draftObjects.length]
  );

  const handleDropPinFromAR = useCallback((kind: 'door' | 'desk' | 'window', pos: FloorPin) => {
    setPins((prev) => ({ ...prev, [kind]: pos }));
    setBounds((prev) => expandBoundsForPoint(prev, pos, 0.4));
  }, []);

  const handlePlacePin = useCallback((kind: 'door' | 'desk' | 'window', pos: FloorPin) => {
    setPins((prev) => ({ ...prev, [kind]: pos }));
    setActiveTool('select');
  }, []);

  const handleXrStateChange = useCallback((active: boolean) => {
    setXrActive(active);
    if (active) {
      setIsScanning(true);
    }
  }, []);

  const stepMonth = (delta: number) => {
    const next = month + delta;
    if (next < 1) {
      setYear((y) => Math.max(ANALYSIS_YEAR_MIN, y - 1));
      setMonth(12);
    } else if (next > 12) {
      setYear((y) => Math.min(ANALYSIS_YEAR_MAX, y + 1));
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
        paused={cameraArOpen}
        overlayRootRef={overlayRootRef}
        onXrStateChange={handleXrStateChange}
        onXrSupportChange={setXrSupported}
        onXrBoundsSample={expandBoundsWithPoint}
        onXrError={showHudToast}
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
              <button
                type="button"
                className={`icon-btn mono ${openPopover === 'room' ? 'active' : ''}`}
                onClick={() => setOpenPopover((p) => (p === 'room' ? 'none' : 'room'))}
                title="調整辦公室尺寸"
              >
                <Ruler size={13} />
                <span>
                  {widthM}×{depthM}m
                </span>
              </button>
            </div>
          </div>

          <div className="hud-top-center">
            <div className="hud-bar">
              <button type="button" className="icon-btn" onClick={() => stepMonth(-1)} title="上月">
                <ChevronLeft size={15} />
              </button>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="hud-inline-select mono"
                aria-label="流年年份"
              >
                {ANALYSIS_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}年
                  </option>
                ))}
              </select>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="hud-inline-select mono"
                aria-label="流月月份"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}月
                  </option>
                ))}
              </select>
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
                title="AR 相機掃描辦公室"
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
              onClick={handleToggleLiveCompass}
              title="自動羅盤"
            >
              <Navigation size={14} />
            </button>
          </div>
        )}

        {/* ROOM DIMENSIONS POPOVER (manual X × Y size + quick scan shortcuts) */}
        {openPopover === 'room' && (
          <div className="popover-row popover-left">
            <Ruler size={14} />
            <span className="popover-label">X</span>
            <input
              type="text"
              inputMode="decimal"
              value={roomWDraft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setRoomWDraft(e.target.value.replace(/[^0-9.]/g, ''))}
              onBlur={() => applyRoomDimensions(roomWDraft, roomDDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  applyRoomDimensions(roomWDraft, roomDDraft);
                  e.currentTarget.blur();
                }
              }}
              className="compact-input compact-input-sm"
              aria-label="房間闊度（米）"
            />
            <span className="popover-label">× Y</span>
            <input
              type="text"
              inputMode="decimal"
              value={roomDDraft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setRoomDDraft(e.target.value.replace(/[^0-9.]/g, ''))}
              onBlur={() => applyRoomDimensions(roomWDraft, roomDDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  applyRoomDimensions(roomWDraft, roomDDraft);
                  e.currentTarget.blur();
                }
              }}
              className="compact-input compact-input-sm"
              aria-label="房間深度（米）"
            />
            <span className="popover-label">m</span>
            <span className="sep" />
            <button type="button" className="icon-btn" onClick={startWalkScan} title="平面走動掃描">
              <Footprints size={14} />
            </button>
            <button type="button" className="icon-btn primary" onClick={handleOpenCameraAR}>
              <Camera size={14} />
              <span>AR</span>
            </button>
          </div>
        )}

        {/* PROFILE POPOVER (strictly single-line) */}
        {openPopover === 'profile' && (
          <div className="popover-row popover-right">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={birthYearDraft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => handleBirthYearChange(e.target.value)}
              onBlur={commitBirthYear}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitBirthYear();
                  e.currentTarget.blur();
                }
              }}
              className="compact-input"
              aria-label="出生年份"
              placeholder="YYYY"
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

        {/* WALK SCAN BANNER OR TRANSIENT HUD TOAST */}
        {(hudToast || (isScanning && !cameraArOpen)) && (
          <div className="hud-scan-banner">
            {hudToast ? (
              <span>{hudToast}</span>
            ) : (
              <>
                <Footprints size={14} />
                <span>掃描中：在平面拖曳或用方向鍵走動擴展範圍</span>
                <button
                  type="button"
                  className="icon-btn primary"
                  onClick={() => {
                    setIsScanning(false);
                    setActiveTool('select');
                  }}
                >
                  <Check size={14} />
                  <span>完成</span>
                </button>
              </>
            )}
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
          headingDeg={cameraHeadingDeg}
          avatarPos={avatarPos}
          onHeadingChange={setCameraHeadingDeg}
          onDetectObject={handleDetectObject}
          onScanCorner={handleScanCornerFromAR}
          onDropPinAtBearing={handleDropPinFromAR}
          onClearDraft={() => {
            setDraftObjects([]);
            arCornerSeededRef.current = false;
          }}
          onFallbackWalkScan={() => {
            setCameraArOpen(false);
            startWalkScan();
          }}
          onClose={() => setCameraArOpen(false)}
        />
      )}
    </div>
  );
}
