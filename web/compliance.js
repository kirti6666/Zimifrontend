/* Google Play requirements in the app: reporting abuse, Terms acceptance before
   using chats, calls and posts, permanent account deletion, and Google Play
   Billing for coins and premium themes in the Google Play build. */
const ZPLAY=window.BINZO_PLAY===true;
const ZReport={target:null,reason:'',details:'',busy:false,error:'',sent:false,requestId:0};
const ZReportReasons=[['spam','Spam or fake account'],['harassment','Harassment or bullying'],['hate','Hate speech'],['sexual','Sexual content or solicitation'],['nudity','Nudity'],['underage','May be under 18'],['violence','Violence or threats'],['scam','Scam or fraud'],['impersonation','Pretending to be someone else'],['self_harm','Self-harm or suicide'],['other','Something else']];
const ZReportNames={user:'account',message:'message',post:'post',comment:'comment',call:'call'};
function zrValidId(id){return /^[a-f\d]{24}$/i.test(String(id||''))}
/* target: {targetType:'user'|'message'|'post'|'comment'|'call', targetId, name?} */
function zrOpen(target){
  if(!target||!ZReportNames[target.targetType]||(!DEMO&&!zrValidId(target.targetId)))return;
  Object.assign(ZReport,{target:{...target},reason:'',details:'',busy:false,error:'',sent:false});
  zuDialog('Report '+ZReportNames[target.targetType],zrBody(),'report');
}
function zrBody(){
  const t=ZReport.target;if(!t)return '';
  if(ZReport.sent)return `<div class="zr-done" role="status"><span class="zr-done-icon">${hi('check',24)}</span><p>Thanks for telling us. Our safety team reviews every report, usually within 24 hours. We don’t tell the other person who reported them.</p><p>If someone is in danger, contact local emergency services first.</p></div><div class="zu-dialog-actions"><button type="button" class="zu-secondary" onclick="zuCloseDialog()">Done</button>${t.targetType!=='call'&&t.targetType!=='user'?'':`<button type="button" class="zu-block-confirm" onclick="zrBlockAfter()">Block this account</button>`}</div>`;
  return `<p class="zu-dialog-intro">${t.name?`Why are you reporting ${esc(t.name)}?`:'Why are you reporting this?'} Reports are private.</p><fieldset class="zr-reasons"><legend class="zp-sr-only">Reason</legend>${ZReportReasons.map(([value,label])=>`<label class="zr-reason"><input type="radio" name="zr-reason" value="${value}" ${ZReport.reason===value?'checked':''} ${ZReport.busy?'disabled':''} onchange="ZReport.reason=this.value;zrPaint()"><span>${label}</span></label>`).join('')}</fieldset><label class="zr-details">Details (optional)<textarea maxlength="1000" rows="3" placeholder="What happened?" oninput="ZReport.details=this.value" ${ZReport.busy?'disabled':''}>${esc(ZReport.details)}</textarea></label>${ZReport.error?`<p class="zu-dialog-status" role="alert">${esc(ZReport.error)}</p>`:''}<div class="zu-dialog-actions"><button type="button" class="zu-secondary" onclick="zuCloseDialog()" ${ZReport.busy?'disabled':''}>Cancel</button><button type="button" class="zu-block-confirm" onclick="zrSubmit()" ${!ZReport.reason||ZReport.busy?'disabled':''}>${ZReport.busy?'Sending…':'Send report'}</button></div>`;
}
function zrPaint(){const dialog=document.getElementById('zu-dialog');if(!dialog||Zu.dialog!=='report')return;const header=dialog.querySelector('header');dialog.innerHTML='';if(header)dialog.append(header);dialog.insertAdjacentHTML('beforeend',zrBody())}
function zrSubmit(){
  const t=ZReport.target;if(!t||!ZReport.reason||ZReport.busy)return;
  ZReport.busy=true;ZReport.error='';ZReport.requestId++;zrPaint();
  if(DEMO){ZReport.busy=false;ZReport.sent=true;zrPaint();return}
  const details=ZReport.details.trim().slice(0,1000);
  Native.send('report.submit',{targetType:t.targetType,targetId:String(t.targetId),reason:ZReport.reason,...(details?{details}:{}),requestId:ZReport.requestId});
}
function zrBlockAfter(){const t=ZReport.target;zuCloseDialog();if(!t)return;const id=t.targetType==='user'?t.targetId:t.userId;if(id&&!DEMO)Native.send('block.set',{id:String(id),blocked:true})}
Native.on('report.sent',d=>{if(d.requestId!==ZReport.requestId)return;ZReport.busy=false;ZReport.sent=true;zrPaint()});
Native.on('report.error',d=>{if(d.requestId!==ZReport.requestId)return;ZReport.busy=false;ZReport.error=d.message||'Couldn’t send your report. Please try again.';zrPaint()});
window.ZimiReport={open:zrOpen};

