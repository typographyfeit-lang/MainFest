'use strict';
// Bounded GLB 2.0 decoder for our own packed assets. All files are local relative URLs.
const ArenaBinary=(()=>{
  function decode(buffer){
    const v=new DataView(buffer);if(v.byteLength<28||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==v.byteLength)throw Error('Invalid GLB header');
    const jl=v.getUint32(12,true),end=20+jl;if(end+8>v.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(end+4,true)!==0x004e4942)throw Error('Invalid GLB chunks');
    const bin=end+8,limit=bin+v.getUint32(end,true);if(limit!==v.byteLength)throw Error('Invalid GLB BIN');
    const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jl)));
    const types={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
    // Float/uint16 accessors are returned as views (as before). Compact accessors written by the 6.7 hero workshop
    // (normalized int8/uint8/int16/uint16 floats, uint8 joints) are expanded to Float32Array / Uint16Array copies.
    const SIZE={5120:1,5121:1,5122:2,5123:2,5126:4},ARR={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array},NORM={5120:127,5121:255,5122:32767,5123:65535};
    function read(i,type,component=5126){const a=doc.accessors[i],b=a&&doc.bufferViews[a.bufferView],n=types[type];if(!a||!b||!n||a.type!==type||b.buffer!==0||b.byteStride||a.sparse||!Number.isInteger(a.count)||a.count<1)throw Error('Unsupported GLB accessor');const c=a.componentType,size=SIZE[c]||0,local=a.byteOffset||0,offset=bin+(b.byteOffset||0)+local,len=a.count*n;if(!size||offset<bin||offset%size||local+len*size>b.byteLength||offset+len*size>limit)throw Error('GLB accessor outside buffer');
      if(c===component&&(c===5126||c===5123))return c===5126?new Float32Array(buffer,offset,len):new Uint16Array(buffer,offset,len);
      if(component===5126&&a.normalized&&ARR[c]){const src=new ARR[c](buffer,offset,len),k=NORM[c],out=new Float32Array(len);for(let j=0;j<len;j++)out[j]=Math.max(src[j]/k,-1);return out}
      if(component===5123&&c===5121&&!a.normalized)return Uint16Array.from(new Uint8Array(buffer,offset,len));
      throw Error('Unsupported GLB accessor')}
    return {doc,read};
  }
  async function load(name){const url='./'+name+'.glb?v=31';const res=await fetch(url,{cache:'force-cache'});if(!res.ok)throw Error(name+': HTTP '+res.status);const b=await res.arrayBuffer();if(b.byteLength>4*1024*1024)throw Error('GLB exceeds size limit');return decode(b)}
  return {load,decode,compact:true};
})();
