// Decode a bounded JPEG to ArrayBuffer without a native dependency or persistent file.
export function warehouseJpegBytes(value:string):ArrayBuffer{
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 if(!value||value.length%4||value.length>6990508||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Invalid or oversized JPEG');
 const pad=value.endsWith('==')?2:value.endsWith('=')?1:0;
 const bytes=new Uint8Array(value.length/4*3-pad);
 if(bytes.length>5242880||bytes.length<4)throw Error('JPEG exceeds the 5 MB upload limit');
 let j=0;for(let i=0;i<value.length;i+=4){const a=alphabet.indexOf(value[i]),b=alphabet.indexOf(value[i+1]),c=Math.max(0,alphabet.indexOf(value[i+2])),d=Math.max(0,alphabet.indexOf(value[i+3]));const n=(a<<18)|(b<<12)|(c<<6)|d;if(j<bytes.length)bytes[j++]=n>>>16;if(j<bytes.length)bytes[j++]=n>>>8;if(j<bytes.length)bytes[j++]=n;}
 if(bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error('Not a JPEG image');
 return bytes.buffer;
}
