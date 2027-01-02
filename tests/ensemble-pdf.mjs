// Short, independent rhythm drills for one part and a two-staff accompaniment.
export function drawEnsemble(objects,{kind='gap',staff=0,missing,shortStaff}) {
  const stream=t=>'<< /Length '+t.length+' >>\nstream\n'+t+'\nendstream'
  const shapes=[
    ['black','E0A4','0 0 m 0 165 300 165 300 0 c 300 -165 0 -165 0 0 c f'],
    ['half','E0A3','24 w 10 0 m 10 150 290 150 290 0 c 290 -150 10 -150 10 0 c S'],
    ['rest','E4E5','42 w 65 310 m 220 150 l 120 0 l 240 -150 l 110 -65 40 -190 116 -260 c S'],
  ]
  const codes=[]
  const between=['pairedTriplet','orphanDigit','twoDigits'].includes(kind)
  if(kind==='fermata') shapes[2]=['fermata','E4C0','26 w 5 0 m 50 190 250 190 295 0 c S 45 w 150 0 m 150 30 l S']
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
  const crossing=kind==='switchHands'||kind==='otherHand'
  const bridge=['bridgeTie','bridgeFree','bridgeFar','bridgeDigits','bridgeLone','bridgePartial'].includes(kind)
  const levels=[360,215,between?95:kind==='ledger'||crossing||bridge?121:70]
  vertical(38,levels[2],400)
  if (missing==='edge') out.push('1.6 w')
  for(const x of [192,424,562]) {
    if(missing==='edge' && x===562) continue
    vertical(x,360,400)
    vertical(x,levels[2],255)
  }
  if (missing==='edge') out.push('0.8 w')
  for(const [i,y] of levels.entries()) {
    for(let t=y;t<=y+40;t+=10) out.push('38 '+t+' m 562 '+t+' l S')
    glyph(46,y+10,'G')
    glyph(84,y+30,'4')
    glyph(84,y+10,'4')
    if((kind==='continuation'||kind==='shortMark') && i===2) {
      for(const x of [125,162,220,320,478,515]) note(x,20,false,'Y')
      continue
    }
    if(kind==='fermata' && i===1) {
      glyph(211,181,'Z')
      continue
    }
    const unison=['tiedPartner','freePartner','widePartner','sameStemWeight'].includes(kind)
    const phrasing=kind==='slurredRepeat'||kind==='tightTie'
    if(phrasing && i===0) {
      note(125,15,true,'Y')
      note(162,15,true,'Y')
      const h=y+(kind==='tightTie'?9:5)
      out.push('q 1 0 0 1 0 '+h+' cm 168 0 m 182 -14 203 -14 217 0 c 203 -12 182 -12 168 0 c f Q')
    } else if(unison && i===0) {
      note(125,20,false,'Y')
      note(162,20,false,'Y')
      if(kind!=='freePartner') {
        out.push('q 1 0 0 1 0 '+y+' cm 175 14 m 185 4 210 4 222 14 c 210 6 185 6 175 14 c f Q')
      }
    } else glyph(125,y+10,'W')
    glyph(478,y+10,'W')
    if(missing) {
      if (missing==='edge') {
        note(220,10,true,'Y')
        note(320,10,true,'Y')
      } else glyph(220,y+10,'W')
      if(missing==='inside' && shortStaff!==i) {
        if(kind==='staggered' && i===2) {
          glyph(330,y+15,'Y')
          note(342,20,false,'Y')
          note(381,10,false,'Y')
        } else glyph(342,y+20,'W')
      }
      continue
    }
    if(['fingers','unclaimed','fiveGroup'].includes(kind) && i===2) {
      const digit=(x,dy,n)=>out.push('BT /T 16 Tf '+x+' '+(y+dy)+' Td ('+n+') Tj ET')
      if(kind==='fiveGroup') {
        for(const x of [211,231,251,271,291]) note(x,25,false)
        beam(211,291,-6)
        digit(252,-23,5)
        note(324,30,true,'Y')
      } else {
        for(const x of [211,236,261,286]) note(x,20,false)
        beam(211,286,-11)
        note(312,0,false,'Y')
        note(312,40,true,'Y')
        if(kind==='fingers') digit(287,34,1)
        digit(313,51,5)
      }
      continue
    }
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
    if(unison && i!==0) {
      note(211,10,true,'Y')
      note(312,10,true,'Y')
      continue
    }
    const threeLines=['held','shortHold','separate'].includes(kind)
    if((kind==='slurAcross'||kind==='noSlur') && i>0) {
      if(i===1) {
        glyph(211,y+35,'W')
        for(const x of [211,261,311]) note(x,5,false)
        if(kind==='slurAcross') out.push('217 151 m 267 82 340 78 392 104 c 340 80 267 84 217 151 c f')
      } else {
        glyph(211,y,'W')
        glyph(211,y+35,'Z')
        for(const a of [261,311,361]) {
          const h=a===361?45:25
          for(const x of [a,a+25]) note(x,h,true)
          beam(a+12,a+37,h+34)
        }
        note(361,20,false)
        glyph(361,y+10,'X')
      }
      continue
    }
    if(bridge && i===0) { glyph(211,y+10,'W'); continue }
    if(bridge && i>0) {
      if(i===1) {
        note(211,40,false,'Y')
        glyph(291,y+10,'X')
        vertical(303,y+10,267)
        note(311,25,false,'Y')
        glyph(311,y+10,'Y')
        if(kind!=='bridgeFree') {
          const h=kind==='bridgeFar'?209:218
          out.push('q 1 0 0 1 0 '+h+' cm 298 0 m 301 -5 306 -5 309 0 c 306 -3 301 -3 298 0 c f Q')
        }
      } else {
        for(const [x,h] of [[211,15],[236,25],[261,35]]) {
          glyph(x,y+h,'X')
          vertical(x+12,y+h,267)
        }
        beam(223,303,146)
        for(const x of [311,336,361]) {
          glyph(x,y+(x===361?5:20),'X')
          vertical(x+12,y+(x===361?5:20),180)
        }
        glyph(361,y+20,'X')
        beam(323,373,59)
        beam(323,348,52)
        note(385,30,true)
        if(['bridgeDigits','bridgeLone','bridgePartial'].includes(kind)) {
          const digit=(x,h,n)=>out.push('BT /T 16 Tf '+x+' '+h+' Td ('+n+') Tj ET')
          digit(213,181,5)
          if(kind!=='bridgeLone') {
            if(kind==='bridgeDigits') digit(238,180,3)
            digit(263,181,1)
            digit(313,189,1)
            digit(338,190,4)
          }
        }
      }
      continue
    }
    if(crossing && i>0) {
      if(i===2) {
        glyph(211,y,'W')
        for(const [x,h] of [[211,40],[236,30],[261,35],[286,40],[360,40],[385,kind==='switchHands'?30:25]]) {
          glyph(x,y+h,'X')
          vertical(x+12,y+h,190)
        }
        beam(223,298,69)
      } else {
        for(const x of [311,336]) {
          glyph(x,y,'X')
          vertical(x,y,186)
        }
        beam(311,397,-25)
      }
      continue
    }
    if(threeLines && i!==staff) {
      for(const x of [211,259,307,361]) note(x,10,true)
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
    if(kind==='returning'||kind==='different') {
      for(const a of [211,259]) {
        glyph(a,y+40,'X')
        vertical(a,y+40,y-23)
        note(a+23,10,false)
        beam(a,a+23,-20)
      }
      note(307,kind==='returning'?40:35,true,'Y')
      for(const x of [307,361]) {
        note(x,10,false)
        glyph(x,y,'X')
      }
      continue
    }
    if(kind==='twoBeams'||kind==='oneStem') {
      for(const x of [211,259,307]) {
        note(x,35,true)
        note(x,10,false)
        glyph(x,y,'X')
      }
      for(const x of [361,387]) {
        for(const h of [0,10,30]) glyph(x,y+h,'X')
        if(kind==='twoBeams') {
          vertical(x+12,y+30,y+58)
          vertical(x+12,y,y+48)
        } else vertical(x+12,y,y+58)
      }
      beam(373,399,60)
      beam(373,399,50)
      continue
    }
    if(kind==='upperPair'||kind==='heavyPair') {
      for(const x of [211,259,307,361]) note(x,20,false)
      if(kind==='upperPair') out.push('0.5 w')
      for(const x of [309,363]) {
        glyph(x,y+35,'X',28)
        vertical(x+8.4,y+35,y+54)
      }
      out.push('0.8 w')
      continue
    }
    if(unison) {
      const x=kind==='widePartner'?197:213
      glyph(x,y+20,'Y',28)
      if(kind!=='sameStemWeight') out.push('0.5 w')
      vertical(x+8.4,y+20,y+40)
      out.push('0.8 w')
      note(223,20,false,'Y')
      note(312,20,false)
      note(363,15,false)
      continue
    }
    if(phrasing) {
      for(const x of [211,259,312,363]) note(x,15,true)
      continue
    }
    if(threeLines) {
      if(kind==='separate') {
        note(211,30,false)
        for(const x of [259,283]) note(x,30,false)
        beam(259,283,0)
        note(307,0,false,'Y')
        note(307,15,true)
        note(307,55,true)
        note(361,20,false)
        for(const x of [361,387]) note(x,50,true)
        beam(373,399,84)
      } else {
        glyph(211,y+40,'Z')
        note(259,35,false)
        glyph(259,y+15,'X')
        glyph(259,y+5,'X')
        note(307,5,false)
        glyph(307,y+35,'X')
        note(307,15,true,kind==='shortHold'?'X':'Y')
        for(const x of [361,387]) {
          note(x,5,false)
          note(x,35,true)
        }
        beam(361,387,-26)
        beam(373,399,69)
      }
      continue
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
