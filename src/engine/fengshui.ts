export type DirectionKey = 'NW' | 'N' | 'NE' | 'W' | 'C' | 'E' | 'SW' | 'S' | 'SE';
export type ElementType = 'water' | 'earth' | 'wood' | 'metal' | 'fire';
export type StarRating = 'peak' | 'good' | 'caution' | 'bad' | 'danger';
export type Gender = 'M' | 'F';

export interface UserProfile {
  birthYear: number;
  birthMonth: number;
  gender: Gender;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FloorPin {
  x: number;
  z: number;
}

export type DraftObjectKind = 'desk' | 'chair' | 'screen' | 'plant' | 'storage';

export interface DraftObject {
  id: string;
  kind: DraftObjectKind;
  label: string;
  rawClass: string;
  x: number;
  z: number;
  score: number;
}

export interface OfficePins {
  door: FloorPin | null;
  desk: FloorPin | null;
  window: FloorPin | null;
}

export interface StarMeta {
  num: number;
  label: string;
  element: ElementType;
  rating: StarRating;
  color: string;
  remedyElement: ElementType;
  tag: string;
}

export interface BaZhaiInfo {
  name: string;
  auspicious: boolean;
}

export interface PalaceAnalysis {
  dir: DirectionKey;
  dirLabel: string;
  luoShu: number;
  row: number;
  col: number;
  annualStar: StarMeta;
  monthlyStar: StarMeta;
  comboTag: string;
  comboGood: boolean;
  bazhai: BaZhaiInfo | null;
  zodiacTags: string[];
  isTaiSui: boolean;
  isSuiPo: boolean;
  score: number;
  tier: StarRating;
  remedyElement: ElementType;
}

export interface GeometricSha {
  id: 'door_clash' | 'no_backing' | 'through_draft';
  label: string;
  severity: 'danger' | 'caution';
}

export interface FullAnalysis {
  year: number;
  month: number;
  fengShuiMonth: number;
  annualCenter: number;
  monthlyCenter: number;
  kuaNum: number;
  kuaName: string;
  kuaGroup: '東四' | '西四';
  zodiac: string;
  fateTemp: '寒命' | '熱命' | '平命';
  luckyElements: ElementType[];
  palaces: PalaceAnalysis[];
  shaList: GeometricSha[];
  deskPalace: DirectionKey | null;
  doorPalace: DirectionKey | null;
}

export const DIRECTIONS_GRID: Array<{
  dir: DirectionKey;
  label: string;
  luoShu: number;
  row: number;
  col: number;
}> = [
  { dir: 'NW', label: '西北', luoShu: 6, row: 0, col: 0 },
  { dir: 'N', label: '正北', luoShu: 1, row: 0, col: 1 },
  { dir: 'NE', label: '東北', luoShu: 8, row: 0, col: 2 },
  { dir: 'W', label: '正西', luoShu: 7, row: 1, col: 0 },
  { dir: 'C', label: '中宮', luoShu: 5, row: 1, col: 1 },
  { dir: 'E', label: '正東', luoShu: 3, row: 1, col: 2 },
  { dir: 'SW', label: '西南', luoShu: 2, row: 2, col: 0 },
  { dir: 'S', label: '正南', luoShu: 9, row: 2, col: 1 },
  { dir: 'SE', label: '東南', luoShu: 4, row: 2, col: 2 }
];

// Luo Shu flying sequence starting from Center (5)
const LUO_SHU_SEQUENCE: DirectionKey[] = ['C', 'NW', 'W', 'NE', 'S', 'N', 'SW', 'E', 'SE'];

export const STAR_META: Record<number, StarMeta> = {
  1: { num: 1, label: '1白', element: 'water', rating: 'good', color: '#38BDF8', remedyElement: 'metal', tag: '人緣' },
  2: { num: 2, label: '2黑', element: 'earth', rating: 'caution', color: '#F59E0B', remedyElement: 'metal', tag: '病符' },
  3: { num: 3, label: '3碧', element: 'wood', rating: 'bad', color: '#F97316', remedyElement: 'fire', tag: '是非' },
  4: { num: 4, label: '4綠', element: 'wood', rating: 'good', color: '#34D399', remedyElement: 'water', tag: '文昌' },
  5: { num: 5, label: '5黃', element: 'earth', rating: 'danger', color: '#EF4444', remedyElement: 'metal', tag: '大煞' },
  6: { num: 6, label: '6白', element: 'metal', rating: 'good', color: '#CBD5E1', remedyElement: 'earth', tag: '權財' },
  7: { num: 7, label: '7赤', element: 'metal', rating: 'caution', color: '#FB7185', remedyElement: 'water', tag: '破軍' },
  8: { num: 8, label: '8白', element: 'earth', rating: 'good', color: '#22C58B', remedyElement: 'fire', tag: '財星' },
  9: { num: 9, label: '9紫', element: 'fire', rating: 'peak', color: '#FBBF24', remedyElement: 'wood', tag: '當旺' }
};

export const ELEMENT_LABEL: Record<ElementType, string> = {
  water: '水',
  earth: '土',
  wood: '木',
  metal: '金',
  fire: '火'
};

const KUA_NAMES: Record<number, string> = {
  1: '坎',
  2: '坤',
  3: '震',
  4: '巽',
  6: '乾',
  7: '兌',
  8: '艮',
  9: '離'
};

const EAST_GROUP = new Set([1, 3, 4, 9]);

const BAZHAI_MAP: Record<number, Record<Exclude<DirectionKey, 'C'>, BaZhaiInfo>> = {
  1: {
    N: { name: '伏位', auspicious: true },
    SE: { name: '生氣', auspicious: true },
    E: { name: '天醫', auspicious: true },
    S: { name: '延年', auspicious: true },
    NW: { name: '六煞', auspicious: false },
    NE: { name: '五鬼', auspicious: false },
    W: { name: '禍害', auspicious: false },
    SW: { name: '絕命', auspicious: false }
  },
  3: {
    E: { name: '伏位', auspicious: true },
    S: { name: '生氣', auspicious: true },
    N: { name: '天醫', auspicious: true },
    SE: { name: '延年', auspicious: true },
    NE: { name: '六煞', auspicious: false },
    NW: { name: '五鬼', auspicious: false },
    SW: { name: '禍害', auspicious: false },
    W: { name: '絕命', auspicious: false }
  },
  4: {
    SE: { name: '伏位', auspicious: true },
    N: { name: '生氣', auspicious: true },
    S: { name: '天醫', auspicious: true },
    E: { name: '延年', auspicious: true },
    W: { name: '六煞', auspicious: false },
    SW: { name: '五鬼', auspicious: false },
    NW: { name: '禍害', auspicious: false },
    NE: { name: '絕命', auspicious: false }
  },
  9: {
    S: { name: '伏位', auspicious: true },
    E: { name: '生氣', auspicious: true },
    SE: { name: '天醫', auspicious: true },
    N: { name: '延年', auspicious: true },
    SW: { name: '六煞', auspicious: false },
    W: { name: '五鬼', auspicious: false },
    NE: { name: '禍害', auspicious: false },
    NW: { name: '絕命', auspicious: false }
  },
  2: {
    SW: { name: '伏位', auspicious: true },
    NE: { name: '生氣', auspicious: true },
    W: { name: '天醫', auspicious: true },
    NW: { name: '延年', auspicious: true },
    S: { name: '六煞', auspicious: false },
    SE: { name: '五鬼', auspicious: false },
    E: { name: '禍害', auspicious: false },
    N: { name: '絕命', auspicious: false }
  },
  6: {
    NW: { name: '伏位', auspicious: true },
    W: { name: '生氣', auspicious: true },
    NE: { name: '天醫', auspicious: true },
    SW: { name: '延年', auspicious: true },
    N: { name: '六煞', auspicious: false },
    E: { name: '五鬼', auspicious: false },
    SE: { name: '禍害', auspicious: false },
    S: { name: '絕命', auspicious: false }
  },
  7: {
    W: { name: '伏位', auspicious: true },
    NW: { name: '生氣', auspicious: true },
    SW: { name: '天醫', auspicious: true },
    NE: { name: '延年', auspicious: true },
    SE: { name: '六煞', auspicious: false },
    S: { name: '五鬼', auspicious: false },
    N: { name: '禍害', auspicious: false },
    E: { name: '絕命', auspicious: false }
  },
  8: {
    NE: { name: '伏位', auspicious: true },
    SW: { name: '生氣', auspicious: true },
    NW: { name: '天醫', auspicious: true },
    W: { name: '延年', auspicious: true },
    E: { name: '六煞', auspicious: false },
    N: { name: '五鬼', auspicious: false },
    S: { name: '禍害', auspicious: false },
    SE: { name: '絕命', auspicious: false }
  }
};

const ZODIAC_LIST = ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'];
const BRANCH_TO_DIR: DirectionKey[] = ['N', 'NE', 'NE', 'E', 'SE', 'SE', 'S', 'SW', 'SW', 'W', 'NW', 'NW'];

// Key classical dual-star combinations (unordered pair a<=b)
const SPECIAL_COMBOS: Record<string, { tag: string; good: boolean }> = {
  '1-4': { tag: '文昌', good: true },
  '1-6': { tag: '官財', good: true },
  '1-8': { tag: '旺財', good: true },
  '1-9': { tag: '喜慶', good: true },
  '2-5': { tag: '二五', good: false },
  '2-3': { tag: '鬥牛', good: false },
  '3-7': { tag: '穿心', good: false },
  '4-9': { tag: '木火', good: true },
  '5-9': { tag: '火煞', good: false },
  '6-8': { tag: '武財', good: true },
  '7-9': { tag: '火金', good: false },
  '8-9': { tag: '大旺', good: true },
  '9-9': { tag: '雙旺', good: true }
};

function mod9(n: number): number {
  const m = ((n % 9) + 9) % 9;
  return m === 0 ? 9 : m;
}

export function getAnnualCenterStar(year: number): number {
  return mod9(2027 - year);
}

export function getFengShuiMonth(gregorianMonth: number): number {
  // Approximate Feng Shui solar month: Feb=1(寅), ..., Dec=11(子), Jan=12(丑)
  return gregorianMonth === 1 ? 12 : gregorianMonth - 1;
}

export function getMonthlyCenterStar(year: number, gregorianMonth: number): number {
  const fsYear = gregorianMonth === 1 ? year - 1 : year;
  const fsMonth = getFengShuiMonth(gregorianMonth);
  const branch = ((fsYear - 4) % 12 + 12) % 12;
  const month1Center = branch % 3 === 0 ? 8 : branch % 3 === 1 ? 5 : 2;
  return mod9(month1Center - (fsMonth - 1));
}

function flyForward(centerStar: number): Record<DirectionKey, number> {
  const out = {} as Record<DirectionKey, number>;
  LUO_SHU_SEQUENCE.forEach((dir, idx) => {
    out[dir] = mod9(centerStar + idx);
  });
  return out;
}

export function getPersonalKua(birthYear: number, gender: Gender): number {
  if (gender === 'M') {
    const raw = mod9(2000 - birthYear);
    return raw === 5 ? 2 : raw;
  }
  const raw = mod9(birthYear - 1994);
  return raw === 5 ? 8 : raw;
}

export function getFateTemp(birthMonth: number): {
  fateTemp: '寒命' | '熱命' | '平命';
  luckyElements: ElementType[];
} {
  if (birthMonth >= 5 && birthMonth <= 7) {
    return { fateTemp: '熱命', luckyElements: ['metal', 'water'] };
  }
  if (birthMonth >= 11 || birthMonth <= 2) {
    return { fateTemp: '寒命', luckyElements: ['wood', 'fire'] };
  }
  return { fateTemp: '平命', luckyElements: ['earth', 'metal'] };
}

export function getZodiacDirections(birthYear: number): {
  zodiac: string;
  peachDir: DirectionKey;
  horseDir: DirectionKey;
  nobleDir: DirectionKey;
} {
  const idx = ((birthYear - 4) % 12 + 12) % 12;
  const zodiac = ZODIAC_LIST[idx];
  const triad = idx % 4;
  // 0: 鼠龍猴 (申子辰), 1: 牛蛇雞 (巳酉丑), 2: 虎馬狗 (寅午戌), 3: 兔羊豬 (亥卯未)
  const peachMap: DirectionKey[] = ['W', 'S', 'E', 'N'];
  const horseMap: DirectionKey[] = ['NE', 'NW', 'SW', 'SE'];
  const nobleMap: DirectionKey[] = ['SE', 'N', 'NW', 'SW'];
  return {
    zodiac,
    peachDir: peachMap[triad],
    horseDir: horseMap[triad],
    nobleDir: nobleMap[triad]
  };
}

export const BIRTH_YEAR_MIN = 1920;
export const BIRTH_YEAR_MAX = 2030;
export const ANALYSIS_YEAR_MIN = 2020;
export const ANALYSIS_YEAR_MAX = 2035;

export function sanitizeYearDraft(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4);
}

