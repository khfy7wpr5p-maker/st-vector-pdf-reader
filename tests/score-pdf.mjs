// Reuse only the original study's embedded font, staff and three notes.
// Every test page gets distinct page and content objects (all bytes ASCII).
import {examplePdf} from '../web/sample.mjs'
import {drawSolo} from './solo-pdf.mjs'
import {drawEnsemble} from './ensemble-pdf.mjs'
import {drawTies} from './tie-pdf.mjs'

export function studyPdf({pages=1, textOnly=false, tab, stack=false, changes=false, signs, ties, unison, solo, ensemble, omitTime=false, omitPageTwoStart=false, transform='', box='', symbols=['','','']}={}) {
  const source=new TextDecoder().decode(examplePdf({symbols}))
  const objects=Array.from(source.matchAll(/\d+ 0 obj\n([\s\S]*?)\nendobj/g),m=>m[1])
  const template=objects[2]
  let music=objects[3].split('\nstream\n')[1].split('\nendstream')[0]
  if (tab) music=withTab(objects,music,tab)
  if (textOnly) music='BT /T 20 Tf 85 150 Td (Am   Em   Dm) Tj ET\nBT /T 16 Tf 85 100 Td (Practice text) Tj ET'
  if (changes) music=addChanges(objects,music)
  if (solo) music=drawSolo(objects,music,solo)
  if (ensemble) { music=drawEnsemble(objects,ensemble); box='/MediaBox [0 0 600 470]' }
  if (ties) music=drawTies(objects,music,ties)
  if (unison) music=addUnison(objects,music,unison)
  if (omitTime) music=music.replace(/^BT \/M 40 Tf 84 \d+ Td \(4\) Tj ET\n/gm,'')
  if (stack) music=music.replace('134 105 Td (W) Tj ET',
    '134 105 Td (W) Tj ET\nBT /M 40 Tf 134 125 Td (W) Tj ET')
  if (signs) music=addSigns(objects,music,signs)
  if (transform) music='q '+transform+' cm\n'+music+'\nQ'
  const kids=[]
  for(let i=0;i<pages;i++) {
    const id=i ? objects.length+1 : 3
    kids.push(id+' 0 R')
    objects[id-1]=template.replace('/Contents 4','/Contents '+(id+1))
      .replace('/MediaBox [0 0 600 230]',box||'/MediaBox [0 0 600 230]')
    let content=i===1 && omitPageTwoStart ? music.replace('133 158 Td (Am)','133 158 Td ()') : music
    if (i===1 && ensemble?.missing) {
      if (ensemble.missing==='edge') content+='\n562 360 m 562 400 l S\n562 70 m 562 255 l S'
      if (ensemble.missing==='inside') content+='\n290 360 m 290 400 l S\n290 70 m 290 255 l S'
      if (ensemble.number) content+='\nBT /T 16 Tf 38 420 Td ('+ensemble.number+') Tj ET'
    }
    if (ensemble?.kind==='continuation'||ensemble?.kind==='shortMark') {
      if(i===0) content+='\n520 54 m 532 39 542 37 561 44 c 542 39 532 41 520 54 c f'
      else {
        const x=ensemble.kind==='continuation'?110.1:113
        content+='\n'+x+' 53 m 114 51 118 51 122 55 c 118 52 114 52 '+x+' 53 c f'
      }
    }
    objects[id]='<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream'
  }
  objects[1]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+pages+' >>'
  return new TextEncoder().encode(assemble(objects))
}

// Group 4 encodes a white row like the previous row with one set bit.
// Invert the stencil so a solid dark rectangle must appear on the page.
export function faxPdf({width=4096,height=4096,mask=true}={}) {
  const source=new TextDecoder().decode(examplePdf({scan:true}))
  const objects=Array.from(source.matchAll(/\d+ 0 obj\n([\s\S]*?)\nendobj/g),m=>m[1])
  const data='\xff'.repeat(height/8)+'\x00\x10\x01'
  const type=mask?'/ImageMask true':'/ColorSpace /DeviceGray'
  objects[10]='<< /Type /XObject /Subtype /Image '+type+' /BitsPerComponent 1 /Decode [1 0]'+
    ' /Width '+width+' /Height '+height+' /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns '+
    width+' >> /Length '+data.length+' >>\nstream\n'+data+'\nendstream'
  return Buffer.from(assemble(objects),'latin1')
}

function assemble(objects) {
  let bytes='%PDF-1.4\n'
  let xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  for (const [i,obj] of objects.entries()) {
    xref+=String(bytes.length).padStart(10,'0')+' 00000 n \n'
    bytes+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  }
  return bytes+xref+'trailer\n<< /Size '+(objects.length+1)+
    ' /Root 1 0 R >>\nstartxref\n'+bytes.length+'\n%%EOF\n'
}

