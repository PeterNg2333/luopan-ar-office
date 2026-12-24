import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AppWindow,
  Armchair,
  DoorOpen,
  Monitor,
  Package,
  ShieldAlert,
  Table2,
  Trees
} from 'lucide-react';
import {
  DIRECTIONS_GRID,
  type DirectionKey,
  type DraftObject,
  type DraftObjectKind,
  type FloorPin,
  type FullAnalysis,
  type OfficePins,
  type RoomBounds
} from '../engine/fengshui';
import { StarIcon } from './Icons';

export type ActiveTool = 'select' | 'walk' | 'door' | 'desk' | 'window';
export type LayerMode = 'stars' | 'bazhai' | 'zodiac' | 'score';
export type CameraView = '3d' | 'top';

interface ProjectedBadge {
  dir: DirectionKey;
  x: number;
  y: number;
  visible: boolean;
}

interface ProjectedPin {
  kind: 'door' | 'desk' | 'window';
  x: number;
  y: number;
  visible: boolean;
}

interface ProjectedDraft {
  id: string;
  kind: DraftObjectKind;
  x: number;
  y: number;
  visible: boolean;
}

interface SpatialStageProps {
  analysis: FullAnalysis;
  bounds: RoomBounds;
  pins: OfficePins;
  draftObjects: DraftObject[];
  northOffsetDeg: number;
  selectedDir: DirectionKey;
  onSelectDir: (dir: DirectionKey) => void;
  activeTool: ActiveTool;
  layerMode: LayerMode;
  cameraView: CameraView;
  isScanning: boolean;
  avatarPos: FloorPin;
  walkTrail: FloorPin[];
  onAvatarMove: (pos: FloorPin) => void;
  onPlacePin: (kind: 'door' | 'desk' | 'window', pos: FloorPin) => void;
  xrActive: boolean;
  xrRequestSignal: number;
  paused?: boolean;
  overlayRootRef: React.RefObject<HTMLDivElement | null>;
  onXrStateChange: (active: boolean) => void;
  onXrSupportChange: (supported: boolean) => void;
  onXrBoundsSample: (pos: FloorPin) => void;
  onXrError?: (message: string) => void;
}

const TIER_HEX: Record<string, number> = {
  peak: 0xf59e0b,
  good: 0x10b981,
  caution: 0xd6b57c,
  bad: 0xf97316,
  danger: 0xef4444
};

