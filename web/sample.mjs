// A tiny original three-bar exercise. Every PDF stream uses ASCII bytes.
// A Type 3 font exposes standard SMuFL identities via the ToUnicode map.
function stream(text, meta = '') {
  return '<< /Length ' + text.length + ' ' + meta + ' >>\nstream\n' + text + '\nendstream'
}

export function examplePdf({ scan = false, symbols = ['Am', 'E', 'Dm'] } = {}) {
  const lines = ['0.8 w']
  for (let y=90; y<=130; y+=10) lines.push('38 '+y+' m 562 '+y+' l S')
  for (const x of [38, 250, 406, 562]) lines.push(x+' 90 m '+x+' 130 l S')
  const text = (font, size, x, y, label) =>
    'BT /'+font+' '+size+' Tf '+x+' '+y+' Td ('+label+') Tj ET'
  lines.push(text('M',40,46,100,'G'), text('M',40,84,120,'4'), text('M',40,84,100,'4'))
  for (const [i,y] of [105,90,120].entries()) {
    const x = 134+i*156
    lines.push(text('M',40,x,y,'W'),text('T',20,x-1,158,symbols[i]))
  }
  const map = [
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /StudyMap def /CMapType 2 def',
    '1 begincodespacerange <00> <FF> endcodespacerange',
    '3 beginbfchar <34> <E084> <47> <E050> <57> <E0A2> endbfchar',
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ].join('\n')
  const procedures = [
    '400 0 d0 0 -42 m 199 213 l 264 213 l 264 -42 l 333 -42 l 333 -85 l 264 -85 l 264 -164 l 312 -164 l 312 -189 l 116 -189 l 116 -164 l 175 -164 l 175 -85 l 0 -85 l h 50 -42 m 175 -42 l 175 122 l h f*',
    '760 0 d0 39 w 1 J 275 -58 m 119 37 241 188 407 134 c 615 64 528 -211 287 -194 c 94 -180 -4 -5 101 173 c 201 352 556 502 388 782 c 146 562 425 8 465 -311 c 489 -518 219 -542 218 -370 c S 340 -363 m 340 -273 197 -274 197 -363 c 197 -451 340 -451 340 -363 c f',
    '440 0 d0 0 0 m 0 180 413 180 413 0 c 413 -180 0 -180 0 0 c 114 21 m 86 163 267 151 300 -21 c 327 -163 145 -151 114 21 c f*',
  ]
  const contents = scan ? 'q 480 0 0 144 60 40 cm /Im Do Q' : lines.join('\n')
  const widths = Array.from({length:36},(_,i) => i === 19 ? 760 : i === 35 ? 440 : 400)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 230] /Resources << /Font << /T 5 0 R /M 6 0 R >> /XObject << /Im 11 0 R >> >> /Contents 4 0 R >>',
    stream(contents),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type3 /Name /Exercise /FontBBox [-50 -600 780 820] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /time 7 0 R /clef 8 0 R /whole 9 0 R >> /Encoding << /Type /Encoding /Differences [52 /time 71 /clef 87 /whole] >> /FirstChar 52 /LastChar 87 /Widths ['+widths.join(' ')+'] /Resources << >> /ToUnicode 10 0 R >>',
    ...procedures.map(item => stream(item)),
    stream(map), stream('ABCDEF0123456789','/Type /XObject /Subtype /Image /Width 4 /Height 4 /ColorSpace /DeviceGray /BitsPerComponent 8'),
  ]
  let pdf = '%PDF-1.4\n'
  let table = 'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  objects.forEach((obj,i) => {
    table += String(pdf.length).padStart(10,'0') + ' 00000 n \n'
    pdf += (i+1)+' 0 obj\n'+obj+'\nendobj\n'
  })
  pdf += table+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n'
  return new TextEncoder().encode(pdf)
}
