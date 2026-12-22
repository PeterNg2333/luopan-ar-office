import {
  ELEMENT_LABEL,
  pointToPalace,
  type DraftObject,
  type FullAnalysis,
  type RoomBounds,
  type UserProfile
} from './fengshui';

export function buildGeminiPrompt(
  analysis: FullAnalysis,
  profile: UserProfile,
  bounds: RoomBounds,
  northOffsetDeg: number,
  draftObjects: DraftObject[] = []
): string {
  const widthM = (bounds.maxX - bounds.minX).toFixed(2);
  const depthM = (bounds.maxZ - bounds.minZ).toFixed(2);
  const luckyStr = analysis.luckyElements.map((e) => ELEMENT_LABEL[e]).join('、');

  const gridLines = analysis.palaces
    .map((p) => {
      const tags = [
        p.bazhai ? `${p.bazhai.name}(${p.bazhai.auspicious ? '吉' : '凶'})` : null,
        ...p.zodiacTags,
        p.isTaiSui ? '太歲方' : null,
        p.isSuiPo ? '歲破方' : null,
        analysis.deskPalace === p.dir ? '【我的座位】' : null,
        analysis.doorPalace === p.dir ? '【辦公室大門】' : null
      ]
        .filter(Boolean)
        .join(' / ');

      return `- ${p.dirLabel}(${p.dir})：年星 ${p.annualStar.label}(${ELEMENT_LABEL[p.annualStar.element]}) + 月星 ${p.monthlyStar.label}｜綜合${p.score}分｜${p.comboTag}${tags ? `｜${tags}` : ''}`;
    })
    .join('\n');

  const shaText =
    analysis.shaList.length > 0
      ? analysis.shaList.map((s) => s.label).join('、')
      : '未偵測到明顯幾何形煞';

  const draftText =
    draftObjects.length > 0
      ? draftObjects
          .map((obj) => {
            const pDir = pointToPalace({ x: obj.x, z: obj.z }, bounds, northOffsetDeg);
            const pLabel = analysis.palaces.find((p) => p.dir === pDir)?.dirLabel ?? pDir;
            return `${obj.label}(${obj.rawClass}@${pLabel})`;
          })
          .join('、')
      : '無';

  return [
    `你是一位精通玄空九宮飛星與八宅風水的現代辦公室空間顧問。以下是由 AR 實景掃描與程式精準排出的辦公室數據，請直接根據數據給予具體、實用、簡潔的佈局與化煞建議（勿重新排盤）：`,
    ``,
    `【基本資料】`,
    `- 排盤時間：${analysis.year}年${analysis.month}月（九運）`,
    `- 空間尺寸：X ${widthM}m × Y ${depthM}m（羅盤偏移 ${Math.round(northOffsetDeg)}°）`,
    `- 用戶命理：${profile.birthYear}年${profile.birthMonth}月（${profile.gender === 'M' ? '男' : '女'}）｜生肖屬${analysis.zodiac}｜本命卦：${analysis.kuaName}卦（${analysis.kuaGroup}命）｜${analysis.fateTemp}（喜${luckyStr}）`,
    `- 幾何形煞檢測：${shaText}`,
    `- AR 物件掃描草圖：${draftText}`,
    ``,
    `【辦公室九宮飛星盤】`,
    gridLines,
    ``,
    `【請提供】`,
    `1. 最佳辦公座位推薦（Top 2 宮位）與面對方向`,
    `2. 目前座位的吉凶分析與低調辦公室化煞擺設（顏色/材質/植物）`,
    `3. 本月要特別避開的煞位提醒`
  ].join('\n');
}
