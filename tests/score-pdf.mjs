// Reuse only the original study's embedded font, staff and three notes.
// Every test page gets distinct page and content objects (all bytes ASCII).
import {examplePdf} from '../web/sample.mjs'

export function studyPdf({pages=1, stack=false, transform='', box='', symbols=['','','']}={}) {
  const source=new TextDecoder().decode(examplePdf({symbols}))
  const objects=Array.from(source.matchAll(/\d+ 0 obj\n([\s\S]*?)\nendobj/g),m=>m[1])
  const template=objects[2]
  let music=objects[3].split('\nstream\n')[1].split('\nendstream')[0]
  if (stack) music=music.replace('134 105 Td (W) Tj ET',
    '134 105 Td (W) Tj ET\nBT /M 40 Tf 134 125 Td (W) Tj ET')
  if (transform) music='q '+transform+' cm\n'+music+'\nQ'
  const kids=[]
  for(let i=0;i<pages;i++) {
    const id=i ? objects.length+1 : 3
    kids.push(id+' 0 R')
    objects[id-1]=template.replace('/Contents 4','/Contents '+(id+1))
      .replace('/MediaBox [0 0 600 230]',box||'/MediaBox [0 0 600 230]')
    objects[id]='<< /Length '+music.length+' >>\nstream\n'+music+'\nendstream'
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
