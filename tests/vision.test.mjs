import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { classifySquare, placement } from '../public/vision.mjs';
// Decode the existing indexed-color PNG assets for real-image recognition tests.
function decodePNG(file){
  const b=readFileSync(file),width=b.readUInt32BE(16),height=b.readUInt32BE(20),bitDepth=b[24],type=b[25];
  assert.ok([1,2,4,8].includes(bitDepth));assert.equal(type,3);let palette,alpha=[],chunks=[];
  for(let off=8;off<b.length;){const size=b.readUInt32BE(off),name=b.toString('ascii',off+4,off+8),data=b.subarray(off+8,off+8+size);if(name==='PLTE')palette=data;if(name==='tRNS')alpha=data;if(name==='IDAT')chunks.push(data);off+=size+12;}
  const stride=Math.ceil(width*bitDepth/8),raw=inflateSync(Buffer.concat(chunks)),pixels=new Uint8Array(stride*height),rgba=new Uint8ClampedArray(width*height*4);
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<height;y++){
    const filter=raw[y*(stride+1)];for(let x=0;x<stride;x++){const i=y*stride+x,left=x?pixels[i-1]:0,up=y?pixels[i-stride]:0,ul=x&&y?pixels[i-stride-1]:0;const add=[0,left,up,Math.floor((left+up)/2),paeth(left,up,ul)][filter];pixels[i]=(raw[y*(stride+1)+1+x]+add)&255;}
    for(let x=0;x<width;x++){const byte=pixels[y*stride+Math.floor(x*bitDepth/8)],shift=8-bitDepth-(x*bitDepth%8),pi=(byte>>shift)&((1<<bitDepth)-1),i=y*width+x;rgba[i*4]=palette[pi*3];rgba[i*4+1]=palette[pi*3+1];rgba[i*4+2]=palette[pi*3+2];rgba[i*4+3]=alpha[pi]??255;}
  }
  return {width,height,data:rgba};
}
function resize(image,size=40){const data=new Uint8ClampedArray(size*size*4);for(let y=0;y<size;y++)for(let x=0;x<size;x++){const sx=Math.min(image.width-1,Math.floor((x+.5)*image.width/size)),sy=Math.min(image.height-1,Math.floor((y+.5)*image.height/size)),src=(sy*image.width+sx)*4,dst=(y*size+x)*4;for(let c=0;c<4;c++)data[dst+c]=image.data[src+c];}return data;}
function composite(data,bg){const out=new Uint8ClampedArray(data.length);for(let i=0;i<data.length;i+=4){const a=data[i+3]/255;for(let c=0;c<3;c++)out[i+c]=data[i+c]*a+bg[c]*(1-a);out[i+3]=255;}return out;}
const names=['wp','wn','wb','wr','wq','wk','bp','bn','bb','br','bq','bk'];
const templates=names.map(name=>({name,data:resize(decodePNG(new URL(`../peases/${name}.png`,import.meta.url)))}));
test('recognizes all 12 actual piece images on both board colors',()=>{for(const t of templates)for(const bg of [[228,220,201],[121,144,119]]){const r=classifySquare(composite(t.data,bg),templates);const expected=t.name[0]==='w'?t.name[1].toUpperCase():t.name[1];assert.equal(r.piece,expected,t.name);assert.ok(r.confidence>=.48,`${t.name}: ${r.confidence}`);}});
test('empty squares stay empty',()=>{for(const bg of [[228,220,201],[121,144,119]]){const data=new Uint8ClampedArray(40*40*4);for(let i=0;i<data.length;i+=4){data.set([...bg,255],i);}assert.equal(classifySquare(data,templates).piece,null);}});
test('board placement preserves square order',()=>{const board=Array(64).fill(null);board[0]='r';board[4]='k';board[60]='K';assert.equal(placement(board),'r3k3/8/8/8/8/8/8/4K3');});