export function SpatialStage({
  analysis,
  bounds,
  pins,
  draftObjects,
  northOffsetDeg,
  selectedDir,
  onSelectDir,
  activeTool,
  layerMode,
  cameraView,
  isScanning,
  avatarPos,
  walkTrail,
  onAvatarMove,
  onPlacePin,
  xrActive,
  xrRequestSignal,
  paused = false,
  overlayRootRef,
  onXrStateChange,
  onXrSupportChange,
  onXrBoundsSample,
  onXrError
}: SpatialStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [badges, setBadges] = useState<ProjectedBadge[]>([]);
  const [pinBadges, setPinBadges] = useState<ProjectedPin[]>([]);
  const [draftBadges, setDraftBadges] = useState<ProjectedDraft[]>([]);

  // Mutable refs for animation loop without tearing down WebGL
  const stateRef = useRef({
    analysis,
    bounds,
    pins,
    draftObjects,
    northOffsetDeg,
    selectedDir,
    activeTool,
    cameraView,
    isScanning,
    avatarPos,
    walkTrail,
    xrActive,
    paused
  });
  stateRef.current = {
    analysis,
    bounds,
    pins,
    draftObjects,
    northOffsetDeg,
    selectedDir,
    activeTool,
    cameraView,
    isScanning,
    avatarPos,
    walkTrail,
    xrActive,
    paused
  };

  const callbacksRef = useRef({
    onSelectDir,
    onAvatarMove,
    onPlacePin,
    onXrStateChange,
    onXrBoundsSample,
    onXrError
  });
  callbacksRef.current = {
    onSelectDir,
    onAvatarMove,
    onPlacePin,
    onXrStateChange,
    onXrBoundsSample,
    onXrError
  };

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const xrSessionRef = useRef<XRSession | null>(null);
  const xrFloorYRef = useRef<number>(-1.35);
  const keysRef = useRef<Set<string>>(new Set());

  // Check Chrome WebXR AR support once
  useEffect(() => {
    let mounted = true;
    if (navigator.xr && typeof navigator.xr.isSessionSupported === 'function') {
      navigator.xr
        .isSessionSupported('immersive-ar')
        .then((ok) => {
          if (mounted) onXrSupportChange(ok);
        })
        .catch(() => {
          if (mounted) onXrSupportChange(false);
        });
    } else {
      onXrSupportChange(false);
    }
    return () => {
      mounted = false;
    };
  }, [onXrSupportChange]);

  // Toggle WebXR session when requested from HUD
  useEffect(() => {
    if (xrRequestSignal === 0) return;
    const renderer = rendererRef.current;
    if (!renderer || !navigator.xr) return;

    if (xrSessionRef.current) {
      xrSessionRef.current.end().catch(() => {});
      return;
    }

    const sessionInit: XRSessionInit = {
      optionalFeatures: ['dom-overlay', 'local-floor'],
      ...(overlayRootRef.current
        ? { domOverlay: { root: overlayRootRef.current } }
        : {})
    };

    navigator.xr
      .requestSession('immersive-ar', sessionInit)
      .then((session) => {
        xrSessionRef.current = session;
        renderer.xr.setReferenceSpaceType('local');
        renderer.xr.setSession(session);
        renderer.setClearAlpha(0);
        callbacksRef.current.onXrStateChange(true);
        session.addEventListener('end', () => {
          xrSessionRef.current = null;
          renderer.setClearAlpha(0);
          callbacksRef.current.onXrStateChange(false);
        });
      })
      .catch((err) => {
        callbacksRef.current.onXrStateChange(false);
        const msg = err instanceof Error && err.message ? err.message : 'WebXR 啟動失敗';
        callbacksRef.current.onXrError?.(`WebXR 無法啟動（${msg}），請改用 AR 相機掃描`);
      });
  }, [xrRequestSignal, overlayRootRef]);

  // Keyboard WASD walkthrough listener
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keysRef.current.add(k);
      }
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Main Three.js setup
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      100
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0xfaf5ec, 0);
    renderer.xr.enabled = true;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    // Subtle studio lighting
    scene.add(new THREE.AmbientLight(0xffffff, 1.0));

    // Warm architectural metric grid (hidden in XR)
    const metricGrid = new THREE.GridHelper(24, 24, 0xe2d2b5, 0xefe5d2);
    metricGrid.position.y = -0.015;
    scene.add(metricGrid);

    // Root spatial group (anchored at floor Y in XR, 0 in simulator)
    const spatialRoot = new THREE.Group();
    scene.add(spatialRoot);

    // Office outer perimeter wireframe (warm bronze)
    const roomOutlineMat = new THREE.LineBasicMaterial({
      color: 0x9a5b13,
      transparent: true,
      opacity: 0.78
    });
    const roomOutlineGeom = new THREE.BufferGeometry();
    const roomOutline = new THREE.LineLoop(roomOutlineGeom, roomOutlineMat);
    spatialRoot.add(roomOutline);

    // Compass-aligned Nine Palace + Luo Pan container
    const palaceGroup = new THREE.Group();
    spatialRoot.add(palaceGroup);

    // Luo Pan concentric rings + 24-Mountain degree ticks (normalized unit radius = 1)
    const luopanGroup = new THREE.Group();
    luopanGroup.position.y = -0.004;
    palaceGroup.add(luopanGroup);

    // Subtle sunlit disc backing inside outer Luo Pan ring
    const lpDiscGeom = new THREE.CircleGeometry(1, 96);
    lpDiscGeom.rotateX(-Math.PI / 2);
    const lpDisc = new THREE.Mesh(
      lpDiscGeom,
      new THREE.MeshBasicMaterial({
        color: 0xfff8e7,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    luopanGroup.add(lpDisc);

    // Concentric golden-orange rings
    const makeRing = (radius: number, color: number, opacity: number) => {
      const pts: THREE.Vector3[] = [];
      const segs = 96;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.sin(a) * radius, 0.002, -Math.cos(a) * radius));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      return new THREE.Line(g, m);
    };
    luopanGroup.add(makeRing(1.0, 0xea580c, 0.62));
    luopanGroup.add(makeRing(0.91, 0xd97706, 0.45));
    luopanGroup.add(makeRing(0.81, 0xf59e0b, 0.34));

    // 24-Mountain radial ticks (every 15 deg) + 8 Bagua sector spokes
    const majorTickPts: THREE.Vector3[] = [];
    const minorTickPts: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i * 15 * Math.PI) / 180;
      const sin = Math.sin(a);
      const cos = -Math.cos(a);
      if (i % 3 === 0) {
        majorTickPts.push(
          new THREE.Vector3(sin * 0.81, 0.003, cos * 0.81),
          new THREE.Vector3(sin * 1.0, 0.003, cos * 1.0)
        );
      } else {
        minorTickPts.push(
          new THREE.Vector3(sin * 0.91, 0.003, cos * 0.91),
          new THREE.Vector3(sin * 1.0, 0.003, cos * 1.0)
        );
      }
    }
    luopanGroup.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(majorTickPts),
        new THREE.LineBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.55 })
      )
    );
    luopanGroup.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(minorTickPts),
        new THREE.LineBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.42 })
      )
    );

    // Taiji center crosshair
    const crossPts = [
      new THREE.Vector3(-0.08, 0.012, 0),
      new THREE.Vector3(0.08, 0.012, 0),
      new THREE.Vector3(0, 0.012, -0.08),
      new THREE.Vector3(0, 0.012, 0.08)
    ];
    luopanGroup.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(crossPts),
        new THREE.LineBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.72 })
      )
    );

    const cellMeshes = new Map<
      DirectionKey,
      {
        fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
        border: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>;
      }
    >();

    const unitSquarePoints = [
      new THREE.Vector3(-0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, 0.5),
      new THREE.Vector3(-0.5, 0, 0.5)
    ];

    DIRECTIONS_GRID.forEach((cell) => {
      const fillGeom = new THREE.PlaneGeometry(1, 1);
      fillGeom.rotateX(-Math.PI / 2);
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x22c58b,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const fill = new THREE.Mesh(fillGeom, fillMat);
      fill.userData.palaceDir = cell.dir;
      palaceGroup.add(fill);

      const borderGeom = new THREE.BufferGeometry().setFromPoints(unitSquarePoints);
      const borderMat = new THREE.LineBasicMaterial({
        color: 0x22c58b,
        transparent: true,
        opacity: 0.48
      });
      const border = new THREE.LineLoop(borderGeom, borderMat);
      border.position.y = 0.008;
      palaceGroup.add(border);

      cellMeshes.set(cell.dir, { fill, border });
    });

    // North needle indicator on Luo Pan outer edge (warm vermilion-orange)
    const northConeGeom = new THREE.ConeGeometry(0.16, 0.38, 3);
    northConeGeom.rotateX(-Math.PI / 2);
    const northConeMat = new THREE.MeshBasicMaterial({ color: 0xea580c });
    const northCone = new THREE.Mesh(northConeGeom, northConeMat);
    palaceGroup.add(northCone);

    // Avatar reticle (user standing/walking point)
    const avatarGroup = new THREE.Group();
    const avatarRingGeom = new THREE.RingGeometry(0.14, 0.21, 32);
    avatarRingGeom.rotateX(-Math.PI / 2);
    const avatarRing = new THREE.Mesh(
      avatarRingGeom,
      new THREE.MeshBasicMaterial({ color: 0xea580c, side: THREE.DoubleSide })
    );
    const avatarDotGeom = new THREE.CircleGeometry(0.07, 20);
    avatarDotGeom.rotateX(-Math.PI / 2);
    const avatarDot = new THREE.Mesh(
      avatarDotGeom,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    avatarGroup.add(avatarRing, avatarDot);
    avatarGroup.position.y = 0.03;
    spatialRoot.add(avatarGroup);

    // Walk trail polyline
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xea580c,
      transparent: true,
      opacity: 0.85
    });
    const trailGeom = new THREE.BufferGeometry();
    const trailLine = new THREE.Line(trailGeom, trailMat);
    trailLine.position.y = 0.025;
    spatialRoot.add(trailLine);

    // Pins (Door, Desk, Window) 3D markers
    const makePinMarker = (color: number, w: number, d: number) => {
      const g = new THREE.BoxGeometry(w, 0.08, d);
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.y = 0.04;
      mesh.visible = false;
      spatialRoot.add(mesh);
      return mesh;
    };
    const doorMesh = makePinMarker(0x0f8a5f, 0.52, 0.14);
    const deskMesh = makePinMarker(0xea580c, 0.64, 0.36);
    const windowMesh = makePinMarker(0x0284c7, 0.72, 0.1);

    // Dynamic group for AR-detected Office Draft furniture blocks
    const draftGroup = new THREE.Group();
    spatialRoot.add(draftGroup);
    const draftMeshPool = new Map<string, THREE.Mesh>();

    // Sha clash hairline vector (crimson line between Door-Desk or Door-Window)
    const shaLineMat = new THREE.LineBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.92
    });
    const shaLineGeom = new THREE.BufferGeometry();
    const shaLine = new THREE.LineSegments(shaLineGeom, shaLineMat);
    shaLine.position.y = 0.05;
    spatialRoot.add(shaLine);

    // Orbit state for simulator camera
    let orbitYaw = 0.42;
    let orbitPitch = 0.92;
    let orbitDist = 8.4;
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPointer = { x: 0, y: 0 };
    let movedDistance = 0;

    const raycaster = new THREE.Raycaster();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const screenToFloor = (clientX: number, clientY: number): FloorPin | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, hit)) {
        return { x: Number(hit.x.toFixed(2)), z: Number(hit.z.toFixed(2)) };
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current.xrActive) return;
      isDragging = true;
      movedDistance = 0;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointer = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || stateRef.current.xrActive) return;
      const dx = e.clientX - lastPointer.x;
      const dy = e.clientY - lastPointer.y;
      movedDistance += Math.hypot(dx, dy);
      lastPointer = { x: e.clientX, y: e.clientY };

      if (stateRef.current.activeTool === 'walk') {
        const hit = screenToFloor(e.clientX, e.clientY);
        if (hit) callbacksRef.current.onAvatarMove(hit);
        return;
      }

      if (stateRef.current.cameraView === '3d') {
        orbitYaw -= dx * 0.0065;
        orbitPitch = Math.max(0.35, Math.min(1.48, orbitPitch + dy * 0.0065));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging || stateRef.current.xrActive) return;
      isDragging = false;

      // Tap / Click action
      if (movedDistance < 7) {
        const { activeTool: tool } = stateRef.current;
        const hit = screenToFloor(pointerDownPos.x, pointerDownPos.y);
        if (!hit) return;

        if (tool === 'door' || tool === 'desk' || tool === 'window') {
          callbacksRef.current.onPlacePin(tool, hit);
          return;
        }
        if (tool === 'walk') {
          callbacksRef.current.onAvatarMove(hit);
          return;
        }

        // Raycast palace cell selection
        const rect = renderer.domElement.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const fills = Array.from(cellMeshes.values()).map((c) => c.fill);
        const hits = raycaster.intersectObjects(fills, false);
        if (hits.length > 0) {
          const dir = hits[0].object.userData.palaceDir as DirectionKey | undefined;
          if (dir) callbacksRef.current.onSelectDir(dir);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (stateRef.current.xrActive) return;
      orbitDist = Math.max(4.0, Math.min(16, orbitDist + e.deltaY * 0.005));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let lastClock = performance.now();
    let frameCounter = 0;

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastClock) / 1000);
      lastClock = now;

      const s = stateRef.current;
      if (s.paused && !s.xrActive) {
        return;
      }
      frameCounter++;
      const cx = (s.bounds.minX + s.bounds.maxX) / 2;
      const cz = (s.bounds.minZ + s.bounds.maxZ) / 2;
      const roomW = Math.max(1.2, s.bounds.maxX - s.bounds.minX);
      const roomD = Math.max(1.2, s.bounds.maxZ - s.bounds.minZ);

      // Process WASD walking in simulator
      if (!s.xrActive && keysRef.current.size > 0) {
        const speed = 2.6 * dt;
        let mx = 0;
        let mz = 0;
        if (keysRef.current.has('w') || keysRef.current.has('arrowup')) mz -= 1;
        if (keysRef.current.has('s') || keysRef.current.has('arrowdown')) mz += 1;
        if (keysRef.current.has('a') || keysRef.current.has('arrowleft')) mx -= 1;
        if (keysRef.current.has('d') || keysRef.current.has('arrowright')) mx += 1;
        if (mx !== 0 || mz !== 0) {
          const len = Math.hypot(mx, mz);
          const next = {
            x: Number((s.avatarPos.x + (mx / len) * speed).toFixed(2)),
            z: Number((s.avatarPos.z + (mz / len) * speed).toFixed(2))
          };
          callbacksRef.current.onAvatarMove(next);
        }
      }

      // If in WebXR AR, sample real device pose as user walks X/Y
      if (s.xrActive) {
        metricGrid.visible = false;
        spatialRoot.position.y = xrFloorYRef.current;
        const xrCam = renderer.xr.getCamera();
        const camPos = new THREE.Vector3();
        xrCam.getWorldPosition(camPos);
        avatarGroup.position.set(camPos.x, 0.03, camPos.z);
        if (s.isScanning && frameCounter % 6 === 0) {
          callbacksRef.current.onXrBoundsSample({
            x: Number(camPos.x.toFixed(2)),
            z: Number(camPos.z.toFixed(2))
          });
        }
      } else {
        metricGrid.visible = true;
        spatialRoot.position.y = 0;
        avatarGroup.position.set(s.avatarPos.x, 0.03, s.avatarPos.z);

        // Smooth camera target (auto-fit portrait mobile screens so full Luo Pan is visible)
        const target = new THREE.Vector3(cx, 0, cz);
        const aspectFactor = 1 / Math.max(0.58, Math.min(1, camera.aspect * 1.25));
        if (s.cameraView === 'top') {
          const topHeight = Math.max(7.2, Math.max(roomW, roomD) * 1.85) * aspectFactor;
          camera.position.lerp(new THREE.Vector3(cx, topHeight, cz + 0.01), 0.14);
          camera.lookAt(target);
        } else {
          const d = orbitDist * aspectFactor;
          const desired = new THREE.Vector3(
            cx + d * Math.sin(orbitYaw) * Math.cos(orbitPitch),
            d * Math.sin(orbitPitch),
            cz + d * Math.cos(orbitYaw) * Math.cos(orbitPitch)
          );
          camera.position.lerp(desired, 0.14);
          camera.lookAt(target);
        }
      }

      // Update Room perimeter outline
      roomOutlineGeom.setFromPoints([
        new THREE.Vector3(s.bounds.minX, 0.015, s.bounds.minZ),
        new THREE.Vector3(s.bounds.maxX, 0.015, s.bounds.minZ),
        new THREE.Vector3(s.bounds.maxX, 0.015, s.bounds.maxZ),
        new THREE.Vector3(s.bounds.minX, 0.015, s.bounds.maxZ)
      ]);

      // Update Nine Palace 3x3 cells & outer Luo Pan rings
      palaceGroup.position.set(cx, 0.005, cz);
      palaceGroup.rotation.y = (-s.northOffsetDeg * Math.PI) / 180;

      const luopanRadius = Math.hypot(roomW / 2, roomD / 2) * 1.24;
      luopanGroup.scale.set(luopanRadius, 1, luopanRadius);
      lpDisc.visible = !s.xrActive;

      const cellW = roomW / 3;
      const cellD = roomD / 3;

      s.analysis.palaces.forEach((p) => {
        const entry = cellMeshes.get(p.dir);
        if (!entry) return;
        const xOff = (p.col - 1) * cellW;
        const zOff = (p.row - 1) * cellD;

        entry.fill.position.set(xOff, 0, zOff);
        entry.fill.scale.set(cellW * 0.96, 1, cellD * 0.96);

        entry.border.position.set(xOff, 0.006, zOff);
        entry.border.scale.set(cellW * 0.96, 1, cellD * 0.96);

        const hex = TIER_HEX[p.tier] ?? 0xd6b57c;
        const isSel = p.dir === s.selectedDir;
        entry.fill.material.color.setHex(isSel ? 0xf59e0b : hex);
        entry.fill.material.opacity = isSel ? 0.32 : s.xrActive ? 0.24 : 0.17;
        entry.border.material.color.setHex(isSel ? 0xea580c : hex);
        entry.border.material.opacity = isSel ? 0.95 : 0.55;
      });

      // Position North indicator needle just beyond outer Luo Pan rim
      northCone.position.set(0, 0.02, -luopanRadius - 0.18);

      // Update Walk trail
      if (s.walkTrail.length >= 2) {
        trailGeom.setFromPoints(
          s.walkTrail.map((pt) => new THREE.Vector3(pt.x, 0, pt.z))
        );
        trailLine.visible = true;
      } else {
        trailLine.visible = false;
      }

      // Update Pins
      if (s.pins.door) {
        doorMesh.position.set(s.pins.door.x, 0.04, s.pins.door.z);
        doorMesh.visible = true;
      } else {
        doorMesh.visible = false;
      }
      if (s.pins.desk) {
        deskMesh.position.set(s.pins.desk.x, 0.04, s.pins.desk.z);
        deskMesh.visible = true;
      } else {
        deskMesh.visible = false;
      }
      if (s.pins.window) {
        windowMesh.position.set(s.pins.window.x, 0.04, s.pins.window.z);
        windowMesh.visible = true;
      } else {
        windowMesh.visible = false;
      }

      // Sync AR-detected Office Draft 3D furniture blocks
      const activeIds = new Set(s.draftObjects.map((o) => o.id));
      for (const [id, mesh] of draftMeshPool.entries()) {
        if (!activeIds.has(id)) {
          draftGroup.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          draftMeshPool.delete(id);
        }
      }
      for (const obj of s.draftObjects) {
        let mesh = draftMeshPool.get(obj.id);
        if (!mesh) {
          const dim =
            obj.kind === 'desk'
              ? [0.76, 0.14, 0.44]
              : obj.kind === 'plant'
                ? [0.28, 0.24, 0.28]
                : obj.kind === 'chair'
                  ? [0.36, 0.16, 0.36]
                  : [0.42, 0.18, 0.3];
          const color =
            obj.kind === 'plant'
              ? 0x10b981
              : obj.kind === 'desk' || obj.kind === 'screen'
                ? 0xf59e0b
                : 0xd97706;
          mesh = new THREE.Mesh(
            new THREE.BoxGeometry(dim[0], dim[1], dim[2]),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78 })
          );
          draftGroup.add(mesh);
          draftMeshPool.set(obj.id, mesh);
        }
        mesh.position.set(obj.x, 0.09, obj.z);
      }

      // Update Sha lines
      const shaPts: THREE.Vector3[] = [];
      if (s.analysis.shaList.some((x) => x.id === 'door_clash') && s.pins.door && s.pins.desk) {
        shaPts.push(
          new THREE.Vector3(s.pins.door.x, 0, s.pins.door.z),
          new THREE.Vector3(s.pins.desk.x, 0, s.pins.desk.z)
        );
      }
      if (
        s.analysis.shaList.some((x) => x.id === 'through_draft') &&
        s.pins.door &&
        s.pins.window
      ) {
        shaPts.push(
          new THREE.Vector3(s.pins.door.x, 0, s.pins.door.z),
          new THREE.Vector3(s.pins.window.x, 0, s.pins.window.z)
        );
      }
      if (shaPts.length > 0) {
        shaLineGeom.setFromPoints(shaPts);
        shaLine.visible = true;
      } else {
        shaLine.visible = false;
      }

      renderer.render(scene, camera);

      // Project crisp HTML badges every 2 frames
      if (frameCounter % 2 === 0) {
        const activeCam = s.xrActive ? renderer.xr.getCamera() : camera;
        const w = container.clientWidth;
        const h = container.clientHeight;
        palaceGroup.updateMatrixWorld(true);
        spatialRoot.updateMatrixWorld(true);

        const nextBadges: ProjectedBadge[] = s.analysis.palaces.map((p) => {
          const local = new THREE.Vector3((p.col - 1) * cellW, 0.08, (p.row - 1) * cellD);
          local.applyMatrix4(palaceGroup.matrixWorld);
          local.project(activeCam);
          return {
            dir: p.dir,
            x: (local.x * 0.5 + 0.5) * w,
            y: (-local.y * 0.5 + 0.5) * h,
            visible: local.z > -1 && local.z < 1
          };
        });
        setBadges(nextBadges);

        const nextPins: ProjectedPin[] = [];
        (['door', 'desk', 'window'] as const).forEach((kind) => {
          const pin = s.pins[kind];
          if (!pin) return;
          const v = new THREE.Vector3(pin.x, 0.24, pin.z);
          v.applyMatrix4(spatialRoot.matrixWorld);
          v.project(activeCam);
          nextPins.push({
            kind,
            x: (v.x * 0.5 + 0.5) * w,
            y: (-v.y * 0.5 + 0.5) * h,
            visible: v.z > -1 && v.z < 1
          });
        });
        setPinBadges(nextPins);

        const nextDrafts: ProjectedDraft[] = s.draftObjects.map((obj) => {
          const v = new THREE.Vector3(obj.x, 0.28, obj.z);
          v.applyMatrix4(spatialRoot.matrixWorld);
          v.project(activeCam);
          return {
            id: obj.id,
            kind: obj.kind,
            x: (v.x * 0.5 + 0.5) * w,
            y: (-v.y * 0.5 + 0.5) * h,
            visible: v.z > -1 && v.z < 1
          };
        });
        setDraftBadges(nextDrafts);
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      if (xrSessionRef.current) {
        xrSessionRef.current.end().catch(() => {});
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const palaceByDir = new Map(analysis.palaces.map((p) => [p.dir, p]));

  return (
    <div className="stage-shell" ref={containerRef}>
      {/* Single-line floating palace markers projected over 3D grid */}
      <div className="stage-overlay-layer">
        {badges.map((b) => {
          if (!b.visible) return null;
          const p = palaceByDir.get(b.dir);
          if (!p) return null;
          const isSelected = p.dir === selectedDir;

          return (
            <button
              key={p.dir}
              type="button"
              onClick={() => onSelectDir(p.dir)}
              className={`palace-pill tier-${p.tier} ${isSelected ? 'selected' : ''} ${activeTool !== 'select' ? 'pill-passthrough' : ''}`}
              style={{ transform: `translate(-50%, -50%) translate(${b.x}px, ${b.y}px)` }}
            >
              {layerMode === 'stars' && (
                <>
                  <StarIcon num={p.annualStar.num} size={13} />
                  <span>{p.annualStar.label}</span>
                  {p.isTaiSui && <ShieldAlert size={12} className="inline-warn" />}
                </>
              )}
              {layerMode === 'bazhai' && (
                <span>{p.bazhai ? p.bazhai.name : p.dirLabel}</span>
              )}
              {layerMode === 'zodiac' && (
                <span>
                  {p.zodiacTags[0] ?? (p.isTaiSui ? '太歲' : p.isSuiPo ? '歲破' : p.dirLabel)}
                </span>
              )}
              {layerMode === 'score' && <span className="mono">{p.score}</span>}
            </button>
          );
        })}

        {pinBadges.map((pb) => {
          if (!pb.visible) return null;
          return (
            <div
              key={pb.kind}
              className={`pin-chip pin-${pb.kind}`}
              style={{ transform: `translate(-50%, -50%) translate(${pb.x}px, ${pb.y}px)` }}
            >
              {pb.kind === 'door' && <DoorOpen size={13} />}
              {pb.kind === 'desk' && <Armchair size={13} />}
              {pb.kind === 'window' && <AppWindow size={13} />}
            </div>
          );
        })}

        {draftBadges.map((db) => {
          if (!db.visible) return null;
          return (
            <div
              key={db.id}
              className={`draft-chip draft-${db.kind}`}
              style={{ transform: `translate(-50%, -50%) translate(${db.x}px, ${db.y}px)` }}
            >
              {db.kind === 'desk' && <Table2 size={12} />}
              {db.kind === 'chair' && <Armchair size={12} />}
              {db.kind === 'screen' && <Monitor size={12} />}
              {db.kind === 'plant' && <Trees size={12} />}
              {db.kind === 'storage' && <Package size={12} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
