/* Native notification actions carry explicit user intent. The server snapshot
   is delivered first; capture/accept uses the same guarded path as a screen tap. */
Native.on('call.nativeAction', data => {
  const reply = outcome => Native.send('call.nativeResult', { callId:data.callId,actionId:data.actionId,action:data.action,outcome });
  if(data.action==='open'){reply('handedOff');return}
  if(data.action!=='answer'){reply('error');return}
  void (async()=>{
    try {
      if(S.v==='ring'&&S.caller?.callId===data.callId){
        await homeAcceptCall();
        if(!S.acceptingCall)reply('handedOff');
      } else if(S.v==='incoming'&&S.memberRing?.callId===data.callId){
        // The native Answer gesture is already explicit consent to answer.
        // Keep the same media and server balance checks without a second tap.
        await acceptMemberRing(true);
        if(!S.acceptingCall)reply('handedOff');
      } else if(S.v==='hcall'&&S.inc?.callId===data.callId){
        // Leave the current call running and expose its original waiting-call
        // controls. Only that screen's explicit Switch choice ends it.
        reply('handedOff');
      } else reply('handedOff');
    } catch(_){reply('error')}
  })();
});
