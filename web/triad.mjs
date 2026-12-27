const pitches = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}
const intervals = {
  '':[0,4,7], M:[0,4,7],maj:[0,4,7], m:[0,3,7],min:[0,3,7],'-':[0,3,7],
  dim:[0,3,6],'°':[0,3,6],aug:[0,4,8],'+':[0,4,8],sus:[0,5,7],sus4:[0,5,7],
  sus2:[0,2,7],5:[0,7],6:[0,4,7,9],m6:[0,3,7,9],7:[0,4,7,10],m7:[0,3,7,10],
  maj7:[0,4,7,11],M7:[0,4,7,11],dim7:[0,3,6,9],m7b5:[0,3,6,10],add9:[0,4,7,14],
  9:[0,4,7,10,14],m9:[0,3,7,10,14],maj9:[0,4,7,11,14],
}

function chroma(name,alter) {
  return pitches[name] + ({'#':1,b:-1,'':0})[alter]
}

export function chordNotes(symbol) {
  const parts = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(symbol)
  if (!parts || !Object.hasOwn(intervals,parts[3])) return null
  const [,name,alter,suffix,bass,bassAlter] = parts
  const base = 60 + chroma(name,alter)
  const notes = intervals[suffix].map(step => base + step)
  if (bass) notes.unshift(48 + chroma(bass,bassAlter))
  return notes
}