export function parseCompleteBirthYear(draft: string): number | null {
  if (!/^\d{4}$/.test(draft)) return null;
  const num = Number(draft);
  if (num < BIRTH_YEAR_MIN || num > BIRTH_YEAR_MAX) return null;
  return num;
}

export function commitBirthYearDraft(draft: string, fallbackYear: number): number {
  const digits = sanitizeYearDraft(draft);
  if (!digits) return fallbackYear;
  const num = Number(digits);
  if (!Number.isFinite(num)) return fallbackYear;
  return Math.max(BIRTH_YEAR_MIN, Math.min(BIRTH_YEAR_MAX, Math.round(num)));
}

export function projectBearingPoint(
  origin: FloorPin,
  bearingDeg: number,
  distanceM: number
): FloorPin {
  const rad = (bearingDeg * Math.PI) / 180;
  const x = Number((origin.x + Math.sin(rad) * distanceM).toFixed(2)) || 0;
  const z = Number((origin.z - Math.cos(rad) * distanceM).toFixed(2)) || 0;
  return { x, z };
}

export function expandBoundsForPoint(
  prev: RoomBounds,
  pt: FloorPin,
  paddingM = 0.3
): RoomBounds {
  return {
    minX: Math.min(prev.minX, pt.x - paddingM),
    maxX: Math.max(prev.maxX, pt.x + paddingM),
    minZ: Math.min(prev.minZ, pt.z - paddingM),
    maxZ: Math.max(prev.maxZ, pt.z + paddingM)
  };
}

