// Short, independent rhythm drills for one part and a two-staff accompaniment.
export function drawEnsemble(objects,{kind='gap',staff=0}) {
  const stream=t=>'<< /Length '+t.length+' >>\nstream\n'+t+'\nendstream'
  const shapes=[
    ['black','E0A4','0 0 m 0 165 300 165 300 0 c 300 -165 0 -165 0 0 c f'],
    ['half','E0A3','24 w 10 0 m 10 150 290 150 290 0 c 290 -150 10 -150 10 0 c S'],
    ['rest','E4E5','42 w 65 310 m 220 150 l 120 0 l 240 -150 l 110 -65 40 -190 116 -260 c S'],
  ]
  const codes=[]
  const between=['pairedTriplet','orphanDigit','twoDigits'].includes(kind)
  if (kind==='triplet'||between) shapes[2]=['three','E883','26 w 45 125 m 230 195 275 40 125 0 c 275 0 230 -165 30 -100 c S']
  for (const [i,[name,code,drawing]] of shapes.entries()) {
    codes.push('<'+(88+i).toString(16)+'> <'+code+'>')
    objects.push(stream('300 0 d0 '+drawing))
    objects[5]=objects[5].replace('>> /Encoding','/'+name+' '+objects.length+' 0 R >> /Encoding')
  }
  objects[5]=objects[5].replace('/whole]','/whole /black /half /rest]')
    .replace('/LastChar 87','/LastChar 90').replace('440]','440 300 300 300]')
  const cmap=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(cmap.replace('3 beginbfchar','6 beginbfchar '+codes.join(' ')))
  const out=['0.8 w']
  const glyph=(x,y,ch,size=40)=>out.push('BT /M '+size+' Tf '+x+' '+y+' Td ('+ch+') Tj ET')
  const vertical=(x,lo,hi)=>out.push(x+' '+lo+' m '+x+' '+hi+' l S')
  const levels=[360,215,between?95:kind==='ledger'?121:70]
  vertical(38,levels[2],400)
  for(const x of [192,424,562]) {
    vertical(x,360,400)
    vertical(x,levels[2],255)
  }
  for(const [i,y] of levels.entries()) {
    for(let t=y;t<=y+40;t+=10) out.push('38 '+t+' m 562 '+t+' l S')
    glyph(46,y+10,'G')
    glyph(84,y+30,'4')
    glyph(84,y+10,'4')
    glyph(125,y+10,'W')
    glyph(478,y+10,'W')
    if((kind==='rests'||kind==='raised') && i>0) {
      if(i===2) {
        note(211,15,true,'Y')
        glyph(211,y+30,'Y')
        note(211,0,false,'Y')
      }
      glyph(312,y+(kind==='raised' && i===2?40:20),'Z')
      note(363,i===2?30:5,i===1)
      continue
    }
    if(between && i===1) {
      note(211,30,true,'Y')
      for(const x of [211,286,325,369]) note(x,0,false)
      glyph(239,177,'Z')
      if(kind==='twoDigits') glyph(312,177,'Z')
      continue
    }
    if(between && i===2 && kind!=='orphanDigit') {
      for(const x of [211,233,255]) note(x,35,true)
      beam(223,267,69)
      for(const x of [286,325,369]) note(x,20,true)
      continue
    }
    if(between||i!==staff) {
      glyph(211,y+10,'W')
      continue
    }
    function note(x,dy,up,ch='X') {
      glyph(x,y+dy,ch)
      vertical(x+(up?12:0),y+dy,y+dy+(up?34:-34))
    }
    function beam(a,b,dy) {
      const v=y+dy
      out.push(a+' '+v+' m '+b+' '+v+' l '+b+' '+(v-4)+' l '+a+' '+(v-4)+' l h f')
    }
    if(['upperCue','fullPartner','heavyPartner','offsetPartner'].includes(kind)) {
      note(211,25,false,'Y')
      note(312,10,true,'Y')
      const x=kind==='offsetPartner'?198:213
      const full=kind==='fullPartner'
      glyph(x,y+40,'Y',full?40:28)
      if(kind!=='heavyPartner' && !full) out.push('0.5 w')
      const stem=x+(full?12:8.4)
      vertical(stem,y+40,y+(full?74:59))
      out.push('0.8 w')
      continue
    }
    if(kind==='triplet') {
      for(const x of [211,233,255]) note(x,25,false)
      beam(211,255,-6)
      glyph(227,y-22,'Z')
      for(const x of [286,325,369]) note(x,20,true)
      continue
    }
    if(kind==='ledger') {
      for(const [x,dy] of [[211,0],[260,10],[312,-30],[363,15]]) note(x,dy,true)
      for(const h of [-30,-20,-10]) out.push('308 '+(y+h)+' m 328 '+(y+h)+' l S')
      continue
    }
    if(kind==='shared'||kind==='adjacent') {
      note(211,15,true)
      if(kind==='shared') {
        note(211,15,false)
        note(237,15,false)
        beam(211,237,-16)
      } else note(225,15,false,'Y')
      for(const x of [260,312,363]) note(x,25,true)
      continue
    }
    if(kind==='continuous') {
      note(211,40,true,'Y')
      for(const a of [211,311]) {
        for(let x=a;x<=a+75;x+=25) note(x,20,false)
        beam(a,a+75,-12)
      }
      continue
    }
    if(kind==='beam') {
      note(211,30,true,'Y')
      note(211,0,false)
      for(const x of [260,286,312,338]) note(x,20,false)
      beam(260,338,-12)
      note(363,5,false)
      continue
    }
    if(kind==='normalStems') {
      for(const x of [211,312]) {
        note(x,40,true,'Y')
        glyph(x,y+25,'Y',28)
        vertical(x,y+24,y-10)
      }
      continue
    }
    if(kind==='cue'||kind==='chord'||kind==='sameSize') {
      for(const x of [211,312]) {
        glyph(x,y+40,'Y'); vertical(x+0.6,y+39,y+6)
        glyph(x,y+25,'Y',kind==='sameSize'?40:28)
        if(kind!=='chord') { out.push('0.55 w'); vertical(x+0.3,y+24,y+1); out.push('0.8 w') }
      }
      continue
    }
    if(kind==='overlap'||kind==='single'||kind==='tied') {
      glyph(211,y+35,'W')
      glyph(211,y+20,'X')
      glyph(211,y,'X')
      if(kind!=='single') {
        vertical(211,y+19,y-9)
        vertical(211,y-1,y-26)
      } else vertical(211,y+19,y-26)
      const last=y+(kind==='tied'?10:5)
      glyph(237,last,'X')
      vertical(237,last-1,y-26)
      if(kind==='tied') out.push('q 1 0 0 1 0 '+y+' cm 248 3 m 251 -2 255 -2 259 3 c 255 -1 251 -1 248 3 c f Q')
      beam(211,237,-23)
      for(const x of [260,312,363]) note(x,10,false)
      continue
    }
    if(kind==='chain') {
      for(const x of [211,260,312]) {
        glyph(x,y+15,'X')
        note(x,0,true)
      }
      continue
    }
    note(211,30,true)
    note(260,30,true)
    note(260,5,false)
    note(312,kind==='low'?5:35,false)
    note(363,30,true)
  }
  return out.join('\n')
}
