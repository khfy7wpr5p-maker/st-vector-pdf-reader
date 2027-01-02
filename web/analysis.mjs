// Only printed symbols are candidates. The PDF's horizontal spacing is not a clock.
const quality = /^(?:m|M|maj|min|dim|aug|sus[24]?|add(?:2|4|9|11|13)|[+°ø-])?(?:5|6|7|9|11|13)?(?:[#b](?:5|9|11|13))?$/

export function parseSymbol(source) {
  const text = source.replaceAll('♭', 'b').replaceAll('♯', '#').replaceAll('−', '-')
  if (text === 'N.C.' || text === 'NC') return { symbol: 'N.C.', review: false }
  const parts = /^([A-Ga-g])([#b]?)([^/]*)(\/[A-G][#b]?)?$/.exec(text)
  if (!parts || !quality.test(parts[3])) return null
  const [,root,alter,suffix,bass = ''] = parts
  const review = root !== root.toUpperCase()
  return { symbol: review && !suffix ? null : root.toUpperCase() + alter + suffix + bass, review }
}

export const minVectorPaths = 5

function classify(hasText, paths, images) {
  // Clipping and a paper background can add paths to a scan.
  if (images) return hasText || paths >= minVectorPaths ? 'mixed' : 'scan'
  if (paths >= minVectorPaths) return 'vector'
  if (hasText) return 'text'
  return paths ? 'unknown' : 'empty'
}

// Split a PDF run into visible words. Boxes within one run are approximations.
function tokensOf({text, x, y, w, h}) {
  const unit = w / text.length
  return Array.from(text.matchAll(/\S+/gu), match => ({
    source: match[0], approximate: match[0].length !== text.length, x: x + match.index * unit, y, w: unit * match[0].length, h,
  }))
}

function groupRows(tokens) {
  tokens.sort((a,b) => a.y - b.y)
  const rows = []
  for (const token of tokens) {
    const row = rows.at(-1)
    if (row && token.y - row[0].y <= .42 * Math.max(row[0].h, token.h)) row.push(token)
    else rows.push([token])
  }
  return rows
}

function joinPieces(row) {
  const result = []
  row.sort((a,b) => a.x - b.x)
  for (let i=0; i<row.length; i++) {
    const part = row[i]
    const bass = row[i+1]
    if (part.source === '/' && bass && /^[A-G][#b♯♭]?$/.test(bass.source)
        && Math.abs(bass.x-part.x-part.w) < .22 * part.h) {
      part.approximate ||= bass.approximate
      part.source += bass.source
      part.w = bass.x + bass.w - part.x
      i++
    }
    const prev = result.at(-1)
    const gap = prev ? part.x - prev.x - prev.w : Infinity
    if (prev && Math.abs(gap) < .22 * Math.max(part.h, prev.h)
      && /^[mM#♯b♭+°ø0-9/]/u.test(part.source) && parseSymbol(prev.source + part.source)) {
      prev.approximate ||= part.approximate
      prev.source += part.source
      prev.w = part.x + part.w - prev.x
      prev.h = Math.max(prev.y, part.y) - Math.min(prev.y - prev.h, part.y - part.h)
      prev.y = Math.max(prev.y, part.y)
    } else result.push(part)
  }
  return result
}

export function analysePage({ words, paths, images, width, height, number, hiddenText = false }) {
  const visible = words.filter(({text,x,y,w,h}) =>
    text.trim() && [x,y,w,h].every(Number.isFinite) && w > 0 && h > 0 &&
    x + w > 0 && x < width && y > 0 && y - h < height)
  const kind = classify(visible.length, paths, images)
  const chords = []
  for (const row of groupRows(visible.flatMap(tokensOf).filter(t=>t.x < width && t.x+t.w > 0))) {
    const pieces = joinPieces(row)
    const symbols = pieces.map(p => parseSymbol(p.source))
    if (symbols.some(s => !s)) continue // ordinary prose, lyrics or unsupported notation
    for (const [index,{source,approximate,x,y,w,h}] of pieces.entries()) {
      const {symbol, review} = symbols[index]
      const isolated = pieces.length === 1 && /^[A-Ga-g]$/.test(source)
      const left = Math.max(0,x)
      const top = Math.max(0,y-h)
      chords.push({ source, symbol: isolated ? null : symbol, review: review || isolated || hiddenText || kind === 'mixed',
        page: number, beat: null, approximate: approximate || left!==x || top!==y-h || x+w>width || y>height,
        box: {x:left, y:top, w: Math.min(width, x+w)-left, h:Math.min(height,y)-top} })
    }
  }
  return {number, kind, width, height, paths, images, chords}
}