/* Terms of Service and Community Guidelines: accepted once per version, before
   chats, calls and posts. Declining signs out. */
const ZTerms={busy:false,error:'',requestId:0,open:false};
function ztermsVersion(){return String(window.BINZO_TERMS_VERSION||'')}
function ztermsNeeded(){return !DEMO&&!!S.loggedIn&&!!S.user?.id&&!!ztermsVersion()&&S.user.termsVersion!==ztermsVersion()}
function ztermsBody(){return `<header><h2 id="zt-terms-title">Before you continue</h2></header><div class="zt-terms"><p>BinzoLive is for adults aged 18 and over. To use chats, calls and posts, please agree to our rules:</p><ul><li>Be respectful. No harassment, hate, threats or sexual content involving anyone under 18.</li><li>No nudity or sexual content in public posts, and no scams or spam.</li><li>Report people or content that break these rules. Our team reviews reports and may remove content or accounts.</li></ul><p>Read the full <button type="button" class="zt-link" onclick="zlegal('terms')">Terms of Service &amp; Community Guidelines</button>, our <button type="button" class="zt-link" onclick="zlegal('privacy-policy')">Privacy Policy</button> and <button type="button" class="zt-link" onclick="zlegal('child-safety')">Child Safety Standards</button>.</p></div>${ZTerms.error?`<p class="zu-dialog-status" role="alert">${esc(ZTerms.error)}</p>`:''}<div class="zu-dialog-actions"><button type="button" class="zu-secondary" onclick="ztermsDecline()" ${ZTerms.busy?'disabled':''}>Log out</button><button type="button" class="zu-block-confirm zt-agree" onclick="ztermsAccept()" ${ZTerms.busy?'disabled':''}>${ZTerms.busy?'Saving…':'I agree'}</button></div>`}
function ztermsShow(){
  if(!ztermsNeeded()){ztermsHide();return}
  let dialog=document.getElementById('zt-terms-dialog');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='zt-terms-dialog';dialog.className='zu-dialog zt-terms-dialog';dialog.setAttribute('aria-labelledby','zt-terms-title');dialog.addEventListener('cancel',event=>event.preventDefault());document.body.append(dialog)}
  dialog.innerHTML=ztermsBody();if(!dialog.open)dialog.showModal();ZTerms.open=true;
}
function ztermsHide(){const dialog=document.getElementById('zt-terms-dialog');if(dialog){if(dialog.open)dialog.close();dialog.remove()}ZTerms.open=false}
function ztermsAccept(){if(ZTerms.busy)return;ZTerms.busy=true;ZTerms.error='';ZTerms.requestId++;ztermsShow();Native.send('account.terms.accept',{version:ztermsVersion(),requestId:ZTerms.requestId})}
function ztermsDecline(){if(ZTerms.busy)return;ztermsHide();logout()}
Native.on('account.terms.accepted',d=>{if(d.requestId!==ZTerms.requestId)return;ZTerms.busy=false;if(S.user)S.user.termsVersion=d.version;ztermsHide()});
Native.on('account.terms.error',d=>{if(d.requestId!==ZTerms.requestId)return;ZTerms.busy=false;ZTerms.error=d.message||'Couldn’t save. Please try again.';ztermsShow()});
for(const type of ['session','auth.ok'])Native.on(type,()=>setTimeout(()=>{if(ztermsNeeded())ztermsShow();else ztermsHide()},0));
for(const type of ['session.none','session.expired'])Native.on(type,()=>{ZTerms.busy=false;ztermsHide()});

/* Public policy pages open on binzolive.com in the browser. */
function zlegal(page){if(DEMO)return;Native.send('legal.open',{page})}
window.zlegal=zlegal;

