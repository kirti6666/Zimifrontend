/* Isolated contract checks: no SMS, accounts, storage buckets, or payments are touched. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
let version = 1, token = 'native-access-token', requests = [], uploads = [], expected = [], uploadError, tokenListeners = [], installationId;
class ApiError extends Error { constructor(message, status, code) { super(message); Object.assign(this, { status, code }); } }
const session = {
  getSessionVersion: () => version,
  isSessionTokens: value => value && typeof value.accessToken === 'string' && typeof value.refreshToken === 'string' && value.expiresIn > 0 && value.refreshExpiresIn > 0,
  getToken: async () => token,
  onTokenChanged: listener => { tokenListeners.push(listener); return () => { tokenListeners = tokenListeners.filter(item => item !== listener); }; },
};
const client = { ApiError, request: async (...args) => {
  requests.push(args);
  const item = expected.shift();
  assert.ok(item, `Unexpected request: ${args[0]} ${args[1]}`);
  assert.equal(args[0], item.method); assert.equal(args[1], item.path);
  if (item.check) item.check(args[2], args[3]);
  if (item.run) item.run();
  if (item.error) throw item.error;
  return item.data;
} };
let socketOptions, socketUrl, socket;
const io = (url, options) => {
  socketUrl = url; socketOptions = options;
  const handlers = new Map();
  socket = {
    active: true, connected: false, connects: 0, emitted: [], ackQueue: [], timeouts: [],
    on: (name, handler) => { handlers.set(name, handler); },
    connect: () => { socket.connects++; },
    disconnect: () => { socket.connected = false; },
    removeAllListeners: () => handlers.clear(),
    emit: (name, data) => { socket.emitted.push({ name, data: plain(data) }); },
    timeout: duration => ({ emit: (name, data, acknowledge) => {
      socket.timeouts.push(duration); socket.emitted.push({ name, data: plain(data) });
      const behavior = socket.ackQueue.shift();
      if (behavior) behavior({ name, data, acknowledge }); else acknowledge(null, { success: true });
    } }),
    emitServer: (name, ...args) => handlers.get(name)?.(...args),
  };
  return socket;
};
const cache = new Map();
function load(relative) {
  const filename = path.resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = name => {
    if (name === './client') return client;
    if (name === '../session') return session;
    if (name === '../installation') return {getInstallationId:async()=>installationId};
    if (name === '../config') return { SOCKET_URL: 'https://api.example.test' };
    if (name === 'socket.io-client') return { io };
    return load(path.relative(root, path.resolve(path.dirname(filename), `${name}.ts`)));
  };
  const context = { module, exports: module.exports, require: localRequire, console, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, __DEV__: true,
    expo: { uuidv4: () => `00000000-0000-4000-8000-${String(++context.signalSequence).padStart(12, '0')}` }, signalSequence: 0,
    fetch: async (url, options) => { uploads.push({ url, options }); if (uploadError) throw uploadError; return { ok: true, status: 200 }; },
  };
  vm.runInNewContext(code, context, { filename });
  return module.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
function reset() { requests = []; uploads = []; expected = []; uploadError = undefined; }
function expect(method, route, data, check, extra = {}) { expected.push({ method, path: route, data, check, ...extra }); }
function finished() { assert.equal(expected.length, 0, 'Every expected server call was made'); }
const user = { id: 'member-id', role: 'user', hostStatus: 'none', name: 'Asha', isVerifiedHost: false, onboardingStatus: 'pending', photos: [], languages: [], interests: [] };
const png = 'data:image/png;base64,' + Buffer.from([137,80,78,71,13,10,26,10,0]).toString('base64');
const voiceBytes = Buffer.from([26, 69, 223, 163, 0, 1, 2, 3]);
const voice = 'data:audio/webm;codecs=opus;base64,' + voiceBytes.toString('base64');

(async () => {
  const { api, phonePayload } = load('src/api/endpoints.ts');
  const kycId='507f1f77bcf86cd799439071',settingsId='507f1f77bcf86cd799439072';
  const publicKyc={required:true,kyc:{status:'verified',id:kycId,ownerId:'host-id',ownerType:'host',revision:1,legalName:'Payout Tester',panMasked:'******234F',payoutType:'bank',payoutAddress:'Bank ending 0123 / SBIN0001234',bankLast4:'0123',ifsc:'SBIN0001234',reason:null,createdAt:'2026-11-03T10:00:00.000Z',reviewedAt:'2026-11-04T10:00:00.000Z'}};
  expect('GET','/wallet/payout-kyc',publicKyc);
  const maskedKyc=await api.payoutKyc();
  assert.equal(maskedKyc.kyc.panMasked,'******234F');assert.equal(maskedKyc.kyc.reviewedAt,publicKyc.kyc.reviewedAt);assert.equal(maskedKyc.kyc.reason,undefined);assert.equal(maskedKyc.kyc.ownerType,undefined);
  for(const invalid of [{panNumber:'ABCDE1234F'},{bankAccountNumber:'00000123'},{ownerType:'agency'},{panMasked:'ABCDE1234F'},{panMasked:'*ABCDE1234F'},{payoutAddress:'Bank 0000001234567890'},{reason:'Please check ABCDE1234F'},{createdAt:'not-a-date'},{reviewedAt:4}]){
    expect('GET','/wallet/payout-kyc',{...publicKyc,kyc:{...publicKyc.kyc,...invalid}});
    await assert.rejects(api.payoutKyc(),error=>!error.message.includes('ABCDE1234F')&&/verification details/.test(error.message));
  }
  const bankKyc={idempotencyKey:'kyc-bank-attempt',legalName:'  Payout Tester  ',panNumber:'ABCDE1234F',payoutType:'bank',bankAccountNumber:'00000123',ifsc:'SBIN0001234',requestId:9};
  expect('POST','/wallet/payout-kyc',{required:true,kyc:{...publicKyc.kyc,status:'pending'}},body=>assert.deepEqual(plain(body),{idempotencyKey:bankKyc.idempotencyKey,legalName:'Payout Tester',panNumber:bankKyc.panNumber,payoutType:'bank',bankAccountNumber:'00000123',ifsc:bankKyc.ifsc}));
  assert.equal((await api.submitPayoutKyc(bankKyc)).kyc.status,'pending');
  const kycRequests=requests.length;
  for(const invalid of [{panNumber:'abcde1234f'},{bankAccountNumber:123456},{bankAccountNumber:'0'.repeat(25)},{ifsc:'sbin0001234'},{userId:'other'},{legalName:'x'},{requestId:0}])await assert.rejects(api.submitPayoutKyc({...bankKyc,...invalid}),/Check your legal name/);
  assert.equal(requests.length,kycRequests,'Invalid KYC never reaches the transport');
  const quote={policyVersion:2,grossAmountPaise:50001,tdsPaise:1000,netAmountPaise:49001,tdsPercent:2,diamondUnits:2500050000,settingsVersionId:settingsId,kycId,payoutAddress:publicKyc.kyc.payoutAddress};
  expect('GET','/wallet/withdrawal-quote?amountPaise=50001',quote);assert.deepEqual(plain(await api.withdrawalQuote(50001)),quote);
  for(const invalid of [{tdsPaise:1001,netAmountPaise:49000},{netAmountPaise:49002},{diamondUnits:1.2},{settingsVersionId:undefined},{kycId:undefined},{tdsPercent:'2'},{policyVersion:1}]){
    expect('GET','/wallet/withdrawal-quote?amountPaise=50001',{...quote,...invalid});await assert.rejects(api.withdrawalQuote(50001),/quote could not be confirmed/);
  }
  const legacyQuote={...quote,policyVersion:1,tdsPaise:0,netAmountPaise:50001,tdsPercent:0,payoutAddress:''};delete legacyQuote.settingsVersionId;delete legacyQuote.kycId;
  expect('GET','/wallet/withdrawal-quote?amountPaise=50001',legacyQuote);assert.deepEqual(plain(await api.withdrawalQuote(50001)),legacyQuote);
  const quoteProof={settingsVersionId:settingsId,kycId,netAmountPaise:49001,diamondUnits:quote.diamondUnits};
  expect('POST','/wallet/withdraw',{_id:kycId,amountPaise:50001,payoutAddress:quote.payoutAddress,status:'pending',createdAt:'2026-11-04T10:00:00Z',grossAmountPaise:50001,tdsPaise:1000,netAmountPaise:49001,diamondUnits:quote.diamondUnits,diamondScale:1000000},body=>assert.deepEqual(plain(body),{amountPaise:50001,payoutAddress:quote.payoutAddress,idempotencyKey:'withdrawal-v2-attempt',quote:quoteProof}));
  assert.equal((await api.requestPayout(50001,quote.payoutAddress,'withdrawal-v2-attempt',quoteProof)).netAmountPaise,49001);
  for(const invalid of [{...quoteProof,diamondUnits:undefined},{...quoteProof,diamondUnits:-1},{...quoteProof,ownerId:'other'}])await assert.rejects(api.requestPayout(50001,quote.payoutAddress,'withdrawal-v2-attempt',invalid),/withdrawal amount/);
  finished();
  const configurableStatus={rate:50,configurableRate:true,minRate:10,maxRate:100,selectedRate:50,tier:1,earnedCoins:0,next:null,tiers:[],entryFeeCoins:0,entryFeeHoldSeconds:0,earlyEnds:{today:0,limit:2,penaltyCoins:0},visibleDuringCalls:true};
  expect('GET','/calls/host-status',configurableStatus);assert.equal((await api.hostCallStatus()).selectedRate,50);
  expect('PATCH','/calls/host-status',{...configurableStatus,rate:75,selectedRate:75},body=>assert.deepEqual(plain(body),{rateCoinsPerMinute:75}));assert.equal((await api.saveHostCallRate(75)).rate,75);
  for(const invalid of [{minRate:0},{minRate:101},{maxRate:9},{selectedRate:101},{rate:49},{minRate:'10'},{configurableRate:false}]){
    expect('GET','/calls/host-status',{...configurableStatus,...invalid});await assert.rejects(api.hostCallStatus(),/call price limits/);
  }
  const previousRateRequests=requests.length;for(const invalid of [0,1.5,'50',1000001])await assert.rejects(api.saveHostCallRate(invalid),/valid user call price/);assert.equal(requests.length,previousRateRequests);
  const legacyStatus={...configurableStatus};for(const key of ['configurableRate','minRate','maxRate','selectedRate'])delete legacyStatus[key];expect('GET','/calls/host-status',legacyStatus);assert.equal((await api.hostCallStatus()).configurableRate,undefined);finished();
  const acceptedCallId='507f1f77bcf86cd799439081',memberId='507f1f77bcf86cd799439082',hostId='507f1f77bcf86cd799439083';
  expect('POST',`/calls/${acceptedCallId}/accept`,{_id:acceptedCallId,callerId:memberId,calleeId:hostId,status:'accepted',kind:'video',coinsPerMinute:50,earlyEnds:{today:1,limit:3,penaltyCoins:20}});
  assert.deepEqual(plain(await api.acceptCall(acceptedCallId)),{peerId:memberId,voice:false,rate:50,earlyEnds:{today:1,limit:3,penaltyCoins:20}},'A host verifies the accepted call and receives early-end policy');
  expect('POST',`/calls/${acceptedCallId}/accept`,{_id:acceptedCallId,callerId:hostId,calleeId:memberId,hostInitiated:true,status:'accepted',kind:'audio',coinsPerMinute:60});
  assert.deepEqual(plain(await api.acceptCall(acceptedCallId)),{peerId:hostId,voice:true,rate:60},'A member can accept a host call whose response has no host-only early-end policy');
  expect('POST',`/calls/${acceptedCallId}/accept`,{_id:acceptedCallId,callerId:memberId,calleeId:hostId,status:'ringing',kind:'video'});
  await assert.rejects(api.acceptCall(acceptedCallId),/accepted call could not be verified/);finished();
  const officialIdentity = {id:'bingo-live-official',name:'BinzoLive',official:true,verified:true,canSend:false};
  const officialWireIdentity = {id:'bingo-live-official',name:'BinzoLive',official:true,verified:true,canSend:true,readOnly:true};
  const officialAt = '2026-11-02T10:00:00.000Z', officialId = '507f1f77bcf86cd799439041';
  const officialNote = {id:'announcement:'+officialId,kind:'announcement',senderType:'official',body:'An official update',createdAt:officialAt,read:false};
  const officialSummary = {...officialIdentity,unread:1,lastMessage:officialNote};
  const officialThread = {...officialIdentity,messages:[officialNote],total:1,unreadCount:1,hasMore:false,before:null};
  const officialWireThread = {...officialWireIdentity,messages:[officialNote],total:1,unreadCount:1,hasMore:false,before:null};
  const officialWireSummary = {...officialWireIdentity,unread:1,lastMessage:officialNote};
  expect('GET','/chats/official/thread?teamChat=1&limit=50',officialWireThread);assert.deepEqual(plain(await api.officialChat()),officialThread,'Team Chat negotiates its server-owned announcement endpoint, never person-chat history');
  expect('GET','/chats/official/thread?teamChat=1&before=announcement%3A'+officialId+'&limit=50',{...officialWireThread,before:officialNote.id,hasMore:true});assert.equal((await api.officialChat(officialNote.id)).before,officialNote.id);
  for(const patch of [{ids:[officialNote.id]},{all:true}]){expect('POST','/chats/official/thread/read?teamChat=1',{read:true,official:{...officialWireSummary,unread:0}},body=>assert.deepEqual(plain(body),patch));assert.equal((await api.readOfficialChat(patch)).official.unread,0);}
  const priorOfficialRequests=requests.length;
  for(const patch of [{ids:[officialId]},{ids:[]},{ids:['support:'+officialId]},{all:true,ids:[officialNote.id]}])await assert.rejects(api.readOfficialChat(patch),/mark messages read/);
  await assert.rejects(api.officialChat('untrusted-cursor'),/Refresh Binzo Team Chat/);assert.equal(requests.length,priorOfficialRequests,'Invalid official payloads never reach HTTP');
  for(const forged of [{verified:false},{name:'Bingo Live Official'},{canSend:false,supportEnabled:false,readOnly:undefined},{messages:[{...officialNote,senderType:'user'}]},{messages:[{...officialNote,id:'support:'+officialId,kind:'support'}]}]){expect('GET','/chats/official/thread?teamChat=1&limit=50',{...officialWireThread,...forged});await assert.rejects(api.officialChat(),/could not be verified/);}
  expect('GET','/chats/official/thread?teamChat=1&limit=50',{...officialThread,canSend:true});assert.equal((await api.officialChat()).canSend,false,'deployed sendable identity is normalized to the read-only client contract');
  expect('GET','/chats/official/thread?teamChat=1&limit=50',officialWireThread,undefined,{run:()=>version++});await assert.rejects(api.officialChat(),/sign-in changed/,'Official account content is retired if native session changes during HTTP');
  const licenseToken = JSON.stringify({ token: 'signed-facebetter-license' });
  expect('POST', '/facebetter/auth', { licenseToken }, body => assert.equal(body, undefined, 'Older callers omit the optional WebView user agent'));
  assert.deepEqual(plain(await api.beautyAuth()), { licenseToken }, 'Facebetter receives the complete license response text');
  const webviewUserAgent = 'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36';
  expect('POST', '/facebetter/auth', { licenseToken }, body => assert.deepEqual(plain(body), { userAgent: webviewUserAgent }));
  assert.deepEqual(plain(await api.beautyAuth(webviewUserAgent)), { licenseToken }, 'Facebetter authorization uses the camera WebView user agent');
  for (const licenseToken of [undefined, '', '   ', 123, 'x'.repeat(128 * 1024 + 1)]) {
    expect('POST', '/facebetter/auth', { licenseToken });
    await assert.rejects(api.beautyAuth(), /Beauty effects could not be started/);
  }
  finished();
  const supportId='507f1f77bcf86cd799439041',supportMessageId='507f1f77bcf86cd799439042',supportOwner='507f1f77bcf86cd799439043',supportNow='2026-10-31T10:00:00.000Z';
  const supportTicket={id:supportId,subject:'Call audio problem',category:'calls',status:'open',priority:'normal',requester:{id:supportOwner,name:'Support fixture',role:'host',avatar:null},assignee:null,lastMessage:{body:'Please help',senderType:'user',createdAt:supportNow},unreadUser:0,unreadStaff:1,createdAt:supportNow,updatedAt:supportNow,lastMessageAt:supportNow};
  const supportMessage={id:supportMessageId,ticketId:supportId,body:'Please help',senderType:'user',senderName:'Support fixture',clientMessageId:'support-test-one',createdAt:supportNow};
  expect('GET','/support/tickets?page=2&limit=20&status=resolved',{tickets:[supportTicket],page:2,limit:20,total:21,unreadCount:0});
  assert.equal((await api.supportTickets({page:2,status:'resolved'})).tickets[0].requester.role,'host');
  expect('GET',`/support/tickets/${supportId}?before=${supportMessageId}`,{ticket:supportTicket,messages:[supportMessage],total:1,hasMore:false,before:supportMessageId});
  assert.equal((await api.supportTicket(supportId,supportMessageId)).messages[0].body,'Please help');
  const supportInput={subject:supportTicket.subject,category:'calls',body:'Please help',clientMessageId:'support-test-one'};
  expect('POST','/support/tickets',{ticket:supportTicket,message:supportMessage},body=>assert.deepEqual(plain(body),supportInput));
  assert.equal((await api.createSupportTicket(supportInput)).ticket.id,supportId);
  expect('POST',`/support/tickets/${supportId}/messages`,{ticket:supportTicket,message:supportMessage},body=>assert.deepEqual(plain(body),{body:'Please help',clientMessageId:'support-test-one'}));
  assert.equal((await api.sendSupportMessage(supportId,'Please help','support-test-one')).message.id,supportMessageId);
  expect('POST',`/support/tickets/${supportId}/read`,{ticket:supportTicket},body=>assert.deepEqual(plain(body),{throughMessageId:supportMessageId}));
  await api.readSupportTicket(supportId,supportMessageId);
  expect('PATCH',`/support/tickets/${supportId}`,{ticket:{...supportTicket,status:'resolved'}},body=>assert.deepEqual(plain(body),{status:'resolved'}));
  assert.equal((await api.updateSupportTicket(supportId,'resolved')).ticket.status,'resolved');
  expect('GET',`/support/tickets/${supportId}`,{ticket:supportTicket,messages:[{...supportMessage,ticketId:supportOwner}],total:1,hasMore:false,before:supportMessageId});
  await assert.rejects(api.supportTicket(supportId),/could not be confirmed/,'Cross-ticket messages cannot enter the support conversation');
  finished();
  const adapters = load('src/api/adapters.ts');
  const firstRead = '2026-11-30T10:02:03.456Z';
  for (const readAt of [firstRead, '2026-11-30T15:32:03+05:30', '2026-11-30T10:02:03Z']) {
    const sent = adapters.messageFrom({ _id: 'seen-message', senderId: 'self', text: 'Read this', readAt }, 'self');
    assert.equal(sent.readAt, readAt, 'Message adapters retain the server read timestamp without inventing client time');
    assert.equal(sent.status, 'read');
    const received = adapters.messageFrom({ _id: 'seen-message', senderId: 'peer', readAt }, 'self');
    assert.equal(received.readAt, readAt);assert.equal(received.status, undefined, 'Incoming messages preserve their read time without gaining outgoing delivery status');
  }
  for (const readAt of [undefined, null, true, 123, '', 'yesterday', '2026-11-30', '2026-02-30T10:02:03Z', '2026-11-30T99:02:03Z', '2026-11-30T10:02:03']) {
    const sent = adapters.messageFrom({ _id: 'unseen-message', senderId: 'self', readAt }, 'self');
    assert.equal(Object.hasOwn(sent, 'readAt'), false, 'Absent or invalid read times never create a seen timestamp');
    assert.equal(sent.status, 'sent', 'Malformed readAt cannot claim the recipient has seen a message');
  }
  assert.equal(adapters.messagesFrom({ items: [{ _id: 'history-seen', senderId: 'self', readAt: firstRead }] }, 'self').messages[0].readAt, firstRead, 'History/reopen keeps the persisted read timestamp');
  const ordered = adapters.messagesFrom({items:[{_id:'seq2',sequence:2,createdAt:'2026-10-30T10:00:00Z'},{_id:'legacy',createdAt:'2026-10-30T11:00:00Z'},{_id:'seq1',sequence:1,createdAt:'2026-10-30T12:00:00Z'}]},'self').messages;
  assert.deepEqual(plain(ordered.map(message=>message.id)),['legacy','seq1','seq2'],'Transport preserves server sequence ahead of clock skew, with legacy history first');
  const agencyStatus = { agency: { _id: 'agency-1', name: 'Dream Star', recruitmentCode: 'BINZO7K9Q2M', status: 'ACTIVE' }, joiningCode: 'BINZO7K9Q2M8X4R', codeType: 'host-invite', canJoin: true, hostStatus: 'none', isVerifiedHost: false, eligible: true, requirements: [], nextStep: 'application' };
  const activatedAgencyStatus = { ...agencyStatus, hostStatus: 'approved', isVerifiedHost: true, nextStep: 'active' };
  expect('GET', '/hosts/agency', { ...agencyStatus, agency: null, nextStep: 'agency' });
  assert.equal((await api.hostAgency()).agency, null);
  expect('POST', '/hosts/verify-agency-code', agencyStatus, body => assert.deepEqual(plain(body), { agencyCode: 'BINZO7K9Q2M8X4R' }));
  const invitePreview = await api.verifyAgencyCode(' binzo7k9q2m8x4r ');
  assert.equal(invitePreview.agency.id, 'agency-1');
  assert.equal(invitePreview.agency.recruitmentCode, 'BINZO7K9Q2M');
  assert.equal(invitePreview.joiningCode, 'BINZO7K9Q2M8X4R');
  assert.equal(invitePreview.codeType, 'host-invite'); assert.equal(invitePreview.canJoin, true);
  expect('POST', '/hosts/activate', activatedAgencyStatus, body => assert.deepEqual(plain(body), { agencyCode: 'BINZO7K9Q2M8X4R' }));
  const activatedAgency = await api.joinAgency('BINZO7K9Q2M8X4R');
  assert.equal(activatedAgency.isVerifiedHost, true, 'The personal Agency Owner code activates the Host profile');
  assert.equal(activatedAgency.hostStatus, 'approved'); assert.equal(activatedAgency.nextStep, 'active');
  await assert.rejects(api.verifyAgencyCode('!bad'), /joining code/);
  await assert.rejects(api.joinAgency('BINZO7K9Q2M'), /public agency ID/, 'A common agency ID cannot activate host membership');
  expect('POST', '/hosts/verify-agency-code', { ...agencyStatus, joiningCode: null, codeType: 'agency', canJoin: false, eligible: false, requirements: ['Ask for your individual host joining code'] }, body => assert.deepEqual(plain(body), { agencyCode: 'BINZO7K9Q2M' }));
  const commonPreview = await api.verifyAgencyCode('binzo7k9q2m');
  assert.equal(commonPreview.canJoin, false); assert.equal(commonPreview.joiningCode, null);
  expect('GET', '/hosts/agency', { ...agencyStatus, agency: null, nextStep: 'agency' });
  await assert.rejects(api.submitVerification({ name: 'Riya', bio: 'I love music and meeting people.', langs: ['English'] }), /Join your agency/);
  const legacyAgencyStatus = { agency: agencyStatus.agency, hostStatus: 'none', isVerifiedHost: false, eligible: true, requirements: [], nextStep: 'application' };
  expect('GET', '/hosts/agency', legacyAgencyStatus);
  expect('POST', '/hosts/application', { status: 'pending' }, body => assert.deepEqual(plain(body), { displayName: 'Riya', bio: 'I love music and meeting people.', languages: ['English'] }));
  assert.equal((await api.submitVerification({ name: 'Riya', bio: 'I love music and meeting people.', langs: ['English'] })).status, 'pending');
  expect('GET', '/hosts/agency', { ...agencyStatus, requirements: 'untrusted' });
  await assert.rejects(api.hostAgency(), /agency details/);
  for (const invalid of [{ joiningCode: 'BINZO7K9Q2M' }, { joiningCode: ['BINZO7K9Q2M8X4R'] }, { canJoin: 'true' }, { codeType: 'trusted-client' }, { codeType: ['host-invite'] }]) {
    expect('GET', '/hosts/agency', { ...agencyStatus, ...invalid });
    await assert.rejects(api.hostAgency(), /agency details/);
  }
  const media = load('src/api/uploads.ts');
  const invitation = { id: 'invite-1', source: 'automatic', label: 'Automatic call invitation', host: { id: 'real-host', name: 'Asha', city: 'Pune' }, kind: 'video', coinsPerMinute: 60, entryFeeCoins: 10, requiredCoins: 70, affordable: false, expiresAt: new Date(Date.now() + 600000).toISOString(), status: 'pending' };
  expect('POST', '/calls/automatic-invitation', invitation, body => assert.deepEqual(plain(body), {}));
  assert.deepEqual(plain(await api.automaticCallInvitation()), invitation);
  expect('GET', '/calls/automatic-invitation/active', null, body => assert.equal(body, undefined));
  assert.equal(await api.automaticCallInvitation(true), null, 'Disabled or unavailable suggestions are a valid quiet result');
  for (const invalid of [{ source: 'host' }, { label: 'Host is calling' }, { requiredCoins: 60 }, { coinsPerMinute: -1 }, { coinsPerMinute: 1000001 }, { affordable: 'true' }]) {
    expect('POST', '/calls/automatic-invitation', { ...invitation, ...invalid });
    await assert.rejects(api.automaticCallInvitation(), /could not be verified/);
  }
  const invitationCall = { _id: 'call-invite', calleeId: 'real-host', source: 'automatic', automaticInvitationId: 'invite-1', status: 'ringing', coinsPerMinute: 60, entryFeeCoins: 10 };
  expect('POST', '/calls/automatic-invitation/invite-1/connect', invitationCall, body => assert.deepEqual(plain(body), { expectedCoinsPerMinute: 60, expectedEntryFeeCoins: 10 }, 'Only the explicitly displayed quote reaches the dedicated endpoint'));
  const connectedInvitation = await api.connectAutomaticInvitation('invite-1', 60, 10);
  assert.equal(connectedInvitation.callId, 'call-invite'); assert.equal(connectedInvitation.connected, false); assert.equal(connectedInvitation.source, 'automatic');
  expect('POST', '/calls/automatic-invitation/invite-1/connect', { ...invitationCall, status: 'accepted' });
  assert.equal((await api.connectAutomaticInvitation('invite-1', 60, 10)).connected, true, 'A durable accepted replay resumes the same real call');
  expect('POST', '/calls/automatic-invitation/invite-1/connect', { ...invitationCall, status: 'ended' });
  await assert.rejects(api.connectAutomaticInvitation('invite-1', 60, 10), error => error.code === 'INVITATION_CALL_ENDED', 'A terminal replay must never start another call');
  expect('POST', '/calls/automatic-invitation/invite-1/connect', { ...invitationCall, entryFeeCoins: 11 });
  await assert.rejects(api.connectAutomaticInvitation('invite-1', 60, 10), error => error.code === 'CALL_PRICE_CHANGED');
  for (const bad of [{ automaticInvitationId: 'other' }, { source: 'manual' }, { hostInitiated: true }]) {
    expect('POST', '/calls/automatic-invitation/invite-1/connect', { ...invitationCall, ...bad });
    await assert.rejects(api.connectAutomaticInvitation('invite-1', 60, 10), /connected safely/);
  }
  await assert.rejects(api.connectAutomaticInvitation('invite-1', 1000001, 0), /current call price/);
  expect('POST', '/calls/automatic-invitation/invite-1/dismiss', { ...invitation, status: 'dismissed' }, body => assert.deepEqual(plain(body), {}));
  assert.equal((await api.dismissAutomaticInvitation('invite-1')).status, 'dismissed');
  const holdStartedAt = Date.now();
  const held = { _id: 'real-incoming', status: 'ringing', hostInitiated: true, waitingForTopup: true, topupHoldStartedAt: new Date(holdStartedAt).toISOString(), topupHoldUntil: new Date(holdStartedAt + 300000).toISOString() };
  expect('POST', '/calls/real-incoming/topup-hold', held, body => assert.deepEqual(plain(body), {}));
  assert.deepEqual(plain(await api.holdIncomingForTopup('real-incoming')), { callId: 'real-incoming', until: held.topupHoldUntil });
  for (const bad of [{ _id: 'other' }, { status: 'ended' }, { hostInitiated: false }, { waitingForTopup: false }, { topupHoldUntil: new Date(Date.now() + 301000).toISOString() }]) {
    expect('POST', '/calls/real-incoming/topup-hold', { ...held, ...bad });
    await assert.rejects(api.holdIncomingForTopup('real-incoming'), /cannot be held/);
  }
  expect('GET', '/calls/real-incoming', { ...held, expiresAt: held.topupHoldUntil, coinsPerMinute: 60 });
  assert.equal((await api.reviewIncomingTopup('real-incoming')).ringing, true);
  expect('GET', '/calls/real-incoming', { ...held, status: 'ended', expiresAt: held.topupHoldUntil });
  assert.equal((await api.reviewIncomingTopup('real-incoming')).ringing, false, 'Payment return review checks the real call instead of accepting it');
  const separateHostImages=adapters.hostFrom({_id:'image-host',coverUrl:'https://cdn.example.test/cover.jpg',creatorCardUrl:'https://cdn.example.test/card.jpg'});
  assert.equal(separateHostImages.coverUrl,'https://cdn.example.test/cover.jpg');
  assert.equal(separateHostImages.creatorCardUrl,'https://cdn.example.test/card.jpg','Discovery keeps the card separate from the profile cover');
  assert.equal('creatorCardUrl' in adapters.hostFrom({_id:'partial-host',coverUrl:'https://cdn.example.test/cover.jpg'}),false,'Partial profile updates cannot clear a known discovery card');
  const publicLocation = { city: 'Pune', country: 'India' };
  const privateLocation = { latitude: 18.5204, longitude: 73.8567, address: 'Private street address' };
  assert.deepEqual(plain(adapters.publicLocationFrom({ city: ' Pune ', country: ' India ', ...privateLocation })), publicLocation, 'A location acknowledgement contains only the public city and country');
  for (const invalid of [{ city: 'Pune' }, { country: 'India' }, { ...publicLocation, city: '' }, { ...publicLocation, country: ' ' }, { ...publicLocation, city: 42 }, { ...publicLocation, city: 'x'.repeat(101) }, { ...publicLocation, country: 'In\u0000dia' }]) {
    assert.throws(() => adapters.publicLocationFrom(invalid), /location could not be confirmed/, 'Incomplete or malformed location acknowledgements cannot overwrite a saved location');
  }
  const publicParts = person => ({ city: person.city, country: person.country });
  for (const role of ['host', 'user']) {
    const peer = { _id: 'location-peer', name: 'Peer', role, city: ' Pune ', country: ' India ', ...privateLocation };
    const chat = adapters.chatsFrom({ items: [{ participants: [{ _id: 'location-viewer' }, peer], lastMessage: null }] }, 'location-viewer').chats[0];
    assert.deepEqual(publicParts(chat.user), publicLocation, `${role} chat peers retain the resolved city and country`);
    for (const field of Object.keys(privateLocation)) assert.equal(field in chat.user, false, 'Private location details never reach a chat peer');
  }
  assert.deepEqual(publicParts(adapters.hostFrom({ _id: 'location-peer', city: 'x'.repeat(101), country: 'In\u0000dia' })), { city: '', country: '' }, 'Public locations are bounded and reject control characters');
  assert.equal(adapters.hostFrom({ _id: 'location-peer', countryCode: '+91' }).country, undefined, 'A phone dialing prefix never invents a public location');
  assert.deepEqual(publicParts(adapters.callerFrom({ callerId: 'location-peer', caller: { city: ' Pune ', country: ' India ', ...privateLocation } })), publicLocation, 'Caller identities preserve the same public location fields');
  const reacted = adapters.postFrom({ _id: 'p1', mediaUrl: 'https://media.example.test/p.jpg', kind: 'photo', caption: 'Hi', likes: 3.7, comments: -2, liked: true });
  assert.deepEqual([reacted.likes, reacted.comments, reacted.liked], [3, 0, true], 'Post reactions are whole, non-negative counts');
  assert.equal('likes' in adapters.postFrom({ _id: 'p2', mediaUrl: 'https://media.example.test/p.jpg', kind: 'photo' }), false, 'Posts without reactions stay without them');
  assert.deepEqual(plain(adapters.commentFrom({ _id: 'c1', text: 'Lovely', createdAt: '2026-10-29T09:00:00.000Z', userId: { _id: 'u1', name: 'Asha', avatar: { url: 'https://media.example.test/a.jpg' } } })),
    { id: 'c1', text: 'Lovely', createdAt: '2026-10-29T09:00:00.000Z', user: { id: 'u1', name: 'Asha', avatarUrl: 'https://media.example.test/a.jpg' } });
  assert.throws(() => adapters.commentFrom({ _id: 'c2' }), /comment could not be loaded/);
  assert.deepEqual(plain(phonePayload('+91 98765 43210')), { country_code: '+91', phone: '9876543210' });
  assert.throws(() => phonePayload('+91 5467985456'), /Indian/, 'India keeps its mobile number check');
  assert.deepEqual(plain(phonePayload('+14155550123', '+1')), { country_code: '+1', phone: '4155550123' });
  assert.deepEqual(plain(phonePayload('+4407911123456', '+44')), { country_code: '+44', phone: '7911123456' }, 'A kept trunk 0 is dropped');
  assert.deepEqual(plain(phonePayload('+971501234567', '+971')), { country_code: '+971', phone: '501234567' });
  assert.throws(() => phonePayload('+14155550123'), /country code/, 'Other countries need the chosen calling code');
  assert.throws(() => phonePayload('+14155550123', '+44'), /country code/);
  assert.throws(() => phonePayload('+1415', '+1'), /valid mobile/);
  expect('POST', '/auth/otp/request', { expiresIn: 300, retryAfterSeconds: 75 }, (body, options) => {
    assert.deepEqual(plain(body), { country_code: '+91', phone: '9876543210' }); assert.equal(options.auth, false);
  });
  const legacyOtp = await api.sendOtp('+919876543210', 'host');
  assert.equal(legacyOtp.resendAfter, 75);
  assert.equal(legacyOtp.otpLength, 6, 'Older servers retain six-digit input');
  for (const otpLength of [4, 5, 6, 7, 8]) {
    expect('POST', '/auth/otp/request', { expiresIn: 60, resendAfter: 60, otpLength });
    assert.equal((await api.sendOtp('+919876543210')).otpLength, otpLength);
  }
  for (const otpLength of [3, 9, 4.5, '4', null]) {
    expect('POST', '/auth/otp/request', { expiresIn: 60, otpLength });
    assert.equal((await api.sendOtp('+919876543210')).otpLength, 6, 'Malformed server lengths cannot create arbitrary input counts');
  }
  expect('POST', '/auth/otp/request', { expiresIn: 300, resendAfter: 30 }, body => {
    assert.deepEqual(plain(body), { country_code: '+44', phone: '7911123456' }, 'Other countries post their own calling code');
  });
  assert.equal((await api.sendOtp('+447911123456', 'sender', '+44')).resendAfter, 30);
  expect('POST', '/auth/otp/verify', { user, tokens: { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, refreshExpiresIn: 3600 }, isNewUser: true, requiresOnboarding: true }, (body, options) => {
    assert.deepEqual(plain(body), { country_code: '+91', phone: '9876543210', otp: '123456', client: 'native' }); assert.equal(options.auth, false);
  });
  const signedIn = await api.verifyOtp('+919876543210', '123456', 'host', true);
  assert.equal(signedIn.user.role, 'sender'); assert.equal(signedIn.tokens.refreshToken, 'refresh');
  assert.equal(signedIn.balance, undefined); assert.equal(signedIn.earned, undefined); assert.equal(signedIn.requiresOnboarding, true);
  installationId='5ee7ef02-1d49-4bd9-a280-f25996f77111';
  expect('POST','/auth/otp/verify',{user,tokens:{accessToken:'access',refreshToken:'refresh',expiresIn:900,refreshExpiresIn:3600},isNewUser:false,requiresOnboarding:false},body=>assert.equal(body.installationId,installationId));await api.verifyOtp('+919876543210','123456');installationId=undefined;
  const acquisition = load('src/acquisition.ts'), acquisitionToken = 'a'.repeat(43);
  let trackingSupported = false;
  const stopAcquisition = acquisition.installAcquisitionContext(() => trackingSupported ? { appInstanceId: '5ee7ef02-1d49-4bd9-a280-f25996f77222', touchToken: acquisitionToken, method: 'app_link' } : undefined);
  for (const supported of [false, true]) {
    trackingSupported = supported;
    expect('POST', '/auth/otp/verify', { user, tokens: { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, refreshExpiresIn: 3600 }, isNewUser: supported, requiresOnboarding: supported }, (body, options) => {
      assert.equal(options.auth, false);
      if (supported) assert.deepEqual(plain(body.acquisition), { appInstanceId: '5ee7ef02-1d49-4bd9-a280-f25996f77222', touchToken: acquisitionToken, method: 'app_link' });
      else assert.equal(Object.hasOwn(body, 'acquisition'), false, 'Older strict OTP endpoints receive no extra acquisition field');
      assert.equal(body.installationId, undefined, 'Analytics must not synthesize financial/device evidence');
    });
    const result = await api.verifyOtp('+919876543210', '123456'); assert.equal(result.isNew, supported);
    assert.equal(Object.hasOwn(result, 'acquisition'), false, 'Native tracking evidence never enters the public account payload');
  }
  stopAcquisition();
  const stopBrokenAcquisition = acquisition.installAcquisitionContext(() => { throw Error('optional storage unavailable'); });
  expect('POST', '/auth/otp/verify', { user, tokens: { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, refreshExpiresIn: 3600 }, isNewUser: false, requiresOnboarding: false }, body => assert.equal(Object.hasOwn(body, 'acquisition'), false));
  await api.verifyOtp('+919876543210', '123456'); stopBrokenAcquisition();
  for (const code of ['0123', '01234567']) {
    expect('POST', '/auth/otp/verify', { user, tokens: { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, refreshExpiresIn: 3600 }, isNewUser: false, requiresOnboarding: false }, body => {
      assert.equal(body.otp, code, 'Provider OTP length and leading zeroes survive the native API');
    });
    await api.verifyOtp('+919876543210', code, 'sender', false);
  }
  for (const status of ['none', 'pending', 'rejected', 'suspended']) assert.equal(adapters.accountFrom({ user: { ...user, role: 'host', hostStatus: status, isVerifiedHost: true } }).user.role, 'sender');
  for (const status of ['none', 'pending', 'rejected', 'suspended']) assert.equal(adapters.accountFrom({ user: { ...user, role: 'host', hostStatus: status } }).user.serverRole, 'host', 'Presentation role must not grant an unapproved host member chat permissions');
  assert.equal(adapters.accountFrom({ user: { ...user, role: 'user', hostStatus: 'pending' } }).user.serverRole, 'user', 'A member applying to host remains a member until approved');
  assert.equal(adapters.accountFrom({ user: { ...user, role: 'host', hostStatus: 'approved', isVerifiedHost: true } }).user.role, 'host');
  assert.equal(adapters.accountFrom({ user: { ...user, role: 'host', hostStatus: 'approved', isVerifiedHost: true } }).user.isVerifiedHost, true);
  assert.equal(adapters.accountFrom({ user: { ...user, role: 'host', hostStatus: 'approved' } }).user.isVerifiedHost, false);
  for (const code of ['123', '123456789', '12a4', '12 4']) await assert.rejects(api.verifyOtp('9876543210', code, 'sender', false), /verification code/);
  finished();

  reset();
  let resolveOlderProfile;
  const olderProfile = new Promise(resolve => { resolveOlderProfile = resolve; });
  expect('GET', '/auth/me', olderProfile);
  const olderAccount = api.me();
  expect('GET', '/auth/me', { user: { ...user, hostStatus: 'suspended', isVerifiedHost: false } });
  const currentAuthority = await api.me(true);
  assert.equal(currentAuthority.user.hostStatus, 'suspended', 'A fresh approval check must bypass an older in-flight account request');
  resolveOlderProfile({ user: { ...user, role: 'host', hostStatus: 'approved', isVerifiedHost: true } });
  assert.equal((await olderAccount).user.role, 'host');
  finished();

  reset();
  const progress = [];
  expect('PATCH', '/auth/profile', { user: { ...user, onboardingStatus: 'completed' } }, body => {
    assert.deepEqual(plain(body), { name: 'Asha', onboarding: { email: 'asha@example.test', preferredRole: 'member', gender: 'female', adultConfirmed: true } });
    assert.ok(!JSON.stringify(body).includes('base64'));
  });
  const profile = { onboarding: true, name: ' Asha ', email: 'asha@example.test', gender: 'female', adultConfirmed: true, preferredRole: 'member' };
  assert.equal((await api.saveProfile(profile, (done,total) => progress.push([done,total]))).requiresOnboarding, false);
  assert.deepEqual(progress, [], 'Basic-details onboarding has no upload progress');
  assert.equal(uploads.length, 0, 'Completing signup does not upload profile photos');
  finished();

  reset();
  await assert.rejects(api.saveProfile({ ...profile, adultConfirmed: false }), /18 or older/);
  assert.equal(requests.length, 0);

  expect('PATCH', '/auth/profile', { user: { ...user, onboardingStatus: 'completed', onboardingPreference: 'creator' } }, body => {
    assert.deepEqual(plain(body), { name: 'Asha', onboarding: { email: 'asha@example.test', preferredRole: 'creator', gender: 'female', adultConfirmed: true } });
  });
  await api.saveProfile({ ...profile, preferredRole: 'creator' });
  assert.equal(uploads.length, 0, 'Creator intent does not add category, language or photo work to signup');
  finished();

  // Already-installed clients can still finish a photo draft created before
  // the registration flow was shortened. Keep that compatibility isolated
  // from the new no-upload contract above.
  reset();
  const legacyProgress = [];
  for (let index = 0; index < 3; index++) expect('POST', '/auth/profile/avatar/upload-url', { uploadUrl: `https://storage.example.test/photo${index}?signature=short-lived`, key: `avatars/member-id/${index}.png` }, body => assert.deepEqual(plain(body), { contentType: 'image/png', contentLength: 9 }));
  expect('PATCH', '/auth/profile', { user: { ...user, onboardingStatus: 'completed' } }, body => {
    assert.deepEqual(plain(body), { name: 'Asha', onboarding: { email: 'asha@example.test', gender: 'female', adultConfirmed: true, preferredRole: 'member', photoKeys: ['avatars/member-id/0.png','avatars/member-id/1.png','avatars/member-id/2.png'], languages: [], interests: ['Music'] } });
    assert.ok(!JSON.stringify(body).includes('base64'));
  });
  const legacyProfile = { name: ' Asha ', email: 'asha@example.test', gender: 'female', photos: [png,png,png], langs: [], interests: ['Music'], adultConfirmed: true, preferredRole: 'member' };
  await api.saveProfile(legacyProfile, (done,total) => legacyProgress.push([done,total]));
  assert.deepEqual(legacyProgress, [[0,3],[1,3],[2,3],[3,3]]);
  assert.equal(uploads.length, 3);
  for (const upload of uploads) {
    assert.equal(upload.options.method, 'PUT'); assert.equal(upload.options.credentials, 'omit'); assert.equal(upload.options.headers.Authorization, undefined);
    assert.equal(upload.options.body.byteLength, 9);
  }
  finished();

  reset();
  await assert.rejects(api.saveProfile({ ...legacyProfile, photos: ['data:image/svg+xml;base64,PGh0bWw+',png,png] }), /JPEG/);
  await assert.rejects(api.saveProfile({ ...legacyProfile, preferredRole: 'creator' }), /languages/);
  assert.equal(requests.length, 0);

  expect('POST', '/auth/profile/avatar/upload-url', { uploadUrl: 'https://storage.example.test/first', key: 'avatars/member-id/first.png' });
  uploadError = new Error('offline');
  await assert.rejects(api.saveProfile(legacyProfile), /Check your connection/);
  assert.equal(requests.length, 1, 'Failed legacy upload never saves a profile'); finished();
  reset();
  expect('POST', '/auth/profile/avatar/upload-url', { uploadUrl: 'https://storage.example.test/first', key: 'avatars/member-id/first.png' }, undefined, { run: () => version++ });
  await assert.rejects(api.saveProfile(legacyProfile), /sign-in changed/);
  assert.equal(uploads.length, 0, 'Logout during a legacy signup upload cancels the old upload'); finished();
  reset();
  expect('POST', '/auth/profile/avatar/upload-url', { uploadUrl: 'http://public.example.test/first', key: 'avatars/member-id/first.png' });
  await assert.rejects(api.saveProfile(legacyProfile), /secure connection/);
  assert.equal(uploads.length, 0); finished();

  reset();
  const existingPhotos = [0,1,2].map(index => ({ key: `avatars/member-id/saved-${index}.png`, url: `https://cdn.example.test/saved-${index}.png` }));
  expect('GET', '/auth/me', { user: { ...user, photos: existingPhotos } });
  expect('PATCH', '/auth/profile', { user: { ...user, photos: existingPhotos, onboardingStatus: 'completed' } }, body => assert.deepEqual(plain(body.onboarding.photoKeys), existingPhotos.map(photo => photo.key)));
  await api.saveProfile({ ...legacyProfile, photos: existingPhotos.map(photo => photo.url) });
  assert.equal(uploads.length, 0, 'Authenticated existing gallery keys are reused without downloading or reuploading images'); finished();
  reset();
  expect('GET', '/auth/me', { user: { ...user, photos: existingPhotos } });
  await assert.rejects(api.saveProfile({ ...legacyProfile, photos: [existingPhotos[0].url, existingPhotos[1].url, 'https://cdn.example.test/another-user.png'] }), /saved photo/);
  assert.equal(requests.length, 1, 'An arbitrary gallery URL is rejected before any profile change'); assert.equal(uploads.length, 0); finished();

  reset();
  const updatedUser = { ...user, onboardingStatus: 'completed', avatarKey: 'avatars/member-id/new.png', avatarUrl: 'https://cdn.example.test/avatar.png', coverKey: 'covers/member-id/new.png', coverUrl: 'https://cdn.example.test/cover.png' };
  for (const purpose of ['avatar', 'cover']) expect('POST', '/media/upload-url', { uploadUrl: `https://storage.example.test/${purpose}?signature=short-lived`, key: `${purpose}s/member-id/new.png` }, body => assert.deepEqual(plain(body), { purpose, contentType: 'image/png', contentLength: 9 }));
  expect('PATCH', '/profile', {}, body => {
    assert.deepEqual(plain(body), { name: 'Asha', city: 'Pune', bio: 'Hello there', avatarKey: updatedUser.avatarKey, coverKey: updatedUser.coverKey });
    assert.equal(JSON.stringify(body).includes('base64'), false, 'Only verified storage keys enter profile metadata');
  });
  expect('GET', '/auth/me', { user: updatedUser });
  const editProgress = [], edited = await api.saveProfile({ name: ' Asha ', city: ' Pune ', about: 'Hello there', avatar: png, cover: png }, (done,total) => editProgress.push([done,total]));
  assert.equal(edited.user.coverUrl, updatedUser.coverUrl); assert.equal(edited.user.avatarKey, updatedUser.avatarKey);
  assert.deepEqual(editProgress, [[0,2],[1,2],[2,2]]);
  assert.equal(uploads.length, 2);
  uploads.forEach(upload => { assert.equal(upload.options.credentials, 'omit'); assert.equal(upload.options.headers.Authorization, undefined); }); finished();

  reset();
  await assert.rejects(api.saveProfile({ name: 'Asha', avatar: png, cover: 'https://untrusted.example.test/photo.png' }), /JPEG/);
  assert.equal(requests.length, 0, 'Validate both photos before uploading either one');
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/avatar', key: updatedUser.avatarKey });
  uploadError = new Error('offline');
  await assert.rejects(api.saveProfile({ name: 'Asha', avatar: png }), /Check your connection/);
  assert.equal(requests.length, 1, 'A failed media upload cannot save profile metadata'); finished();
  reset();
  expect('PATCH', '/profile', {}, body => assert.deepEqual(plain(body), { name: 'Asha', coverKey: null }));
  expect('GET', '/auth/me', { user: { ...updatedUser, coverKey: '', coverUrl: '' } });
  await api.saveProfile({ name: 'Asha', cover: null });
  assert.equal(uploads.length, 0, 'Removing a cover does not issue an upload'); finished();

  reset();
  const committedProfile = { ...updatedUser, role: 'user', onboardingStatus: 'completed', name: 'Saved Name', bio: '', city: '', country: 'India', gender: 'undisclosed' };
  expect('PATCH', '/profile', committedProfile, body => assert.deepEqual(plain(body), { name: 'Saved Name', bio: '', city: '', country: 'India', gender: 'undisclosed' }));
  const committed = await api.saveProfile({ name: 'Saved Name', about: '', city: '', country: ' India ', gender: 'undisclosed' });
  assert.equal(committed.user.name, 'Saved Name'); assert.equal(committed.user.about, ''); assert.equal(committed.user.city, ''); assert.equal(committed.user.country, 'India');
  assert.equal(requests.length, 1, 'A committed profile remains a successful save without a second network request'); finished();
  reset();
  await assert.rejects(api.saveProfile({ name: 'Asha', country: 'x'.repeat(101) }), /country/);
  assert.equal(requests.length, 0);

  reset();
  expect('PATCH', '/profile/location', publicLocation, body => assert.deepEqual(plain(body), publicLocation, 'Location updates send only city and country, never coordinates or an address'));
  assert.deepEqual(plain(await api.updateLocation({ city: ' Pune ', country: ' India ', ...privateLocation })), publicLocation);
  assert.equal(requests.length, 1, 'Automatic location sharing does not overwrite other profile fields or require a profile read'); finished();
  for (const location of [{ city: '', country: 'India' }, { city: 'Pune', country: '' }, { city: 'x'.repeat(101), country: 'India' }, { city: 'Pu\u0000ne', country: 'India' }]) {
    reset(); await assert.rejects(api.updateLocation(location), error => error.status === 400); assert.equal(requests.length, 0, 'Invalid automatic location cannot reach the server');
  }
  reset();
  expect('PATCH', '/profile/location', { city: 'Pune' });
  await assert.rejects(api.updateLocation(publicLocation), /location could not be confirmed/, 'An incomplete server acknowledgement cannot replace the saved city and country'); finished();
  reset();
  expect('PATCH', '/profile/location', publicLocation, undefined, { run: () => version++ });
  await assert.rejects(api.updateLocation(publicLocation), /sign-in changed/, 'A location save acknowledgement is retired after account changes'); finished();

  reset();
  let releaseProfileWrite;
  expect('PATCH', '/profile', new Promise(resolve => { releaseProfileWrite = resolve; }), body => assert.equal(body.name, 'Earlier Choice'));
  expect('PATCH', '/profile', { ...committedProfile, name: 'Latest Choice' }, body => assert.equal(body.name, 'Latest Choice'));
  const earlierProfile = api.saveProfile({ name: 'Earlier Choice' }), latestProfile = api.saveProfile({ name: 'Latest Choice' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 1, 'A later edit cannot race ahead of an earlier pending profile upload/write');
  releaseProfileWrite({ ...committedProfile, name: 'Earlier Choice' });
  await earlierProfile;
  assert.equal((await latestProfile).user.name, 'Latest Choice'); finished();

  reset();
  expect('GET', '/auth/me', { user: { ...user, role:'host', hostStatus:'pending', isVerifiedHost:false } });
  await assert.rejects(api.createPost(png, 'Hello'), /Verify your account/);
  assert.equal(uploads.length, 0, 'A pending host cannot bypass publishing access'); finished();
  reset();
  const memberPost={_id:'sender-post',mediaKey:'posts/member-id/sender.png',mediaUrl:'https://cdn.example.test/sender.png',kind:'photo',caption:'Hello'};
  expect('GET', '/auth/me', { user });
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/member-post',key:memberPost.mediaKey},body=>assert.equal(body.purpose,'post'));
  expect('POST','/posts',memberPost,body=>assert.equal(body.kind,'photo'));
  assert.equal((await api.createPost(png,'Hello')).id,'sender-post','Sender photos use the confirmed upload and publication path');finished();
  expect('DELETE','/posts/sender-post',{});await api.deletePost('sender-post');finished();
  expect('POST','/account/deactivate',{deactivated:true},body=>assert.deepEqual(plain(body),{confirmed:true}));await api.deactivateAccount();finished();
  const connections={items:[{user:{_id:'follower-id',name:'Mira',role:'host',hostStatus:'approved',isVerifiedHost:true,isFollowing:true,followsYou:true,canFollow:true,canViewProfile:true,avatar:{url:'https://cdn.example.test/mira.jpg'}}}],total:21,page:2,limit:20};
  expect('GET','/users/member-id/followers?page=2&limit=20',connections);
  const followers=await api.relationships('followers',2);
  assert.equal(followers.users[0].id,'follower-id');assert.equal(followers.users[0].following,true);assert.equal(followers.users[0].canViewProfile,true);assert.equal(followers.page,2);
  assert.deepEqual([followers.users[0].canFollow,followers.users[0].followsYou],[true,true],'Rows carry the server’s Follow permission and follow-back state');finished();
  expect('GET','/users/member-id/following?page=1&limit=20',{items:[{user:{_id:'unnamed-id',name:null}}],total:1,page:1,limit:20});
  const following=await api.relationships('following');assert.equal(following.users[0].name,'BinzoLive user');assert.equal(following.users[0].canViewProfile,false);assert.deepEqual([following.users[0].canFollow,following.users[0].followsYou],[false,false],'Missing permissions offer no Follow');finished();
  expect('GET','/users/other-host/followers?page=1&limit=20',connections);
  assert.equal((await api.relationships('followers',1,'other-host')).users[0].name,'Mira','Any profile’s followers load by its owner ID');finished();
  for(const invalid of [{...connections,total:-1},{...connections,page:0},{...connections,limit:0},{...connections,items:[{user:{name:'Missing ID'}}]}])assert.throws(()=>adapters.relationshipsFrom(invalid,'followers'),/connections could not be loaded/);
  reset();
  const imageOwner={...user,role:'host',hostStatus:'approved',isVerifiedHost:true,onboardingStatus:'completed',coverKey:'covers/member-id/profile.png',coverUrl:'https://cdn.example.test/profile-cover.png'};
  let independentImages=imageOwner;
  for(const file of ['card','updated-card']){
    reset();
    const key=`creator-cards/member-id/${file}.png`,url=`https://cdn.example.test/${file}.png`;
    independentImages={...independentImages,creatorCardKey:key,creatorCardUrl:url};
    expect('POST','/media/upload-url',{uploadUrl:`https://storage.example.test/${file}`,key},body=>assert.equal(body.purpose,'creator-card'));
    expect('PATCH','/profile',independentImages,body=>assert.deepEqual(plain(body),{creatorCardKey:key}));
    const card=await api.saveCreatorCard(png);
    assert.equal(card.user.creatorCardUrl,url);
    assert.equal(card.user.creatorCardKey,key);
    assert.equal(card.user.coverUrl,imageOwner.coverUrl,'Adding or replacing a card preserves the profile cover');
    assert.equal(card.user.coverKey,imageOwner.coverKey);
    assert.equal(uploads.length,1);finished();
  }
  reset();
  const newCoverKey='covers/member-id/independent.png',newCoverUrl='https://cdn.example.test/independent-cover.png';
  independentImages={...independentImages,coverKey:newCoverKey,coverUrl:newCoverUrl};
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/independent-cover',key:newCoverKey},body=>assert.equal(body.purpose,'cover'));
  expect('PATCH','/profile',independentImages,body=>assert.deepEqual(plain(body),{coverKey:newCoverKey}));
  const independentlyCovered=await api.saveCoverPhoto(png);
  assert.equal(independentlyCovered.user.coverUrl,newCoverUrl);
  assert.equal(independentlyCovered.user.creatorCardUrl,independentImages.creatorCardUrl,'Changing the profile cover preserves the creator card');
  assert.equal(independentlyCovered.user.creatorCardKey,independentImages.creatorCardKey);finished();
  expect('GET','/auth/me',{user:independentImages});
  const reloadedImages=(await api.me(true)).user;
  assert.equal(reloadedImages.coverUrl,newCoverUrl,'The profile cover survives an account reload');
  assert.equal(reloadedImages.creatorCardUrl,independentImages.creatorCardUrl,'The separate card survives an account reload');finished();
  reset();
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/member-cover',key:'covers/member-id/new.png'},body=>assert.equal(body.purpose,'cover'));
  expect('PATCH','/profile',{},body=>assert.deepEqual(plain(body),{coverKey:'covers/member-id/new.png'}));
  expect('GET','/auth/me',{user:{...user,coverUrl:'https://cdn.example.test/new-cover.png'}});
  const covered=await api.saveCoverPhoto(png);
  assert.equal(covered.user.role,'sender','A member can change their cover without becoming a host');
  assert.equal(covered.user.coverUrl,'https://cdn.example.test/new-cover.png');
  assert.equal(uploads.length,1);finished();
  reset();
  await assert.rejects(api.saveCoverPhoto('https://cdn.example.test/remote.png'),/Choose a JPEG/);
  assert.equal(requests.length,0,'Remote URLs never enter the cover upload flow');
  uploadError=new Error('Connection dropped');
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/member-cover',key:'covers/member-id/failure.png'});
  await assert.rejects(api.saveCoverPhoto(png),/could not be uploaded/);
  assert.equal(requests.length,1,'A failed upload never patches the account');finished();
  reset();
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/stale-cover',key:'covers/member-id/stale.png'},undefined,{run:()=>{version++;}});
  await assert.rejects(api.saveCoverPhoto(png),/sign-in changed/);
  assert.equal(uploads.length,0,'A session change after signing the upload prevents PUT and profile mutation');finished();
  reset();
  let finishFirstCoverRead;
  const firstCoverRead=new Promise(resolve=>{finishFirstCoverRead=resolve});
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/first-cover',key:'covers/member-id/first.png'});
  expect('PATCH','/profile',{},body=>assert.deepEqual(plain(body),{coverKey:'covers/member-id/first.png'}));
  expect('GET','/auth/me',firstCoverRead);
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/second-cover',key:'covers/member-id/second.png'});
  expect('PATCH','/profile',{},body=>assert.deepEqual(plain(body),{coverKey:'covers/member-id/second.png'}));
  expect('GET','/auth/me',{user:{...user,coverUrl:'https://cdn.example.test/second-cover.png'}});
  const firstCoverSave=api.saveCoverPhoto(png),secondCoverSave=api.saveCoverPhoto(png);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,3,'Concurrent cover choices serialize through the fresh account read');
  finishFirstCoverRead({user:{...user,coverUrl:'https://cdn.example.test/first-cover.png'}});
  await firstCoverSave;
  assert.equal((await secondCoverSave).user.coverUrl,'https://cdn.example.test/second-cover.png');finished();
  reset();
  const approvedUser = { ...updatedUser, role: 'host', hostStatus: 'approved', isVerifiedHost: true };
  const newPost = { _id: 'new-post', mediaKey: 'posts/member-id/new.png', mediaUrl: 'https://cdn.example.test/post.png', kind: 'photo', caption: 'Hello' };
  expect('GET', '/auth/me', { user: approvedUser });
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/post', key: newPost.mediaKey }, body => assert.equal(body.purpose, 'post'));
  expect('POST', '/posts', newPost, body => assert.deepEqual(plain(body), { caption: 'Hello', kind: 'photo', mediaKey: newPost.mediaKey }));
  assert.equal((await api.createPost(png, ' Hello ')).mediaUrl, newPost.mediaUrl);
  assert.equal(uploads.length, 1); finished();
  reset();
  expect('POST','/chats/activity',{},body=>assert.deepEqual(plain(body),{with:'host-id',active:true}));await api.setChatActivity('host-id',true);
  for(const typing of [true,false]){expect('POST','/chats/typing',{},body=>assert.deepEqual(plain(body),{with:'host-id',typing}));await api.setChatTyping('host-id',typing)}
  expect('POST','/chats/host-id',{_id:'ordered-text',text:'Hello',createdAt:'2026-10-30T10:00:00Z',sequence:12},body=>assert.deepEqual(plain(body),{text:'Hello',clientId:'text-client-1'}));
  const textReceipt=await api.sendMessage('host-id','Hello',undefined,undefined,'text-client-1');assert.equal(textReceipt.sequence,12);assert.equal(textReceipt.createdAt,'2026-10-30T10:00:00Z');
  expect('POST','/media/upload-url',{uploadUrl:'https://storage.example.test/retry-photo',key:'chats/member-id/retry.png'});
  expect('POST','/chats/host-id',null,body=>assert.deepEqual(plain(body),{imageKey:'chats/member-id/retry.png',clientId:'photo-client-1'}),{error:new ApiError('Lost send response',503)});
  await assert.rejects(api.sendPhotoMessage('host-id',png,undefined,'photo-client-1'),/Lost send response/);
  expect('POST','/chats/host-id',{_id:'ordered-photo',createdAt:'2026-10-30T10:00:01Z',sequence:13},body=>assert.deepEqual(plain(body),{imageKey:'chats/member-id/retry.png',clientId:'photo-client-1'}));
  assert.equal((await api.sendPhotoMessage('host-id',png,undefined,'photo-client-1')).sequence,13);assert.equal(uploads.length,1,'An uncertain photo retry reuses its uploaded key and original client ID');
  await assert.rejects(api.sendPhotoMessage('other-host',png,undefined,'photo-client-1'),/earlier send/);finished();reset();
  expect('GET', '/users/member-id/posts', { items: [newPost] });
  assert.equal((await api.myPosts()).posts[0].id, 'new-post'); finished();
  reset();
  expect('GET', '/auth/me', { user: approvedUser });
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/post', key: newPost.mediaKey }, undefined, { run: () => version++ });
  await assert.rejects(api.createPost(png, 'Hello'), /sign-in changed/);
  assert.equal(uploads.length, 0, 'A sign-in change cancels post upload and publication'); finished();

  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/chat', key: 'chats/member-id/photo.png' }, body => assert.equal(body.purpose, 'chat'));
  expect('POST', '/chats/host-id', { _id: 'photo-message', text: '', image: { url: 'https://cdn.example.test/chat.png' } }, body => assert.deepEqual(plain(body), { imageKey: 'chats/member-id/photo.png' }));
  assert.deepEqual(plain(await api.sendPhotoMessage('host-id', png)), { id: 'photo-message', reply: null });
  assert.equal(uploads.length, 1, 'Chat photos go straight to storage, then only the key is sent'); finished();
  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/chat-reply', key: 'chats/member-id/reply.png' }, body => assert.equal(body.purpose, 'chat'));
  expect('POST', '/chats/host-id', {
    _id: 'photo-reply', senderId: 'member-id', text: '', image: { url: 'https://cdn.example.test/chat-reply.png' },
    reply: { id: 'question-1', senderId: 'host-id', text: '', image: false, deleted: true },
  }, body => assert.deepEqual(plain(body), { imageKey: 'chats/member-id/reply.png', replyTo: 'question-1' }));
  assert.deepEqual(plain(await api.sendPhotoMessage('host-id', png, 'question-1')), {
    id: 'photo-reply', reply: { id: 'question-1', mine: false, text: '', image: false, deleted: true },
  }, 'A photo keeps its reply target and the authoritative deletion state returned after upload');
  assert.equal(uploads.length, 1); finished();
  const photoThread = adapters.messagesFrom({ items: [{ _id: 'photo-message', senderId: 'host-id', text: '', image: { url: 'https://cdn.example.test/chat.png' } }] }, 'member-id').messages[0];
  assert.deepEqual([photoThread.kind, photoThread.imageUrl], ['image', 'https://cdn.example.test/chat.png']);
  assert.equal(adapters.chatsFrom({ items: [{ participants: [{ _id: 'host-id', name: 'Creator' }], lastMessage: { text: '', kind: 'image' } }] }, 'member-id').chats[0].lastKind, 'image');

  for (const [mime, bytes, header] of [
    ['audio/webm', voiceBytes, 'audio/webm;codecs=opus'],
    ['audio/ogg', Buffer.from([79,103,103,83,0,1,2,3]), 'audio/ogg;codecs=opus'],
    ['audio/mp4', Buffer.from([0,0,0,24,102,116,121,112,77,52,65,32]), 'audio/mp4;codecs=mp4a.40.2'],
  ]) {
    const decoded = media.decodeAudio(`data:${header};base64,${bytes.toString('base64')}`);
    assert.equal(decoded.contentType, mime, 'Recorder codecs are removed from the canonical upload MIME');
    assert.deepEqual(Buffer.from(decoded.bytes), bytes);
  }
  for (const audio of ['https://example.test/audio.webm', 'data:audio/wav;base64,AAAA', 'data:audio/webm;base64,', 'data:audio/webm;base64,AAAA=', 'data:audio/webm;base64,AA!A', 'data:audio/webm;codecs=h264;base64,AAAA', png.replace('image/png', 'audio/webm'), 'data:audio/mp4;base64,AAAAAA==']) {
    assert.throws(() => media.decodeAudio(audio), /voice|recording/, 'Invalid or mismatched recording bytes cannot be uploaded');
  }
  const oversizedVoice = 'data:audio/webm;base64,' + Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64');
  assert.throws(() => media.decodeAudio(oversizedVoice), /5 MB/);

  reset();
  expect('GET', '/chats/host-id/messages/photo-id/photo', { url: 'https://cdn.example.test/chat/photo.png' });
  assert.equal(await api.chatPhotoUrl('host-id', 'photo-id'), 'https://cdn.example.test/chat/photo.png');
  expect('GET', '/chats/host%2Fid/messages/photo%2Fid/photo', { url: 'https://cdn.example.test/chat/photo.png' });
  await api.chatPhotoUrl('host/id', 'photo/id');
  for (const unsafe of [undefined, 'http://cdn.example.test/photo.png', 'file:///private/photo.png', 'https://user:secret@cdn.example.test/photo.png', 'https://cdn.example.test/photo.png#fragment', 'https://cdn.example.test\\@evil.test/photo.png', 'https://[broken']) {
    expect('GET', '/chats/host-id/messages/photo-id/photo', { url: unsafe });
    await assert.rejects(api.chatPhotoUrl('host-id', 'photo-id'), /secure download/);
  }
  expect('GET', '/chats/host-id/messages/photo-id/photo', undefined, undefined, { error: new ApiError('Photo no longer available', 404) });
  await assert.rejects(api.chatPhotoUrl('host-id', 'photo-id'), error => error.status === 404);
  expect('GET', '/chats/host-id/messages/photo-id/photo', { url: 'https://cdn.example.test/chat/photo.png' }, undefined, { run: () => version++ });
  await assert.rejects(api.chatPhotoUrl('host-id', 'photo-id'), /sign-in changed/);

  const voiceDto = { _id: 'voice-message', senderId: 'member-id', recipientId: 'host-id', text: '', kind: 'voice', createdAt: '2026-10-21T09:00:00.000Z',
    audio: { key: 'chat-audio/member-id/clip.webm', url: 'https://cdn.example.test/clip.webm', mimeType: 'audio/webm', durationMs: 2300 },
    reply: { id: 'earlier-voice', senderId: 'host-id', text: '', image: false, voice: true, deleted: false } };
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/clip?signature=temporary', key: voiceDto.audio.key }, body => assert.deepEqual(plain(body), { purpose: 'chat-audio', contentType: 'audio/webm', contentLength: voiceBytes.length }));
  expect('POST', '/chats/host-id', voiceDto, body => assert.deepEqual(plain(body), { audioKey: voiceDto.audio.key, durationMs: 2300, clientId: 'voice-attempt-1', replyTo: 'earlier-voice' }));
  const sentVoice = await api.sendVoiceMessage('host-id', voice, 2300, 'voice-attempt-1', 'earlier-voice');
  assert.equal(sentVoice.kind, 'voice'); assert.equal(sentVoice.audioUrl, voiceDto.audio.url); assert.equal(sentVoice.durationMs, 2300); assert.equal(sentVoice.mine, true);
  assert.deepEqual(plain(sentVoice.reply), { id: 'earlier-voice', mine: false, text: '', image: false, voice: true, deleted: false });
  assert.equal(uploads.length, 1); assert.equal(uploads[0].options.headers['Content-Type'], 'audio/webm');
  assert.equal(uploads[0].options.credentials, 'omit'); assert.equal(uploads[0].options.redirect, 'error');
  assert.equal(uploads[0].options.headers.Authorization, undefined); assert.deepEqual(Buffer.from(uploads[0].options.body), voiceBytes);
  finished();
  const voiceHistory = adapters.messagesFrom({ items: [voiceDto] }, 'member-id').messages[0];
  assert.deepEqual(plain(voiceHistory), plain(sentVoice), 'Voice send and history use the same representation');
  assert.equal(adapters.chatsFrom({ items: [{ participants: [{ _id: 'host-id' }], lastMessage: { text: '', kind: 'voice' } }] }, 'member-id').chats[0].lastKind, 'voice');

  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/retry.webm', key: voiceDto.audio.key });
  expect('POST', '/chats/host-id', undefined, undefined, { error: new ApiError('Connection lost after send', 0) });
  await assert.rejects(api.sendVoiceMessage('host-id', voice, 2300, 'voice-retry-1'), /Connection lost/);
  expect('POST', '/chats/host-id', voiceDto, body => assert.deepEqual(plain(body), { audioKey: voiceDto.audio.key, durationMs: 2300, clientId: 'voice-retry-1' }));
  assert.equal((await api.sendVoiceMessage('host-id', voice, 2300, 'voice-retry-1')).id, 'voice-message');
  assert.equal(uploads.length, 1, 'A retry reuses the uploaded object and server idempotency ID'); finished();
  expect('POST', '/chats/host-id', { ...voiceDto, audio: undefined, text: '', deletedAt: '2026-10-21T09:01:00.000Z' }, body => assert.equal(body.clientId, 'voice-retry-1'));
  const deletedVoice = await api.sendVoiceMessage('host-id', voice, 2300, 'voice-retry-1');
  assert.equal(deletedVoice.id, voiceDto._id); assert.equal(deletedVoice.deleted, true); assert.equal(deletedVoice.audioUrl, undefined);
  assert.equal(uploads.length, 1, 'A replay of a deleted successful send resolves to its tombstone without another upload'); finished();
  await assert.rejects(api.sendVoiceMessage('another-host', voice, 2300, 'voice-retry-1'), /earlier send/);
  await assert.rejects(api.sendVoiceMessage('host-id', voice, 2400, 'voice-retry-1'), /earlier send/);

  reset();
  for (const duration of [0, 499, 120001, 1000.5, NaN, '1000']) await assert.rejects(api.sendVoiceMessage('host-id', voice, duration, 'voice-invalid-duration'), /half a second/);
  for (const clientId of ['', undefined, '../other', 'x'.repeat(129)]) await assert.rejects(api.sendVoiceMessage('host-id', voice, 1000, clientId), /Record a new/);
  await assert.rejects(api.sendVoiceMessage('host-id', png, 1000, 'voice-invalid-audio'), /voice message/);
  assert.equal(requests.length, 0, 'Invalid voice data fails before signing or uploading');
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/failed.webm', key: voiceDto.audio.key });
  uploadError = new Error('offline');
  await assert.rejects(api.sendVoiceMessage('host-id', voice, 1000, 'voice-upload-failed'), /Check your connection/);
  assert.equal(requests.length, 1, 'Upload failure cannot create a message'); finished();
  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'http://public.example.test/clip.webm', key: voiceDto.audio.key });
  await assert.rejects(api.sendVoiceMessage('host-id', voice, 1000, 'voice-insecure-upload'), /secure connection/);
  assert.equal(uploads.length, 0); finished();
  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/retired.webm', key: voiceDto.audio.key }, undefined, { run: () => version++ });
  await assert.rejects(api.sendVoiceMessage('host-id', voice, 1000, 'voice-retired-session'), /sign-in changed/);
  assert.equal(uploads.length, 0, 'A session change during signing cancels upload and message creation'); finished();
  reset();
  expect('POST', '/media/upload-url', { uploadUrl: 'https://storage.example.test/next-session.webm', key: 'chat-audio/member-id/next.webm' });
  expect('POST', '/chats/host-id', voiceDto, body => assert.equal(body.audioKey, 'chat-audio/member-id/next.webm'));
  await api.sendVoiceMessage('host-id', voice, 2300, 'voice-retry-1');
  assert.equal(uploads.length, 1, 'Cached upload keys do not cross session versions'); finished();

  reset();
  expect('GET', '/auth/me', { user }); await api.me();
  expect('GET', '/hosts?limit=100', { items: [{ _id: 'host-id', name: 'Creator', avatar: { url: 'https://cdn.example.test/creator.jpg' }, coverUrl: 'https://cdn.example.test/cover.jpg' }] });
  const hosts = await api.hosts(); assert.equal(hosts.hosts[0].id, 'host-id'); assert.equal(hosts.hosts[0].ratePerMin, undefined);
  assert.equal(hosts.hosts[0].avatarUrl, 'https://cdn.example.test/creator.jpg'); assert.equal(hosts.hosts[0].coverUrl, 'https://cdn.example.test/cover.jpg');
  expect('GET', '/chats?teamChat=1', { items: [{ participants: [{ _id: 'member-id', name: 'Asha' }, { _id: 'host-id', name: 'Creator' }], lastMessage: { text: 'Hello' }, unread: 2 }] });
  assert.equal((await api.chats()).chats[0].user.id, 'host-id');
  for (const official of [officialWireSummary, {...officialSummary,canSend:false,supportEnabled:true}]) {
    expect('GET','/chats?teamChat=1',{items:[],official,unreadCount:0,unreadConversations:0});
    const inbox=await api.chats();assert.equal(inbox.official.canSend,false,'Both modern and rolling-compatible summaries normalize to read-only Team Chat');
    assert.equal(inbox.official.name,'BinzoLive');assert.equal(inbox.official.unread,officialSummary.unread);assert.equal(inbox.chats.length,0,'The official summary does not create a person-chat peer');
  }
  for (const official of [{...officialSummary,canSend:false},{...officialSummary,canSend:false,supportEnabled:'true'},{...officialSummary,canSend:false,supportEnabled:true,verified:false},{...officialSummary,canSend:false,supportEnabled:true,id:'another-official'}]) {
    expect('GET','/chats?teamChat=1',{items:[],official});await assert.rejects(api.chats(),/could not be verified/,'Legacy send=false requires the exact verified identity and explicit supportEnabled:true');
  }
  expect('GET','/chats/official/thread?teamChat=1&limit=50',{...officialWireThread,canSend:false,readOnly:undefined,supportEnabled:true});assert.equal((await api.officialChat()).canSend,false,'The exact legacy verified identity stays read-only in negotiated Team Chat');
  const chatAt = '2026-10-13T09:00:00.000Z';
  expect('GET', '/chats?teamChat=1&page=2', { items: [{ _id: 'conversation-id', participants: [{ _id: 'member-id' }, { _id: 'host-id', name: 'Creator', role: 'host', hostStatus: 'approved', isVerifiedHost: true, isOnline: true, availableForCall: true }],
    lastMessage: { text: 'A real reply', senderId: 'member-id', createdAt: chatAt, kind: 'text', mine: true, status: 'read' }, lastMessageAt: chatAt, unread: 2, hasCalls: true }], total: 31, page: 2, limit: 20, unreadCount: 12, unreadConversations: 4 });
  const chatPage = await api.chats(2), chat = chatPage.chats[0];
  assert.equal(chatPage.unreadCount, 12, 'Total unread comes from all server conversations, not only this page');
  assert.equal(chatPage.unreadConversations, 4); assert.equal(chatPage.page, 2); assert.equal(chatPage.total, 31);
  assert.equal(chat.id, 'conversation-id'); assert.equal(chat.lastAt, chatAt); assert.equal(chat.lastMine, true); assert.equal(chat.lastStatus, 'read'); assert.equal(chat.lastKind, 'text'); assert.equal(chat.hasCalls, true);
  assert.equal(chat.lastAutomated, false, 'Ordinary conversation previews are not labeled automated');
  const welcomeChat = adapters.chatsFrom({ items: [{ participants: [{ _id: 'member-id' }, { _id: 'host-id' }], lastMessage: { text: 'Welcome!', automated: true } }] }, 'member-id');
  assert.equal(welcomeChat.chats[0].lastAutomated, true, 'Persisted welcome metadata reaches the inbox');
  const previewOf = lastMessage => adapters.chatsFrom({ items: [{ _id: 'preview-thread', participants: [{ _id: 'member-id' }, { _id: 'host-id' }],
    lastMessageAt: '2026-10-13T10:00:00.000Z', lastMessage }] }, 'member-id').chats[0];
  const selectedPreview = previewOf({ _id: 'visible-before-hidden', senderId: 'host-id', kind: 'text', text: 'Still visible', sequence: 7, createdAt: chatAt });
  assert.equal(selectedPreview.lastAt, chatAt, 'A selected visible message keeps its own timestamp after the newest message is hidden for me');
  assert.equal(selectedPreview.time, adapters.timeOf(chatAt)); assert.equal(selectedPreview.lastId, 'visible-before-hidden'); assert.equal(selectedPreview.lastSequence, 7);
  assert.equal(previewOf({ text: 'Legacy date fallback', createdAt: 'invalid' }).lastAt, '2026-10-13T10:00:00.000Z');
  for (const [kind, media] of [['image', { image: { url: 'https://media.example.test/photo.jpg' } }], ['voice', { audio: { url: 'https://media.example.test/audio.webm', durationMs: 1800 } }]]) {
    assert.equal(previewOf({ ...media, text: '', createdAt: chatAt }).lastKind, kind, 'Legacy media payloads classify inbox previews without an explicit kind');
    const tombstone = { _id: 'deleted-media', senderId: 'member-id', kind, text: '', createdAt: chatAt, deletedAt: '2026-10-13T11:00:00.000Z' };
    const normalized = adapters.messageFrom(tombstone, 'member-id'), preview = previewOf(tombstone);
    assert.equal(normalized.kind, kind, 'Deleted media keeps its declared type after the URL has been removed');
    assert.equal(preview.lastKind, kind); assert.equal(preview.lastDeleted, true); assert.equal(preview.lastDeletedAt, tombstone.deletedAt);
    assert.equal(preview.lastAt, chatAt, 'Deleting a message does not replace its sent time with its mutation time');
  }
  const editedPreview = previewOf({ _id: 'edited-preview', kind: 'text', text: 'Corrected text', createdAt: chatAt, editedAt: '2026-10-13T09:15:00.000Z' });
  assert.equal(editedPreview.lastEdited, true); assert.equal(editedPreview.lastEditedAt, '2026-10-13T09:15:00.000Z'); assert.equal(editedPreview.last, 'Corrected text');
  const deletedPreview = previewOf({ text: 'Removed content', deleted: true, kind: 'text', createdAt: chatAt });
  assert.equal(deletedPreview.lastDeleted, true); assert.equal(deletedPreview.last, '', 'Boolean tombstones cannot leak prior preview text');
  assert.equal(chat.user.role, 'host'); assert.equal(chat.user.online, true); assert.equal(chat.user.verified, true); assert.equal(chat.user.availableForCall, true);
  assert.equal(adapters.hostFrom({ _id: 'pending', role: 'host', hostStatus: 'pending', isVerifiedHost: true }).role, 'sender', 'Role labels require an approved host');
  expect('POST', '/chats/read-all', { updated: 12, readAt: chatAt }, body => assert.deepEqual(plain(body), {}));
  assert.deepEqual(plain(await api.readAllChats()), { updated: 12, readAt: chatAt });
  expect('POST', '/chats/read-all', { updated: '12', readAt: chatAt });
  await assert.rejects(api.readAllChats(), /read status could not be confirmed/);
  expect('GET', '/chats/host-id?markRead=0', { items: [{ _id: 'second', senderId: 'member-id', text: 'Second', createdAt: chatAt }, { _id: 'first', senderId: 'host-id', text: 'First', automated: true }], readAt: chatAt });
  const thread = await api.thread('host-id');
  assert.deepEqual(plain(thread.messages.map(message => [message.text,message.mine])), [['First',false],['Second',true]]);
  assert.equal(thread.readAt, chatAt); assert.equal(thread.messages[1].id, 'second'); assert.equal(thread.messages[1].createdAt, chatAt);
  const visibleReadId = '507f1f77bcf86cd799439021', unrelatedReadId = '507f1f77bcf86cd799439022';
  expect('GET', `/chats/host-id?markRead=0&knownIds=${visibleReadId}`, { items: [] });await api.thread('host-id', [visibleReadId]);
  expect('POST', '/chats/host-id/read', { updated: 0, readAt: chatAt, messageIds: [visibleReadId] }, body => assert.deepEqual(plain(body), { messageIds: [visibleReadId] }));
  assert.deepEqual(plain(await api.readChatMessages('host-id', [visibleReadId])), { updated: 0, readAt: chatAt, messageIds: [visibleReadId] }, 'Already-read visible IDs are acknowledged without inventing updates');
  for (const result of [{ updated: 1, readAt: chatAt, messageIds: [unrelatedReadId] }, { updated: 1, readAt: 'invalid', messageIds: [visibleReadId] }, { updated: 2, readAt: chatAt, messageIds: [visibleReadId] }]) {
    expect('POST', '/chats/host-id/read', result);await assert.rejects(api.readChatMessages('host-id', [visibleReadId]), /read status could not be confirmed/);
  }
  for (const ids of [[], ['invalid'], Array(101).fill(visibleReadId)]) await assert.rejects(api.readChatMessages('host-id', ids), /visible messages could not be marked read/);
  assert.equal(thread.messages[0].automated, true); assert.equal(thread.messages[1].automated, false);
  assert.equal(adapters.messagesFrom({ items: [{ automated: 'true' }] }, 'member-id').messages[0].automated, false, 'Only a boolean server marker identifies an automated welcome');
  assert.equal(adapters.hostFrom({ _id: 'pending', role: 'host', hostStatus: 'pending' }).serverRole, 'host');
  assert.equal(adapters.hostFrom({ _id: 'h', previewVideoUrl: 'https://media.example.test/v.mp4' }).previewVideoUrl, 'https://media.example.test/v.mp4');
  assert.equal(adapters.hostFrom({ _id: 'h', previewVideoUrl: 'http://media.example.test/v.mp4' }).previewVideoUrl, null, 'Only secure video addresses reach the cards');
  assert.equal(adapters.hostFrom({ _id: 'h', previewVideoUrl: null }).previewVideoUrl, null);
  assert.equal('previewVideoUrl' in adapters.hostFrom({ _id: 'h' }), false, 'Feeds without videos never clear a known one');
  const restricted = adapters.messagesFrom({ items: [], canSend: false, sendDisabledReason: 'Wait for this member to reply.' }, 'host-id');
  assert.equal(restricted.canSend, false); assert.equal(restricted.sendDisabledReason, 'Wait for this member to reply.');
  const restrictedInbox = adapters.chatsFrom({ items: [{ participants: [{ _id: 'host-id' }, { _id: 'member-id', role: 'user' }], automatedOnly: true, canSend: false }] }, 'host-id');
  assert.equal(restrictedInbox.chats[0].canSend, false); assert.equal(restrictedInbox.chats[0].automatedOnly, true);
  expect('GET', '/calls?limit=100', { items: [{ callerId: { _id: 'host-id' }, calleeId: { _id: 'member-id' }, status: 'missed', kind: 'audio' }, { callerId: 'member-id', calleeId: 'host-id', status: 'missed' }] });
  const missed = await api.missedCalls(); assert.equal(missed.calls.length, 1); assert.equal(missed.calls[0].kind, 'voice');
  // Call history keeps voice/video, who placed the call and how it ended, from this account's side.
  expect('GET', '/calls?limit=100', { items: [
    { callerId: { _id: 'member-id' }, calleeId: { _id: 'host-id', name: 'Mira' }, status: 'ended', kind: 'video', durationSeconds: 125, coins: 120, createdAt: chatAt },
    { callerId: { _id: 'host-id', name: 'Mira' }, calleeId: { _id: 'member-id' }, status: 'missed', kind: 'audio', createdAt: chatAt },
    { callerId: { _id: 'host-id', name: 'Mira' }, calleeId: 'member-id', status: 'paused' }] });
  const history = await api.callHistory();
  assert.deepEqual(plain(history.calls.map(call => [call.user.id, call.direction, call.kind, call.status ?? null, call.duration, call.coins ?? null, call.at ?? null])), [
    ['host-id', 'outgoing', 'video', 'ended', '2:05', 120, chatAt],
    ['host-id', 'incoming', 'voice', 'missed', '0:00', null, chatAt],
    ['host-id', 'incoming', 'video', null, '0:00', null, null]], 'Unknown statuses and missing times are left out');
  // MongoDB retains call records after a participant is purged; populated
  // callerId/calleeId then becomes null. One unavailable peer must not reject
  // the remaining history or create an uncallable, fabricated profile.
  for (const selfRole of ['user', 'host']) {
    const member = { _id: 'member-id', role: 'user', name: 'Asha' };
    const host = { _id: 'host-id', role: 'host', hostStatus: 'approved', isVerifiedHost: true, name: 'Mira' };
    const self = selfRole === 'host' ? host : member, peer = selfRole === 'host' ? member : host;
    const outgoing = { callerId: self, calleeId: peer, status: 'ended', kind: 'video', durationSeconds: 125, coins: 120, createdAt: chatAt };
    const incoming = { callerId: peer, calleeId: self, status: 'missed', kind: 'audio', createdAt: chatAt };
    const deletedOutgoing = { ...outgoing, calleeId: null }, deletedIncoming = { ...incoming, callerId: null };
    const existing = { items: [outgoing, incoming, { ...outgoing, calleeId: peer._id }] };
    const retained = { items: [deletedOutgoing, outgoing, deletedIncoming, incoming, existing.items[2]] };
    const expectedHistory = plain(adapters.callsFrom(existing, self._id));
    const expectedMissed = plain(adapters.missedFrom(existing, self._id));
    assert.deepEqual(plain(adapters.callsFrom(retained, self._id)), expectedHistory, `${selfRole}: deleted peers do not discard valid incoming/outgoing history`);
    assert.deepEqual(plain(adapters.missedFrom(retained, self._id)), expectedMissed, `${selfRole}: a deleted caller does not discard other missed calls`);
    assert.deepEqual(expectedHistory.calls.map(call => [call.user.id, call.direction, call.kind]), [[peer._id, 'outgoing', 'video'], [peer._id, 'incoming', 'voice'], [peer._id, 'outgoing', 'video']]);
    assert.equal(expectedMissed.calls.length, 1);
    for (const adapter of [adapters.callsFrom, adapters.missedFrom]) {
      assert.deepEqual(plain(adapter({ items: [deletedOutgoing, deletedIncoming] }, self._id)), { calls: [] });
      for (const malformed of [undefined, null, [], {}, { items: undefined }, { items: null }, { items: {} }, { items: [undefined] }, { items: [null] }, { items: [[]] }])
        assert.throws(() => adapter(malformed, self._id), error => error instanceof ApiError && error.status === 502, 'Only an explicitly null populated peer may be omitted');
      for (const malformedPeer of [undefined, [], 7, false])
        assert.throws(() => adapter({ items: [{ ...incoming, callerId: malformedPeer }] }, self._id), error => error instanceof ApiError && error.status === 502, 'Malformed incoming peer data is still rejected');
    }
    for (const malformedPeer of [undefined, [], 7, false])
      assert.throws(() => adapters.callsFrom({ items: [{ ...outgoing, calleeId: malformedPeer }] }, self._id), error => error instanceof ApiError && error.status === 502, 'Malformed outgoing peer data is still rejected');
    if (selfRole === 'user') {
      expect('GET', '/calls?limit=100', retained);
      assert.deepEqual(plain(await api.callHistory()), expectedHistory, 'The HTTP history path tolerates populated deleted participants');
      expect('GET', '/calls?limit=100', retained);
      assert.deepEqual(plain(await api.missedCalls()), expectedMissed, 'The HTTP missed-call path tolerates a deleted caller');
    }
  }
  assert.throws(() => adapters.record(null), /unexpected response/, 'Record validation remains strict outside call-history handling');
  assert.throws(() => adapters.hostFrom(null), /unexpected response/, 'Deleted peers are not normalized into anonymous callable users');
  expect('GET', '/wallet', { coins: 200, earningsPaise: 12345, reservedPaise: 2000 });
  const wallet = await api.wallet(); assert.equal(wallet.earningsPaise, 12345); assert.equal(wallet.earned, undefined);
  assert.throws(() => adapters.walletFrom({ coins: '200', earningsPaise: 0 }), /wallet/);
  assert.equal(wallet.minimumWithdrawalPaise, undefined, 'An older wallet response does not invent a withdrawal minimum');
  assert.equal(wallet.withdrawalsEnabled, false, 'Missing payout capability cannot enable withdrawals');
  expect('GET', '/wallet', { coins: 200, earningsPaise: 123450, reservedPaise: 2000, minimumWithdrawalPaise: 50000, withdrawalsEnabled: true });
  assert.deepEqual(plain(await api.wallet()), { coins: 200, earningsPaise: 123450, reservedPaise: 2000, minimumWithdrawalPaise: 50000, withdrawalsEnabled: true });
  const invalidPayoutConfig = adapters.walletFrom({ coins: 0, earningsPaise: 100, minimumWithdrawalPaise: 1.5, withdrawalsEnabled: 'true' });
  const diamondWallet = { coins: 700, earningsPaise: 123456, reservedPaise: 5000, diamondUnits: 6172800000, reservedDiamondUnits: 250000000, diamondScale: 1000000, conversion: { diamondsPerCoin: 1.25, paisePerDiamond: 20.5 } };
  const parsedDiamonds = adapters.walletFrom({ ...diamondWallet, diamonds: 999999, reservedDiamonds: 999999 });
  assert.equal(parsedDiamonds.diamonds, 6172.8, 'Display diamonds derive from exact server units, never an untrusted duplicate');
  assert.equal(parsedDiamonds.reservedDiamonds, 250);
  assert.deepEqual(plain(parsedDiamonds.conversion), {paisePerDiamond:20.5}, 'Internal Coin-to-Diamond earning ratios never cross into the WebView');
  for (const broken of [{ diamondUnits: -1 }, { diamondUnits: 1.5 }, { diamondUnits: Number.MAX_SAFE_INTEGER + 1 }, { diamondScale: 100 }, { reservedDiamondUnits: -1 }, { conversion: { paisePerDiamond: Infinity } }]) {
    assert.throws(() => adapters.walletFrom({ ...diamondWallet, ...broken }), /diamond balance/, 'Malformed diamond accounting fails closed');
  }
  assert.equal(adapters.walletFrom({ coins: 0, earningsPaise: 100 }).diamondUnits, undefined, 'An older server never invents a diamond balance');
  assert.equal(adapters.walletFrom({ coins: 0, earningsPaise: 100 }).currency, undefined, 'A legacy response does not invent an account currency');
  for (const currency of ['coins', 'diamonds']) {
    const scoped = adapters.walletFrom({ ...diamondWallet, currency });
    assert.equal(scoped.currency, currency, 'Server currency metadata survives normalization');
    assert.equal(scoped.coins, diamondWallet.coins, 'Historical Coin fields stay intact');
    assert.equal(scoped.diamondUnits, diamondWallet.diamondUnits, 'Currency presentation never converts or erases historical units');
  }
  for (const currency of ['', 'coin', 'diamond', 'INR', null, 1, {}, ['coins']])
    assert.throws(() => adapters.walletFrom({ ...diamondWallet, currency }), /currency|wallet/, 'Malformed currency metadata fails closed');
  const hostPolicy={enabled:true,callBonusAvailable:true,bonusExample:{callDiamonds:2800,bonusDiamonds:1300,giftDiamonds:4100},hostWeeklyTargetMinutes:1950,paisePerDiamond:20,wholeBalanceWithdrawal:true,hostRules:''};
  assert.deepEqual(plain(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:hostPolicy}).hostEarningsPolicy),hostPolicy);
  const safeLegacyPolicy=adapters.walletFrom({...diamondWallet,conversion:{diamondsPerCoin:0,paisePerDiamond:20},hostEarningsPolicy:{...hostPolicy,hostCallSharePercent:28,hostCallRewardPercent:13,hostGiftSharePercent:41,agencySharePercent:13,paisePerCoin:20,hostRules:'Calls: 28 diamonds per 100 coins'}});
  assert.doesNotMatch(JSON.stringify(safeLegacyPolicy),/diamondsPerCoin|SharePercent|RewardPercent|paisePerCoin|28 diamonds per/, 'Old server model fields and unchecked financial rules are discarded');
  assert.throws(()=>adapters.walletFrom({...diamondWallet,profileDiamondUnits:diamondWallet.diamondUnits+1}),/profile balance/);
  assert.equal(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:null,hostReward:null}).hostEarningsPolicy,null,'Explicit null clears a cached policy');
  assert.equal(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:{...hostPolicy,wholeBalanceWithdrawal:false}}).hostEarningsPolicy.wholeBalanceWithdrawal,false,'An explicit partial-withdrawal policy survives normalization');
  for(const broken of [{...hostPolicy,callBonusAvailable:'true'},{...hostPolicy,bonusExample:{callDiamonds:1,bonusDiamonds:-1,giftDiamonds:1}},{...hostPolicy,paisePerDiamond:0},{...hostPolicy,hostWeeklyTargetMinutes:0},{...hostPolicy,wholeBalanceWithdrawal:'false'}])assert.throws(()=>adapters.walletFrom({...diamondWallet,hostEarningsPolicy:broken}),/host earning rules/);
  assert.throws(()=>adapters.walletFrom({...diamondWallet,hostReward:{status:'eligible',pendingDiamonds:100}}),/weekly reward progress/);
  const versionMetadata={settingsVersionId:'507f1f77bcf86cd799439090',settingsVersion:7};
  const futurePolicy={...hostPolicy,wholeBalanceWithdrawal:false,periodWeeks:12,shortWeekMakeupEnabled:false,activityBasis:'paid_connected',version:3,...versionMetadata};
  assert.deepEqual(plain(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:futurePolicy}).hostEarningsPolicy),futurePolicy,'Optional policy configuration and its version remain authoritative');
  assert.equal(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:hostPolicy}).hostEarningsPolicy.periodWeeks,undefined,'Legacy policy does not invent new period metadata');
  const rewardStart=Date.parse('2026-10-25T18:30:00.000Z');
  const rewardFixture={periodStart:new Date(rewardStart).toISOString(),periodEnd:new Date(rewardStart+28*86400000).toISOString(),weekNumber:1,weeklyTargetMinutes:1950,weekMinutes:[80,0,0,0],thisWeekMinutes:80,thisWeekTargetMinutes:1950,remainingThisWeekMinutes:1870,lastWeekMinutes:0,pendingDiamonds:80,pendingPaise:1600,status:'pending'};
  const restartInfo={eligible:true,periodId:'507f1f77bcf86cd799439087',behindMinutes:1300,thresholdMinutes:1200,nextPeriodStart:'2026-11-15T18:30:00.000Z',pendingDiamonds:80};
  const videoReward={...rewardFixture,activityBasis:'paid_video',restart:restartInfo};
  assert.deepEqual(plain(adapters.walletFrom({...diamondWallet,hostReward:videoReward}).hostReward),videoReward,'Video-only hours and the current-period restart proof survive normalization');
  for(const change of [{eligible:'yes'},{periodId:'bad'},{periodId:null},{behindMinutes:-1},{thresholdMinutes:Infinity},{pendingDiamonds:0.5},{nextPeriodStart:'bad'}])assert.throws(()=>adapters.walletFrom({...diamondWallet,hostReward:{...videoReward,restart:{...restartInfo,...change}}}),/restart eligibility/);
  const restartReceipt={periodId:restartInfo.periodId,idempotencyKey:'restart-adapter-fixture',restartId:'507f1f77bcf86cd799439088',nextPeriodStart:restartInfo.nextPeriodStart,cancelledPendingDiamonds:80};
  expect('POST','/wallet/reward-restart',restartReceipt,body=>assert.deepEqual(plain(body),{periodId:restartInfo.periodId,idempotencyKey:restartReceipt.idempotencyKey,expectedPendingDiamonds:80,confirmed:true}));
  assert.deepEqual(plain(await api.restartHostReward(restartInfo.periodId,restartReceipt.idempotencyKey,80)),restartReceipt);
  for(const change of [{periodId:'507f1f77bcf86cd799439099'},{idempotencyKey:'other-reference'},{cancelledPendingDiamonds:81},{nextPeriodStart:'bad'}]){
    expect('POST','/wallet/reward-restart',{...restartReceipt,...change});await assert.rejects(api.restartHostReward(restartInfo.periodId,restartReceipt.idempotencyKey,80),/restart could not be confirmed/);
  }
  await assert.rejects(api.restartHostReward('not-a-period',restartReceipt.idempotencyKey,80),/current reward period/);
  assert.equal(adapters.walletFrom({...diamondWallet,hostEarningsPolicy:futurePolicy,hostReward:rewardFixture}).hostReward.weekMinutes.length,4,'An open legacy period is independent from edited policy');
  const progressReward={...rewardFixture,progressMessage:'You need 12 more paid-call hours this week. <b>Keep going</b>',policyLocked:false,hoursStartAt:rewardFixture.periodStart};
  assert.deepEqual(plain(adapters.walletFrom({...diamondWallet,hostReward:progressReward}).hostReward),progressReward,'Optional server weekly copy and its period metadata stay authoritative');
  for(const change of [{progressMessage:7},{progressMessage:'x'.repeat(8193)},{progressMessage:'bad\u0000text'},{policyLocked:'false'},{hoursStartAt:'not-a-date'}])assert.throws(()=>adapters.walletFrom({...diamondWallet,hostReward:{...rewardFixture,...change}}),/weekly reward progress/);
  for(const weeks of [1,4,12]){
    const reward={...rewardFixture,periodWeeks:weeks,periodEnd:new Date(rewardStart+weeks*7*86400000).toISOString(),weekNumber:weeks,weekMinutes:Array(weeks).fill(80),shortWeekMakeupEnabled:weeks!==12,activityBasis:'paid_connected'};
    assert.deepEqual(plain(adapters.walletFrom({...diamondWallet,hostReward:reward}).hostReward),reward,`${weeks}-week reward snapshot survives normalization`);
  }
  for(const change of [{periodWeeks:0},{periodWeeks:13},{periodWeeks:1.5},{shortWeekMakeupEnabled:'ON'},{activityBasis:'waiting'},{version:0},{minimumWithdrawalDiamonds:-1}])
    assert.throws(()=>adapters.walletFrom({...diamondWallet,hostEarningsPolicy:{...hostPolicy,...change}}),/host earning rules/);
  for(const change of [{periodWeeks:12},{periodWeeks:0},{periodWeeks:13},{weekNumber:5},{weekMinutes:[1]},{activityBasis:'online'},{shortWeekMakeupEnabled:'false'}])
    assert.throws(()=>adapters.walletFrom({...diamondWallet,hostReward:{...rewardFixture,...change}}),/weekly reward progress/);
  for(const change of [{settingsVersionId:'bad',settingsVersion:1},{settingsVersionId:versionMetadata.settingsVersionId},{settingsVersion:1},{...versionMetadata,settingsVersion:0}])
    assert.throws(()=>adapters.walletFrom({...diamondWallet,hostEarningsPolicy:{...hostPolicy,...change}}),/rule version/);
  const paidTotals={alreadyPaidPaise:123456,alreadyPaidDiamondUnits:8000000000,lastPaidAt:'2026-11-20T12:00:00.000Z'};
  const normalizedTotals=adapters.walletFrom({...diamondWallet,...paidTotals});
  for(const key of Object.keys(paidTotals))assert.equal(normalizedTotals[key],paidTotals[key],'Server paid totals are never inferred from history');
  assert.equal(adapters.walletFrom(diamondWallet).alreadyPaidPaise,undefined,'A legacy wallet does not invent a paid total');
  for(const key of ['alreadyPaidPaise','alreadyPaidDiamondUnits'])for(const value of [-1,0.5,'0',null])assert.throws(()=>adapters.walletFrom({...diamondWallet,[key]:value}),/paid withdrawal totals/);
  for(const value of [-1,'not-a-date',null])assert.throws(()=>adapters.walletFrom({...diamondWallet,lastPaidAt:value}),/last paid withdrawal date/);
  const historicalRate={diamondsPerCoinUnits:280000,paisePerDiamondUnits:20000000,wholeDiamonds:true};
  const rateReceipt=adapters.transactionsFrom({items:[{type:'gift',coins:0,diamondUnits:1,earningRate:{...historicalRate,...versionMetadata}}]}).items[0];
  assert.equal(rateReceipt.earningRate,undefined,'Internal earning-rule snapshots remain server-side');
  assert.equal(adapters.transactionsFrom({items:[{type:'gift',coins:0,earningRate:historicalRate}]}).items[0].earningRate,undefined,'Historical receipts do not receive invented version metadata');
  assert.equal(adapters.transactionsFrom({items:[{earningRate:{settingsVersion:1}}]}).items[0].earningRate,undefined,'Even malformed internal metadata is discarded');
  assert.equal(adapters.transactionsFrom({items:[{earningRate:{...versionMetadata,paisePerDiamondUnits:-1}}]}).items[0].earningRate,undefined);
  const statisticStart=Date.parse('2026-11-03T18:30:00.000Z');
  const statistic={period:'daily',timeZone:'Asia/Kolkata',anchorDate:'2026-11-04',startAt:new Date(statisticStart).toISOString(),endAt:new Date(statisticStart+86400000).toISOString(),totalDiamondUnits:3000000,diamondScale:1000000,historicalTiming:false,buckets:Array.from({length:24},(_,index)=>({startAt:new Date(statisticStart+index*3600000).toISOString(),endAt:new Date(statisticStart+(index+1)*3600000).toISOString(),label:String(index).padStart(2,'0')+':00',diamondUnits:index===1?3000000:0}))};
  expect('GET','/wallet/diamond-statistics?period=daily&date=2026-11-04',statistic);
  assert.deepEqual(plain(await api.diamondStatistics('daily','2026-11-04')),statistic,'The chart receives exact earned units and complete zero buckets');
  for(const broken of [{...statistic,totalDiamondUnits:1},{...statistic,buckets:statistic.buckets.slice(1)},{...statistic,diamondScale:100},{...statistic,anchorDate:'2026-02-30'},{...statistic,period:'weekly'}]){
    expect('GET','/wallet/diamond-statistics?period=daily',broken);await assert.rejects(api.diamondStatistics('daily'),/diamond statistics/);
  }
  const beforeStatistics=requests.length;for(const args of [['all'],['daily','2026-02-30'],['daily','../other']])await assert.rejects(api.diamondStatistics(...args),/valid statistics/);
  assert.equal(requests.length,beforeStatistics,'Malformed statistics requests never reach the API');
  assert.equal(invalidPayoutConfig.minimumWithdrawalPaise, undefined); assert.equal(invalidPayoutConfig.withdrawalsEnabled, false);
  const rechargePrompt = { enabled: true, thresholdCoins: 999, lastRechargeCoins: 10000, delaySeconds: 10, repeatSeconds: 180 };
  assert.deepEqual(plain(adapters.walletFrom({ coins: 800, earningsPaise: 0, rechargePrompt }).rechargePrompt), rechargePrompt, 'The staff Recharge rule reaches the call screen');
  for (const broken of [{ ...rechargePrompt, enabled: 'yes' }, { ...rechargePrompt, thresholdCoins: -1 }, { ...rechargePrompt, repeatSeconds: 1.5 }, { ...rechargePrompt, delaySeconds: 3601 }, 'on'])
    assert.equal(adapters.walletFrom({ coins: 800, earningsPaise: 0, rechargePrompt: broken }).rechargePrompt, undefined, 'A malformed Recharge rule is dropped, never guessed');
  const targetsDto = { callId: 'call-1', gift: { _id: 'gift-1', name: 'Rose', emoji: '🌹', coins: 99, media: { url: 'https://cdn.example/rose.webp' } }, giftCount: 10, giftProgress: 3, goalCoins: 1000000, earnedCoins: 4200, updatedAt: '2026-10-31T08:00:00.000Z' };
  const targets = { callId: 'call-1', gift: { id: 'gift-1', name: 'Rose', emoji: '🌹', coins: 99, mediaUrl: 'https://cdn.example/rose.webp' }, giftCount: 10, giftProgress: 3, goalCoins: 1000000, earnedCoins: 4200 };
  expect('GET', '/calls/call-1/targets', targetsDto);
  targets.updatedAt = targetsDto.updatedAt;
  assert.deepEqual(plain(await api.callTargets('call-1')), targets, 'Members read the host targets for their call');
  expect('GET', '/calls/call-1/targets', null);
  assert.equal(await api.callTargets('call-1'), null, 'No targets until the host shares them');
  const targetsInput = { giftId: 'gift-1', giftCount: 10, giftProgress: 3, goalCoins: 1000000, earnedCoins: 4200 };
  expect('PUT', '/calls/call-1/targets', targetsDto, body => assert.deepEqual(body, targetsInput));
  assert.deepEqual(plain(await api.setCallTargets('call-1', targetsInput)), targets);
  assert.equal(adapters.callTargetsFrom({ ...targetsDto, gift: null }).gift, null, 'A mission-only target has no gift');
  assert.deepEqual(plain(adapters.callTargetsFrom({ ...targetsDto, progressSource: 'receipts', revision: 9 })),
    { ...targets, progressSource: 'receipts', revision: 9 }, 'Receipt authority and revision survive the HTTP/socket adapter');
  for (const patch of [{ progressSource: 'receipts' }, { progressSource: 'client', revision: 1 },
    { progressSource: 'receipts', revision: 0 }, { revision: -1 }, { revision: 1.5 },
    { revision: Number.MAX_SAFE_INTEGER + 1 }, { revision: '2' }, { updatedAt: 'bad date' }])
    assert.throws(() => adapters.callTargetsFrom({ ...targetsDto, ...patch }), /targets/, 'Malformed authority cannot silently fall back to local counting');
  for (const broken of [{ ...targetsDto, giftCount: 0 }, { ...targetsDto, goalCoins: 0 }, { ...targetsDto, earnedCoins: -1 }, { ...targetsDto, callId: '' }])
    assert.throws(() => adapters.callTargetsFrom(broken), /targets/);
  const payoutDto = { _id: 'payout-id', amountPaise: 50000, payoutAddress: 'creator@upi', status: 'paid', createdAt: '2026-10-22T08:00:00.000Z', reason: 'Reviewed', payoutReference: 'bank-reference', userId: 'private-owner' };
  const payoutReceipt = { id: 'payout-id', amountPaise: 50000, payoutAddress: 'creator@upi', status: 'paid', createdAt: payoutDto.createdAt, reason: 'Reviewed', payoutReference: 'bank-reference' };
  const taxedHeld={...payoutDto,status:'held',grossAmountPaise:50000,tdsPaise:5000,netAmountPaise:45000};
  const normalizedHeld=adapters.payoutFrom(taxedHeld);
  assert.equal(normalizedHeld.status,'held');assert.equal(normalizedHeld.grossAmountPaise,50000);assert.equal(normalizedHeld.tdsPaise,5000);assert.equal(normalizedHeld.netAmountPaise,45000);
  assert.equal(adapters.payoutFrom({...payoutDto,grossAmountPaise:50000}).tdsPaise,undefined,'An uncomputed deduction is never guessed');
  assert.equal(adapters.payoutFrom({...taxedHeld,tdsPaise:50000,netAmountPaise:0}).netAmountPaise,0,'An explicit zero net receipt remains exact');
  for(const change of [{grossAmountPaise:40000},{tdsPaise:-1},{tdsPaise:50001},{netAmountPaise:44999},{tdsPaise:null},{netAmountPaise:undefined}])
    assert.throws(()=>adapters.payoutFrom({...taxedHeld,...change}),/withdrawal tax details/);
  assert.deepEqual(plain(adapters.payoutFrom({ ...payoutDto, diamondUnits: 2500000000, diamondScale: 1000000 })), { ...payoutReceipt, diamondUnits: 2500000000, diamondScale: 1000000 }, 'Withdrawal keeps the immutable diamond reservation');
  for (const broken of [{ diamondUnits: -1, diamondScale: 1000000 }, { diamondUnits: 1.5, diamondScale: 1000000 }, { diamondUnits: 1, diamondScale: 1000 }, { diamondScale: 1000000 }]) assert.throws(() => adapters.payoutFrom({ ...payoutDto, ...broken }), /diamond details/);
  expect('GET', '/wallet/withdrawals?page=2&limit=20', { items: [payoutDto], total: 21, page: 2, limit: 20 });
  assert.deepEqual(plain(await api.payouts(2)), { items: [payoutReceipt], total: 21, page: 2, limit: 20 }, 'History maps the actual payout receipt without leaking server metadata');
  expect('GET', '/wallet/withdrawals?page=1&limit=20', { items: [], total: 0, page: 1, limit: 20 });
  assert.equal((await api.payouts()).page, 1);
  const payoutBody = { amountPaise: 50000, payoutAddress: 'creator@upi', idempotencyKey: 'withdrawal-attempt-1' };
  expect('POST', '/wallet/withdraw', payoutDto, body => assert.deepEqual(plain(body), payoutBody));
  assert.deepEqual(plain(await api.requestPayout(50000, '  creator@upi  ', payoutBody.idempotencyKey)), payoutReceipt, 'Submission trims the destination and returns its receipt independently from wallet refresh');
  expect('POST','/wallet/withdraw',{...payoutDto,amountPaise:150000000},body=>assert.equal(body.amountPaise,150000000));
  assert.equal((await api.requestPayout(150000000,'creator@upi',payoutBody.idempotencyKey)).amountPaise,150000000,'Large whole balances reach the server and retain their exact receipt amount');
  for (const patch of [{ amountPaise: '50000' }, { amountPaise: 1.5 }, { amountPaise: -1 }, { amountPaise: Number.MAX_SAFE_INTEGER+1 }, { _id: '' }, { status: 'complete' }, { payoutAddress: '' }, { createdAt: 'not-a-date' }]) {
    expect('POST', '/wallet/withdraw', { ...payoutDto, ...patch });
    await assert.rejects(api.requestPayout(50000, 'creator@upi', payoutBody.idempotencyKey), /withdrawal/i, 'Malformed payout confirmation stays unconfirmed');
  }
  expect('GET', '/wallet/withdrawals?page=1&limit=20', { items: [{ ...payoutDto, status: 'unknown' }], total: 1, page: 1, limit: 20 });
  await assert.rejects(api.payouts(), /withdrawal/i, 'History also validates returned payout records');
  finished();
  expect('POST', '/calls', { _id: 'call-id' }, body => assert.deepEqual(plain(body), { calleeId: 'host-id', kind: 'audio' }));
  assert.equal((await api.startCall('host-id', true)).callId, 'call-id');
  expect('POST', '/calls/call-id/end', {}); await api.declineCall('call-id');
  expect('POST', '/chats/host-id', {}, body => assert.deepEqual(plain(body), { text: 'Hello' })); assert.equal((await api.sendMessage('host-id', 'Hello')).reply, null);
  expect('POST', '/chats/host-id', {}, body => assert.deepEqual(plain(body), { text: 'Hello in our call', callId: 'accepted-call' })); await api.sendMessage('host-id', 'Hello in our call', 'accepted-call');
  expect('POST', '/chats/host-id', { _id: 'text-reply', senderId: 'member-id', text: 'Delivered words', reply: { id: 'question-1', senderId: 'host-id', text: 'Updated question', image: false, deleted: false } },
    body => assert.deepEqual(plain(body), { text: 'Original words', replyTo: 'question-1' }));
  assert.deepEqual(plain(await api.sendMessage('host-id', 'Original words', undefined, 'question-1')), {
    id: 'text-reply', text: 'Delivered words', reply: { id: 'question-1', mine: false, text: 'Updated question', image: false, deleted: false },
  }, 'Sending returns both moderated message text and the current server quote');
  expect('POST', '/chats/host-id', { _id: 'own-photo-reply', senderId: 'member-id', text: 'My photo', reply: { id: 'own-photo', senderId: 'member-id', text: '', image: true, deleted: false } },
    body => assert.deepEqual(plain(body), { text: 'My photo', callId: 'accepted-call', replyTo: 'own-photo' }));
  assert.deepEqual(plain((await api.sendMessage('host-id', 'My photo', 'accepted-call', 'own-photo')).reply), {
    id: 'own-photo', mine: true, text: '', image: true, deleted: false,
  }, 'A reply to the sender\'s own photo keeps its ownership and photo label');
  expect('POST', '/users/host-id/follow', { following: true }, body => assert.deepEqual(plain(body), { following: true })); assert.equal((await api.follow('host-id', true)).following, true);
  expect('POST', '/users/host-id/follow', {}); await assert.rejects(api.follow('host-id', true), /could not be confirmed/, 'Follow needs an explicit acknowledgement');

  const publicHost = { _id: 'host-id', name: 'Aster', role: 'host', hostStatus: 'approved', isPhoneVerified: true,
    bio: 'Live music and conversation', avatar: { url: 'https://cdn.example.test/avatar.jpg' }, coverUrl: 'https://cdn.example.test/cover.jpg',
    city: 'Pune', country: 'India', followers: 42, following: 3, isFollowing: true, level: 4, crown: false, createdAt: '2026-01-01T00:00:00.000Z',
    languages: ['English', 'Hindi'], interests: ['Music'], category: 'Music', callRateCoinsPerMinute: 35, isOnline: true, availableForCall: true, stream: null };
  expect('GET', '/users/host-id', { ...publicHost, lifetimeGiftDiamondUnits: 12_345_625_000 });
  const publicProfile = await api.publicProfile('host-id');
  assert.equal(publicProfile.id, 'host-id'); assert.equal(publicProfile.followingCount, 3); assert.equal(publicProfile.followers, 42); assert.equal(publicProfile.following, true);
  assert.equal(publicProfile.role, 'host'); assert.equal(publicProfile.serverRole, 'host'); assert.equal(publicProfile.verified, true);
  assert.deepEqual(publicParts(publicProfile), publicLocation, 'Public creator profiles retain city and country');
  assert.deepEqual(publicParts(adapters.publicProfileFrom({ ...publicHost, role: 'user', isVerifiedHost: false })), publicLocation, 'Public member profiles retain the same city and country');
  assert.equal(publicProfile.lifetimeGiftDiamondUnits, 12_345_625_000, 'Public gift Diamond units survive the native adapter exactly');
  assert.equal(publicProfile.joined, publicHost.createdAt); assert.equal(publicProfile.ratePerMin, 35); assert.equal(publicProfile.availableForCall, true);
  assert.deepEqual(plain(publicProfile.interests), ['Music']);
  assert.equal(adapters.publicProfileFrom({ ...publicHost, isVerifiedHost: false }).verified, false, 'Explicit server approval overrides legacy verification');
  assert.equal(adapters.publicProfileFrom({ ...publicHost, role: 'user', isVerifiedHost: true }).verified, false, 'A member never gains creator authority');
  assert.equal(adapters.publicProfileFrom({ ...publicHost, isVerifiedHost: true, isPhoneVerified: false, lifetimeGiftDiamondUnits: 0 }).lifetimeGiftDiamondUnits, 0);
  for (const profile of [
    publicHost,
    { ...publicHost, role: 'user', lifetimeGiftDiamondUnits: 12_000_000 },
    { ...publicHost, isVerifiedHost: false, lifetimeGiftDiamondUnits: 12_000_000 },
    ...[-1, 1.5, '12000000', Number.MAX_SAFE_INTEGER + 1].map(lifetimeGiftDiamondUnits => ({ ...publicHost, lifetimeGiftDiamondUnits })),
  ]) assert.equal(adapters.publicProfileFrom(profile).lifetimeGiftDiamondUnits, undefined, 'Missing, invalid or non-host totals are omitted');
  for (const invalid of [{ ...publicHost, followers: undefined }, { ...publicHost, following: -1 }, { ...publicHost, isFollowing: undefined }]) assert.throws(() => adapters.publicProfileFrom(invalid), /could not be loaded/, 'Missing counts never become invented zeroes');

  const rankedHost = { _id: '507f1f77bcf86cd799439011', name: 'Aster', avatar: publicHost.avatar, coins: 7250, rank: 1 };
  for (const period of ['daily', 'weekly', 'monthly']) {
    expect('GET', `/leaderboard/creators?period=${period}&limit=50&includeSamples=true`, { period, items: [rankedHost], total: 1 });
    assert.deepEqual(plain(await api.leaderboard(period)), { period, page: 1, total: 1,
      items: [{ id: rankedHost._id, name: rankedHost.name, avatarUrl: rankedHost.avatar.url, coins: 7250, rank: 1 }],
      sampleItems: [], sampleTotal: 0 });
  }
  const sampleHost = { _id: '507f1f77bcf86cd799439012', name: 'Aarti', avatar: { url: null }, coins: 850000, rank: 51, sample: true };
  const samplePage = { period: 'monthly', page: 2, items: [], total: 1, sampleItems: [sampleHost], sampleTotal: 51 };
  expect('GET', '/leaderboard/creators?period=monthly&limit=50&includeSamples=true&page=2', samplePage);
  assert.deepEqual(plain(await api.leaderboard('monthly', 2)), { period: 'monthly', page: 2, items: [], total: 1,
    sampleItems: [{ id: sampleHost._id, name: sampleHost.name, avatarUrl: '', coins: 850000, rank: 51, sample: true }], sampleTotal: 51 });
  await assert.rejects(api.leaderboard('monthly', 1001), /valid leaderboard page/);
  for (const row of [{ ...rankedHost, coins: undefined }, { ...rankedHost, coins: 0 }, { ...rankedHost, rank: undefined }, { ...rankedHost, _id: 'synthetic' }, sampleHost])
    assert.throws(() => adapters.leaderboardFrom({ period: 'daily', items: [row], total: 1 }, 'daily'), /leaderboard could not be loaded/);
  assert.throws(() => adapters.leaderboardFrom({ period: 'weekly', items: [], total: 0 }, 'daily'), /leaderboard could not be loaded/);
  for (const invalid of [{ ...samplePage, page: 1 }, { ...samplePage, page: undefined }, { ...samplePage, sampleTotal: 0 },
    { ...samplePage, sampleItems: undefined }, { ...samplePage, sampleItems: [{ ...sampleHost, sample: false }] }])
    assert.throws(() => adapters.leaderboardFrom(invalid, 'monthly', 2), /leaderboard could not be loaded/);
  expect('GET', '/users/different-id', publicHost); await assert.rejects(api.publicProfile('different-id'), /could not be loaded/, 'A mismatched target profile is refused');
  expect('GET', '/users/host-id/posts?page=2&limit=12', { items: [{ _id: 'post-id', kind: 'photo', mediaUrl: 'https://cdn.example.test/post.jpg', caption: 'A song for today' }], total: 13, page: 2, limit: 12 });
  const publicPosts = await api.publicPosts('host-id', 2);
  assert.equal(publicPosts.posts[0].caption, 'A song for today'); assert.equal(publicPosts.total, 13); assert.equal(publicPosts.page, 2);
  assert.throws(() => adapters.publicPostsFrom({ items: [], total: undefined, page: 1, limit: 12 }), /could not be loaded/);
  const mvpTarget = '507f1f77bcf86cd799439021', supporterA = '507f1f77bcf86cd799439022', supporterB = '507f1f77bcf86cd799439023';
  const mvpResponse = { id: mvpTarget, period: 'week', supporters: [
    { id: supporterA, name: 'Riya', avatarUrl: 'https://cdn.example.test/riya.jpg', coins: 12500, serverRole: 'user', isVerifiedHost: false },
    { id: supporterB, name: 'Kabir', avatarUrl: null, coins: 5300, serverRole: 'host', isVerifiedHost: true },
  ] };
  expect('GET', `/users/${mvpTarget}/mvps?period=week`, mvpResponse);
  const profileMvps = await api.profileMvps(mvpTarget, 'week');
  assert.deepEqual(plain(profileMvps), { id: mvpTarget, period: 'week', supporters: [
    { id: supporterA, name: 'Riya', avatarUrl: 'https://cdn.example.test/riya.jpg', coins: 12500, serverRole: 'user', verified: false },
    { id: supporterB, name: 'Kabir', avatarUrl: null, coins: 5300, serverRole: 'host', verified: true },
  ] }, 'Top supporters retain real coin totals and safe profile-routing authority');
  assert.deepEqual(plain(adapters.profileMvpsFrom({ id: mvpTarget, period: 'all', supporters: [{ id: supporterA, name: '', avatarUrl: null, coins: 1 }] }).supporters[0]),
    { id: supporterA, name: '', avatarUrl: null, coins: 1 }, 'Role and verification remain optional for an older server response');
  for (const invalid of [
    { ...mvpResponse, period: 'daily' },
    { ...mvpResponse, supporters: 'not-a-list' },
    { ...mvpResponse, supporters: [{ ...mvpResponse.supporters[0], coins: 0 }] },
    { ...mvpResponse, supporters: [{ ...mvpResponse.supporters[0], avatarUrl: 'javascript:alert(1)' }] },
    { ...mvpResponse, supporters: [{ ...mvpResponse.supporters[0], serverRole: 'admin' }] },
    { ...mvpResponse, supporters: [{ ...mvpResponse.supporters[0], isVerifiedHost: 'true' }] },
    { ...mvpResponse, supporters: [mvpResponse.supporters[0], mvpResponse.supporters[0]] },
    { ...mvpResponse, supporters: [...mvpResponse.supporters].reverse() },
  ]) assert.throws(() => adapters.profileMvpsFrom(invalid), /Top supporters could not be loaded/);
  expect('GET', `/users/${mvpTarget}/mvps?period=all`, { ...mvpResponse, id: supporterA, period: 'all' });
  await assert.rejects(api.profileMvps(mvpTarget, 'all'), /Top supporters could not be loaded/, 'A response for another profile is refused');
  expect('GET', `/users/${mvpTarget}/mvps?period=week`, null, undefined, { error: new ApiError('Route not found', 404) });
  assert.deepEqual(plain(await api.profileMvps(mvpTarget, 'week')), { id: mvpTarget, period: 'week', supporters: [] }, 'An older backend without the MVP route degrades to the truthful empty state');
  expect('GET', `/users/${mvpTarget}/mvps?period=week`, null, undefined, { error: new ApiError('User not found', 404) });
  await assert.rejects(api.profileMvps(mvpTarget, 'week'), /User not found/, 'A real inaccessible profile is never disguised as an empty ranking');
  await assert.rejects(api.profileMvps(mvpTarget, 'daily'), /valid top supporters period/);
  const pushPeer = '507f1f77bcf86cd799439012', pushCallId = '507f1f77bcf86cd799439013', pushPostId = '507f1f77bcf86cd799439014';
  const confirmedCall = { _id: pushCallId, callerId: 'member-id', calleeId: pushPeer, status: 'accepted', coinsPerMinute: 35, coinsCharged: 70 };
  for (const status of ['ringing','accepted','ended','declined','missed']) {
    expect('GET', `/calls/${pushCallId}`, { ...confirmedCall, status });
    assert.deepEqual(plain(await api.callState(pushCallId)), {callId:pushCallId,status,coins:70}, 'Authoritative call checks preserve every supported state');
  }
  expect('GET', `/calls/${pushCallId}`, { ...confirmedCall, kind:'audio' });
  assert.deepEqual(plain((await api.callState(pushCallId)).connection), { peerId:pushPeer,voice:true,rate:35 });
  expect('GET', `/calls/${pushCallId}`, { ...confirmedCall, callerId:pushPeer,calleeId:'member-id',kind:'audio' });
  assert.equal((await api.callState(pushCallId)).connection, undefined, 'Status polling does not auto-answer an incoming call');
  expect('GET', `/calls/${pushCallId}`, {...confirmedCall, callerId:{_id:pushPeer},calleeId:{id:'member-id'},status:'ended',coinsCharged:0,endReason:'out_of_coins'});
  assert.deepEqual(plain(await api.callState(pushCallId)), {callId:pushCallId,status:'ended',coins:0,reason:'out_of_coins'}, 'Either participant can reconcile an ended call, including a confirmed zero charge');
  for (const endReason of ['switch','host_unavailable']) {
    expect('GET', `/calls/${pushCallId}`, {...confirmedCall,status:'ended',endReason});
    assert.equal((await api.callState(pushCallId)).reason,endReason);
  }
  expect('GET', `/calls/${pushCallId}`, {...confirmedCall,status:'ended',coinsPerMinute:0,coinsCharged:999,endReason:'forged UI text'});
  assert.deepEqual(plain(await api.callState(pushCallId)), {callId:pushCallId,status:'ended'}, 'Free calls never invent a charge or expose unknown terminal copy');
  for (const coinsCharged of [-1,1.5,'70',undefined]) {
    expect('GET', `/calls/${pushCallId}`, {...confirmedCall,status:'ended',coinsCharged});
    assert.deepEqual(plain(await api.callState(pushCallId)), {callId:pushCallId,status:'ended'}, 'Invalid billing metadata cannot become a displayed charge');
  }
  for (const invalid of [null,[],{...confirmedCall,_id:'another-call'},{...confirmedCall,status:'unknown'},{...confirmedCall,status:['ended']},{...confirmedCall,callerId:'stranger',calleeId:pushPeer},{...confirmedCall,calleeId:undefined},{...confirmedCall,calleeId:'member-id'}]) {
    expect('GET', `/calls/${pushCallId}`, invalid);
    await assert.rejects(api.callState(pushCallId), /status could not be confirmed|unexpected response/, 'Unrelated or malformed snapshots cannot terminate the active call');
  }
  const stateOffline = new ApiError('Offline call state check',503);
  expect('GET', `/calls/${pushCallId}`, undefined, undefined, {error:stateOffline});
  await assert.rejects(api.callState(pushCallId), error=>error===stateOffline, 'A failed check stays uncertain instead of being converted into an ended call');
  expect('GET', `/calls/${pushCallId}`, {...confirmedCall,status:'ended'}, undefined, {run:()=>version++});
  await assert.rejects(api.callState(pushCallId), /sign-in changed/, 'A late snapshot from the previous account cannot affect a new session');
  expect('GET', '/auth/me', {user}); await api.me(true);
  const activeRing = { callId:pushCallId,recipientId:'507f1f77bcf86cd799439015',expiresAt:new Date(Date.now()+30000).toISOString(),
    from:{id:pushPeer,name:'Aster',avatarUrl:'https://cdn.example.test/avatar.jpg',city:'Pune',gender:'female'},voice:true,fromHost:true,rate:35,entryFee:5,feeHoldSeconds:30 };
  const beforeIncomingLookup=requests.length;
  expect('GET', `/calls/${pushCallId}/incoming`, activeRing);
  const notificationCall = await api.notificationCall(pushCallId);
  assert.deepEqual(plain(notificationCall),activeRing,'The one authenticated incoming-call response provides caller, recipient, kind, expiry and the actual price');
  assert.equal(requests.length-beforeIncomingLookup,1,'Opening a notification requires no separate account, active-call or caller-profile lookup');
  for(const changed of [{callId:'507f1f77bcf86cd799439099'},{recipientId:'bad-id'},{from:{...activeRing.from,id:'bad-id'}},{from:{...activeRing.from,name:''}},{from:{...activeRing.from,name:'x'.repeat(101)}},
    {expiresAt:new Date(0).toISOString()},{expiresAt:new Date(Date.now()+181000).toISOString()},{expiresAt:'tomorrow'},{voice:'audio'},{fromHost:1},
    {rate:-1},{rate:1.5},{rate:'35'},{entryFee:undefined},{entryFee:1_000_001},{feeHoldSeconds:null}]){
    expect('GET',`/calls/${pushCallId}/incoming`,{...activeRing,...changed});assert.equal(await api.notificationCall(pushCallId),null,'Wrong-target, expired, malformed identity and unsupported metadata cannot become incoming rings');
  }
  expect('GET',`/calls/${pushCallId}/incoming`,null);assert.equal(await api.notificationCall(pushCallId),null,'A call that stopped ringing before the lookup does not reopen');
  expect('GET',`/calls/${pushCallId}/incoming`,{...activeRing,from:{...activeRing.from,avatarUrl:'javascript:alert(1)'}});
  assert.equal((await api.notificationCall(pushCallId)).from.avatarUrl,'','An invalid optional caller image cannot enter a ringing screen');
  expect('GET', '/auth/me', { user: { ...user, id: activeRing.recipientId } }); await api.me(true);
  expect('GET', '/calls/incoming', { calls: [activeRing, activeRing, { ...activeRing, callId: 'bad-id' },
    { ...activeRing, callId: '507f1f77bcf86cd799439095', recipientId: '507f1f77bcf86cd799439096' },
    { ...activeRing, callId: '507f1f77bcf86cd799439097', expiresAt: new Date(0).toISOString() }] });
  assert.deepEqual(plain(await api.incomingCalls()), [activeRing], 'Incoming recovery rejects malformed, expired and other-owner rings and deduplicates current rings');
  expect('GET', '/calls/incoming', { calls: [] }); assert.deepEqual(plain(await api.incomingCalls()), []);
  expect('GET', '/calls/incoming', {}); await assert.rejects(api.incomingCalls(), /could not be checked/);
  expect('GET', '/calls/incoming', { calls: [activeRing] }, undefined, { run: () => version++ });
  await assert.rejects(api.incomingCalls(), /sign-in changed/, 'Retired incoming lists cannot leak to the next account');
  expect('GET',`/calls/${pushCallId}/incoming`,activeRing,undefined,{run:()=>version++});
  await assert.rejects(api.notificationCall(pushCallId),/sign-in changed/,'A response begun under an older account cannot become the next account’s incoming call');
  expect('GET','/auth/me',{user});await api.me(true);
  expect('GET', `/posts/${pushPostId}`, { _id: pushPostId, userId: pushPeer, kind: 'photo', mediaUrl: 'https://cdn.example.test/target.jpg', caption: 'Targeted post' });
  const notificationPost=await api.notificationPost(pushPostId);assert.equal(notificationPost.ownerId,pushPeer);assert.equal(notificationPost.post.id,pushPostId);
  finished();
  reset();
  await assert.rejects(api.sendGift('host-id','Rose',10), /No coins were spent/);
  assert.equal(requests.length, 0, 'Legacy money flows cannot debit or fake success');

  const creator = { _id: 'creator-id', name: 'Asha Live', avatar: { url: 'https://cdn.example.test/host.jpg' }, isVerifiedHost: true, isOnline: true, availableForCall: true, callRateCoinsPerMinute: 0,
    stream: { _id: 'stream-id', title: 'Acoustic night', category: 'Music', kind: 'video', viewers: 12 } };
  expect('GET', '/home?category=Music&page=2&limit=20', { items: [creator], stage: [creator], featured: creator, total: 21, page: 2, limit: 20, categories: ['Music'], broadcasterCount: 5, availableCount: 3, speedMatchEnabled: true, unreadNotifications: 4,
    bonus: { _id: 'mission-id', title: 'Creator bonus', target: 10, progress: 5, rewardCoins: 200, claimed: false } });
  const home = await api.home({ category: 'Music', page: 2 });
  assert.equal(home.hosts[0].ratePerMin, 0, 'Free calls must not invent a per-minute charge');
  assert.equal(home.hosts[0].stream.hostId, creator._id); assert.equal(home.hosts[0].verified, true);
  assert.equal(home.availableCount, 3); assert.equal(home.bonus.progress, 5); assert.equal(home.unreadCount, 4);
  expect('GET', '/home?mode=online&page=2&limit=20', { items: [{ ...creator, stream: null, availableForCall: false }], stage: [], featured: null, total: 21, page: 2, limit: 20 });
  const onlineHome = await api.home({ mode: 'online', page: 2 });
  assert.equal(onlineHome.total, 21); assert.equal(onlineHome.page, 2);
  assert.equal(onlineHome.hosts[0].online, true); assert.equal(onlineHome.hosts[0].availableForCall, false);
  assert.equal(onlineHome.hosts[0].live, false, 'Home eligibility is independent from call or streaming availability');
  expect('GET', '/home?mode=following&page=2&limit=20', { items: [creator], stage: [], featured: creator, total: 22, page: 2, limit: 20 });
  const followingHome = await api.home({ mode: 'following', page: 2 });
  assert.equal(followingHome.hosts[0].id, creator._id); assert.equal(followingHome.total, 22); assert.equal(followingHome.page, 2);
  expect('GET', '/home?mode=following&page=1&limit=20', { items: [], stage: [], featured: null, total: 0, page: 1, limit: 20 });
  const noFollows = await api.home({ mode: 'following', page: 1 });
  assert.deepEqual(plain(noFollows.hosts), []); assert.equal(noFollows.featured, null); assert.equal(noFollows.total, 0);
  expect('GET', '/home/match?category=Music', { host: creator });
  assert.equal((await api.matchHost('Music')).host.id, creator._id);
  expect('PATCH', '/safety', { onlineForCalls: false, allowRequests: false, showActivity: false, discoverable: true }, body => assert.deepEqual(plain(body), { onlineForCalls: false, allowRequests: false, showActivity: false, discoverable: true }));
  assert.deepEqual(plain(await api.setPresence(false, true)), { online: false, visible: true });
  expect('PATCH', '/safety', { allowRequests: false, showActivity: true, discoverable: true });
  assert.equal((await api.setPresence(true, true)).online, false, 'Presence acknowledges effective server permission, not the requested optimistic toggle');
  expect('GET', '/safety', { onlineForCalls: false, allowRequests: true, showActivity: true, discoverable: true });
  assert.equal((await api.presence()).online, false, 'An explicit saved Offline choice wins over legacy safety defaults');
  expect('GET', '/safety', { onlineForCalls: true, allowRequests: true, showActivity: true, discoverable: true });
  assert.equal((await api.presence()).online, true, 'Saved Online availability restores on app startup');
  const serverSettings = {
    profile: { id: 'member-id', name: 'Asha', bio: 'Acoustic music', city: 'Pune', languages: ['English', 'Hindi'], maskedPhone: '+91 ••••••3210', countryCode: '+91', isPhoneVerified: true, createdAt: chatAt, phone: '9876543210', role: 'host', isVerifiedHost: true },
    stats: { fans: 42, following: 8, giftsSent: 5, giftsReceived: 12, coinsSent: 300, coinsReceived: 950 },
    standing: { level: 4, crown: true },
    preferences: { pushNotifications: true, matchCategory: 'Music', appearance: 'system' },
    privacy: { discoverable: true, showActivity: false, allowRequests: false },
    categories: ['Music', 'Gaming'], capabilities: { pushNotifications: true, liveAlerts: false, interfaceLanguages: ['en'], currency: 'INR' },
  };
  expect('GET', '/account/settings', serverSettings);
  const settings = await api.profileSettings();
  assert.deepEqual(plain(settings.standing), { level: 4, crown: true }); assert.deepEqual(plain(adapters.profileSettingsFrom({ ...serverSettings, standing: undefined }).standing), { level: 0, crown: false }, 'An older server reports no level or crown rather than fabricated ones');
  assert.equal(settings.stats.fans, 42); assert.equal(settings.stats.coinsReceived, 950); assert.equal(settings.preferences.appearance, 'system');
  assert.equal(settings.profile.maskedPhone, '+91 ••••••3210'); assert.equal(settings.profile.countryCode, '+91'); assert.equal(settings.profile.isPhoneVerified, true);
  assert.equal(settings.capabilities.pushNotifications, true); assert.equal(settings.capabilities.nativePushRegistered, false, 'Server worker availability is not device push registration');
  assert.equal(settings.preferences.notificationPreferences.earningsAlerts,false,'Earning inspiration starts opt-in even for an older server');
  assert.equal(settings.preferences.notificationPreferences.quietHours.timeZone,'Asia/Kolkata');
  const granular={messages:false,earningsAlerts:true,quietHours:{enabled:true,startHour:21,endHour:7,timeZone:'UTC'}};
  assert.equal(adapters.profileSettingsFrom({...serverSettings,preferences:{...serverSettings.preferences,notificationPreferences:granular}}).preferences.notificationPreferences.messages,false);
  assert.throws(()=>adapters.profileSettingsFrom({...serverSettings,preferences:{...serverSettings.preferences,notificationPreferences:{calls:'false'}}}),/settings could not be loaded/);
  assert.equal(JSON.stringify(settings).includes('9876543210'), false, 'Only the masked phone may reach the settings WebView');
  assert.equal(settings.profile.role, undefined); assert.equal(settings.profile.isVerifiedHost, undefined, 'Settings summaries cannot grant host authority');
  assert.throws(() => adapters.profileSettingsFrom({ ...serverSettings, stats: {} }), /settings could not be loaded/, 'Missing statistics must not become fabricated zero values');
  expect('PATCH', '/account/settings', { ...serverSettings, preferences: { pushNotifications: false, matchCategory: null, appearance: 'light' } }, body => assert.deepEqual(plain(body), { pushNotifications: false, matchCategory: null, appearance: 'light', languages: ['English'], city: 'Delhi' }));
  assert.equal((await api.saveProfileSettings({ pushNotifications: false, matchCategory: null, appearance: 'light', languages: ['English'], city: 'Delhi' })).preferences.appearance, 'light');
  expect('PATCH', '/safety', { discoverable: false, showActivity: true, allowRequests: false }, body => {
    assert.deepEqual(plain(body), { discoverable: false }); assert.equal(body.allowRequests, undefined);
  });
  assert.deepEqual(plain(await api.savePrivacy({ discoverable: false })), { discoverable: false, showActivity: true, allowRequests: false });
  expect('GET', '/users/blocked?page=2&limit=20', { items: [{ _id: 'block-id', blockedId: { _id: 'blocked-id', name: 'Blocked account', avatar: { url: 'https://cdn.example.test/blocked.jpg' } } }], total: 23, page: 2, limit: 20 });
  const blocked = await api.blockedUsers(2); assert.equal(blocked.users[0].id, 'blocked-id'); assert.equal(blocked.users[0].avatarUrl, 'https://cdn.example.test/blocked.jpg'); assert.equal(blocked.total, 23); assert.equal(blocked.page, 2);
  expect('POST', '/users/blocked-id/block', {}, body => assert.deepEqual(plain(body), {})); await api.setBlocked('blocked-id', true);
  expect('DELETE', '/users/blocked-id/block', {}, body => assert.equal(body, undefined)); await api.setBlocked('blocked-id', false);
  expect('POST', '/notifications/read', {}, body => assert.deepEqual(plain(body), { ids: ['note-id'] }));
  expect('GET', '/notifications?limit=100', { items: [{ _id: 'note-id', title: 'From admin', body: 'Event tonight', read: true }] });
  assert.equal((await api.readNotifications(['note-id'])).items[0].read, true);
  const noteSince = '2026-10-01T00:00:00.000Z';
  expect('GET', `/notifications?limit=20&page=2&q=event%20%26%20music&status=unread&audience=personal&since=${encodeURIComponent(noteSince)}&sort=oldest`, {
    items: [{ _id: 'personal-note', userId: 'member-id', title: 'Event', body: 'A personal update', read: false, createdAt: noteSince }],
    total: 21, unreadCount: 25, totalCount: 40, page: 2, limit: 20,
  });
  const filteredNotes = await api.notifications({ page: 2, q: 'event & music', status: 'unread', audience: 'personal', since: noteSince, sort: 'oldest' });
  assert.deepEqual(plain(filteredNotes), { items: [{ id: 'personal-note', title: 'Event', body: 'A personal update', read: false, createdAt: noteSince, audience: 'personal', recipientId: 'member-id' }], total: 21, unreadCount: 25, totalCount: 40, page: 2, limit: 20, hasMore: false });
  const noticeActorId = '507f1f77bcf86cd799439091';
  const richNotice = { _id: 'rich-note', userId: 'member-id', category: 'gifts', event: 'gift.received', targetType: 'thread', targetId: noticeActorId, actorId: noticeActorId,
    actor: { id: noticeActorId, name: 'Asha', avatarUrl: 'https://cdn.example.test/asha.jpg' }, gift: { name: 'Rose', coverUrl: 'https://cdn.example.test/rose.png', emoji: '🌹', quantity: 2, coins: 50 } };
  expect('GET', '/notifications?limit=20&category=gifts', { items: [richNotice], total: 1, page: 1, limit: 20, filterCategory: 'gifts' });
  const richNotes = await api.notifications({ category: 'gifts' });
  assert.equal(richNotes.filterCategory, 'gifts'); assert.equal(richNotes.hasMore, false);
  assert.deepEqual(plain(richNotes.items[0].actor), richNotice.actor); assert.deepEqual(plain(richNotes.items[0].gift), richNotice.gift);
  assert.equal(richNotes.items[0].event, 'gift.received');
  const actionNotice = { ...richNotice, category: 'follows', event: 'profile.followed', targetType: 'creator', actions: { followBack: true, callBack: true, callKind: 'video' } };
  const noticeActions = note => {
    const actions = adapters.notificationsFrom({ items: [note] }, 'member-id').items[0]?.actions;
    return actions ? plain(actions) : undefined;
  };
  assert.deepEqual(noticeActions(actionNotice), { followBack: true }, 'Only the matching explicit action reaches the inbox');
  assert.deepEqual(noticeActions({ ...actionNotice, category: 'calls', event: 'call.missed', targetType: 'call' }), { callBack: true, callKind: 'video' });
  assert.deepEqual(noticeActions({ ...actionNotice, category: 'calls', event: 'call.missed', targetType: 'creator' }), { callBack: true, callKind: 'video' }, 'Canonical missed-call notices target the caller profile');
  assert.deepEqual(noticeActions({ ...actionNotice, category: 'calls', event: 'call.incoming', targetType: 'call' }), { callBack: true, callKind: 'video' }, 'A verified terminal incoming call retains its callback action');
  assert.equal(noticeActions({ ...actionNotice, category: 'calls', event: 'call.incoming', targetType: 'call', actions: undefined }), undefined, 'An incoming event or expired timestamp alone cannot authorize a callback');
  for (const actions of [undefined, { followBack: 'true' }, { followBack: 1 }, { callBack: true, callKind: 'invalid' }]) {
    assert.equal(noticeActions({ ...actionNotice, actions }), undefined, 'Legacy or malformed action metadata cannot create a CTA');
  }
  for (const patch of [{ category: 'gifts', event: 'gift.received' }, { actorId: undefined }, { userId: null }, { actorId: 'member-id' }, { userId: 'other-id' }]) {
    assert.equal(noticeActions({ ...actionNotice, ...patch }), undefined, 'Unrelated, actorless, self or foreign notices cannot add an action');
  }
  assert.equal(noticeActions({ ...actionNotice, category: 'calls', event: 'call.missed', targetType: 'call', actions: { callBack: true, callKind: 'invalid' } }), undefined, 'Call kind is validated before offering a callback');
  const unsafeNote = adapters.notificationsFrom({ items: [{ ...richNotice, actor: { ...richNotice.actor, avatarUrl: 'javascript:alert(1)' }, gift: { ...richNotice.gift, coverUrl: 'https://user:pass@example.test/image' } }] }).items[0];
  assert.equal(unsafeNote.actor.avatarUrl, ''); assert.equal(unsafeNote.gift.coverUrl, '', 'Unsafe image metadata never reaches the WebView');
  const foreignActorNote = adapters.notificationsFrom({ items: [{ ...richNotice, actor: { ...richNotice.actor, id: '507f1f77bcf86cd799439099' }, gift: { ...richNotice.gift, quantity: -1 } }] }).items[0];
  assert.equal(foreignActorNote.actor, undefined); assert.equal(foreignActorNote.gift, undefined, 'Malformed optional presentation metadata does not remove the real notice');
  const hiddenPage = adapters.notificationsFrom({ items: [{ _id: 'hidden-note', userId: 'other-id', category: 'gifts' }], total: 21, page: 1, limit: 20 }, 'member-id');
  assert.equal(hiddenPage.items.length, 0); assert.equal(hiddenPage.hasMore, true, 'A discarded page preserves its server pagination cursor');
  assert.equal(hiddenPage.filterCategory, undefined, 'Legacy API responses do not claim category filtering support');
  assert.equal(adapters.notificationsFrom({ items: [{ _id: 'global-note', userId: null }] }).items[0].audience, 'announcements');
  const guardedNotes = adapters.notificationsFrom({ items: [
    { _id: 'own-like', userId: 'member-id', recipientId: 'member-id', category: 'likes', title: 'Liked', read: false },
    { _id: 'own-follow', userId: 'member-id', category: 'follows', title: 'Followed', read: false },
    { _id: 'own-gift', userId: 'member-id', category: 'gifts', title: 'Gift with 5K Coins', read: true },
    { _id: 'chat-message', userId: 'member-id', category: 'messages', event: 'message.new', title: 'Private message', read: false },
    { _id: 'foreign-like', userId: 'another-account', category: 'likes', title: 'Not mine', read: false },
    { _id: 'conflicting-owner', userId: 'member-id', recipientId: 'another-account', category: 'calls', title: 'Conflicting', read: false },
    { _id: 'ownerless-comment', userId: null, category: 'comments', title: 'Ownerless activity', read: false },
  ], total: 7, totalCount: 7, unreadCount: 6 }, 'member-id');
  assert.deepEqual(plain(guardedNotes.items.map(note => [note.id, note.category, note.recipientId])), [
    ['own-like', 'likes', 'member-id'], ['own-follow', 'follows', 'member-id'], ['own-gift', 'gifts', 'member-id'],
  ], 'Only this account activity reaches the notification UI');
  assert.deepEqual({ total: guardedNotes.total, totalCount: guardedNotes.totalCount, unreadCount: guardedNotes.unreadCount }, { total: 3, totalCount: 3, unreadCount: 2 }, 'Hidden chat and foreign rows do not affect client totals');
  const noteBefore = '2026-10-02T00:00:00.000Z';
  expect('GET', `/notifications?limit=20&since=${encodeURIComponent(noteSince)}&before=${encodeURIComponent(noteBefore)}`, { items: [], total: 0, totalCount: 40, unreadCount: 25, page: 1, limit: 20 });
  assert.equal((await api.notifications({ since: noteSince, before: noteBefore })).items.length, 0, 'A bounded date tab sends its inclusive start and exclusive end to the API');
  expect('GET', `/notifications?limit=20&before=${encodeURIComponent(noteSince)}`, { items: [], total: 0, totalCount: 40, unreadCount: 25, page: 1, limit: 20 });
  await api.notifications({ before: noteSince });
  for (const input of [{ ids: ['note-id'], read: false }, { all: true, read: true }]) {
    expect('POST', '/notifications/read', { count: 1, unreadCount: 3, totalCount: 5 }, body => assert.deepEqual(plain(body), input));
    assert.deepEqual(plain(await api.updateNotificationRead(input)), { count: 1, unreadCount: 3, totalCount: 5 });
  }
  for (const response of [{}, { count: 1, unreadCount: -1, totalCount: 5 }, { count: 1, unreadCount: 6, totalCount: 5 }]) assert.throws(() => adapters.notificationReadFrom(response), /notification status could not be confirmed/);
  const giftId = '0123456789abcdef01234567', packId = '1123456789abcdef01234567';
  expect('GET', '/gifts?limit=100', { items: [{ _id: giftId, name: 'Rose', emoji: 'rose', coins: 25 }] });
  expect('GET', '/coins/packs', { items: [{ _id: packId, name: 'Starter', coins: 100, pricePaise: 9900, bonusPercent: 100, badge: 'hot' }], paymentsAvailable: true });
  const catalog = await api.catalog(); assert.equal(catalog.gifts[0].id, giftId); assert.equal(catalog.packs[0].pricePaise, 9900); assert.equal(catalog.paymentsAvailable, true);
  assert.equal(catalog.packs[0].bonusPercent,100,'The catalog retains an authoritative purchase bonus');
  assert.equal(catalog.packs[0].badge,'hot','The catalog retains a supported promotion badge');
  const giftPage = Array.from({length:100},(_,index)=>({_id:(index+1).toString(16).padStart(24,'0'),name:`Gift ${index+1}`,coins:index}));
  const lastGift={_id:'f'.repeat(24),name:'Last active gift',coins:999,media:{url:'https://cdn.example.test/last.webm',coverUrl:'https://cdn.example.test/last.webp',durationMs:5200}};
  const catalogSessionVersion=version;
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[],paymentsAvailable:false});
  expect('GET','/gifts?limit=100&page=2',{items:[giftPage[99],lastGift],page:2,limit:100});
  const completeCatalog=await api.catalog();
  assert.equal(completeCatalog.gifts.length,101,'All active gifts beyond the first100 are retained and overlapping IDs appear once');
  assert.equal(completeCatalog.gifts.at(-1).coverUrl,lastGift.media.coverUrl);assert.equal(completeCatalog.gifts.at(-1).durationMs,5200);
  finished();
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=100&page=2',{items:[],page:2,limit:100});
  assert.equal((await api.catalog()).gifts.length,100,'An exactly full catalog reads the empty terminal page');finished();
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=100&page=2',undefined,undefined,{error:new ApiError('Catalog connection lost',503)});
  await assert.rejects(api.catalog(),/Catalog connection lost/,'A later page failure never delivers the first page as the complete catalog');finished();
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=100&page=2',{items:giftPage,page:2,limit:100});
  await assert.rejects(api.catalog(),/catalog could not be loaded completely/,'A repeated full page cannot loop or masquerade as completion');finished();
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=100&page=2',{items:[lastGift],page:1,limit:100});
  await assert.rejects(api.catalog(),/catalog could not be loaded completely/,'A server that ignores page2 is rejected');finished();
  expect('GET','/gifts?limit=100',{items:giftPage,page:1,limit:100});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=100&page=2',{items:giftPage,page:2,limit:100},undefined,{run:()=>version++});
  await assert.rejects(api.catalog(),/sign-in changed/,'A session change retires the entire catalog and stops further paging');finished();
  version=catalogSessionVersion; // Restore the surrounding fixture's authenticated account.
  expect('GET','/gifts?limit=100',{items:giftPage.slice(0,20),page:1,limit:20});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=20&page=2',{items:[lastGift],page:2,limit:20});
  assert.equal((await api.catalog()).gifts.length,21,'Older servers that cap their page size are followed using the returned limit');finished();
  expect('GET','/gifts?limit=100',{items:giftPage.slice(0,20),page:1,limit:20});
  expect('GET','/coins/packs',{items:[]});
  expect('GET','/gifts?limit=20&page=2',{items:[lastGift],page:2,limit:100});
  await assert.rejects(api.catalog(),/catalog could not be loaded completely/,'A changed page size cannot silently skip gifts21–100');finished();
  for(const bonusPercent of [1,125,1000])assert.equal(adapters.catalogFrom({items:[]},{items:[{_id:packId,name:'Pack',coins:200,pricePaise:9899,bonusPercent}]}).packs[0].bonusPercent,bonusPercent,'Bounded positive integer bonus metadata is retained');
  for(const badge of ['hot','popular'])assert.equal(adapters.catalogFrom({items:[]},{items:[{_id:packId,name:'Pack',coins:200,pricePaise:9899,badge}]}).packs[0].badge,badge);
  for(const metadata of [{bonusPercent:0},{bonusPercent:-1},{bonusPercent:1001},{bonusPercent:12.5},{bonusPercent:'150'},{bonusPercent:null},{badge:'featured'},{badge:'<img src=x onerror=alert(1)>'},{badge:100}]){
    const pack=adapters.catalogFrom({items:[]},{items:[{_id:packId,name:'Pack',coins:200,pricePaise:9899,...metadata}]}).packs[0];
    assert.equal(pack.bonusPercent,undefined,'Invalid promotional percentages are omitted, not coerced into claims');
    assert.equal(pack.badge,undefined,'Unsupported or injected badges are omitted');
  }
  const ordinaryPack=adapters.catalogFrom({items:[]},{items:[{_id:packId,name:'Starter',coins:200,pricePaise:9899}]}).packs[0];
  assert.equal(ordinaryPack.bonusPercent,undefined,'An ordinary catalog pack receives no invented bonus');
  assert.equal(ordinaryPack.badge,undefined,'An ordinary catalog pack receives no invented popularity badge');
  expect('POST', '/gifts/send', { _id: 'transfer-id', coins: 25 }, body => { assert.deepEqual(plain(body), { recipientId: 'creator-id', giftId, quantity: 1, streamId: 'stream-id', idempotencyKey: 'gift-attempt-1' }); assert.equal(body.coins, undefined, 'Price must come from the server catalog'); });
  assert.deepEqual(plain(await api.sendGift('creator-id', giftId, 1, undefined, 'stream-id', 'gift-attempt-1')), { id: 'transfer-id', coins: 25 }, 'A committed gift returns its server receipt without depending on a second network request');
  const scopedGiftCall='507f1f77bcf86cd799439099';
  expect('POST','/gifts/send',{_id:'scoped-transfer',coins:25,callId:scopedGiftCall,createdAt:chatAt},body=>assert.deepEqual(plain(body),{recipientId:'creator-id',giftId,quantity:1,callId:scopedGiftCall,idempotencyKey:'call-gift-attempt'}));
  assert.deepEqual(plain(await api.sendGift('creator-id',giftId,999999,scopedGiftCall,undefined,'call-gift-attempt')),{id:'scoped-transfer',coins:25,callId:scopedGiftCall,scope:'call',createdAt:chatAt},'The request and committed receipt retain exact call identity without trusting client price');
  const chatGift = { giftId, transferId: 'direct-transfer', name: 'Golden Rose', emoji: 'rose', mediaUrl: 'https://cdn.example.test/gifts/golden-rose.svg', coins: 25, quantity: 1 };
  const giftMessage = { _id: 'direct-gift-message', senderId: 'member-id', recipientId: 'creator-id', text: '', kind: 'gift', gift: chatGift, sequence: 15, createdAt: chatAt, automated: false };
  const normalizedGift = adapters.messageFrom(giftMessage, 'member-id');
  const timedGiftMessage = { ...giftMessage, gift: { ...chatGift, durationMs: 6400 } };
  const timedGift = adapters.messageFrom(timedGiftMessage, 'member-id');
  assert.equal(timedGift.gift.durationMs, 6400); assert.equal(timedGift.durationMs, undefined, 'Animation timing stays inside the gift snapshot, separate from voice duration');
  const timedCatalog = adapters.catalogFrom({ items: [{ _id: giftId, name: 'Golden Rose', coins: 25, media: { url: chatGift.mediaUrl, durationMs: 6400 } }] }, { items: [] });
  assert.equal(timedCatalog.gifts[0].durationMs, 6400, 'Catalog gifts retain the original media timing');
  const giftCover='https://cdn.example.test/gift-cover.webp';
  assert.equal(adapters.catalogFrom({items:[{_id:giftId,coins:25,media:{url:chatGift.mediaUrl,coverUrl:giftCover}}]},{items:[]}).gifts[0].coverUrl,giftCover,'Catalog posters remain separate from original animation URLs');
  const coveredGift=adapters.chatGiftFrom({...chatGift,coverUrl:giftCover});
  assert.equal(coveredGift.coverUrl,giftCover);assert.equal(coveredGift.mediaUrl,chatGift.mediaUrl,'Receipt posters never replace authoritative animation bytes');
  for(const coverUrl of ['javascript:alert(1)','http://cdn.example.test/x.webp','https://user:password@cdn.example.test/x.webp','https://cdn.example.test/"unsafe.webp'])assert.equal(Object.hasOwn(adapters.chatGiftFrom({...chatGift,coverUrl}),'coverUrl'),false,'Unsafe receipt posters are omitted');
  assert.equal(Object.hasOwn(adapters.messageFrom(giftMessage, 'member-id').gift, 'durationMs'), false, 'Legacy snapshots do not receive invented timing');
  for (const durationMs of [-1, 1.5, Infinity, NaN, '6400', null, true]) {
    assert.equal(Object.hasOwn(adapters.messageFrom({ ...giftMessage, gift: { ...chatGift, durationMs } }, 'member-id').gift, 'durationMs'), false);
    assert.equal(Object.hasOwn(adapters.catalogFrom({ items: [{ _id: giftId, coins: 25, media: { durationMs } }] }, { items: [] }).gifts[0], 'durationMs'), false);
  }
  assert.equal(adapters.chatGiftFrom({ ...chatGift, durationMs: 0 }).durationMs, 0, 'Zero metadata remains explicit for the playback layer to handle');
  assert.equal(normalizedGift.kind, 'gift'); assert.equal(normalizedGift.mine, true); assert.equal(normalizedGift.sequence, 15); assert.deepEqual(plain(normalizedGift.gift), chatGift);
  assert.equal(adapters.messageFrom(giftMessage, 'creator-id').mine, false, 'The same durable receipt is incoming for its actual recipient');
  assert.equal(adapters.messageFrom({ ...giftMessage, gift: { ...chatGift, mediaUrl: 'javascript:alert(1)' } }, 'member-id').gift.mediaUrl, '', 'Unsafe gift artwork is never rendered, while the genuine receipt amount stays intact');
  assert.equal(adapters.messageFrom({ ...giftMessage, gift: { ...chatGift, coins: '25000' } }, 'member-id').gift, undefined, 'Invalid historical prices receive no fabricated replacement');
  const anchoredGift = { ...giftMessage, _id: 'historical-gift', sequence: undefined, orderAfterSequence: 15 };
  const giftHistory = adapters.messagesFrom({ items: [{ _id: 'human-after-gift', sequence: 16, createdAt: chatAt }, anchoredGift, giftMessage] }, 'member-id').messages;
  assert.deepEqual(plain(giftHistory.map(row => row.id)), ['direct-gift-message', 'historical-gift', 'human-after-gift'], 'Backfilled gift receipts keep their server sequence anchor');
  const giftPreview = adapters.chatsFrom({ items: [{ participants: [{ _id: 'creator-id', name: 'Creator' }], lastMessage: anchoredGift }] }, 'member-id').chats[0];
  assert.equal(giftPreview.lastKind, 'gift'); assert.equal(giftPreview.last, 'Golden Rose'); assert.equal(giftPreview.lastOrderAfterSequence, 15);
  expect('POST', '/gifts/send', { _id: 'direct-transfer', coins: 25, message: giftMessage }, body => assert.equal(body.coins, undefined));
  assert.deepEqual(plain((await api.sendGift('creator-id', giftId, 999999, undefined, undefined, 'direct-gift-attempt')).message), plain(normalizedGift), 'Gift confirmations expose the committed message instead of reconstructing a bubble from the current catalog');
  expect('POST', '/gifts/send', { _id: 'direct-transfer', coins: 25, message: giftMessage });
  assert.equal((await api.sendGift('creator-id', giftId, 999999, undefined, undefined, 'direct-gift-attempt')).message.id, 'direct-gift-message', 'A replay returns the same canonical message ID');
  expect('POST', '/gifts/send', { _id: 'stream-transfer', coins: 25, message: null });
  assert.equal((await api.sendGift('creator-id', giftId, 1, undefined, 'stream-id', 'stream-gift-attempt')).message, null, 'Stream gifts do not create direct-chat receipts');
  expect('POST', '/gifts/send', { _id: 'direct-transfer', giftId, coins: 25, quantity: 1, message: timedGiftMessage });
  const timedReceipt = await api.sendGift('creator-id', giftId, 1, undefined, undefined, 'timed-gift-attempt');
  assert.equal(timedReceipt.message.gift.durationMs, 6400); assert.equal(timedReceipt.giftDetails.durationMs, 6400); assert.equal(timedReceipt.giftDetails.transferId, 'direct-transfer');
  expect('POST', '/gifts/send', { _id: 'stream-transfer', giftId, coins: 25, quantity: 1, giftSnapshot: { name: chatGift.name, emoji: chatGift.emoji, mediaUrl: chatGift.mediaUrl, durationMs: 6400 }, message: null });
  const timedStreamReceipt = await api.sendGift('creator-id', giftId, 1, undefined, 'stream-id', 'timed-stream-attempt');
  assert.equal(timedStreamReceipt.giftDetails.durationMs, 6400, 'Stream confirmations retain transfer timing even without a direct-chat message');
  const freeGift = { ...chatGift, transferId: 'free-transfer', coins: 0, durationMs: 6400 };
  const freeMessage = { ...giftMessage, _id: 'free-gift-message', gift: freeGift };
  const freeCatalog = adapters.catalogFrom({ items: [{ _id: giftId, name: 'Free Rose', coins: 0, media: { url: chatGift.mediaUrl, durationMs: 6400 } }, ...[-1, 1.5, '0', null, undefined, NaN, Infinity].map(coins => ({ _id: 'invalid-price', name: 'Malformed gift', coins }))] }, { items: [] });
  assert.equal(freeCatalog.gifts.length, 1, 'Invalid or missing prices never turn into free catalog gifts');
  assert.equal(freeCatalog.gifts[0].coins, 0); assert.equal(freeCatalog.gifts[0].durationMs, 6400);
  assert.equal(adapters.messageFrom(freeMessage, 'member-id').gift.coins, 0, 'Historical zero-cost gifts remain zero rather than falling back to a paid catalog price');
  const beforeFreeRequests = requests.length;
  expect('POST', '/gifts/send', { _id: 'free-transfer', giftId, coins: 0, quantity: 1, message: freeMessage }, body => assert.deepEqual(plain(body), { recipientId: 'creator-id', giftId, quantity: 1, idempotencyKey: 'free-gift-attempt' }));
  const freeReceipt = await api.sendGift('creator-id', giftId, 0, undefined, undefined, 'free-gift-attempt');
  assert.equal(freeReceipt.coins, 0); assert.equal(freeReceipt.message.gift.coins, 0); assert.equal(freeReceipt.giftDetails.coins, 0); assert.equal(freeReceipt.giftDetails.durationMs, 6400);
  assert.equal(requests.length - beforeFreeRequests, 1, 'A free gift requires no balance lookup or wallet side effect');
  expect('POST', '/gifts/send', { _id: 'paid-transfer', coins: 25 }, body => assert.equal(body.coins, undefined));
  assert.equal((await api.sendGift('creator-id', giftId, 0, undefined, undefined, 'paid-gift-client-zero')).coins, 25, 'Forged zero client metadata never changes the server price of a paid gift');
  expect('POST', '/gifts/send', { _id: 'invalid-free', coins: '0' });
  await assert.rejects(api.sendGift('creator-id', giftId, 0, undefined, undefined, 'invalid-zero-receipt'), /confirmation could not be read/);
  expect('POST', '/gifts/send', {});
  await assert.rejects(api.sendGift('creator-id', giftId, 1, undefined, undefined, 'gift-attempt-2'), /confirmation could not be read/, 'Malformed confirmation remains retryable with the same key');
  expect('POST', '/missions/mission-id/claim', {}); expect('GET', '/wallet', { coins: 275, earningsPaise: 0 });
  assert.equal((await api.claimAward('mission-id')).coins, 275);
  expect('POST', '/coins/purchase', { _id: 'purchase-id', merchantOrderId: 'binzolive_order', status: 'created', paymentUrl: 'https://checkout.example.test/pay', packId, coins: 100, amountPaise: 9900, payableAmountPaise: 10000, expiresAt: '2026-10-20T12:00:00.000Z', idempotencyKey: 'payment-attempt-1' }, body => assert.deepEqual(plain(body), { packId, idempotencyKey: 'payment-attempt-1' }));
  const checkout = await api.checkout(packId, 'payment-attempt-1');
  assert.equal(checkout.status, 'PENDING'); assert.equal(checkout.packId, packId); assert.equal(checkout.coins, 100); assert.equal(checkout.amountPaise, 9900); assert.equal(checkout.payableAmountPaise, 10000); assert.equal(checkout.idempotencyKey, 'payment-attempt-1'); assert.equal(checkout.expiresAt, '2026-10-20T12:00:00.000Z');
  const route = { route: 'UPI_INTENT', pageStyle: 'INTENT', upiIntent: true, takingPayments: true, currency: 'INR' };
  const routes = { mode: 'SINGLE', routeChoice: true, routes: [route, { ...route, route: 'DISABLED', takingPayments: false }, { ...route, route: 'USD_METHOD', currency: 'USD' }] };
  expect('GET', '/payments/routes', routes);
  assert.deepEqual(plain(await api.paymentRoutes()), { mode: 'SINGLE', routeChoice: true, routes: [route] }, 'Only enabled INR routes reach the selector');
  assert.equal(adapters.paymentRoutesFrom({ mode: 'ROTATION', routeChoice: false, routes: [route] }).routeChoice, false, 'Rotation can expose route metadata without offering manual selection');
  for (const invalid of [{ ...routes, mode: 'random' }, { ...routes, routeChoice: 'true' }, { ...routes, routes: [route, route] }, ...[
    { route: 'https://evil.test' }, { pageStyle: '<script>' }, { upiIntent: 1 }, { takingPayments: 'true' }, { currency: null },
  ].map(patch => ({ ...routes, routes: [{ ...route, ...patch }] }))]) assert.throws(() => adapters.paymentRoutesFrom(invalid), /Payment methods/);
  const routedOrder = { _id: 'routed-purchase', merchantOrderId: 'routed_order', status: 'pending', requestedRoute: 'UPI_INTENT', route: 'UPI_INTENT', pageStyle: 'INTENT', currency: 'INR' };
  expect('POST', '/coins/purchase', routedOrder, body => assert.deepEqual(plain(body), { packId, idempotencyKey: 'routed-attempt-1', route: 'UPI_INTENT' }));
  const routedCheckout = await api.checkout(packId, 'routed-attempt-1', 'UPI_INTENT');
  assert.equal(routedCheckout.requestedRoute, 'UPI_INTENT'); assert.equal(routedCheckout.pageStyle, 'INTENT'); assert.equal(routedCheckout.currency, 'INR');
  expect('POST', '/themes/premium/purchase', { ...routedOrder, kind: 'premium' }, body => assert.deepEqual(plain(body), { idempotencyKey: 'premium-route-1', route: 'UPI_INTENT' }));
  assert.equal((await api.checkoutPremium('premium-route-1', 'UPI_INTENT')).route, 'UPI_INTENT');
  expect('POST', '/coins/purchase', { ...routedOrder, requestedRoute: undefined }, body => assert.deepEqual(plain(body), { packId, idempotencyKey: 'automatic-route-1' }));
  const automaticCheckout = await api.checkout(packId, 'automatic-route-1');
  assert.equal(automaticCheckout.requestedRoute, undefined, 'A provider-selected route never becomes a manually requested route'); assert.equal(automaticCheckout.route, 'UPI_INTENT');
  const requestsBeforeInvalidRoutes = requests.length;
  assert.equal(adapters.validPaymentRoute('upi-intent_2'), true, 'Provider route tokens need not be uppercase');
  for (const invalid of ['', 'upi route', '../UPI', 'A'.repeat(101)]) {
    await assert.rejects(api.checkout(packId, 'valid-attempt-1', invalid), /valid payment method/);
    await assert.rejects(api.checkoutPremium('valid-attempt-1', invalid), /valid payment method/);
  }
  assert.equal(requests.length, requestsBeforeInvalidRoutes, 'Malformed methods never reach checkout HTTP calls');
  for (const paymentUrl of ['https://user:secret@checkout.example.test/pay', 'https://checkout.example.test\n.evil.test/pay', 'http://checkout.example.test/pay', 'javascript:steal()']) assert.throws(() => adapters.purchaseFrom({ paymentUrl }), /secure payment/);
  for (const patch of [{ requestedRoute: '../UPI' }, { route: 'UPI<>' }, { pageStyle: 'x'.repeat(101) }, { currency: 'USD' }]) assert.throws(() => adapters.purchaseFrom({ ...routedOrder, ...patch }), /payment method|currency/);
  const upiQuery = '?pa=merchant%40upi&am=99.37&cu=INR&tr=940221062886';
  const upiIntent = 'upi://pay' + upiQuery;
  const jsonOrder = { ...routedOrder, kind: 'coins', status: 'created', currency: 'INR', payableAmountPaise: 9937, upiIntent,
    upiIntentRouting: { generic: upiIntent, apps: {
      phonepe: { android: 'phonepe://native?id=p2ppayment&data=Zml4dHVyZQ%3D%3D', ios: 'phonepe://upi/pay' + upiQuery },
      paytm: { android: 'paytmmp://cash_wallet' + upiQuery, ios: 'paytmmp://cash_wallet' + upiQuery.replace('99.37','99.38') },
      gpay: { android: 'intent://upi/pay' + upiQuery },
    } } };
  const parsedIntent = adapters.purchaseFrom(jsonOrder);
  assert.equal(parsedIntent.upiIntent, upiIntent);
  assert.deepEqual(plain(parsedIntent.upiIntentRouting.apps), { phonepe: jsonOrder.upiIntentRouting.apps.phonepe,
    paytm: { android: jsonOrder.upiIntentRouting.apps.paytm.android } });
  const verapayIntent = 'upi://pay?pa=merchant%40upi&pn=Merchant&am=99.37&tr=redacted-ref&tn=Coin%20recharge&mc=0000&mam=99.37&mode=02';
  const verapayOrder = { ...jsonOrder, route: 'VERAPAY', pageStyle: 'JSON', upiIntent: verapayIntent, upiIntentRouting: undefined };
  assert.equal(adapters.purchaseFrom(verapayOrder).upiIntent, verapayIntent, 'The actual PayPlus VERAPAY JSON shape preserves its generic link without cu');
  for (const patch of [{ route: 'LOCAL_UPI' }, { pageStyle: 'DEFAULT' }, { currency: undefined },
    ...['', 'USD'].map(unit => ({ upiIntent: verapayIntent + '&cu=' + unit })), { upiIntent: verapayIntent + '&CU=INR' },
    { upiIntent: verapayIntent.replace('mam=99.37', 'mam=29.37') }]) {
    assert.equal(adapters.purchaseFrom({ ...verapayOrder, ...patch }).upiIntent, undefined);
  }
  for (const patch of [{ isIntentSupported: false }, { payableAmountPaise: 10000 }, { status: 'paid' }, { kind: 'premium' },
    { upiIntent: upiIntent + '&am=10.00' }, { upiIntent: upiIntent.replace('upi://pay', 'javascript:pay') }]) {
    assert.equal(adapters.purchaseFrom({ ...jsonOrder, ...patch }).upiIntent, undefined, 'Only a pending coin order may expose its exact quoted intent');
  }
  expect('POST', '/coins/purchase/verify', { _id: 'purchase-id', merchantOrderId: 'binzolive_order', status: 'paid' });
  assert.equal((await api.verifyPurchase('binzolive_order')).status, 'SUCCESS');
  assert.throws(() => adapters.purchaseFrom({ paymentUrl: 'javascript:steal()' }), /secure payment/);
  const themeId = '000000000000000000000001';
  const theme = { _id: themeId, slug: 'primary', name: 'Primary', description: 'Free primary theme', active: true, isPremium: false, isDefault: true, sortOrder: 0, mode: 'dark',
    colors: { background: '#101012', surface: '#202022', surfaceElevated: '#303033', text: '#ffffff', textMuted: '#bbbbbb', primary: '#aa0055', primaryContrast: '#ffffff', secondary: '#aa1155', border: '#555555', success: '#006622', danger: '#bb0000' },
    typography: { fontFamily: 'system', fontScale: 1, fontWeight: '400', headingWeight: '700' } };
  const themes = { items: [theme], selectedThemeId: themeId, premium: { active: false, pricePaise: 29900, currency: 'INR', paymentsAvailable: true, purchaseType: 'lifetime' } };
  expect('GET', '/themes', themes);
  const appearance = await api.themes(); assert.equal(appearance.items[0].id, themeId); assert.equal(appearance.items[0]._id, undefined); assert.equal(appearance.premium.active, false);
  expect('PATCH', '/themes/preference', themes, body => assert.deepEqual(plain(body), { themeId })); await api.selectTheme(themeId);
  for (const unsafe of [
    { ...theme, colors: { ...theme.colors, background: 'url(https://evil.test)' } },
    { ...theme, typography: { ...theme.typography, fontFamily: 'injected' } },
    { ...theme, typography: { ...theme.typography, fontScale: 99 } },
  ]) assert.throws(() => adapters.themesFrom({ ...themes, items: [unsafe] }), /theme/);
  assert.throws(() => adapters.themesFrom({ ...themes, items: [{ ...theme, isPremium: true }] }), /confirmed/);
  expect('POST', '/themes/premium/purchase', { _id: 'premium-purchase', merchantOrderId: 'premium_order', kind: 'premium', status: 'pending' }, body => assert.deepEqual(plain(body), { idempotencyKey: 'premium-attempt-1' }));
  assert.equal((await api.checkoutPremium('premium-attempt-1')).kind, 'premium');
  expect('POST', '/themes/premium/verify', { _id: 'premium-purchase', merchantOrderId: 'premium_order', kind: 'premium', status: 'reverted' }, body => assert.deepEqual(plain(body), { merchantOrderId: 'premium_order' }));
  assert.equal((await api.verifyPremium('premium_order')).status, 'REVERTED');
  const transactions = adapters.transactionsFrom({ items: [
    { type: 'purchase', coins: 0, amountPaise: 19950, description: 'Lifetime premium themes' },
    { type: 'purchase_reversal', coins: 0, amountPaise: -19950, description: 'Premium payment reversed' },
    { type: 'purchase', coins: 100, amountPaise: 9900 },
    { type: 'purchase_reversal', coins: -100, amountPaise: -9900 },
    { type: 'gift_sent', coins: -25, amountPaise: 0 },
    { type: 'gift_received', coins: 0, amountPaise: 500 },
    { type: 'call_charge', coins: -150, amountPaise: 0 },
    { type: 'call_earning', coins: 0, amountPaise: 3000 },
    { type: 'welcome_bonus', coins: 100, amountPaise: 0 },
  ] }).items;
  assert.deepEqual(transactions.slice(6).map(tx => [tx.kind, tx.coins]), [['call', -150], ['call', 0], ['reward', 100]], 'Call charges and welcome coins are labelled');
  assert.equal(transactions[0].displayAmountPaise, -19950); assert.equal(transactions[0].amountPaise, 19950);
  assert.equal(transactions[1].displayAmountPaise, 19950); assert.equal(transactions[1].amountPaise, -19950);
  assert.deepEqual(transactions.slice(2, 6).map(tx => tx.displayAmountPaise), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(transactions.slice(0, 6).map(tx => tx.coins), [0, 0, 100, -100, -25, 0]);
  assert.deepEqual(transactions.filter(tx => tx.kind === 'gift').map(tx => tx.coins), [-25, 0]);
  for (const diamondUnits of [0, 41000000, -1250000, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
    const row = adapters.transactionsFrom({ items: [{ type: 'call_earning', coins: 100, amountPaise: 820, diamondUnits }] }).items[0];
    assert.equal(row.diamondUnits, diamondUnits, 'Exact signed ledger Diamonds survive without a price conversion');
    assert.equal(row.diamondScale, 1000000, 'Historical ledger units have the schema’s fixed microunit scale');
    assert.equal(row.coins, 100, 'Member billing context remains intact beside host Diamonds');
  }
  assert.equal(adapters.transactionsFrom({ items: [{ type: 'call_earning', coins: 100, amountPaise: 820 }] }).items[0].diamondUnits, undefined, 'Older cash receipts do not invent Diamonds');
  for (const patch of [{ diamondUnits: 1.5 }, { diamondUnits: Number.MAX_SAFE_INTEGER + 1 }, { diamondUnits: '100' }, { diamondUnits: null }, { diamondUnits: 1, diamondScale: 100 }, { diamondScale: 1000000 }])
    assert.throws(() => adapters.transactionsFrom({ items: [{ type: 'call_earning', coins: 100, ...patch }] }), /wallet activity/, 'Malformed exact Diamond receipts fail closed');
  expect('POST', '/streams/stream-id/join', { count: 13 });
  expect('GET', '/streams/stream-id', { _id: 'stream-id', hostId: creator._id, host: creator, title: 'Acoustic night', viewers: 13 });
  assert.equal((await api.joinStream('stream-id')).host.name, 'Asha Live');
  for (const status of ['ended', 'terminated']) {
    expect('PUT', '/streams/owned-stream/end', undefined, undefined, { error: new ApiError('Stream is not live or you are not its host', 409) });
    expect('GET', '/streams/owned-stream', { _id: 'owned-stream', hostId: 'member-id', status });
    await api.endStream('owned-stream');
  }
  const stillLive = new ApiError('Stream changed. Retry.', 409);
  expect('PUT', '/streams/live-stream/end', undefined, undefined, { error: stillLive });
  expect('GET', '/streams/live-stream', { _id: 'live-stream', hostId: 'member-id', status: 'live' });
  await assert.rejects(api.endStream('live-stream'), error => error === stillLive);
  const notOwner = new ApiError('Stream is not live or you are not its host', 409);
  expect('PUT', '/streams/other-stream/end', undefined, undefined, { error: notOwner });
  expect('GET', '/streams/other-stream', { _id: 'other-stream', hostId: 'someone-else', status: 'ended' });
  await assert.rejects(api.endStream('other-stream'), error => error === notOwner);
  const denied = new ApiError('You cannot access this stream', 403);
  expect('PUT', '/streams/blocked-stream/end', undefined, undefined, { error: notOwner });
  expect('GET', '/streams/blocked-stream', undefined, undefined, { error: denied });
  await assert.rejects(api.endStream('blocked-stream'), error => error === denied);
  finished();

  const { connectRealtime } = load('src/api/realtime.ts');
  const events = [], stop = connectRealtime(token, event => events.push(event), 'member-id');
  assert.equal(socketUrl, 'https://api.example.test'); assert.equal(socketOptions.query, undefined);
  let handshake; socketOptions.auth(value => { handshake = value; }); await Promise.resolve();
  assert.deepEqual(plain(handshake), { token, reliableEvents: 1 }, 'The APK opts into replayable signaling and committed gift delivery');
  socket.emitServer('chat:message', { senderId: 'member-id', recipientId: 'host-id', text: 'Own echo' });
  socket.emitServer('chat:message', { _id: 'message-id', senderId: 'host-id', recipientId: 'member-id', text: 'Hello', createdAt: chatAt, automated: true });
  socket.emitServer('chat:message', { senderId: 'stranger', recipientId: 'other-user', text: 'Private unrelated message' });
  const readMessageIds = ['read-message-1', 'read-message-2'];
  const beforeRead = events.length;
  socket.emitServer('chat:read', { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: readMessageIds, readAt: chatAt });
  assert.deepEqual(plain(events.slice(beforeRead)), [
    { type: 'chat.read', data: { with: 'host-id', conversationIds: ['conversation-id'], messageIds: readMessageIds, readAt: chatAt } },
    { type: 'chats.updated', data: {} },
  ], 'A committed receipt updates the open peer and still invalidates conversation summaries');
  const beforeReadAllReceipt = events.length;
  socket.emitServer('chat:read', { userId: 'host-id', conversationIds: ['conversation-id'], readAt: chatAt });
  assert.deepEqual(plain(events.slice(beforeReadAllReceipt)), [
    { type: 'chat.read', data: { with: 'host-id', conversationIds: ['conversation-id'], readAt: chatAt } },
    { type: 'chats.updated', data: {} },
  ], 'Read-all receipts may omit exact message IDs');
  const maximumReadIds = Array.from({ length: 200 }, (_, index) => `read-message-${index + 100}`), beforeMaximumRead = events.length;
  socket.emitServer('chat:read', { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: maximumReadIds, readAt: chatAt });
  assert.deepEqual(plain(events.slice(beforeMaximumRead)), [
    { type: 'chat.read', data: { with: 'host-id', conversationIds: ['conversation-id'], messageIds: maximumReadIds, readAt: chatAt } },
    { type: 'chats.updated', data: {} },
  ], 'A receipt accepts at most 200 exact message IDs');
  const afterValidReads = events.length;
  for (const receipt of [
    { userId: 'host-id', conversationIds: 'malformed', readAt: chatAt },
    { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: [], readAt: chatAt },
    { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: [''], readAt: chatAt },
    { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: [readMessageIds[0], readMessageIds[0]], readAt: chatAt },
    { userId: 'host-id', conversationIds: ['conversation-id'], messageIds: [...maximumReadIds, 'one-too-many'], readAt: chatAt },
    { userId: 'host-id', conversationIds: ['conversation-id'], readAt: 'not-a-date' },
  ]) socket.emitServer('chat:read', receipt);
  assert.equal(events.length, afterValidReads, 'Malformed or ambiguous read receipts are dropped completely');
  const typingExpiresAt = new Date(Date.now() + 10000).toISOString();
  socket.emitServer('chat:typing', { userId: 'host-id', typing: true, expiresAt: typingExpiresAt });
  assert.deepEqual(plain(events.at(-1)), { type: 'chat.typing', data: { from: 'host-id', typing: true, expiresAt: typingExpiresAt } });
  socket.emitServer('chat:typing', { userId: 'host-id', typing: false });
  assert.deepEqual(plain(events.at(-1)), { type: 'chat.typing', data: { from: 'host-id', typing: false } }, 'A stop signal does not require an expiry');
  const afterValidTyping = events.length;
  for (const typing of [
    { userId: 'host-id', typing: true },
    { userId: 'host-id', typing: true, expiresAt: 'not-a-date' },
    { userId: 'host-id', typing: true, expiresAt: new Date(Date.now() - 1000).toISOString() },
    { userId: 'host-id', typing: 'true', expiresAt: typingExpiresAt },
    { userId: 'member-id', typing: true, expiresAt: typingExpiresAt },
    { typing: true, expiresAt: typingExpiresAt },
  ]) socket.emitServer('chat:typing', typing);
  assert.equal(events.length, afterValidTyping, 'Malformed, stale and self-authored typing events are ignored');
  socket.emitServer('call:updated', { _id: 'incoming', callerId: 'host-id', calleeId: 'member-id', status: 'ringing' });
  socket.emitServer('host:reviewed', { status: 'approved' });
  assert.deepEqual(events.map(event => event.type), ['chats.updated','chat.message','chats.updated','chat.read','chats.updated','chat.read','chats.updated','chat.read','chats.updated','chat.typing','chat.typing','call.incoming','verification.status']);
  assert.equal(events[1].data.id, 'message-id'); assert.equal(events[1].data.createdAt, chatAt);
  assert.equal(events[1].data.automated, true, 'Realtime delivery retains the automated label');
  assert.equal(events[1].data.name, '', 'Older messages without sender metadata retain their fallback contract');
  const identityRequests = requests.length;
  socket.emitServer('chat:message', { _id: 'offline-welcome', senderId: 'unfamiliar-offline-host', recipientId: 'member-id', text: 'Hello there',
    senderName: '  Mira ✨  ', senderAvatarUrl: 'https://cdn.example.test/avatars/mira.webp?version=2', automated: true, online: true, availableForCall: true, verified: true });
  const senderCard = events.filter(event => event.type === 'chat.message').at(-1).data;
  assert.equal(senderCard.from, 'unfamiliar-offline-host');assert.equal(senderCard.name, 'Mira ✨');assert.equal(senderCard.avatarUrl, 'https://cdn.example.test/avatars/mira.webp?version=2');
  for (const field of ['online', 'availableForCall', 'verified', 'role', 'serverRole']) assert.equal(Object.hasOwn(senderCard, field), false, 'A sender card grants no presence or account authority');
  const ordinarySender = { senderId: '507f1f77bcf86cd799439021', recipientId: 'member-id',
    senderName: '  Real sender  ', senderAvatarUrl: 'https://cdn.example.test/avatars/sender.webp?size=96&signature=original',
    createdAt: new Date().toISOString(), automated: false };
  for (const [index, fixture] of [
    { text: 'An ordinary message', expectedKind: 'text' },
    { text: '', image: { url: 'https://cdn.example.test/chat/photo.webp' }, expectedKind: 'image' },
    { text: '', kind: 'voice', audio: voiceDto.audio, expectedKind: 'voice' },
    { text: '', kind: 'gift', gift: chatGift, expectedKind: 'gift' },
  ].entries()) {
    const beforeIncoming = events.filter(event => event.type === 'chat.message').length;
    const { expectedKind, ...payload } = fixture, messageId = `507f1f77bcf86cd79943903${index}`;
    socket.emitServer('chat:message', { ...ordinarySender, ...payload, _id: messageId });
    const incoming = events.filter(event => event.type === 'chat.message');
    assert.equal(incoming.length, beforeIncoming + 1, `${expectedKind} messages emit even without caption text`);
    const delivered = incoming.at(-1).data;
    assert.equal(delivered.id, messageId);assert.equal(delivered.from, ordinarySender.senderId);
    assert.equal(delivered.name, 'Real sender');assert.equal(delivered.avatarUrl, ordinarySender.senderAvatarUrl, 'Sender avatar query parameters remain unchanged');
    assert.equal(delivered.automated, false);assert.equal(delivered.text, payload.text);
    assert.equal(delivered.kind || 'text', expectedKind);
    if (expectedKind === 'image') assert.equal(delivered.imageUrl, payload.image.url);
    if (expectedKind === 'voice') assert.equal(delivered.durationMs, voiceDto.audio.durationMs);
    if (expectedKind === 'gift') assert.equal(delivered.gift.name, chatGift.name);
  }
  for (const patch of [{ senderName: 'x'.repeat(101) }, { senderName: 'Bad\u0000name' }, { senderName: 123 },
    { senderAvatarUrl: 'javascript:alert(1)' }, { senderAvatarUrl: 'http://cdn.example.test/photo.png' },
    { senderAvatarUrl: 'https://user:password@cdn.example.test/photo.png' }, { senderAvatarUrl: 'https://cdn.example.test/"bad.png' },
    { senderAvatarUrl: 'https://cdn.example.test/' + 'x'.repeat(2048) }, { senderAvatarUrl: { url: 'https://cdn.example.test/photo.png' } }]) {
    socket.emitServer('chat:message', { _id: 'invalid-sender-metadata', senderId: 'unfamiliar-offline-host', recipientId: 'member-id', text: 'The message remains readable', ...patch });
    const delivered = events.filter(event => event.type === 'chat.message').at(-1).data;
    assert.equal(delivered.name, '');assert.equal(Object.hasOwn(delivered, 'avatarUrl'), false);assert.equal(delivered.text, 'The message remains readable');
  }
  const beforeForeignCard = events.length;
  socket.emitServer('chat:message', { _id: 'foreign-card', senderId: 'unfamiliar-offline-host', recipientId: 'someone-else', text: 'Not ours', senderName: 'Mira', senderAvatarUrl: 'https://cdn.example.test/photo.png' });
  assert.equal(events.length, beforeForeignCard, 'Sender metadata never bypasses recipient ownership');
  assert.equal(requests.length, identityRequests, 'Displaying an unfamiliar sender does not trigger profile fetches');
  const heldUntil = new Date(Date.now() + 300000).toISOString();
  socket.emitServer('call:updated', { _id: 'held-host-outgoing', callerId: 'member-id', calleeId: 'peer-member', status: 'ringing', waitingForTopup: true, topupHoldUntil: heldUntil });
  assert.deepEqual(plain(events.at(-1)), { type: 'call.topup.waiting', data: { callId: 'held-host-outgoing', until: heldUntil } }, 'The caller receives a waiting update without a new incoming ring');
  const beforeUnrelatedHold = events.length;
  socket.emitServer('call:updated', { _id: 'unrelated-hold', callerId: 'stranger-a', calleeId: 'stranger-b', status: 'ringing', waitingForTopup: true, topupHoldUntil: heldUntil });
  assert.equal(events.length, beforeUnrelatedHold, 'Unrelated top-up metadata never reaches this account');
  socket.emitServer('chat:message',{_id:'other-device-human',senderId:'member-id',recipientId:'host-id',text:'My other device',clientId:'text-client-2',sequence:14,createdAt:chatAt});
  const senderEcho=events.filter(event=>event.type==='chat.updated').at(-1);assert.equal(senderEcho.data.message.mine,true);assert.equal(senderEcho.data.message.sequence,14);assert.equal(senderEcho.data.message.clientId,'text-client-2');
  socket.emitServer('chat:message', { _id: 'incoming-photo-reply', senderId: 'host-id', recipientId: 'member-id', text: '', image: { url: 'https://cdn.example.test/reply.png' }, reply: { id: 'own-question', senderId: 'member-id', text: 'Your question', image: false, deleted: false } });
  const incomingPhotoReply = events.filter(event => event.type === 'chat.message').at(-1).data;
  assert.equal(incomingPhotoReply.kind, 'image'); assert.equal(incomingPhotoReply.imageUrl, 'https://cdn.example.test/reply.png');
  assert.deepEqual(plain(incomingPhotoReply.reply), { id: 'own-question', mine: true, text: 'Your question', image: false, deleted: false }, 'Incoming photo replies use the same quote format as send confirmations');
  socket.emitServer('chat:message', { ...voiceDto, senderId: 'host-id', recipientId: 'member-id' });
  const incomingVoice = events.filter(event => event.type === 'chat.message').at(-1).data;
  assert.equal(incomingVoice.kind, 'voice'); assert.equal(incomingVoice.audioUrl, voiceDto.audio.url); assert.equal(incomingVoice.durationMs, 2300); assert.equal(incomingVoice.reply.voice, true);
  socket.emitServer('chat:message', { _id: 'call-message', senderId: 'host-id', recipientId: 'member-id', text: 'Call message', callId: 'accepted-call', inCall: true });
  const callMessage=events.filter(event=>event.type==='chat.message').at(-1);assert.equal(callMessage.data.callId,'accepted-call');assert.equal(callMessage.data.inCall,true);
  const receivedGift={_id:'gift-delivery',senderId:'host-id',recipientId:'member-id',streamId:'stream-id',giftId:'catalog-gift',giftName:'Diamond Crown',coins:250,senderName:'Asha Live',emoji:'💎',mediaUrl:'https://cdn.example.test/crown.png',senderAvatarUrl:'https://cdn.example.test/asha.png'};
  socket.emitServer('call:targets', { ...targetsDto, progressSource:'receipts', revision:12 });
  assert.deepEqual(plain(events.filter(event=>event.type==='call.targets').at(-1).data),
    { ...targets, progressSource:'receipts', revision:12 }, 'Socket targets retain committed receipt authority and ordering');
  const targetEvents=events.filter(event=>event.type==='call.targets').length;
  socket.emitServer('call:targets',{...targetsDto,progressSource:'receipts',revision:0});
  assert.equal(events.filter(event=>event.type==='call.targets').length,targetEvents,'Invalid target authority is dropped on the socket');
  socket.emitServer('gift:received',receivedGift);
  const giftEvent=events.filter(event=>event.type==='gift.received').at(-1);
  assert.deepEqual(plain(giftEvent.data),{gift:'Diamond Crown',coins:250,from:'host-id',id:'gift-delivery',streamId:'stream-id',giftId:'catalog-gift',giftName:'Diamond Crown',senderName:'Asha Live',emoji:'💎',mediaUrl:'https://cdn.example.test/crown.png',senderAvatarUrl:'https://cdn.example.test/asha.png'});
  socket.emitServer('gift:received', { ...receivedGift, durationMs: 6400 });
  assert.equal(events.filter(event => event.type === 'gift.received').at(-1).data.durationMs, 6400);
  socket.emitServer('gift:received', { ...receivedGift, coverUrl:giftCover });
  assert.equal(events.filter(event => event.type === 'gift.received').at(-1).data.coverUrl,giftCover,'Live gifts retain the static poster separately from motion');
  socket.emitServer('gift:received', { ...receivedGift, durationMs: -10 });
  assert.equal(Object.hasOwn(events.filter(event => event.type === 'gift.received').at(-1).data, 'durationMs'), false);
  socket.emitServer('gift:received',{...receivedGift,streamId:undefined,callId:scopedGiftCall,scope:'call',createdAt:chatAt,emittedAt:chatAt,diamondUnits:1250000,diamondScale:1000000});
  const scopedIncoming=events.filter(event=>event.type==='gift.received').at(-1).data;
  assert.equal(scopedIncoming.callId,scopedGiftCall);assert.equal(scopedIncoming.scope,'call');assert.equal(scopedIncoming.emittedAt,chatAt,'Committed delivery timestamps and call routing survive native normalization');
  assert.equal(scopedIncoming.diamondUnits,1250000);assert.equal(scopedIncoming.diamondScale,1000000,'Host diamond presentation requires the explicit fixed-point contract');
  socket.emitServer('gift:received',{...receivedGift,diamondUnits:1250000,diamondScale:100});assert.equal(events.filter(event=>event.type==='gift.received').at(-1).data.diamondUnits,undefined,'An unrecognized diamond scale cannot become an earning claim');
  const committedOwn={...receivedGift,_id:'socket-call-transfer',senderId:'member-id',recipientId:'host-id',streamId:undefined,callId:scopedGiftCall,scope:'call',giftId,quantity:1,idempotencyKey:'socket-gift-attempt',createdAt:chatAt,emittedAt:chatAt};
  socket.emitServer('gift:sent',committedOwn);
  const socketReceipt=events.filter(event=>event.type==='gift.sent').at(-1).data;
  assert.equal(socketReceipt.id,'socket-call-transfer');assert.equal(socketReceipt.to,'host-id');assert.equal(socketReceipt.idempotencyKey,'socket-gift-attempt');assert.equal(socketReceipt.callId,scopedGiftCall);assert.equal(socketReceipt.giftDetails.name,committedOwn.giftName);assert.equal(socketReceipt.coins,250,'The sender receives a committed socket receipt without waiting for HTTP');
  const committedCount=events.filter(event=>event.type==='gift.sent').length;
  for(const patch of [{senderId:'someone-else'},{idempotencyKey:undefined},{coins:-1},{callId:undefined}])socket.emitServer('gift:sent',{...committedOwn,...patch});
  assert.equal(events.filter(event=>event.type==='gift.sent').length,committedCount,'Unrelated, uncorrelated or malformed committed events cannot become sender receipts');
  socket.emitServer('gift:sent',{...committedOwn,_id:'socket-stream-transfer',callId:undefined,scope:'stream',streamId:'stream-id',message:null});
  const streamSocketReceipt=events.filter(event=>event.type==='gift.sent').at(-1).data;
  assert.equal(streamSocketReceipt.scope,'stream');assert.equal(streamSocketReceipt.streamId,'stream-id');assert.equal(streamSocketReceipt.message,null,'A public-room commit cannot turn into a fabricated direct chat receipt');
  const reliableAcks=[];
  const reliableSignal={deliveryId:'signal:reconnect-offer',event:'webrtc:signal',data:{callId:'accepted-call',from:'host-id',description:{type:'offer',sdp:'v=0\r\n'}}};
  const rtcBefore=events.filter(event=>event.type==='rtc.signal').length;
  socket.emitServer('realtime:delivery',reliableSignal,receipt=>reliableAcks.push(plain(receipt)));
  socket.emitServer('realtime:delivery',reliableSignal,receipt=>reliableAcks.push(plain(receipt)));
  assert.equal(events.filter(event=>event.type==='rtc.signal').length,rtcBefore+1,'A replayed SDP envelope is applied once');
  assert.deepEqual(plain(events.filter(event=>event.type==='rtc.signal').at(-1).data),reliableSignal.data);
  assert.deepEqual(reliableAcks,[{deliveryId:reliableSignal.deliveryId},{deliveryId:reliableSignal.deliveryId}],'Original and duplicate deliveries receive the stable acknowledgement');
  const incomingBefore=events.filter(event=>event.type==='gift.received').length,sentBefore=events.filter(event=>event.type==='gift.sent').length;
  for(const envelope of [
    {deliveryId:'gift:reliable:received',event:'gift:received',data:{...receivedGift,_id:'reliable-incoming'}},
    {deliveryId:'gift:reliable:sent',event:'gift:sent',data:{...committedOwn,_id:'reliable-sent'}},
  ])socket.emitServer('realtime:delivery',envelope,receipt=>reliableAcks.push(plain(receipt)));
  assert.equal(events.filter(event=>event.type==='gift.received').length,incomingBefore+1,'Reliable incoming gifts reuse the existing validated normalizer');
  assert.equal(events.filter(event=>event.type==='gift.sent').length,sentBefore+1,'Reliable sender receipts reuse the existing validated normalizer');
  const rejectedAcks=[],eventsBeforeMalformed=events.length;
  for(const envelope of [null,{deliveryId:'bad space',event:'webrtc:signal',data:reliableSignal.data},{deliveryId:'unknown:event',event:'call:updated',data:{}}])
    socket.emitServer('realtime:delivery',envelope,receipt=>rejectedAcks.push(receipt));
  assert.equal(events.length,eventsBeforeMalformed);assert.deepEqual(rejectedAcks,[],'Malformed or unsupported envelopes are neither applied nor acknowledged');
  const malformedDataAck=[];
  socket.emitServer('realtime:delivery',{deliveryId:'signal:malformed-data',event:'webrtc:signal',data:null},receipt=>malformedDataAck.push(plain(receipt)));
  assert.deepEqual(malformedDataAck,[]);assert.equal(events.length,eventsBeforeMalformed,'A recognized but malformed payload is neither acknowledged nor allowed to reach media');
  socket.emitServer('webrtc:signal',{callId:'legacy-direct-call',from:'host-id',candidate:{candidate:'candidate:legacy'}});
  assert.equal(events.filter(event=>event.type==='rtc.signal').at(-1).data.callId,'legacy-direct-call','Direct signaling from an older backend remains compatible');
  const walletRefreshesBeforeFree = events.filter(event => event.type === 'wallet.refresh').length;
  socket.emitServer('gift:received', { ...receivedGift, _id: 'free-live-transfer', coins: 0, durationMs: 6400 });
  const freeIncoming = events.filter(event => event.type === 'gift.received').at(-1).data;
  assert.equal(freeIncoming.id, 'free-live-transfer'); assert.equal(freeIncoming.coins, 0); assert.equal(freeIncoming.durationMs, 6400);
  assert.equal(events.filter(event => event.type === 'wallet.refresh').length, walletRefreshesBeforeFree, 'Receiving a free gift does not request an unchanged wallet');
  const giftCount=events.filter(event=>event.type==='gift.received').length;
  socket.emitServer('gift:received',{...receivedGift,recipientId:'other-user'});assert.equal(events.filter(event=>event.type==='gift.received').length,giftCount,'Unrelated gift events do not reach the room');
  socket.emitServer('account:updated', {}); assert.equal(events.at(-1).type, 'account.updated');
  socket.emitServer('profile:updated', { name: 'Untrusted socket name' }); assert.deepEqual(plain(events.at(-1)), { type: 'profile.updated', data: {} }, 'Profile sockets invalidate identity without accepting private account fields');
  let beforeNotification = events.length;
  socket.emitServer('notification:new', { userId: 'member-id', title: 'Private account update', unreadCount: 900, targetType: 'inbox' });
  assert.deepEqual(plain(events.slice(beforeNotification)), [{ type: 'notifications.changed', data: {} }, { type: 'chats.updated', data: {} }, { type: 'home.updated', data: {} }], 'Private account notifications refresh the inbox without invalidating Team Chat');
  beforeNotification = events.length;
  socket.emitServer('notification:new', { userId: 'member-id', title: 'Private chat message', category: 'messages', event: 'message.new', targetType: 'thread' });
  assert.deepEqual(plain(events.slice(beforeNotification)), [{ type: 'chats.updated', data: {} }], 'Chat-message notices refresh conversations without changing the notification inbox or bell badge');
  beforeNotification = events.length;
  socket.emitServer('notification:new', { userId: 'member-id', title: 'Untrusted announcement copy', unreadCount: 901, targetType: 'official' });
  assert.deepEqual(plain(events.slice(beforeNotification)), [{ type: 'notifications.changed', data: {} }, { type: 'official.changed', data: {} }, { type: 'chats.updated', data: {} }, { type: 'home.updated', data: {} }], 'Only the official marker invalidates Team Chat, whose content is fetched over the authenticated API');
  beforeNotification = events.length;
  socket.emitServer('notification:new', { userId: 'member-id', title: 'A new Android release', targetType: 'appUpdate', officialChat: true });
  assert.deepEqual(plain(events.slice(beforeNotification)), [{ type: 'notifications.changed', data: {} }, { type: 'official.changed', data: {} }, { type: 'chats.updated', data: {} }, { type: 'home.updated', data: {} }], 'An app-update target carrying the explicit Team Chat marker invalidates the announcement channel');
  beforeNotification = events.length;
  socket.emitServer('notifications:read', { userId: 'member-id', targetType: 'official' });
  assert.deepEqual(plain(events.slice(beforeNotification)), [{ type: 'notifications.changed', data: {} }, { type: 'chats.updated', data: {} }], 'Generic read invalidation never refreshes Team Chat from an unscoped payload');
  socket.emitServer('call:updated', { _id: 'paid-call', callerId: 'member-id', calleeId: 'host-id', status: 'accepted', kind: 'video', coinsPerMinute: 60 });
  assert.deepEqual(plain(events.at(-1)), { type: 'call.connected', data: { callId: 'paid-call', initiator: true, peerId: 'host-id', voice: false, rate: 60 } }, 'A paid call carries its price');
  socket.emitServer('call:updated', { _id: 'paid-call', callerId: 'member-id', calleeId: 'host-id', status: 'ended', coinsPerMinute: 60, coinsCharged: 150, endReason: 'out_of_coins' });
  assert.deepEqual(plain(events.at(-1)), { type: 'call.ended', data: { callId: 'paid-call', coins: 150, reason: 'out_of_coins' } }, 'An ended call reports its charge and why it ended');
  for (const coinsCharged of [undefined, -1, 1.5, '150']) {
    socket.emitServer('call:updated', { _id: 'private-host-call', callerId: 'member-id', calleeId: 'host-id', status: 'ended', coinsPerMinute: 60, coinsCharged, endReason: 'host_unavailable' });
    assert.deepEqual(plain(events.at(-1)), { type: 'call.ended', data: { callId: 'private-host-call', reason: 'host_unavailable' } }, 'A private or invalid charge never becomes an invented zero-Coin receipt');
  }
  socket.emitServer('call:updated', { _id: 'free-call', callerId: 'member-id', calleeId: 'host-id', status: 'ended', coinsPerMinute: 0, coinsCharged: 0 });
  assert.deepEqual(plain(events.at(-1)), { type: 'call.ended', data: { callId: 'free-call' } }, 'Free calls report no charge');
  for (const status of ['ended', 'missed', 'declined']) {
    socket.emitServer('call:updated', { _id: `unavailable-${status}`, callerId: 'member-id', calleeId: 'host-id', status, coinsPerMinute: 0, coinsCharged: 0, endReason: 'host_unavailable' });
    assert.deepEqual(plain(events.at(-1)), { type: 'call.ended', data: { callId: `unavailable-${status}`, reason: 'host_unavailable' } }, 'The server terminal reason survives every terminal status without inventing a charge');
  }
  socket.emitServer('call:updated', { _id: 'unknown-reason', callerId: 'member-id', calleeId: 'host-id', status: 'ended', endReason: 'untrusted-server-text' });
  assert.deepEqual(plain(events.at(-1)), { type: 'call.ended', data: { callId: 'unknown-reason' } }, 'Unknown terminal reasons cannot become UI copy');
  socket.emitServer('chat:message-updated', { _id: 'm-1', senderId: 'host-id', recipientId: 'member-id', text: 'Edited words', editedAt: chatAt, reply: { _id: 'm-0', senderId: 'member-id', text: 'Question', image: false, deleted: false } });
  const update = events.filter(event => event.type === 'chat.updated').at(-1);
  assert.equal(update.data.with, 'host-id');
  assert.deepEqual([update.data.message.text, update.data.message.edited, update.data.message.reply.mine, update.data.message.reply.text], ['Edited words', true, true, 'Question']);
  socket.emitServer('chat:message-updated', { _id: 'm-2', senderId: 'stranger', recipientId: 'other-user', text: 'Not ours' });
  assert.equal(events.filter(event => event.type === 'chat.updated').length, 2, 'Updates to other conversations are ignored');
  socket.emitServer('chat:message', { ...giftMessage, senderId: 'host-id', recipientId: 'member-id' });
  const incomingGiftMessage = events.filter(event => event.type === 'chat.message').at(-1).data;
  assert.equal(incomingGiftMessage.kind, 'gift'); assert.deepEqual(plain(incomingGiftMessage.gift), chatGift); assert.equal(incomingGiftMessage.sequence, 15);
  socket.emitServer('chat:message', { ...timedGiftMessage, senderId: 'host-id', recipientId: 'member-id' });
  assert.equal(events.filter(event => event.type === 'chat.message').at(-1).data.gift.durationMs, 6400);
  socket.emitServer('chat:message', { ...anchoredGift, senderId: 'host-id', recipientId: 'member-id' });
  assert.equal(events.filter(event => event.type === 'chat.message').at(-1).data.orderAfterSequence, 15);
  socket.emitServer('chat:message', { ...giftMessage, senderId: 'member-id', recipientId: 'host-id' });
  const sentGiftEcho = events.filter(event => event.type === 'chat.updated').at(-1).data.message;
  assert.equal(sentGiftEcho.kind, 'gift'); assert.equal(sentGiftEcho.mine, true); assert.equal(sentGiftEcho.gift.transferId, 'direct-transfer');
  socket.emitServer('chat:message-hidden', { _id: 'm-3', conversationId: 'conversation-id' });
  assert.equal(events.filter(event => event.type === 'chat.removed').at(-1).data.id, 'm-3');
  const deletedMessage = adapters.messageFrom({ _id: 'm-4', senderId: 'member-id', text: '', deletedAt: chatAt }, 'member-id');
  assert.deepEqual([deletedMessage.deleted, deletedMessage.mine, deletedMessage.text], [true, true, '']);
  assert.equal(adapters.chatsFrom({ items: [{ participants: [{ _id: 'host-id', name: 'Creator' }], lastMessage: { text: '', deleted: true } }] }, 'member-id').chats[0].lastDeleted, true);
  for (const event of ['themes:updated', 'appearance:updated', 'premium:updated']) {
    socket.emitServer(event, { active: true }); assert.deepEqual(plain(events.at(-1)), { type: 'themes.updated', data: {} });
  }
  assert.equal(events.at(-2).type, 'ads.updated', 'Premium also refreshes which ads this member may see');
  socket.emitServer('ads:updated', { campaign: 'ignored' }); assert.deepEqual(plain(events.at(-1)), { type: 'ads.updated', data: {} }, 'Campaign changes only invalidate');
  token = 'rotated-token'; tokenListeners.forEach(listener => listener()); await Promise.resolve();
  assert.equal(socket.connects, 2);
  socket.connected = true; socket.emitServer('connect');
  assert.deepEqual(socket.emitted, [{ name: 'app:activity', data: { active: true } }], 'Each connected session announces its initial foreground state');
  stop.setActive(false);
  assert.deepEqual(socket.emitted.at(-1), { name: 'app:activity', data: { active: false } });
  socket.connected = false; const emittedBeforeOffline = socket.emitted.length;
  stop.setActive(true); stop.setActive(false);
  assert.equal(socket.emitted.length, emittedBeforeOffline, 'Offline transitions are not buffered as stale foreground messages');
  socket.connected = true; socket.emitServer('connect');
  assert.deepEqual(socket.emitted.at(-1), { name: 'app:activity', data: { active: false } }, 'A reconnect announces the latest state');
  stop.setActive(true);
  assert.deepEqual(socket.emitted.at(-1), { name: 'app:activity', data: { active: true } });
  const signalPacket={callId:'accepted-call',description:{type:'answer',sdp:'v=0\r\n'}};
  const logicalSignals=new Set(),peerDispatches=[];
  socket.ackQueue.push(({data,acknowledge})=>{if(!logicalSignals.has(data.requestId)){logicalSignals.add(data.requestId);peerDispatches.push(plain(data));}signalPacket.description.sdp='mutated-after-first-attempt';acknowledge(new Error('source acknowledgement lost'));});
  socket.ackQueue.push(({data,acknowledge})=>{if(!logicalSignals.has(data.requestId)){logicalSignals.add(data.requestId);peerDispatches.push(plain(data));}acknowledge(null,{success:true});});
  await stop.send('webrtc:signal',signalPacket);
  const retriedSignals=socket.emitted.filter(entry=>entry.name==='webrtc:signal');
  assert.equal(retriedSignals.length,2);assert.equal(peerDispatches.length,1,'A lost source ACK retries one backend logical identity instead of dispatching a duplicate answer');
  assert.equal(retriedSignals[0].data.requestId,retriedSignals[1].data.requestId,'Transport retries retain one requestId');
  assert.equal(retriedSignals[1].data.description.sdp,'v=0\r\n','Transport retries retain the first SDP snapshot even if the caller mutates its object');
  assert.match(retriedSignals[0].data.requestId,/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i);assert.equal(signalPacket.requestId,undefined,'Signaling metadata never mutates the media payload');
  const beforeRejection=socket.emitted.filter(entry=>entry.name==='webrtc:signal').length;
  socket.ackQueue.push(({acknowledge})=>acknowledge(null,{success:false,message:'Call is no longer active'}));
  await assert.rejects(stop.send('webrtc:signal',{callId:'ended-call',candidate:{candidate:'candidate:late'}}),/no longer active/);
  assert.equal(socket.emitted.filter(entry=>entry.name==='webrtc:signal').length,beforeRejection+1,'An explicit server rejection is final and never retried');
  const beforeReconnect=socket.emitted.filter(entry=>entry.name==='webrtc:signal').length;socket.connected=false;
  const reconnectingSignal=stop.send('webrtc:signal',{callId:'accepted-call',candidate:{candidate:'candidate:reconnect'}});
  setTimeout(()=>{socket.connected=true;},20);await reconnectingSignal;
  assert.equal(socket.emitted.filter(entry=>entry.name==='webrtc:signal').length,beforeReconnect+1,'A brief offline window sends once after reconnect within the bounded deadline');
  const beforeStream=socket.emitted.filter(entry=>entry.name==='stream:signal').length;
  await stop.send('stream:signal',{streamId:'stream-id',candidate:{candidate:'candidate:stream'}});
  const streamSignals=socket.emitted.filter(entry=>entry.name==='stream:signal');
  assert.equal(streamSignals.length,beforeStream+1);assert.equal(streamSignals.at(-1).data.requestId,undefined,'Legacy stream signaling remains a single unmodified send');
  const beforeStop = events.length, emissionsBeforeStop = socket.emitted.length;
  stop(); stop.setActive(false); assert.equal(socket.emitted.length, emissionsBeforeStop);
  assert.equal(tokenListeners.length, 0); socket.emitServer('call:updated', { status: 'accepted', _id: 'late' }); assert.equal(events.length, beforeStop);
  const backgroundStop = connectRealtime(token, () => {}, 'member-id', false);
  socket.connected = true; socket.emitServer('connect');
  assert.deepEqual(socket.emitted, [{ name: 'app:activity', data: { active: false } }], 'A session opened in background never starts a welcome schedule');
  backgroundStop();
  const popupOwner='000000000000000000000001',popupActor='000000000000000000000014',popupEvents=[];
  const popupStop=connectRealtime(token,event=>popupEvents.push(event),popupOwner);
  const popupNotice={_id:'000000000000000000000301',userId:popupOwner,recipientId:popupOwner,actorId:popupActor,targetType:'creator',targetId:popupActor,category:'follows',event:'profile.followed',title:'Mira followed you',body:'Open their profile to see who connected with you.',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60000).toISOString()};
  const popupCount=()=>popupEvents.filter(event=>event.type==='notification.received').length;
  const beforePopupRequests=requests.length;
  socket.emitServer('notification:new',popupNotice);
  assert.equal(popupCount(),1,'A current owned live follow provides a foreground preview');
  const livePopup=popupEvents.find(event=>event.type==='notification.received').data;
  assert.equal(livePopup.actorId,popupActor);assert.equal(livePopup.recipientId,popupOwner);assert.equal(livePopup.title,popupNotice.title);
  assert.equal(livePopup.actor,undefined,'Missing actor identity is not fabricated from notice title');
  for(const patch of [{recipientId:'000000000000000000000002'},{userId:'000000000000000000000002'},{userId:undefined,recipientId:undefined},{category:'calls',event:'call.incoming',targetType:'call'},{category:'messages',event:'message.new',targetType:'thread'},{event:'profile.unrelated'},{targetType:'official',officialChat:true},{createdAt:new Date(Date.now()-125000).toISOString()},{createdAt:new Date(Date.now()+60000).toISOString()},{expiresAt:new Date(Date.now()-1000).toISOString()},{createdAt:'invalid'},{actorId:undefined},{title:'x'.repeat(301)}]){
    socket.emitServer('notification:new',{...popupNotice,...patch});assert.equal(popupCount(),1,'Foreign, malformed, stale, broadcast, unknown-event and call notices cannot become a live popup');
  }
  for(const [category,event,targetType]of[['likes','post.liked','post'],['comments','post.commented','post'],['gifts','gift.received','thread']]){
    socket.emitServer('notification:new',{...popupNotice,category,event,targetType,sourceId:'000000000000000000000401'});
    assert.equal(popupEvents.filter(value=>value.type==='notification.received').at(-1).data.category,category);
  }
  assert.equal(popupEvents.filter(value=>value.type==='notification.received').at(-1).data.sourceId,'000000000000000000000401','Gift transfer identity reaches cross-channel presentation dedupe');
  popupStop.setActive(false);const beforeBackgroundPopup=popupCount();socket.emitServer('notification:new',popupNotice);assert.equal(popupCount(),beforeBackgroundPopup,'Background socket notices never queue a popup');
  popupStop.setActive(true);assert.equal(popupCount(),beforeBackgroundPopup,'Foregrounding does not replay the previous background event');
  popupStop();socket.emitServer('notification:new',popupNotice);assert.equal(popupCount(),beforeBackgroundPopup,'A retired account connection cannot emit a popup');
  assert.equal(requests.length,beforePopupRequests,'Realtime previews never fetch notification history or a profile');
  expect('POST', '/notifications/devices', undefined, body => assert.deepEqual(plain(body), { token: 'legacy-device', platform: 'android' }));
  await api.registerPushDevice('legacy-device');
  installationId='5ee7ef02-1d49-4bd9-a280-f25996f77111';expect('POST','/notifications/devices',undefined,body=>assert.deepEqual(plain(body),{token:'known-installation-device',platform:'android',installationId}));await api.registerPushDevice('known-installation-device');installationId=undefined;
  const { configureAppUpdates } = load('src/app-update-events.ts');
  configureAppUpdates({ packageName: 'com.aurora.liveapp', versionName: '1.0.29', versionCode: 29 });
  expect('POST', '/notifications/devices', undefined, body => assert.deepEqual(plain(body), { token: 'native-device', platform: 'android', appVersionCode: 29, notificationProtocol: 'binzo.push.v1' }));
  await api.registerPushDevice('native-device', 'binzo.push.v1');
  expect('POST', '/notifications/devices', undefined, body => assert.deepEqual(plain(body), { token: 'legacy-versioned-device', platform: 'android', appVersionCode: 29 }));
  await api.registerPushDevice('legacy-versioned-device');
  finished();
  reset();
  const adId = '6a0000000000000000000001';
  const creative = { _id: adId, format: 'banner', advertiser: '  BinzoLive Studio ', headline: 'Edit reels', body: 'Free on Android', ctaLabel: 'Install now', domain: 'play.google.com',
    media: { url: 'https://media.example.test/ads/a.png', contentType: 'image/png' }, logoUrl: 'javascript:alert(1)', placements: ['home', 'feed', 'home'] };
  expect('GET', '/ads', { adFree: false, items: [creative, 'junk', { ...creative },
    { ...creative, _id: '6a0000000000000000000002', media: { url: 'http://insecure.example/a.png', contentType: 'image/png' } },
    { ...creative, _id: '6a0000000000000000000003', format: 'video', media: { url: 'https://media.example.test/a.png', contentType: 'image/png' } },
    { ...creative, _id: '6a0000000000000000000004', placements: ['feed'] },
    { ...creative, _id: '6a0000000000000000000005', format: 'campaign', placements: ['chats', 'explore', 'home'] },
    { ...creative, _id: '6a0000000000000000000006', format: 'campaign', placements: ['chats', 'call_summary'] },
    { ...creative, _id: '6a0000000000000000000007', format: 'campaign', media: { url: 'https://media.example.test/a.mp4', contentType: 'video/mp4' } }] });
  const adFeed = await api.ads();
  assert.deepEqual(plain(adFeed), { adFree: false, items: [{ id: adId, format: 'banner', advertiser: 'BinzoLive Studio', headline: 'Edit reels', body: 'Free on Android', ctaLabel: 'Install now',
    domain: 'play.google.com', mediaUrl: 'https://media.example.test/ads/a.png', mediaType: 'image/png', logoUrl: '', placements: ['home'] },
    { id: '6a0000000000000000000005', format: 'campaign', advertiser: 'BinzoLive Studio', headline: 'Edit reels', body: 'Free on Android', ctaLabel: 'Install now',
    domain: 'play.google.com', mediaUrl: 'https://media.example.test/ads/a.png', mediaType: 'image/png', logoUrl: '', placements: ['explore', 'home'] }] },
    'Unsafe, mismatched, malformed, untargeted and repeated campaigns are dropped; campaign banners keep only the host-grid placements');
  expect('GET', '/ads', { adFree: true, items: [creative] });
  assert.deepEqual(plain(await api.ads()), { adFree: true, items: [] }, 'An ad-free member gets no ads even if some are sent');
  expect('GET', '/ads', { items: [] });
  await assert.rejects(api.ads(), /Sponsored content/);
  expect('POST', `/ads/${adId}/impression`, { counted: true, servable: false }, body => assert.deepEqual(plain(body), { placement: 'home' }));
  assert.deepEqual(plain(await api.adImpression(adId, 'home')), { counted: true, servable: false });
  expect('POST', `/ads/${adId}/click`, { counted: true, url: 'https://play.google.com/store/apps/details?id=com.zimi' }, body => assert.deepEqual(plain(body), { placement: 'chats' }));
  assert.equal(await api.adClick(adId, 'chats'), 'https://play.google.com/store/apps/details?id=com.zimi');
  for (const url of ['http://example.com', 'intent://scan/#Intent;end', 'https://user:pw@example.com', 'javascript:alert(1)', 'https://example.com/"quote']) {
    expect('POST', `/ads/${adId}/click`, { counted: true, url });
    await assert.rejects(api.adClick(adId, 'home'), /secure link/, url);
  }
  finished();
  const directoryId = '507f1f77bcf86cd799439081';
  const directoryRawUser = { _id: directoryId, name: 'Directory member', role: 'user', hostStatus: 'none', isVerifiedHost: false,
    avatar: { url: 'https://cdn.example.test/member.png' }, country: 'India', isOnline: false, availableForCall: true,
    phone: 'private-phone', email: 'private@example.test', safety: { discoverable: true }, coins: 999, passwordHash: 'not-public' };
  const directoryRaw = { items: [directoryRawUser], total: 24, page: 2, limit: 20 };
  const directoryQuery = 'Member&audience=hosts';
  expect('GET', `/users/search?audience=members&q=${encodeURIComponent(directoryQuery)}&page=2&limit=20`, directoryRaw);
  const directory = await api.memberUsers('  ' + directoryQuery + '  ', 2);
  assert.equal(directory.total, 24); assert.equal(directory.page, 2); assert.equal(directory.limit, 20);
  assert.equal(directory.users[0].id, directoryId); assert.equal(directory.users[0].role, 'sender');
  assert.equal(directory.users[0].serverRole, 'user'); assert.equal(directory.users[0].verified, false);
  assert.equal(directory.users[0].online, false, 'Offline members remain discoverable without inventing an Online badge');
  assert.equal(directory.users[0].availableForCall, true, 'Invitation availability is distinct from online presence');
  for (const privateKey of ['phone', 'email', 'safety', 'coins', 'passwordHash']) assert.equal(directory.users[0][privateKey], undefined, `Directory strips ${privateKey}`);
  assert.equal(requests.at(-1)[2], undefined, 'Directory reads cannot submit a write or choose another viewer');
  assert.equal(adapters.memberUsersFrom({ ...directoryRaw, items: [{ ...directoryRawUser, name: '' }] }).users[0].name, 'BinzoLive user', 'An unnamed real user gets a neutral identity fallback');
  for (const patch of [{ items: undefined }, { items: 'untrusted' }, { total: -1 }, { total: Number.MAX_SAFE_INTEGER + 1 }, { total: '24' }, { page: 0 }, { page: 10001 }, { limit: 0 }, { limit: 101 },
    { items: [{ ...directoryRawUser, _id: 'untrusted-id' }] }, { items: [{ ...directoryRawUser, role: 'host', hostStatus: 'approved', isVerifiedHost: true }] },
    { items: [{ ...directoryRawUser, name: 42 }] }, { items: [{ ...directoryRawUser, isVerifiedHost: true }] }, { items: [directoryRawUser, directoryRawUser] }]) {
    assert.throws(() => adapters.memberUsersFrom({ ...directoryRaw, ...patch }), /member|users|directory|loaded|response/i, JSON.stringify(patch));
  }
  const beforeInvalidDirectory = requests.length;
  for (const [q, page] of [[null, 1], [1, 1], ['x'.repeat(101), 1], ['', 0], ['', 1.5], ['', 10001], ['', '2']])
    await assert.rejects(api.memberUsers(q, page), error => error instanceof ApiError && error.status === 400);
  assert.equal(requests.length, beforeInvalidDirectory, 'Malformed directory queries stop before HTTP');
  expect('GET', '/users/search?audience=members&q=&page=1&limit=20', { items: [], total: 0, page: 1, limit: 20 });
  assert.deepEqual(plain((await api.memberUsers()).users), [], 'An empty query loads the first real member page without enumerating it in memory');
  finished();
  const profileUserId = '507f1f77bcf86cd799439083', profileHostId = '507f1f77bcf86cd799439084';
  const profileRawUser = { _id: profileUserId, name: 'Riya user', role: 'user', hostStatus: 'none', isVerifiedHost: false,
    avatar: { url: 'https://cdn.example.test/riya.png' }, country: 'India', isOnline: false, availableForCall: true,
    phone: 'private-phone', email: 'private@example.test', safety: { discoverable: true }, coins: 999, passwordHash: 'not-public' };
  const profileRawHost = { _id: profileHostId, name: 'Asha host', role: 'host', hostStatus: 'approved', isVerifiedHost: true,
    avatar: { url: 'https://cdn.example.test/asha.png' }, country: 'India', isOnline: true, availableForCall: false,
    phone: 'private-phone', email: 'private@example.test', safety: { discoverable: true }, earningsPaise: 999, accessToken: 'not-public' };
  const profileRaw = { items: [profileRawUser, profileRawHost], total: 24, page: 2, limit: 20, filter: 'all' };
  const profileQuery = 'Riya&Asha/audience=admin';
  expect('GET', `/users/search?audience=all&q=${encodeURIComponent(profileQuery)}&page=2&limit=20&filter=all`, profileRaw);
  const profiles = await api.profileDirectory('  ' + profileQuery + '  ', 2, 'all');
  assert.equal(profiles.total, 24); assert.equal(profiles.page, 2); assert.equal(profiles.limit, 20); assert.equal(profiles.filter, 'all');
  assert.deepEqual(profiles.profiles.map(profile => [profile.id, profile.role, profile.serverRole, profile.verified, profile.online]), [
    [profileUserId, 'sender', 'user', false, false], [profileHostId, 'host', 'host', true, true],
  ], 'One directory page preserves both User and approved Host identities');
  for (const profile of profiles.profiles) for (const privateKey of ['phone', 'email', 'safety', 'coins', 'earningsPaise', 'passwordHash', 'accessToken'])
    assert.equal(profile[privateKey], undefined, `Profile directory strips ${privateKey}`);
  assert.equal(requests.at(-1)[2], undefined, 'Profile search cannot submit write or viewer authority fields');
  const unnamedProfiles = adapters.profileDirectoryFrom({ ...profileRaw, items: [{ ...profileRawUser, name: '' }, { ...profileRawHost, name: null }], total: 2 }).profiles;
  assert.deepEqual(unnamedProfiles.map(profile => profile.name), ['BinzoLive user', 'BinzoLive host']);
  expect('GET', `/users/search?audience=all&q=${'x'.repeat(100)}&page=10000&limit=20&filter=online`,
    { items: [profileRawHost], total: 1, page: 10000, limit: 20, filter: 'online' });
  const onlineProfiles = await api.profileDirectory('x'.repeat(100), 10000, 'online');
  assert.equal(onlineProfiles.filter, 'online'); assert.equal(onlineProfiles.page, 10000);
  assert.deepEqual(onlineProfiles.profiles.map(profile => [profile.id, profile.online]), [[profileHostId, true]], 'The Online filter returns connected profiles only');
  for (const patch of [{ items: undefined }, { items: 'untrusted' }, { total: -1 }, { total: 1 }, { total: Number.MAX_SAFE_INTEGER + 1 }, { total: '24' },
    { page: 0 }, { page: 1.5 }, { page: 10001 }, { page: '2' }, { limit: 0 }, { limit: 101 }, { limit: 1.5 },
    { filter: undefined }, { filter: 'active' }, { filter: 'Online' }, { filter: null },
    { items: [{ ...profileRawUser, _id: 'untrusted-id' }] }, { items: [{ ...profileRawUser, _id: undefined }] },
    { items: [{ ...profileRawUser, role: 'sender' }] }, { items: [{ ...profileRawUser, role: 'admin' }] },
    { items: [{ ...profileRawUser, isVerifiedHost: true }] },
    { items: [{ ...profileRawHost, hostStatus: 'pending' }] }, { items: [{ ...profileRawHost, hostStatus: 'suspended' }] },
    { items: [{ ...profileRawHost, isVerifiedHost: false }] }, { items: [{ ...profileRawHost, isVerifiedHost: 'true' }] },
    { items: [{ ...profileRawUser, isOnline: undefined }] }, { items: [{ ...profileRawUser, isOnline: 'false' }] },
    { items: [{ ...profileRawHost, name: 42 }] }, { items: [{ ...profileRawHost, name: 'x'.repeat(121) }] },
    { items: [profileRawUser, profileRawUser] }, { limit: 1, items: [profileRawUser, profileRawHost] }]) {
    assert.throws(() => adapters.profileDirectoryFrom({ ...profileRaw, ...patch }), error => error instanceof ApiError && error.status === 502, JSON.stringify(patch));
  }
  const beforeInvalidProfiles = requests.length;
  for (const [q, page, filter] of [[null, 1, 'all'], [1, 1, 'all'], ['x'.repeat(101), 1, 'all'], ['', 0, 'all'], ['', -1, 'all'],
    ['', 1.5, 'all'], ['', 10001, 'all'], ['', '2', 'all'], ['', null, 'all'], ['', 1, null], ['', 1, 'active'], ['', 1, 'Online'], ['', 1, true]])
    await assert.rejects(api.profileDirectory(q, page, filter), error => error instanceof ApiError && error.status === 400);
  assert.equal(requests.length, beforeInvalidProfiles, 'Malformed profile queries stop before HTTP');
  expect('GET', '/users/search?audience=all&q=&page=1&limit=20&filter=all', { items: [], total: 0, page: 1, limit: 20, filter: 'all' });
  assert.deepEqual(plain(await api.profileDirectory()), { profiles: [], total: 0, page: 1, limit: 20, filter: 'all' });
  finished();
  const activeHostId = '507f1f77bcf86cd799439082';
  const activeHostRawUser = { _id: activeHostId, name: 'Active directory host', role: 'host', hostStatus: 'approved', isVerifiedHost: true,
    avatar: { url: 'https://cdn.example.test/host.png' }, country: 'India', isOnline: true, availableForCall: false,
    phone: 'private-phone', email: 'private@example.test', safety: { discoverable: true }, earningsPaise: 999, passwordHash: 'not-public', accessToken: 'not-public' };
  const activeHostRaw = { items: [activeHostRawUser], total: 24, page: 2, limit: 20 };
  const activeHostQuery = 'Asha&mode=online&role=admin';
  expect('GET', `/home?mode=active&q=${encodeURIComponent(activeHostQuery)}&page=2&limit=20`, activeHostRaw);
  const activeHosts = await api.activeHosts('  ' + activeHostQuery + '  ', 2);
  assert.equal(activeHosts.total, 24); assert.equal(activeHosts.page, 2); assert.equal(activeHosts.limit, 20);
  assert.equal(activeHosts.hosts[0].id, activeHostId); assert.equal(activeHosts.hosts[0].role, 'host');
  assert.equal(activeHosts.hosts[0].serverRole, 'host'); assert.equal(activeHosts.hosts[0].verified, true); assert.equal(activeHosts.hosts[0].online, true);
  assert.equal(activeHosts.hosts[0].availableForCall, false, 'An actually connected busy host remains visible without implying call availability');
  for (const privateKey of ['phone', 'email', 'safety', 'earningsPaise', 'passwordHash', 'accessToken'])
    assert.equal(activeHosts.hosts[0][privateKey], undefined, `Active hosts strip ${privateKey}`);
  assert.equal(requests.at(-1)[2], undefined, 'The active host directory cannot choose a viewer or write authority fields');
  assert.equal(adapters.activeHostsFrom({ ...activeHostRaw, items: [{ ...activeHostRawUser, name: '' }] }).hosts[0].name, 'BinzoLive host');
  assert.equal(adapters.activeHostsFrom({ ...activeHostRaw, items: [{ ...activeHostRawUser, name: null }] }).hosts[0].name, 'BinzoLive host');
  for (const patch of [{ items: undefined }, { items: 'untrusted' }, { total: -1 }, { total: 0 }, { total: Number.MAX_SAFE_INTEGER + 1 }, { total: '24' },
    { page: 0 }, { page: 1.5 }, { page: 1001 }, { page: '2' }, { limit: 0 }, { limit: 101 }, { limit: 1.5 },
    { items: [{ ...activeHostRawUser, _id: 'untrusted-id' }] }, { items: [{ ...activeHostRawUser, _id: undefined }] },
    { items: [{ ...activeHostRawUser, role: 'user' }] }, { items: [{ ...activeHostRawUser, role: 'admin' }] },
    { items: [{ ...activeHostRawUser, hostStatus: 'pending' }] }, { items: [{ ...activeHostRawUser, hostStatus: 'suspended' }] },
    { items: [{ ...activeHostRawUser, isVerifiedHost: false }] }, { items: [{ ...activeHostRawUser, isVerifiedHost: 'true' }] },
    { items: [{ ...activeHostRawUser, isOnline: false, online: true }] }, { items: [{ ...activeHostRawUser, isOnline: undefined, online: true }] },
    { items: [{ ...activeHostRawUser, isOnline: 'true' }] }, { items: [{ ...activeHostRawUser, name: 42 }] },
    { items: [{ ...activeHostRawUser, name: 'x'.repeat(121) }] }, { items: [activeHostRawUser, activeHostRawUser] },
    { limit: 1, items: [activeHostRawUser, { ...activeHostRawUser, _id: '507f1f77bcf86cd799439083' }] }]) {
    assert.throws(() => adapters.activeHostsFrom({ ...activeHostRaw, ...patch }), error => error instanceof ApiError && error.status === 502, JSON.stringify(patch));
  }
  for (const patch of [{ page: 1 }, { limit: 19 }]) {
    expect('GET', '/home?mode=active&q=&page=2&limit=20', { ...activeHostRaw, ...patch });
    await assert.rejects(api.activeHosts('', 2), error => error instanceof ApiError && error.status === 502, 'A response cannot replace the requested host page or page size');
  }
  const beforeInvalidActiveHosts = requests.length;
  for (const [q, page] of [[null, 1], [1, 1], ['x'.repeat(81), 1], ['', 0], ['', -1], ['', 1.5], ['', 1001], ['', '2'], ['', null]])
    await assert.rejects(api.activeHosts(q, page), error => error instanceof ApiError && error.status === 400);
  assert.equal(requests.length, beforeInvalidActiveHosts, 'Malformed active host queries stop before HTTP');
  expect('GET', '/home?mode=active&q=&page=1&limit=20', { items: [], total: 0, page: 1, limit: 20 });
  assert.deepEqual(plain(await api.activeHosts()), { hosts: [], total: 0, page: 1, limit: 20 });
  expect('GET', '/home?mode=active&q=&page=1&limit=20', { items: [], total: 0, page: 1, limit: 20 });
  assert.deepEqual(plain((await api.activeHosts('   ')).hosts), [], 'Whitespace search uses the current first active host page');
  expect('GET', `/home?mode=active&q=${'x'.repeat(80)}&page=1000&limit=20`, { items: [], total: 0, page: 1000, limit: 20 });
  assert.equal((await api.activeHosts('x'.repeat(80), 1000)).page, 1000, 'The documented search and page boundaries stay usable');
  const presenceId='507f1f77bcf86cd799439181';
  expect('GET',`/users/presence?ids=${presenceId}`,{items:[{_id:presenceId,isOnline:false,onlineForCalls:true,phone:'private'}]});
  assert.deepEqual(plain(await api.peerPresence([presenceId])),[{id:presenceId,online:false}],'Live server status overrides saved call reachability and strips unrelated fields');
  const beforePresence=requests.length;
  for(const ids of [[],['bad'],Array(51).fill(presenceId)])await assert.rejects(api.peerPresence(ids),error=>error.status===400);
  assert.equal(requests.length,beforePresence);
  expect('GET',`/users/presence?ids=${presenceId}`,{items:[{_id:presenceId,isOnline:true}]});
  // Simulate an identity replacement after the HTTP response is received.
  expected.at(-1).run=()=>version++;
  await assert.rejects(api.peerPresence([presenceId]),/Your sign-in changed/);
  finished();
  console.log('API adapter checks passed: authentication, media, home feed, matches, presence, notifications, catalog, server-priced gifts, missions, checkout, withdrawal configuration/history/receipts, streams, and Socket.IO.');
})().catch(error => { console.error(error); process.exitCode = 1; });
