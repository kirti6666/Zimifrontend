/* Three authored solid-colour frames (red, blue, green), 500 ms each, 64x128.
   Both files ask to loop forever, like most uploaded gift animations. `ends`
   marks where each frame's bytes end, for streamed-download tests. */
module.exports={
 gif:{ends:[212,392,572],bytes:Buffer.from('R0lGODlhQACAAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQIMgAAACwAAAAAQACAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgAh+QQIMgAAACwAAAAAQACAAIEAAP8AAAAAAAAAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgAh+QQIMgAAACwAAAAAQACAAIEA/wAAAAAAAAAAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgA7','base64')},
 webp:{ends:[92,140,188],bytes:Buffer.from('UklGRrQAAABXRUJQVlA4WAoAAAACAAAAPwAAfwAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAAJWUDhMDwAAAC8/wB8ABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAABWUDhMDwAAAC8/wB8ABxDR//4HIqL/AQBBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAABWUDhMDwAAAC8/wB8AB9D/iP4HIqL/AQA=','base64')}
};
/* Independent byte-level expectation: preserve the encoded artwork and only
   change loop/timing metadata for one full cycle at the requested speed. */
module.exports.playOnceBytes=(original,rate=1.25)=>{
 const bytes=Buffer.from(original);
 let elapsed=0,emitted=0;
 const delay=(ms,unit,min)=>{elapsed+=(ms<=10?100:ms)/rate;const next=Math.max(min,Math.round(elapsed/unit)*unit-emitted);emitted+=next;return next};
 if(bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='WEBP'){
  for(let at=12;at+8<=bytes.length;){
   const type=bytes.toString('latin1',at,at+4),size=bytes.readUInt32LE(at+4);
   if(type==='ANIM')bytes.writeUInt16LE(1,at+12);
   if(type==='ANMF'){const offset=at+20;bytes.writeUIntLE(delay(bytes.readUIntLE(offset,3),1,11),offset,3)}
   at+=8+size+(size&1);
  }
 }else if(/^GIF8[79]a$/.test(bytes.toString('latin1',0,6))){
  let at=13,timing=-1;
  if(bytes[10]&0x80)at+=3*(2<<(bytes[10]&7));
  const blocks=()=>{while(at<bytes.length){const length=bytes[at++];if(!length)return;at+=length}};
  while(at<bytes.length){
   const marker=bytes[at++];if(marker===0x3b)break;
   if(marker===0x21){
    const label=bytes[at++];
    if(label===0xf9&&bytes[at]===4)timing=at+2;
    if(label===0xff&&bytes[at]===11&&['NETSCAPE2.0','ANIMEXTS1.0'].includes(bytes.toString('latin1',at+1,at+12)))bytes.write('PLAYONCE1.0',at+1,'latin1');
    blocks();continue;
   }
   if(marker!==0x2c)throw Error('Invalid GIF fixture block');
   if(timing<0)throw Error('GIF fixture frame needs explicit timing');
   bytes.writeUInt16LE(delay(bytes.readUInt16LE(timing)*10,10,20)/10,timing);timing=-1;
   const packed=bytes[at+8];at+=9;if(packed&0x80)at+=3*(2<<(packed&7));at++;blocks();
  }
 }
 return bytes;
};
