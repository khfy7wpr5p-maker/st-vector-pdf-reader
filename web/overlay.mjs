// The paper and the transparent overlay always share the same displayed box.
export function drawFrame(layer,page,frame) {
  const nodes=[]
  if (frame?.page===page.number) {
    if (frame.barOnly) {
      const [x,y,right,bottom]=frame.frame
      const box=document.createElement('span')
      box.className='bar-frame'
      Object.assign(box.style,{
        left:100*x/page.width+'%',top:100*y/page.height+'%',
        width:100*(right-x)/page.width+'%',height:100*(bottom-y)/page.height+'%',
      })
      nodes.push(box)
    }
    for (const {x,y,space} of frame.heads) {
      const ring=document.createElement('span')
      ring.className='note-head'
      Object.assign(ring.style,{
        left:100*x/page.width+'%',top:100*y/page.height+'%',width:240*space/page.width+'%',
      })
      nodes.push(ring)
    }
  }
  layer.replaceChildren(...nodes)
  if (nodes.length) {
    const bounds=nodes[0].getBoundingClientRect()
    if (bounds.top<0 || bounds.bottom>innerHeight) nodes[0].scrollIntoView({block:'center'})
  }
}