export function headingToDirection(deg: number): Exclude<DirectionKey, 'C'> {
  const norm = ((deg % 360) + 360) % 360;
  const sectors: Array<Exclude<DirectionKey, 'C'>> = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return sectors[Math.round(norm / 45) % 8];
}

/**
 * Rotate a room-space point into compass-aligned North-up coordinates,
 * then classify into one of the 9 palaces.
 */
export function pointToPalace(
  point: FloorPin,
  bounds: RoomBounds,
  northOffsetDeg: number
): DirectionKey {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const halfW = Math.max(0.5, (bounds.maxX - bounds.minX) / 2);
  const halfD = Math.max(0.5, (bounds.maxZ - bounds.minZ) / 2);

  const dx = point.x - cx;
  const dz = point.z - cz;
  const rad = (-northOffsetDeg * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dz * Math.sin(rad);
  const rz = dx * Math.sin(rad) + dz * Math.cos(rad);

  const nx = rx / halfW; // -1..1
  const nz = rz / halfD; // -1..1

  const col = nx < -0.333 ? 0 : nx > 0.333 ? 2 : 1;
  const row = nz < -0.333 ? 0 : nz > 0.333 ? 2 : 1;

  const found = DIRECTIONS_GRID.find((g) => g.row === row && g.col === col);
  return found ? found.dir : 'C';
}

export function detectGeometricSha(bounds: RoomBounds, pins: OfficePins): GeometricSha[] {
  const result: GeometricSha[] = [];
  const w = Math.max(1, bounds.maxX - bounds.minX);
  const d = Math.max(1, bounds.maxZ - bounds.minZ);

  if (pins.door && pins.desk) {
    // Door-to-desk axial alignment check (門沖)
    const dx = Math.abs(pins.door.x - pins.desk.x);
    const dz = Math.abs(pins.door.z - pins.desk.z);
    if (dx < w * 0.16 || dz < d * 0.16) {
      result.push({ id: 'door_clash', label: '門沖', severity: 'danger' });
    }
  }

  if (pins.desk) {
    // Check if desk sits near any solid perimeter wall (靠山)
    const distLeft = Math.abs(pins.desk.x - bounds.minX);
    const distRight = Math.abs(bounds.maxX - pins.desk.x);
    const distTop = Math.abs(pins.desk.z - bounds.minZ);
    const distBottom = Math.abs(bounds.maxZ - pins.desk.z);
    const minWallDist = Math.min(distLeft, distRight, distTop, distBottom);
    const minDim = Math.min(w, d);
    if (minWallDist > minDim * 0.28) {
      result.push({ id: 'no_backing', label: '無靠', severity: 'caution' });
    }
  }

  if (pins.door && pins.window) {
    // Opposite walls collinear check (穿堂煞)
    const dx = Math.abs(pins.door.x - pins.window.x);
    const dz = Math.abs(pins.door.z - pins.window.z);
    const farApartZ = dz > d * 0.65 && dx < w * 0.22;
    const farApartX = dx > w * 0.65 && dz < d * 0.22;
    if (farApartZ || farApartX) {
      result.push({ id: 'through_draft', label: '穿堂', severity: 'caution' });
    }
  }

  return result;
}

export function computeFullAnalysis(
  year: number,
  month: number,
  profile: UserProfile,
  bounds: RoomBounds,
  pins: OfficePins,
  northOffsetDeg: number
): FullAnalysis {
  const fsYear = month === 1 ? year - 1 : year;
  const fsMonth = getFengShuiMonth(month);
  const annualCenter = getAnnualCenterStar(fsYear);
  const monthlyCenter = getMonthlyCenterStar(year, month);
  const annualMap = flyForward(annualCenter);
  const monthlyMap = flyForward(monthlyCenter);

  const kuaNum = getPersonalKua(profile.birthYear, profile.gender);
  const kuaName = KUA_NAMES[kuaNum];
  const kuaGroup = EAST_GROUP.has(kuaNum) ? '東四' : '西四';
  const { fateTemp, luckyElements } = getFateTemp(profile.birthMonth);
  const { zodiac, peachDir, horseDir, nobleDir } = getZodiacDirections(profile.birthYear);

  const yearBranch = ((fsYear - 4) % 12 + 12) % 12;
  const taiSuiDir = BRANCH_TO_DIR[yearBranch];
  const suiPoDir = BRANCH_TO_DIR[(yearBranch + 6) % 12];

  const deskPalace = pins.desk ? pointToPalace(pins.desk, bounds, northOffsetDeg) : null;
  const doorPalace = pins.door ? pointToPalace(pins.door, bounds, northOffsetDeg) : null;
  const shaList = detectGeometricSha(bounds, pins);

  const starBaseScore: Record<number, number> = {
    9: 94,
    1: 86,
    8: 82,
    4: 80,
    6: 78,
    7: 55,
    2: 46,
    3: 42,
    5: 24
  };

  const palaces: PalaceAnalysis[] = DIRECTIONS_GRID.map((cell) => {
    const aNum = annualMap[cell.dir];
    const mNum = monthlyMap[cell.dir];
    const annualStar = STAR_META[aNum];
    const monthlyStar = STAR_META[mNum];

    const pairKey = aNum <= mNum ? `${aNum}-${mNum}` : `${mNum}-${aNum}`;
    const special = SPECIAL_COMBOS[pairKey];
    const comboTag = special ? special.tag : annualStar.tag;
    const comboGood = special ? special.good : annualStar.rating === 'peak' || annualStar.rating === 'good';

    const bazhai = cell.dir === 'C' ? null : BAZHAI_MAP[kuaNum][cell.dir];

    const zodiacTags: string[] = [];
    if (cell.dir === nobleDir) zodiacTags.push('貴人');
    if (cell.dir === peachDir) zodiacTags.push('桃花');
    if (cell.dir === horseDir) zodiacTags.push('驛馬');

    const isTaiSui = cell.dir === taiSuiDir;
    const isSuiPo = cell.dir === suiPoDir;

    let score = starBaseScore[aNum] * 0.65 + starBaseScore[mNum] * 0.35;
    if (bazhai) score += bazhai.auspicious ? 9 : -8;
    if (zodiacTags.length > 0) score += 5;
    if (luckyElements.includes(annualStar.element)) score += 4;
    if (isTaiSui || isSuiPo) score -= 6;
    if (deskPalace === cell.dir && shaList.length > 0) {
      score -= shaList.length * 7;
    }
    const clamped = Math.max(12, Math.min(99, Math.round(score)));

    const tier: StarRating =
      clamped >= 88
        ? 'peak'
        : clamped >= 70
          ? 'good'
          : clamped >= 52
            ? 'caution'
            : clamped >= 38
              ? 'bad'
              : 'danger';

    return {
      dir: cell.dir,
      dirLabel: cell.label,
      luoShu: cell.luoShu,
      row: cell.row,
      col: cell.col,
      annualStar,
      monthlyStar,
      comboTag,
      comboGood,
      bazhai,
      zodiacTags,
      isTaiSui,
      isSuiPo,
      score: clamped,
      tier,
      remedyElement: annualStar.remedyElement
    };
  });

  return {
    year,
    month,
    fengShuiMonth: fsMonth,
    annualCenter,
    monthlyCenter,
    kuaNum,
    kuaName,
    kuaGroup,
    zodiac,
    fateTemp,
    luckyElements,
    palaces,
    shaList,
    deskPalace,
    doorPalace
  };
}
