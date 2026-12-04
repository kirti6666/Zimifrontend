/* Native notification actions carry explicit user intent. The server snapshot
   is delivered first; capture/accept uses the same guarded path as a screen tap. */
Native.on('call.nativeAction', data => {
  const reply = outcome => Native.send('call.nativeResult', { callId:data.callId,actionId:data.actionId,action:data.action,outcome });
  if(['open','answer'].includes(data.action)&&isHost())hostSelectIncoming(data.callId);
  if(['open','answer'].includes(data.action)&&(S.bgCall?.ringing&&S.bgCall.callId===data.callId||S.bgCall?.view==='hcall'&&S.inc?.callId===data.callId))callRestore();
  if(data.action==='open'){reply('handedOff');return}
  if(data.action!=='answer'){reply('error');return}
  try {
      if(S.v==='ring'&&S.caller?.callId===data.callId){
        void homeAcceptCall();
      } else if(S.v==='incoming'&&S.memberRing?.callId===data.callId){
        // The native Answer gesture is already explicit consent to answer.
        // Keep the same media and server balance checks without a second tap.
        void acceptMemberRing(true);
      } else if(S.v==='hcall'&&S.inc?.callId===data.callId){
        // Leave the current call running and expose its original waiting-call
        // controls. Only that screen's explicit Switch choice ends it.
        reply('handedOff');return;
      }
      // go() mounts this stage synchronously. Release the native overlay now,
      // while capture/permission and the accept HTTP request are still pending.
      if(S.answering&&S.answering.callId===data.callId){
        reply(S.v===S.answering.view&&document.querySelector('.zr-call')?'handedOff':'error');
      } else reply('handedOff'); // Retire obsolete actions or expose wallet checks.
  } catch(_){reply('error')}
});
