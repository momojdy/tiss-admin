import {unzipSync,unzlibSync} from 'fflate';
import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';

export const MAX_PNG_BYTES=10*1024*1024;
export const MAX_BATCH_BYTES=64*1024*1024;
const MAX_IMPORT_FILES=500; // Batch safety only; no collection or row limit.
export type StickerFile={name:string;bytes:Uint8Array};
const pngSignature=[137,80,78,71,13,10,26,10];
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?(0xedb88320^(n>>>1)):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
const fail=(message:string):never=>{throw new Error(message);};
const join=(parts:Uint8Array[],n:number)=>{const result=new Uint8Array(n);let offset=0;for(const p of parts){result.set(p,offset);offset+=p.length;}return result;};
function paeth(a:number,b:number,c:number){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
/** The import accepts real, non-animated, 8-bit, non-interlaced PNGs with actual transparency.
 * The bounded decode checks filters, CRC, dimensions, transparent and visible pixels.
 * Alpha is not inferred merely from the PNG header. */
export function validateStickerPng(bytes:Uint8Array):string{
 if(bytes.length<45||bytes.length>MAX_PNG_BYTES||!pngSignature.every((v,i)=>bytes[i]===v))fail('Choose a valid PNG no larger than 10 MB.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let offset=8,kind=-1,channels=0,ended=false,seenHeader=false,seenData=false,dataEnded=false,palette:Uint8Array|undefined,transparency:Uint8Array|undefined,total=0;
 const parts:Uint8Array[]=[];
 while(offset+12<=bytes.length){
  const len=view.getUint32(offset),start=offset+8,end=start+len;
  if(len>MAX_PNG_BYTES||end+4>bytes.length)fail('Corrupt PNG chunk.');
  const type=String.fromCharCode(...bytes.subarray(offset+4,start));
  if(crc32(bytes.subarray(offset+4,end))!==view.getUint32(end))fail('Corrupt PNG checksum.');
  if(!seenHeader&&type!=='IHDR')fail('Missing PNG header.');
  if(seenData&&type!=='IDAT'&&type!=='IEND')dataEnded=true;
  if(type==='IHDR'){
   if(seenHeader||len!==13||view.getUint32(start)!==512||view.getUint32(start+4)!==512)fail('Sticker must be exactly 512 × 512 pixels.');
   kind=bytes[start+9];channels=kind===6?4:kind===4?2:kind===3?1:kind===2?3:kind===0?1:0;
   if(bytes[start+8]!==8||!channels||bytes[start+10]!==0||bytes[start+11]!==0||bytes[start+12]!==0)fail('Export as an 8-bit, non-interlaced transparent PNG.');
   seenHeader=true;
  }else if(type==='PLTE'){
   if(palette||seenData||!len||len>768||len%3)fail('Invalid PNG palette.');
   palette=bytes.subarray(start,end);
  }else if(type==='tRNS'){
   if(transparency||seenData||!len||kind===4||kind===6)fail('Invalid PNG transparency.');
   transparency=bytes.subarray(start,end);
  }else if(type==='IDAT'){
   if(dataEnded)fail('PNG image data is not contiguous.');seenData=true;parts.push(bytes.subarray(start,end));total+=len;
  }else if(type==='IEND'){
   if(len||!seenData||end+4!==bytes.length)fail('Invalid PNG ending.');
   ended=true;break;
  }else if(type==='acTL'||type==='fcTL'||type==='fdAT')fail('Animated PNGs are not supported.');
  else if((bytes[offset+4]&32)===0)fail('Unsupported PNG format.');
  offset=end+4;
 }
 if(!ended||!seenHeader||!total||((kind===0||kind===2||kind===3)&&!transparency))fail('The sticker must have a transparent background.');
 if(kind===3&&(!palette||!transparency||transparency.length>palette.length/3))fail('Invalid indexed transparency.');
 if(kind===0&&transparency?.length!==2||kind===2&&transparency?.length!==6)fail('Invalid PNG transparency key.');
 const stride=512*channels,expected=(stride+1)*512;
 // fflate writes into a fixed-size output buffer, preventing oversized PNG inflation.
 const compressed=join(parts,total);
 if(compressed.length<6||(compressed[0]&15)!==8||(compressed[1]&32)||((compressed[0]<<8)+compressed[1])%31)fail('Invalid PNG compressed data.');
 let raw:Uint8Array;try{raw=unzlibSync(compressed,{out:new Uint8Array(expected+1)});}catch{return fail('PNG image data cannot be decoded.');}
 if(raw.length!==expected)fail('Incorrect decoded PNG size.');
 // Verify the zlib Adler-32 trailer independently.
 let a=1,b=0;for(const x of raw){a=(a+x)%65521;b=(b+a)%65521;}
 const tail=new DataView(compressed.buffer,compressed.byteOffset,compressed.byteLength).getUint32(compressed.length-4);
 if((((b<<16)|a)>>>0)!==tail)fail('Invalid PNG compressed checksum.');
 const tr=transparency?new DataView(transparency.buffer,transparency.byteOffset,transparency.byteLength):undefined;
 let previous=new Uint8Array(stride),row=new Uint8Array(stride),clear=false,visible=false;
 for(let y=0;y<512;y++){
  const pos=y*(stride+1),filter=raw[pos];if(filter>4)fail('Invalid PNG scanline.');
  for(let x=0;x<stride;x++){const l=x>=channels?row[x-channels]:0,u=previous[x],ul=x>=channels?previous[x-channels]:0;row[x]=(raw[pos+1+x]+(filter===1?l:filter===2?u:filter===3?Math.floor((l+u)/2):filter===4?paeth(l,u,ul):0))&255;}
  for(let x=0;x<stride;x+=channels){
   let alpha=255;
   if(kind===6||kind===4)alpha=row[x+channels-1];
   else if(kind===3){if(row[x]>=(palette?.length||0)/3)fail('Invalid palette index.');alpha=transparency?.[row[x]]??255;}
   else if(kind===0&&tr&&row[x]===tr.getUint16(0))alpha=0;
   else if(kind===2&&tr&&row[x]===tr.getUint16(0)&&row[x+1]===tr.getUint16(2)&&row[x+2]===tr.getUint16(4))alpha=0;
   if(alpha===0)clear=true;if(alpha>0)visible=true;
  }
  const swap=previous;previous=row;row=swap;
 }
 if(!clear||!visible)fail('PNG must contain both transparent background and visible artwork.');
 return bytesToHex(sha256(bytes));
}
export function stickerLabel(name:string){return name.split(/[\\/]/).pop()!.replace(/\.png$/i,'').replace(/[_-]+/g,' ').trim().slice(0,120)||'Sticker';}
export function extractStickerFiles(name:string,bytes:Uint8Array):StickerFile[]{
 if(!bytes.length||bytes.length>MAX_BATCH_BYTES)fail('Import must be smaller than 64 MB.');
 if(/\.png$/i.test(name))return [{name,bytes}];
 if(!/\.zip$/i.test(name))fail('Select PNG files or a ZIP of PNG files.');
 // Preflight the central directory before allocation; reject ZIP64, encrypted,
 // duplicate, multi-disk, unsafe paths, oversize and non-deflate records.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=bytes.length-22;
 while(end>=Math.max(0,bytes.length-65557)&&(view.getUint32(end,true)!==0x06054b50||end+22+view.getUint16(end+20,true)!==bytes.length))end--;
 if(end<0||end<bytes.length-65557||view.getUint32(end,true)!==0x06054b50)fail('Invalid ZIP archive.');
 const count=view.getUint16(end+10,true),dirSize=view.getUint32(end+12,true),dirOffset=view.getUint32(end+16,true);
 if(view.getUint16(end+4,true)||view.getUint16(end+6,true)||view.getUint16(end+8,true)!==count||count===65535||count>MAX_IMPORT_FILES*3||dirOffset+dirSize!==end)fail('Unsupported or oversized ZIP archive.');
 let at=dirOffset,total=0,files=0;
 const records=new Map<string,{size:number;crc:number}>();
 for(let i=0;i<count;i++){
  if(at+46>end||view.getUint32(at,true)!==0x02014b50)fail('Corrupt ZIP directory.');
  const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),crc=view.getUint32(at+16,true),compressed=view.getUint32(at+20,true),size=view.getUint32(at+24,true),nl=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),local=view.getUint32(at+42,true);
  const next=at+46+nl+extra+comment;if(next>end||!nl||local+30>dirOffset||view.getUint32(local,true)!==0x04034b50||flags&1||view.getUint16(at+34,true)||![0,8].includes(method))fail('Unsupported ZIP entry.');
  const localNameLength=view.getUint16(local+26,true),localExtra=view.getUint16(local+28,true);
  if(view.getUint16(local+8,true)!==method||localNameLength!==nl||local+30+localNameLength+localExtra+compressed>dirOffset)fail('ZIP entry is inconsistent.');
  const nameBytes=bytes.subarray(at+46,at+46+nl);
  if(!nameBytes.every((v,i)=>bytes[local+30+i]===v))fail('ZIP entry name mismatch.');
  // fflate decodes the exact central-directory filename; use its exported UTF-8
  // helper via the standard string decoder for filenames below.
  const path=decodeName(nameBytes);
  if(path.startsWith('/')||path.includes('\\')||path.includes('\0')||path.split('/').includes('..')||path.includes(':')||records.has(path))fail('Unsafe or duplicate ZIP entry.');
  const eligible=/\.png$/i.test(path)&&!path.startsWith('__MACOSX/')&&!path.split('/').pop()!.startsWith('._');
  if(eligible){if(size<1||size>MAX_PNG_BYTES||++files>MAX_IMPORT_FILES||(total+=size)>MAX_BATCH_BYTES)fail('Too many files or too much data. Import a smaller batch.');}
  records.set(path,{size,crc});
  at=next;
 }
 if(at!==end||!files)fail('No supported PNG files found.');
 let result:Record<string,Uint8Array>;try{
  result=unzipSync(bytes,{filter:f=>/\.png$/i.test(f.name)&&!f.name.startsWith('__MACOSX/')&&!f.name.split('/').pop()!.startsWith('._')&&records.has(f.name)&&records.get(f.name)!.size===f.originalSize});
 }catch{return fail('ZIP could not be extracted.');}
 const output=Object.entries(result).map(([path,data])=>{const r=records.get(path);if(!r||r.size!==data.length||r.crc!==crc32(data))fail('ZIP entry checksum or size mismatch.');return {name:path,bytes:data};});
 if(output.length!==files)fail('ZIP directory mismatch.');
 return output;
}
// TextDecoder is not universally present in React Native; UTF-8 filenames are
// decoded without relying on native globals. Reject malformed byte sequences.
function decodeName(bytes:Uint8Array){let s='';for(const b of bytes)s+='%'+b.toString(16).padStart(2,'0');try{return decodeURIComponent(s);}catch{return fail('ZIP filename is not UTF-8.');}}
