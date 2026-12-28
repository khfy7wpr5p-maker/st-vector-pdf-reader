// Reuse only the original study's embedded font, staff and three notes.
// Every test page gets distinct page and content objects (all bytes ASCII).
import {examplePdf} from '../web/sample.mjs'

export function studyPdf({pages=1, textOnly=false, stack=false, changes=false, omitPageTwoStart=false, transform='', box='', symbols=['','','']}={}) {
  const source=new TextDecoder().decode(examplePdf({symbols}))
  const objects=Array.from(source.matchAll(/\d+ 0 obj\n([\s\S]*?)\nendobj/g),m=>m[1])
  const template=objects[2]
  let music=objects[3].split('\nstream\n')[1].split('\nendstream')[0]
  if (textOnly) music='BT /T 20 Tf 85 150 Td (Am   Em   Dm) Tj ET\nBT /T 16 Tf 85 100 Td (Practice text) Tj ET'
  if (changes) music=addChanges(objects,music)
  if (stack) music=music.replace('134 105 Td (W) Tj ET',
    '134 105 Td (W) Tj ET\nBT /M 40 Tf 134 125 Td (W) Tj ET')
  if (transform) music='q '+transform+' cm\n'+music+'\nQ'
  const kids=[]
  for(let i=0;i<pages;i++) {
    const id=i ? objects.length+1 : 3
    kids.push(id+' 0 R')
    objects[id-1]=template.replace('/Contents 4','/Contents '+(id+1))
      .replace('/MediaBox [0 0 600 230]',box||'/MediaBox [0 0 600 230]')
    const content=i===1 && omitPageTwoStart ? music.replace('133 158 Td (Am)','133 158 Td ()') : music
    objects[id]='<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream'
  }
  objects[1]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+pages+' >>'
  let bytes='%PDF-1.4\n'
  let xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  for (const [i,obj] of objects.entries()) {
    xref+=String(bytes.length).padStart(10,'0')+' 00000 n \n'
    bytes+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  }
  return new TextEncoder().encode(bytes+xref+'trailer\n<< /Size '+(objects.length+1)+
    ' /Root 1 0 R >>\nstartxref\n'+bytes.length+'\n%%EOF\n')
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
