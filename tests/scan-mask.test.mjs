import test from 'node:test'
import assert from 'node:assert/strict'
import {reservePreview,halfMask} from '../web/scan-mask.mjs'

const fax=(overrides={},mask=true,bits=1)=>({
  dict:new Map([['IM',mask],['BPC',bits]]),params:{Columns:6000,Rows:0,K:-1,...overrides},
})

test('only one bounded, bitonal Group 4 stencil can use the preview per operator list',()=>{
  const ops={}
  const allowed=(image,width=6000,height=6000)=>reservePreview(ops,image,width,height)
  assert.equal(allowed(fax({},false)),false)
  assert.equal(allowed(fax({},true,8)),false)
  assert.equal(allowed(fax({K:0})),false)
  assert.equal(allowed(fax({Rows:5600})),false)
  assert.equal(allowed(fax({Columns:6400})),false)
  assert.equal(allowed(fax(),6000,6002),false)
  assert.equal(allowed(fax(),6000,5999),false)
  assert.equal(allowed(fax(),6000,0),false)
  assert.equal(allowed(fax(),6000,5600.5),false)
  assert.equal(allowed(fax({Columns:9000}),9000,3000),false)
  assert.equal(allowed(fax({Rows:6000})),true)
  assert.equal(allowed(fax()),false)
  assert.equal(reservePreview({},fax(),6000,6000),true)
})

test('each two by two stencil block keeps even one ink pixel, ignoring row padding',()=>{
  const data=Uint8Array.of(0x7f,0xc0,0xfe,0xc0,0xff,0x80,0xff,0xc0)
  const result=halfMask({data,width:10,height:4,interpolate:true})
  assert.deepEqual(result,{width:5,height:2,interpolate:true,data:Uint8Array.of(0x6f,0xf7)})
  assert.throws(()=>halfMask({data:data.slice(1),width:10,height:4}),/length/)
})