/* Permanent account deletion from Settings > Account. */
const ZDelete={busy:false,confirmed:false,requestId:0,error:''};
function zdeleteContent(){return `<p>This permanently deletes your BinzoLive account. Your profile, photos, posts, chats, followers and remaining coins are erased and can’t be recovered. Active calls end and you’re signed out on every device.</p><p>We keep only the payment and tax records the law requires, without your profile. Diamonds you haven’t withdrawn are lost.</p><label class="zp-preference"><span>I understand this can’t be undone</span><input type="checkbox" aria-label="I understand this can’t be undone" ${ZDelete.confirmed?'checked':''} ${ZDelete.busy?'disabled':''} onchange="ZDelete.confirmed=this.checked;zpPaintDialog()"></label>${ZDelete.error?`<p class="zp-save-error" role="alert">${esc(ZDelete.error)}</p>`:''}<button type="button" class="zp-save zp-danger" onclick="zdeleteAccount()" ${!ZDelete.confirmed||ZDelete.busy?'disabled':''}>${ZDelete.busy?'<span role="status" aria-label="Deleting account">Deleting…</span>':'Delete my account permanently'}</button><button type="button" class="zp-secondary" onclick="zpBack()" ${ZDelete.busy?'disabled':''}>Keep my account</button><p class="zp-note">You can also delete your account on <button type="button" class="zt-link" onclick="zlegal('delete-account')">binzolive.com/delete-account</button>.</p>`}
function zdeleteAccount(){
  if(ZDelete.busy||!ZDelete.confirmed)return;
  ZDelete.busy=true;ZDelete.error='';ZDelete.requestId++;zpPaintDialog();
  if(DEMO){ZDelete.busy=false;zpReset();obResetSession('Your account has been deleted.');return}
  Native.send('account.delete',{confirmed:true,requestId:ZDelete.requestId});
}
Native.on('account.deleted',d=>{if(d.requestId!==ZDelete.requestId)return;Object.assign(ZDelete,{busy:false,confirmed:false,error:''});zpReset();obResetSession('Your account has been deleted.')});
Native.on('account.delete.error',d=>{if(d.requestId!==ZDelete.requestId)return;ZDelete.busy=false;ZDelete.error=d.message||'Couldn’t delete your account. Please try again.';zpPaintDialog()});

/* Google Play build: coin packs and premium themes are bought with Google Play. */
const ZPlay={catalog:null,loading:false,error:'',requestId:0,purchase:null,result:null};
function zplayLoad(force=false){
  if(!ZPLAY||DEMO||ZPlay.loading||(!force&&ZPlay.catalog))return;
  ZPlay.loading=true;ZPlay.error='';ZPlay.requestId++;Native.send('play.catalog.load',{requestId:ZPlay.requestId});
}
function zplayPack(packId){return ZPlay.catalog?.coins?.find(item=>item.packId===String(packId))||null}
function zplayBuy(kind,packId){
  if(!ZPLAY||ZPlay.purchase||window.ZimiOffline?.isOffline())return;
  if(kind==='coins'&&!zplayPack(packId))return;
  ZPlay.requestId++;ZPlay.purchase={kind,packId:kind==='coins'?String(packId):undefined,requestId:ZPlay.requestId};ZPlay.result=null;
  if(kind==='coins')coinPaint();else window.ZimiThemes?.refresh?.();
  Native.send('play.purchase',{kind,...(kind==='coins'?{packId:String(packId)}:{}),requestId:ZPlay.requestId});
}
function zplayResultView(){
  const r=ZPlay.result;if(!r||r.kind!=='coins')return '';
  const title=r.status==='credited'?'Coins added':r.status==='already_credited'?'Purchase complete':r.status==='pending'?'Payment pending':r.status==='canceled'?'Purchase canceled':'Purchase not completed';
  const copy=r.status==='credited'?`${n(r.coins||0)} coins were added to your balance.`:r.status==='already_credited'?'Your coins are in your balance.':r.status==='pending'?'Google Play is still processing your payment. Coins are added automatically once it completes.':r.status==='canceled'?'No payment was taken.':esc(r.message||'Please try again.');
  return `<section class="zw-payment ${r.status==='pending'?'is-pending':''}" role="status"><span class="zw-payment-icon">${hi(r.status==='credited'||r.status==='already_credited'?'check':r.status==='pending'?'clock':'info',20)}</span><div><h3>${title}</h3><p>${copy}</p></div></section>`;
}
Native.on('play.catalog',d=>{if(d.requestId!==ZPlay.requestId&&ZPlay.purchase?.requestId!==d.requestId)return;ZPlay.loading=false;ZPlay.catalog=d.available?d:null;ZPlay.error=d.available?'':d.message||'Purchases are unavailable right now.';if(S.v==='coins'||Home.giftTo)coinPaint();window.ZimiThemes?.refresh?.()});
Native.on('play.purchase.result',d=>{
  if(!ZPlay.purchase||d.requestId!==ZPlay.purchase.requestId)return;
  ZPlay.purchase=null;ZPlay.result=d;
  if(d.kind==='coins'){if(d.status==='credited'||d.status==='already_credited')coinRefresh();coinPaint()}
  else window.ZimiThemes?.refresh?.();
  if(d.status==='credited'||d.status==='already_credited')Native.send('ui.haptic',{kind:'success'});
});
for(const type of ['session','auth.ok','session.none','session.expired'])Native.on(type,()=>{Object.assign(ZPlay,{catalog:null,loading:false,error:'',purchase:null,result:null})});
window.ZimiPlay={enabled:ZPLAY,load:zplayLoad,pack:zplayPack,buy:zplayBuy,resultView:zplayResultView,state:ZPlay};
