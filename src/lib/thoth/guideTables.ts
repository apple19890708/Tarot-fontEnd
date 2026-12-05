// 托特學習手冊（v31）的速查表：把後端 /api/thoth/guide 的資料組成 Markdown 表格。
// 資料（質點、星座、行星與星座的力量、元素關係）只有後端一份（D2），這裡只決定欄位與順序，不寫內容。
import type { ThothElement, ThothElementRelation, ThothGuideResponse, ThothPillar, ThothPlanet, ThothTier } from '../../types'

const ELEMENT_ORDER: ThothElement[] = ['fire', 'water', 'air', 'earth']
const PLANET_ORDER: ThothPlanet[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn']
const PILLAR_ORDER: ThothPillar[] = ['mercy', 'severity', 'balance']
const TIER_ORDER: ThothTier[] = ['supernal', 'ethical', 'astral', 'material']
// 用詞和手冊第 1 章、結果頁一致
export const RELATION_LABELS: Record<ThothElementRelation, string> = { same: '同類', friendly: '互助', neutral: '中性', contrary: '相剋' }
const SIDE_LABELS: Record<string, string> = { right: '右', left: '左', middle: '中' }

function table(header: string[], rows: string[][]) {
  return [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((row) => `| ${row.join(' | ')} |`)].join('\n')
}

type TableBuilder = (guide: ThothGuideResponse) => string

const BUILDERS: Record<string, TableBuilder> = {
  'element-relations': (guide) => {
    const zh = (key: ThothElement) => guide.astrology.elements[key].zh
    return table(
      ['', ...ELEMENT_ORDER.map(zh)],
      ELEMENT_ORDER.map((a) => [`**${zh(a)}**`, ...ELEMENT_ORDER.map((b) => RELATION_LABELS[guide.elementRelations[a][b]])]),
    )
  },
  planets: (guide) =>
    table(
      ['行星', '代表的力量'],
      PLANET_ORDER.map((key) => [guide.astrology.planets[key].zh, guide.planetForces[key]]),
    ),
  sephiroth: (guide) =>
    table(
      ['#', '名稱', '一句話', '對應的天體'],
      guide.tree.sephiroth.map((s) => [String(s.number), `${s.zh}（${s.name}）`, s.theme, s.body]),
    ),
  pillars: (guide) =>
    table(
      ['柱', '質點', '方向'],
      PILLAR_ORDER.map((key) => {
        const pillar = guide.tree.pillars[key]
        const numbers = guide.tree.sephiroth.filter((s) => s.pillar === key).map((s) => s.number)
        const side = pillar.side ? `（${SIDE_LABELS[pillar.side] ?? pillar.side}）` : ''
        return [`${pillar.zh}${side}`, numbers.join('、'), pillar.theme]
      }),
    ),
  tiers: (guide) =>
    table(
      ['層', '質點', '重點'],
      TIER_ORDER.map((key) => {
        const tier = guide.tree.tiers[key]
        return [tier.zh, guide.tree.sephiroth.filter((s) => s.tier === key).map((s) => s.number).join('、'), tier.theme]
      }),
    ),
  signs: (guide) =>
    table(
      ['星座', '元素', '守護星', '代表的力量'],
      guide.astrology.signs.map((sign) => [
        sign.zh,
        guide.astrology.elements[sign.element].zh,
        guide.astrology.planets[sign.ruler].zh,
        guide.signForces[sign.key],
      ]),
    ),
}

export const GUIDE_TABLE_KEYS = Object.keys(BUILDERS)

/** 速查表的 Markdown；不認得的 key 回空字串（頁面就不畫） */
export function guideTableMarkdown(key: string, guide: ThothGuideResponse) {
  return BUILDERS[key]?.(guide) ?? ''
}
