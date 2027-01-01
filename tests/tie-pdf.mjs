// A small, original exercise with printed ties and two independently moving voices.
export function drawTies(objects,music,{kind='ledger',curve=true,slope=0,repeat=true,low=35,phrase=false,gap='',solo=false}={}) {
  const stream=text=>'<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream'
  const map=objects[9].split('\nstream\n')[1].split('\nendstream')[0]
  objects[9]=stream(map.replace('3 beginbfchar','5 beginbfchar')
    .replace('<57> <E0A2>','<57> <E0A3> <58> <E0A4> <59> <E4E5>'))
  objects[5]=objects[5].replace('/whole 9 0 R','/whole 9 0 R /black 12 0 R /rest 13 0 R')
    .replace('87 /whole]','87 /whole /black /rest]').replace('/LastChar 87','/LastChar 89')
    .replace('440]','440 440 400]')
  objects.push(stream('440 0 d0 0 0 m 0 178 440 178 440 0 c 440 -178 0 -178 0 0 c f'))
  objects.push(stream('400 0 d0 35 w 135 344 m 240 165 l 114 7 l 215 -144 l 40 -122 40 -166 125 -290 c S'))
  const lines=[music.split('BT /M 40 Tf 134 105')[0]]
  function note(x,ys,up=true,black=false) {
    for (const y of ys) lines.push('BT /M 40 Tf '+x+' '+y+' Td ('+(black?'X':'W')+') Tj ET')
    const sx=x+(up ? 17.6 : 0)
    lines.push(sx+' '+(Math.min(...ys)-(up?0:34))+' m '+sx+' '+(Math.max(...ys)+(up?34:0))+' l S')
  }
  function below(a,b,y,dy=0) {
    const l=a+(b-a)/3,r=b-(b-a)/3
    lines.push(a+' '+y+' m '+l+' '+(y-9)+' '+r+' '+(y+dy-9)+' '+b+' '+(y+dy)+' c '+
      r+' '+(y+dy-7)+' '+l+' '+(y-7)+' '+a+' '+y+' c f')
  }
  // The bass is 5.5 staff spaces down. Its ties are just past six spaces.
  if (kind==='ledger') {
    for (const x of [125,190,280]) {
      const changed=(x===280&&!repeat)||(x===190&&phrase)
      note(x,[105,85,70,55,changed?low+5:low])
      for(let y=80;y>=low;y-=10) lines.push((x-3)+' '+y+' m '+(x+21)+' '+y+' l S')
    }
    for(const [a,b] of [[143,188],[208,278]]) {
      for (const h of [105,85,70,55]) below(a,b,h-6)
      if (curve&&!phrase) below(a,b,low-7,slope)
    }
    if (phrase) below(143,278,low-7)
    note(349,[105])
  } else {
    // The upper voice repeats the bass pitch before the bass tie lands.
    for(const x of [110,168,273,346]) {
      note(x,[x===273&&!repeat ? 95 : 100],false,!!gap&&x===168)
      if (!solo||x<250) note(x,[125],true,x===168)
    }
    note(210,[100],true,true)
    if (gap==='rest') lines.push('BT /M 40 Tf 210 85 Td (Y) Tj ET')
    if (curve) below(177,271,93,slope)
  }
  note(445,[110])
  note(510,[110])
  return lines.join('\n')
}
