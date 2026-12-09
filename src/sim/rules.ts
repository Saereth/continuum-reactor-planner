import { GAME, blockById } from './gameData'

export type RuleFunc = '>' | '<' | '=' | '-' | '^'

export interface Condition {
  func: RuleFunc
  count: number
  raw: string
  blocks: Set<string>
  matchesShell: boolean
}

const COND_FUNC = /=|-|>|<|\^/
const ACTIVE_CHECK = /^(?!.*active_).+_heat_sink$/

const ruleCount = (rule: string): number => {
  const last = Number.parseInt(rule.substring(rule.length - 1), 10)
  return Number.isNaN(last) ? 1 : Math.max(last, 1)
}

const ruleFunc = (rule: string): RuleFunc => {
  const m = rule.match(COND_FUNC)
  return (m ? m[0] : '>') as RuleFunc
}

const collectBlocks = (parts: string[]): string[] => {
  const out: string[] = []
  for (const part of parts) {
    if (part.includes('#')) {
      out.push(...(GAME.ruleTags[part.replace('#', '')] ?? []))
    } else {
      out.push(part.includes(':') ? part : `nuclearcraft:${part}`)
      if (ACTIVE_CHECK.test(part)) {
        if (part.includes(':')) {
          const [ns, path] = part.split(':')
          out.push(`${ns}:active_${path}`)
        } else {
          out.push(`nuclearcraft:active_${part}`)
        }
      }
    }
  }
  return out
}

export const compileRule = (rule: string): Condition => {
  const blocks = new Set(collectBlocks(rule.split(/=|-|>|<|\^/)[0].split('|')))
  const matchesShell = GAME.shell.tag.some((id) => blocks.has(id))
  return { func: ruleFunc(rule), count: ruleCount(rule), raw: rule, blocks, matchesShell }
}

const compiled = new Map<string, Condition[]>()

export const conditionsFor = (blockId: string): Condition[] => {
  let c = compiled.get(blockId)
  if (!c) {
    c = (blockById(blockId)?.rules ?? []).map(compileRule)
    compiled.set(blockId, c)
  }
  return c
}

const lang = (key: string, ...args: (string | number)[]): string => {
  let s = GAME.ruleLang[key] ?? key
  for (const a of args) s = s.replace('%s', String(a))
  return s
}

const nameOfRulePart = (part: string): string => {
  if (part.startsWith('#')) {
    const tag = part.slice(1)
    if (tag === 'nuclearcraft:moderators') return 'Moderator'
    if (tag === 'nuclearcraft:fission_reactor_casing') return 'Reactor Casing'
    return tag
  }
  const id = part.includes(':') ? part : `nuclearcraft:${part}`
  const b = blockById(id)
  if (b) return b.name.replace(/^Fission Reactor /, '')
  if (id === 'nuclearcraft:fission_reactor_irradiation_chamber') return 'Irradiation Chamber'
  return id.split(':')[1]
}

export const describeCondition = (cond: Condition): string => {
  const parts = cond.raw.split(/=|-|>|<|\^/)[0].split('|')
  const names = parts.map(nameOfRulePart).join(` ${lang('heat_sink.or')} `)
  const n = String(cond.count)
  switch (cond.func) {
    case '>':
      return lang(cond.count === 1 ? 'heat_sink.atleast' : 'heat_sink.atleasts', n, names)
    case '-':
      return lang('heat_sink.between', n, names).replace(/^between \d+ /, 'between two ')
    case '=':
      return lang(cond.count === 1 ? 'heat_sink.exact' : 'heat_sink.exacts', n, names)
    case '<':
      return lang('heat_sink.less_than', n, names)
    case '^':
      return lang('heat_sink.in_corner', n, names)
  }
}

export const describeRules = (blockId: string): string => {
  const conds = conditionsFor(blockId)
  if (!conds.length) return 'No placement rule'
  return lang('heat_sink.placement.rule', conds.map(describeCondition).join(` ${lang('heat_sink.and')} `))
}