// Original beamed exercise. Two heads on opposite sides of one stem sound together.
function addUnison(objects,music,{chords=true,second=false,reverse=false,slur=false,flag=false,incoming=false}={}) {
  const stream=text=>'<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream'
  const cmap=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(cmap.replace('3 beginbfchar','5 beginbfchar <58> <E0A4> <59> <E240>'))
  objects[5]=objects[5].replace('/whole 9 0 R','/whole 9 0 R /black 12 0 R /flag 13 0 R')
    .replace('87 /whole]','87 /whole /black /flag]').replace('/LastChar 87','/LastChar 89')
    .replace('440]','440 300 300]')
  objects.push(stream('300 0 d0 0 0 m 0 155 300 155 300 0 c 300 -155 0 -155 0 0 c f'))
  objects.push(stream('300 0 d0 0 0 m 20 -220 370 -222 213 -625 c 310 -290 66 -250 0 -240 c f'))
  const lines=[]
  const xs=[104,120,136,164,180,196,212,228]
  const head=(x,y)=>'BT /M 40 Tf '+x+' '+y+' Td (X) Tj ET'
  for(const [i,x] of xs.entries()) {
    const y=i===2||(incoming&&i===1) ? 105 : 110
    const heads=[head(x,y)]
    if (i===2) heads.push(head(x+12,second ? y+5 : y))
    if (chords&&(i===0||i===6)) heads.push(head(x,125))
    lines.push(...(reverse?heads.reverse():heads))
    lines.push((x+12)+' '+y+' m '+(x+12)+' 157 l S')
    if (i%2===1) {
      const a=xs[i-1]+11.6,b=x+12.4
      lines.push(a+' 155 m '+b+' 155 l '+b+' 159 l '+a+' 159 l h f')
    }
  }
  if (slur) lines.push('143 97 m 152 86 161 89 170 102 c 161 91 152 88 143 97 c f')
  if (flag) lines.push('BT /M 40 Tf 148 157 Td (Y) Tj ET')
  if (incoming) lines.push('130 99 m 133 95 137 95 140 99 c 137 96 133 96 130 99 c f')
  return music.replace('BT /M 40 Tf 290 90 Td (W) Tj ET','q 1 0 0 1 156 0 cm\n'+lines.join('\n')+'\nQ')
}

// The test font has unused slots for F (flat), N (natural) and S (sharp).
// Supply glyph positions in PDF points, including any extra heads in a chord.
function addSigns(objects,music,signs) {
  const stream=text=>'<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream'
  const cmap=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(cmap.replace(/(\d+) beginbfchar/,(_,n)=>(Number(n)+3)+
    ' beginbfchar <46> <E260> <4E> <E261> <53> <E262>'))
  const glyphs=[
    ['flat',70,'45 -86 m 45 300 l 45 30 m 245 230 270 10 45 -86 c'],
    ['natural',78,'40 285 m 40 -90 l 205 -35 l 205 -270 l 205 110 l 40 55 l'],
    ['sharp',83,'65 -220 m 65 225 l 190 -215 m 190 230 l 5 40 m 245 100 l 5 -100 m 245 -40 l'],
  ]
  for (const [name,code,shape] of glyphs) {
    objects.push(stream('250 0 d0 22 w '+shape+' S'))
    objects[5]=objects[5].replace('/whole 9 0 R','/'+name+' '+objects.length+' 0 R /whole 9 0 R')
      .replace('87 /whole',code+' /'+name+' 87 /whole')
      .replace(/\/Widths \[([^\]]+)\]/,(_,body)=>{
        const widths=body.split(' ')
        widths[code-52]='250'
        return '/Widths ['+widths.join(' ')+']'
      })
  }
  return music+'\n'+signs.map(([x,y,s])=>'BT /M 40 Tf '+x+' '+y+' Td ('+s+') Tj ET').join('\n')
}

// Two half notes per bar, except for a half rest on the first beat of bar 2.
// Keep the real SMuFL mapping and PDF strokes so Copyist supplies the times.
function addChanges(objects,music) {
  const stream=text=>'<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream'
  const map=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(map.replace('3 beginbfchar','4 beginbfchar')
    .replace('<57> <E0A2>','<57> <E0A3> <58> <E4E4>'))
  objects[5]=objects[5].replace('/whole 9 0 R','/whole 9 0 R /rest 12 0 R')
    .replace('87 /whole]','87 /whole /rest]').replace('/LastChar 87','/LastChar 88')
    .replace('440]','440 400]')
  objects.push(stream('400 0 d0 0 0 330 125 re f'))
  return music.replace(/BT \/M 40 Tf (\d+) (\d+) Td \(W\) Tj ET/g,(_,x,y)=>
    [Number(x),Number(x)+60].map(left=>{
      if (left===290) return 'BT /M 40 Tf 290 110 Td (X) Tj ET'
      const stem=left+17.6
      return 'BT /M 40 Tf '+left+' '+y+' Td (W) Tj ET\n'+stem+' '+y+' m '+stem+' '+(+y+34)+' l S'
    }).join('\n'))
    .replace('133 158 Td (Am) Tj ET','133 158 Td (Am) Tj ET\nBT /T 20 Tf 193 158 Td (Am) Tj ET')
    .replace('289 158 Td (Dm) Tj ET','289 158 Td (Dm) Tj ET\nBT /T 20 Tf 349 158 Td (N.C.) Tj ET')
}

// Six strings below the staff. A fret can split the outer string close
// to the left or right margin, leaving one very short line segment.
function withTab(objects,music,variant) {
  const stream=t=>'<< /Length '+t.length+' >>\nstream\n'+t+'\nendstream'
  const map=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(map.replace('3 beginbfchar','4 beginbfchar <58> <E06D>'))
  objects[5]=objects[5].replace('/whole 9 0 R','/whole 9 0 R /tab 12 0 R')
    .replace('87 /whole]','87 /whole /tab]').replace('/LastChar 87','/LastChar 88')
    .replace('440]','440 350]')
  objects.push(stream('350 0 d0 32 w 0 250 m 340 250 l 170 250 m 170 -250 l S'))
  const lines=[music,'38 16 m 38 90 l S']
  if (variant!=='unmarked') lines.push('BT /M 40 Tf 44 36 Td (X) Tj ET')
  for(let i=0;i<6;i++) {
    const y=16+i*8
    if(i===0 && variant==='five') continue
    if(i===0 && variant!=='right') lines.push('38 16 m 66 16 l S 74 16 m 562 16 l S')
    else if(i===5 && variant==='right') lines.push('38 56 m 523 56 l S 531 56 m 562 56 l S')
    else lines.push('38 '+y+' m 562 '+y+' l S')
  }
  return lines.join('\n')
}
