/* Three authored solid-colour frames (red, blue, green), 500 ms each, 64x128.
   Both files ask to loop forever, like most uploaded gift animations. `ends`
   marks where each frame's bytes end, for streamed-download tests. */
module.exports={
 gif:{ends:[212,392,572],bytes:Buffer.from('R0lGODlhQACAAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQIMgAAACwAAAAAQACAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgAh+QQIMgAAACwAAAAAQACAAIEAAP8AAAAAAAAAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgAh+QQIMgAAACwAAAAAQACAAIEA/wAAAAAAAAAAAAAIkwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv0ADAgA7','base64')},
 webp:{ends:[92,140,188],bytes:Buffer.from('UklGRrQAAABXRUJQVlA4WAoAAAACAAAAPwAAfwAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAAJWUDhMDwAAAC8/wB8ABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAABWUDhMDwAAAC8/wB8ABxDR//4HIqL/AQBBTk1GKAAAAAAAAAAAAD8AAH8AAPQBAABWUDhMDwAAAC8/wB8AB9D/iP4HIqL/AQA=','base64')}
};
/* What gift playback shows for an uploaded original: the same bytes with only
   the loop field asking for one play (playOnce in web/gift-playback.js). This
   is an independent Node reading of the formats, for tests to compare with. */
module.exports.playOnceBytes=original=>{
 const bytes=Buffer.from(original);
 if(bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='WEBP'){
  for(let at=12;at+8<=bytes.length;){
   const type=bytes.toString('latin1',at,at+4),size=bytes.readUInt32LE(at+4);
   if(type==='ANIM'){bytes.writeUInt16LE(1,at+12);break}
   if(type==='ANMF')break;
   at+=8+size+(size&1);
  }
 }else if(/^GIF8[79]a$/.test(bytes.toString('latin1',0,6))){
  for(const id of ['NETSCAPE2.0','ANIMEXTS1.0'])
   for(let at=bytes.indexOf(id);at>=3;at=bytes.indexOf(id,at+11))
    if(bytes[at-3]===0x21&&bytes[at-2]===0xff&&bytes[at-1]===11)bytes.write('PLAYONCE1.0',at,'latin1');
 }
 return bytes;
};
