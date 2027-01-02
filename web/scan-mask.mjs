// The worker calls this only for oversized CCITT stencils. One preview per
// operator list, at most 36 M source bits and 9 M pixels at canvas resolution.
const used = new WeakSet()
const validSide = n => Number.isInteger(n) && n > 0 && n <= 8192 && n % 2 === 0

export function reservePreview(ops, {dict, params}, width, height) {
  if (!validSide(width) || !validSide(height) || width * height > 36_000_000) return false
  if (dict.get('IM','ImageMask') !== true || dict.get('BPC','BitsPerComponent') !== 1) return false
  if (params.K !== -1 || params.Columns !== width || (params.Rows !== 0 && params.Rows !== height)) return false
  if (used.has(ops)) return false
  used.add(ops)
  return true
}

// PDF.js has already normalized the polarity. A zero bit paints ink.
// Combine two rows and then two columns without expanding the source to RGBA.
export function halfMask({data,width,height,interpolate}) {
  const stride = Math.ceil(width/8)
  if (data.length !== stride * height) throw new Error('Unexpected stencil length')
  const target = Math.ceil(width/16)
  const result = new Uint8Array(target * (height/2)).fill(0xff)
  for (let y=0; y<height; y+=2) {
    for (let x=0; x<width; x+=2) {
      const i = y*stride + (x>>3)
      const pair = 0xc0 >> (x%8)
      if ((data[i] & data[i+stride] & pair) !== pair)
        result[(y/2)*target + (x>>4)] &= ~(0x80 >> ((x/2)%8))
    }
  }
  return {data:result,width:width/2,height:height/2,interpolate}
}
