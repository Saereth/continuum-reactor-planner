const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

export const packCells = (cells: (string | null)[]): { palette: string[]; data: string } => {
  const palette: string[] = []
  const index = new Map<string, number>()
  let data = ''
  for (const c of cells) {
    if (!c) {
      data += '.'
      continue
    }
    let i = index.get(c)
    if (i === undefined) {
      i = palette.length
      palette.push(c)
      index.set(c, i)
    }
    data += DIGITS[i]
  }
  return { palette, data }
}

export const unpackCells = (palette: string[], data: string): (string | null)[] =>
  [...data].map((ch) => (ch === '.' ? null : (palette[DIGITS.indexOf(ch)] ?? null)))
