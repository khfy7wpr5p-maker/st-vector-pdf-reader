// Original rhythm exercises. The same whole-rest glyph can sit in a full
// bar or in a pickup. The other exercises use a single moving line.
export function drawSolo(objects,music,options) {
  const stream=t=>'<< /Length '+t.length+' >>\nstream\n'+t+'\nendstream'
  const shapes=[
    ['head','E0A4','0 0 m 0 165 315 165 315 0 c 315 -165 0 -165 0 0 c f'],
    ['rest','E4E5','44 w 50 300 m 220 140 l 100 0 l 240 -155 l 60 -75 35 -180 132 -265 c S'],
    ['three','E083','40 w 20 175 m 310 370 475 80 183 0 c 475 -50 310 -370 20 -175 c S'],
    ['pause','E4C0','28 w 0 0 m 100 300 450 300 550 0 c S 246 45 60 60 re f'],
    ['wholeRest','E4E3','0 0 325 -125 re f'],
    ['repeat','E044','0 65 m 88 65 88 -65 0 -65 c -88 -65 -88 65 0 65 c f'],
  ]
  const map=[]
  for (const [i,[label,code,drawing]] of shapes.entries()) {
    map.push('<'+(88+i).toString(16)+'> <'+code+'>')
    objects.push(stream((label==='pause'?550:325)+' 0 d0 '+drawing))
    objects[5]=objects[5].replace('>> /Encoding','/'+label+' '+objects.length+' 0 R >> /Encoding')
  }
  objects[5]=objects[5].replace('/whole]','/whole /head /rest /three /pause /wholeRest /repeat]')
    .replace('/LastChar 87','/LastChar 93').replace('440]','440 325 325 325 550 325 325]')
  const cmap=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(cmap.replace('3 beginbfchar','9 beginbfchar '+map.join(' ')))
  const lines=[music.split('38 90 m 38 130')[0]]
  const at=(x,y,c,size=40)=>lines.push('BT /M '+size+' Tf '+x+' '+y+' Td ('+(c==='\\'?'\\\\':c)+') Tj ET')
  const stroke=(x,y,z,w=1)=>lines.push(w+' w '+x+' '+y+' m '+x+' '+z+' l S')
  const bar=(x,w)=>stroke(x,90,130,w)
  const meter=x=>{ at(x,120,'Z'); at(x,100,'4') }
  const repeat=(x,start)=>{
    bar(x,start?5:1)
    bar(x+5,start?1:5)
    for(const y of [105,115]) at(start?x+12:x-7,y,']')
  }
  function notes(xs,small=[]) {
    xs.forEach((x,i)=>{
      const y=i%2?110:100
      const size=small.includes(i)?28:40
      at(x,y,'X',size)
      stroke(x+size*.325,y,y+size*.8)
    })
  }
  if(options.kind==='finger') {
    // The staff is printed one measure at a time. The first 3 sits just above
    // the top line. A separate bracket, when present, belongs to a triplet.
    lines[0]='0.8 w'
    for (const left of [38,210,382]) {
      for(let y=90;y<=130;y+=10) lines.push(left+' '+y+' m '+(left+172)+' '+y+' l S')
      bar(left)
    }
    bar(554)
    at(46,100,'G')
    meter(84)
    notes([110,142,175])
    const xs=options.bracket ? [230,259,288,342] : [230,282,334]
    for(const x of xs) {
      at(x,115,'X')
      stroke(x,115,85)
    }
    if(options.bracket) lines.push('224 147 m 224 154 l 254 154 l S 277 154 m 305 154 l 305 147 l S')
    lines.push(options.bracket ? 'BT /T 16 Tf 261 148 Td (3) Tj ET' : 'BT /T 16 Tf 284 126 Td (3) Tj ET')
    notes([404,459,510])
    return lines.join('\n')
  }
  bar(38)
  at(46,100,'G')
  if(options.kind==='split') {
    at(84,120,'4')
    at(84,100,'4')
    for (const x of [165,238,306,466,562]) bar(x)
    if(!options.plain) bar(243,options.thin?1:1.7)
    if(options.noRepeat) bar(397)
    else repeat(397,false)
    notes(options.full?[104,118,132,146]:[116,140])
    notes([177])
    at(208,110,'Y')
    notes(options.missing?[260]:[256,281])
    notes([312,331,350,369])
    notes(options.missing?[427]:[415,440])
    notes([474,495,516,537])
  } else if(options.kind==='extension') {
    meter(84)
    for(const x of [185,460,562]) bar(x)
    notes([107,132,157])
    notes([202,252,options.close?345:302,358,408],options.normal?[]:[1,2])
    at(198,144,'[')
    if(!options.onePause) at(354,144,'[')
    if(!options.noReturn) meter(465)
    notes([486,510,535])
  } else {
    meter(84)
    const {width=65,offset=0,uneven=false,noRepeat=false}=options
    const edge=100+width
    if(noRepeat) bar(edge)
    else repeat(edge-2.5,true)
    at(edge-width/2-8+offset,120,'\\')
    for (let i=0;i<3;i++) {
      const x=edge+15+i*95
      at(x+41,120,'\\')
      bar(x+95+(i===1&&uneven?10:0))
    }
    if (options.hook) {
      const x=edge+306
      stroke(x,165,187)
      if (options.hook!=='bare') lines.push(x+' 187 m 562 187 l S')
      if (options.hook!=='unnumbered') lines.push('BT /T 16 Tf '+(x+6)+' 171 Td (1. 2.) Tj ET')
      if (options.hook==='extra') stroke(x+30,163,183)
    }
    notes([edge+306,edge+326,edge+346])
    bar(562)
  }
  return lines.join('\n')
}
