/* Live broadcasting is paused for this release; private calls stay available. */
window.ZIMI_LIVE_STREAMING_ENABLED = false;
window.ZIMI_CREATOR_LEADERBOARD_ENABLED = false;
const H=[
 {id:"aanya",n:"Aanya Kapoor",c:"Mumbai",cat:"Dance",tag:"Dancing",age:26,rate:34,fee:60,on:1,live:1,seed:12,v:"2.4K",pk:1,top:0,fol:1,nw:0},
 {id:"ishaan",n:"Ishaan Verma",c:"Bengaluru",cat:"Gaming",tag:"Esports",age:24,rate:22,fee:40,on:1,live:1,seed:47,v:"1.1K",pk:0,top:1,fol:1,nw:0},
 {id:"meher",n:"Meher Singh",c:"Chandigarh",cat:"Music",tag:"Singing",age:29,rate:45,fee:80,on:1,live:0,seed:91,v:"4.7K",pk:1,top:0,fol:1,nw:0},
 {id:"rehan",n:"Rehan Qureshi",c:"Lucknow",cat:"Talk",tag:"Chatting",age:31,rate:18,fee:30,on:1,live:0,seed:23,v:"1.3K",pk:0,top:0,fol:0,nw:1,fresh:1},
 {id:"tara",n:"Tara Iyer",c:"Chennai",cat:"Astrology",tag:"Readings",age:38,rate:60,fee:120,on:1,live:1,seed:68,v:"3.2K",pk:0,top:1,fol:1,nw:0},
 {id:"dev",n:"Dev Malhotra",c:"Delhi",cat:"Fitness",tag:"Training",age:27,rate:28,fee:50,on:1,live:0,seed:34,v:"860",pk:0,top:0,fol:0,nw:1},
 {id:"noor",n:"Noor Sheikh",c:"Hyderabad",cat:"Comedy",tag:"Make Friends",age:25,rate:26,fee:45,on:1,live:1,seed:55,v:"5.1K",pk:1,top:1,fol:1,nw:0},
 {id:"kabir",n:"Kabir Das",c:"Kolkata",cat:"Music",tag:"Chatting",age:33,rate:38,fee:70,on:1,live:0,seed:79,v:"640",pk:0,top:0,fol:0,nw:1,hideMvp:1}
];
const CH=[["aanya","that request list is getting long","6:02 pm",2],["noor","free for a call in ten","5:54 pm",1],
 ["tara","send your birth time when you can","5:31 pm",0],["ishaan","you: gg, rough last round","4:12 pm",0],
 ["meher","recording the folk set tonight","2:47 pm",0],["dev","you: form check tomorrow?","Yesterday",0]];
const GIFTS=[
 ["Rose Waterfall","&#127801;",9999],
 ["Rose","&#127801;",99],["Kiss","&#128139;",199],["Berry","&#127827;",299],["Bear","&#128059;",399],
 ["Cheers","&#129346;",499],["Party","&#127881;",699],["Tulip","&#127799;",899],["Bunny","&#128048;",999],
 ["Blossom","&#127800;",1299],["Bouquet","&#128144;",1599],["Hibiscus","&#127802;",1999],["Champagne","&#127870;",2499],
 ["Fireworks","&#127878;",2999],["Golden key","&#128273;",3999],["Cash drop","&#128181;",4999],["Pearl shell","&#128026;",5999],
 ["Perfume","&#129530;",7999],["Crown","&#128081;",9999],["Diamond","&#128142;",12999],["Lion","&#129409;",15999],
 ["Sports car","&#128663;",19999],["Yacht","&#128676;",24999],["Private jet","&#9992;&#65039;",29999],["Castle","&#127983;",39999],
 ["Galaxy","&#127756;",49999],["Phoenix","&#128293;",69999],["Crown jewels","&#128142;&#128081;",99999]
];
const PAL=[["#3c3437","#231e20"],["#332d2b","#1e1a19"],["#453a3c","#282124"],
 ["#372f2d","#211c1b"],["#403639","#251f21"],["#2e2a29","#1b1817"]];

const GOALS=[[100000,"100K"],[500000,"500K"],[1000000,"1M"],[5000000,"5M"],[10000000,"10M"]];
const TIERS=[1000,3000,5000,9000,12000,18000];
const FAVN=[5,10,20,50];
const BEAUTY={
 "Beauty":[["Original","&#9711;",0],["Smooth","&#128167;",1],["Tone","&#9680;",1],["Clearness","&#9678;",1],["Face","&#9723;",1],["Slim","&#9724;",1]],
 "Makeup":[["None","&#9711;",0],["Honey pink","&#128139;",1],["Orange soda","&#128139;",1],["Grapefruit","&#128139;",1],["Watermelon","&#128139;",1],["Red velvet","&#128139;",1]],
 "Sticker":[["None","&#9711;",0],["Fox","&#129418;",0],["Glasses","&#128083;",0],["Kiss","&#128139;",0],["Mustache","&#129492;",0],["Fan club","&#128150;",0]],
 "Filters":[["Original","&#9711;",0],["Natural","&#127912;",1],["Milk tea","&#127774;",1],["Rose","&#127801;",1],["Japanese","&#127909;",1],["Vivid","&#127756;",1]],
 "Image quality":[["Original","&#9711;",0],["Temperature","&#127777;",1],["Tints","&#127912;",1],["Luminance","&#9728;",1],["Saturation","&#9681;",1],["Contrast","&#9680;",1]]
};
const TASKS=[["Stream 60 minutes","0 / 60 min","5,000"],["Receive 20 gifts","0 / 20","2,000"],["Reach 500 viewers","0 / 500","1,500"]];
const me={n:"Rohit Sharma",seed:5,live:0,on:1,c:"Mumbai",tag:"Creator",about:"Here for good conversations, private calls and a little everyday chaos."};
const EXTRA=[
 {id:"osama",n:"OSAMA",c:"Dubai",cat:"Gaming",tag:"Esports",lang:"Arabic, English",age:28,rate:52,fee:95,on:1,live:0,seed:3,v:"9.0K"},
 {id:"evangeline",n:"Evangeline",c:"Manila",cat:"Music",tag:"Singing",lang:"Filipino, English",age:24,rate:41,fee:75,on:1,live:0,seed:17,v:"8.6K"},
 {id:"jelly",n:"JELLY RTR",c:"Pune",cat:"Comedy",tag:"Make Friends",lang:"Hindi, Marathi",age:26,rate:33,fee:60,on:1,live:1,seed:29,v:"2.7K"},
 {id:"rapidlion",n:"Rapid Lion",c:"Nagpur",cat:"Talk",tag:"Chatting",lang:"Hindi",age:30,rate:24,fee:45,on:1,live:0,seed:41,v:"774"},
 {id:"apsara",n:"APSARA",c:"Indore",cat:"Dance",tag:"Dancing",lang:"Hindi",age:23,rate:37,fee:65,on:1,live:0,seed:53,v:"1.1K"},
 {id:"mehak",n:"Mehak Dhillon",c:"Ludhiana",cat:"Dance",tag:"Dancing",lang:"Punjabi, Hindi",age:25,rate:29,fee:52,on:1,live:1,seed:64,v:"424"}];
const SENDERS=["Rohit S.","Arnav M.","Kunal T.","Faisal R.","Devika N.","Yash P.","Imran Q.","Sahil B.",
 "Nikhil A.","Zoya K."];
const CAPS=["late night set","practice run, be kind","new routine, day one","getting ready for my next call",
 "thank you for last night","testing a new sound","rehearsal cut","this one took a while",
 "same song, slower","one take, no edits","sunday morning","from the last stream"];
const previewMode=new URLSearchParams(location.search).get("preview");
const callPreview=previewMode==="call"||previewMode==="gifts";
const roleParam=new URLSearchParams(location.search).get("role");
const S={v:callPreview?"call":roleParam?"home":"welcome",role:roleParam==="host"?"host":"sender",
 acct:{sender:{earn:0,kyc:"none",mvp:0},host:{earn:184250,kyc:"none",mvp:1}},
 vis:1,kf:{},giftedTo:{},loggedIn:roleParam?1:0,auth:{step:"phone"},early:0,feeLog:[],cel:{ask:0,mission:0},hcel:{ask:0,mission:0},celq:[],mall:0,
 missed:{sender:[{id:"meher",when:"Today, 5:40 pm",at:new Date(Date.now()-25*6e4).toISOString(),kind:"video"},{id:"tara",when:"Today, 1:12 pm",at:new Date(Date.now()-4*36e5).toISOString(),kind:"voice"},{id:"noor",when:"Yesterday, 9:05 pm",at:new Date(Date.now()-26*36e5).toISOString(),kind:"video"}],
  host:[{id:"u_zoyak",when:"Today, 6:10 pm",at:new Date(Date.now()-12*6e4).toISOString(),kind:"video"},{id:"u_sahilb",when:"Today, 2:31 pm",at:new Date(Date.now()-3*36e5).toISOString(),kind:"video"},{id:"u_imranq",when:"Yesterday, 11:48 pm",at:new Date(Date.now()-28*36e5).toISOString(),kind:"voice"}]},
kerr:0,ci:0,spent:0,giftN:0,
 tasks:[
  {k:"mins",ico:"ph",t:"Call marathon",d:"Spend 60 minutes on calls",goal:60,p:59,u:"min",rw:5000},
  {k:"gifts",ico:"gift",t:"Gift magnet",d:"Receive 20 gifts from callers",goal:20,p:17,u:"gifts",rw:2000},
  {k:"callers",ico:"user",t:"Social star",d:"Talk to 10 different callers",goal:10,p:8,u:"callers",rw:1500},
  {k:"sessions",ico:"vid",t:"Show up",d:"Go online three times today",goal:3,p:3,u:"sessions",rw:800},
  {k:"earn",ico:"cup",t:"Big earner",d:"Earn 5,000 coins from calls",goal:5000,p:3400,u:"coins",rw:2500}],
tab:"explore",ht:"posts",pi:0,likes:{},mic:1,cam:1,bt:"creators",per:"weekly",rmsgs:callPreview?[["host","Aanya","hey, you made it"]]:[],h:callPreview?"aanya":null,bal:52400,sec:0,t:null,msgs:null,tray:previewMode==="gifts"?1:0,
 title:"",goal:1000000,fav:22,favn:10,favGot:0,gifted:0,
 sh:0,cmp:0,cache:{},btab:"Beauty",bsel:{Beauty:0,Makeup:0,Sticker:0,Filters:0,"Image quality":0},lvmode:"Live",
 txf:"all",faq:-1,safe:{discover:1,requests:1,activity:0},blocked:[],
 editName:me.n,editCity:me.c,editAbout:me.about,coverData:"",avatarData:"",postData:[],following:{}};
const g=id=>H.find(x=>x.id===id)||EXTRA.find(x=>x.id===id);
const n=v=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-IN"):"0";

function art(s,r){const[a,b]=PAL[s%6];
 return `<svg class="art" viewBox="0 0 300 400" preserveAspectRatio="none" style="border-radius:${r||0}">
 <defs><linearGradient id="s${s}" x1="0" y1="0" x2="0" y2="1">
 <stop offset="0%" stop-color="${a}"/><stop offset="100%" stop-color="${b}"/></linearGradient></defs>
 <rect width="300" height="400" fill="url(#s${s})"/></svg>`}
const HUES=[
 ["#ff4da2","#7d3f5c","#2a0a1c"],["#ffc02e","#a4653f","#2b1a12"],["#ff5cae","#8a1c5a","#2a0a1c"],
 ["#1bc5a4","#3f7d63","#122a1f"],["#a45bf0","#5c3f7d","#1e122a"],["#ff8a5b","#a05c3f","#2a1712"]];

/* Colour-forward artwork for profile covers and post tiles. */
function artC(sd,r){const[a,b,c]=HUES[sd%HUES.length],x=25+(sd%5)*12,y=20+(sd%4)*13,rot=(sd*53)%360;
 return `<svg class="art" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" style="border-radius:${r||0}">
 <defs><linearGradient id="c${sd}" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="${b}"/><stop offset="100%" stop-color="${c}"/></linearGradient>
 <radialGradient id="d${sd}" cx="${x}%" cy="${y}%" r="70%">
  <stop offset="0%" stop-color="${a}" stop-opacity=".95"/><stop offset="55%" stop-color="${a}" stop-opacity=".22"/>
  <stop offset="100%" stop-color="${a}" stop-opacity="0"/></radialGradient>
 <radialGradient id="e${sd}" cx="${100-x}%" cy="${100-y}%" r="55%">
  <stop offset="0%" stop-color="#fff" stop-opacity=".28"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
 <rect width="300" height="400" fill="url(#c${sd})"/>
 <rect width="300" height="400" fill="url(#d${sd})"/>
 <rect width="300" height="400" fill="url(#e${sd})"/>
 <g transform="rotate(${rot} 150 200)" opacity=".3">
  <ellipse cx="150" cy="200" rx="160" ry="62" fill="none" stroke="${a}" stroke-width="1.4"/>
  <ellipse cx="150" cy="200" rx="104" ry="38" fill="none" stroke="#fff" stroke-opacity=".35"/></g></svg>`}

/* A missing or broken profile photo becomes an illustration matching the person's
   chosen gender, in the active theme's colors; neutral when they didn't say. */
const GENDERS=[["female","Female"],["male","Male"],["undisclosed","Prefer not to say"]];
const FACES={
 female:'<path class="zf-hair" d="M37 54c0-19 10-31 23-31s23 12 23 31c0 10 2 18 6 26-7 5-17 7-26 6l-3-5-3 5c-9 1-19-1-26-6 4-8 6-16 6-26z"/><path class="zf-top" d="M16 120c3-22 20-35 44-35s41 13 44 35z"/><path class="zf-skin" d="M52 72h16v12c0 3.6-3.6 6-8 6s-8-2.4-8-6z"/><ellipse class="zf-skin" cx="60" cy="52" rx="17.5" ry="20.5"/><path class="zf-hair" d="M42.5 51c1-13 8.5-20.5 18-20.5 8.6 0 15.6 6 17.4 15-7.6.4-15-2.6-20-8-3 6.4-8.6 11.4-15.4 13.5z"/>',
 male:'<path class="zf-top" d="M10 120c2-25 22-40 50-40s48 15 50 40z"/><path class="zf-skin" d="M51 70h18v13c0 4-4 6.5-9 6.5s-9-2.5-9-6.5z"/><ellipse class="zf-skin" cx="60" cy="50" rx="19.5" ry="22"/><path class="zf-hair" d="M40.5 47c-1.5-15 7-25 19.5-25 13 0 21 9 19.5 24-2-6-6-9.5-11.5-11-5 3-12.5 4.5-20 3.5-4 1.5-6.5 4.5-7.5 8.5z"/>',
 neutral:'<path class="zf-top" d="M14 120c2-24 20-38 46-38s44 14 46 38z"/><path class="zf-skin" d="M51 70h18v13c0 4-4 6.5-9 6.5s-9-2.5-9-6.5z"/><circle class="zf-skin" cx="60" cy="50" r="21"/>'};
function faceKind(h){return h?.gender==="female"||h?.gender==="male"?h.gender:"neutral"}
function face(h){const k=faceKind(h);return `<svg class="zf-face" data-face="${k}" viewBox="0 0 120 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${FACES[k]}</svg>`}
// Photos that fail later (expired link, offline) swap to the same illustration.
document.addEventListener("error",e=>{const img=e.target;if(!(img instanceof HTMLImageElement)||!img.dataset.face)return;
 const holder=document.createElement("span"),illustration=face({gender:img.dataset.face});
 holder.innerHTML=img.dataset.faceWrap==="zh-fallback"?`<div class="zh-fallback">${illustration}</div>`:illustration;img.replaceWith(holder.firstChild)},true);

/* The one back button used on every screen; `slot` keeps a screen's positioning class. */
function backButton(onclick,{label="Back",media=false,slot="",attrs=""}={}){
 return `<button type="button" class="zb-back${media?" on-media":""}${slot?" "+slot:""}" aria-label="${esc(label)}" onclick="${onclick}" ${attrs}>${I("back",21)}</button>`}

/* Colour-forward avatar, for lists where the faces carry the page. */
function avatarSource(h){return imageSrc(h===me?S.avatarData:h.avatarUrl)}
function portrait(h){const src=avatarSource(h);
 return src?`<img class="art" src="${src}" alt="${esc(h.n||"Profile photo")}" data-face="${faceKind(h)}" decoding="async" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`:face(h)}
function avc(h,s){return `<span class="av" style="width:${s}px;height:${s}px">${portrait(h)}</span>`}

function av(h,s,ring){
 const pres=ring==="none"?"":`<span class="pres ${window.ZIMI_LIVE_STREAMING_ENABLED&&h.live?"live":h.on?"on":""}"></span>`;
 return `<span class="avw"><span class="av ${window.ZIMI_LIVE_STREAMING_ENABLED&&h.live?"red":"gold"}" style="width:${s}px;height:${s}px">${portrait(h)}</span>${pres}</span>`}
const P={home:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4"/>',
 chat:'<path d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v7a2.5 2.5 0 01-2.5 2.5H10l-4.4 3.3A1 1 0 014 18.5z" stroke-linejoin="round"/>',
 user:'<circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 19.5c1.3-3.8 4-5.7 7.5-5.7s6.2 1.9 7.5 5.7" stroke-linecap="round"/>',
 vid:'<rect x="3" y="6" width="12.5" height="12" rx="3"/><path d="M15.5 11l4.2-2.7a.8.8 0 011.3.7v6a.8.8 0 01-1.3.7L15.5 13z" stroke-linejoin="round"/>',
 ph:'<path d="M6.2 4h2.6l1.5 3.8-1.9 1.4a11 11 0 004.9 4.9l1.4-1.9L18.5 14v2.6a2 2 0 01-2.2 2A14.4 14.4 0 014 7.2 2 2 0 016.2 4z" stroke-linejoin="round"/>',
 vol:'<path d="M5 10h3l4-3.5v11L8 14H5z" stroke-linejoin="round"/><path d="M15 9a4 4 0 010 6M17.5 6.5a7.5 7.5 0 010 11" stroke-linecap="round"/>',
 back:'<path d="M20 12H4m7-7-7 7 7 7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
 send:'<path d="M4.4 11.3l14.4-6.2a.7.7 0 01.9.9l-6.2 14.4a.7.7 0 01-1.3-.1l-1.7-5.4-5.4-1.7a.7.7 0 01-.7-1.9z" stroke-linejoin="round"/>',
 wal:'<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/>',
 doc:'<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>',
 shield:'<path d="M12 3.5l7 2.5v5.5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6z" stroke-linejoin="round"/>',
 pow:'<path d="M12 3v9" stroke-linecap="round"/><path d="M7.5 6.5a7 7 0 109 0" stroke-linecap="round"/>',
 gift:'<rect x="3.5" y="9" width="17" height="11" rx="2.5"/><path d="M3.5 13h17M12 9v11"/>',
 copy:'<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 6.5A2.5 2.5 0 0012.5 4h-6A2.5 2.5 0 004 6.5v6A2.5 2.5 0 006.5 15"/>',
 srch:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4" stroke-linecap="round"/>',
 mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" stroke-linecap="round"/>',
 micoff:'<path d="M9 4.6A3 3 0 0115 6v5.2M9 9.4V13a3 3 0 004.5 2.6" stroke-linecap="round"/><path d="M5.5 11.5a6.5 6.5 0 009.8 5.6M18.5 11.5a6.5 6.5 0 01-.4 2.2M12 18v3" stroke-linecap="round"/><path d="M4 3.5l16 17" stroke-linecap="round"/>',
 camoff:'<path d="M4 8.5A2.5 2.5 0 016.5 6H9l1.5-2h4L16 6h1.5A2.5 2.5 0 0120 8.5v8a2.5 2.5 0 01-1.2 2.1M16.5 19H6.5A2.5 2.5 0 014 16.5v-8" stroke-linejoin="round"/><path d="M9.9 9.9a3.2 3.2 0 004.3 4.3" stroke-linecap="round"/><path d="M4 3.5l16 17" stroke-linecap="round"/>',
 flip:'<path d="M4 8.5A2.5 2.5 0 016.5 6h2L10 4h4l1.5 2h2A2.5 2.5 0 0120 8.5v8A2.5 2.5 0 0117.5 19h-11A2.5 2.5 0 014 16.5z" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2"/>',
 cup:'<path d="M7 4h10v4a5 5 0 01-10 0z" stroke-linejoin="round"/><path d="M7 5.5H4.5V7a3 3 0 003 3M17 5.5h2.5V7a3 3 0 01-3 3M9.5 20h5M12 13v7" stroke-linecap="round"/>',
 grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
 heart:'<path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0112 8.3a4.1 4.1 0 017.5 2.3C19.5 15.4 12 20 12 20z" stroke-linejoin="round"/>',
 globe:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.2 2.4 3.3 5.3 3.3 8.5s-1.1 6.1-3.3 8.5c-2.2-2.4-3.3-5.3-3.3-8.5s1.1-6.1 3.3-8.5z"/>',
 chev:'<path d="M7 10l5 5 5-5" stroke-linecap="round" stroke-linejoin="round"/>',
 star:'<path d="M12 3.8l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-3.9 5.6-.8z" stroke-linejoin="round"/>',
 check:'<path d="M6.8 12.3l3.2 3.2 7.2-7.2" stroke-linecap="round" stroke-linejoin="round"/>',
 set:'<path d="m9.5 3-.6 2.4-1.3.8-2.4-.7-2.5 4.3 1.8 1.7v1.5l-1.8 1.7L5.2 19l2.4-.7 1.3.8.6 2.4h5l.6-2.4 1.3-.8 2.4.7 2.5-4.3-1.8-1.7v-1.5l1.8-1.7-2.5-4.3-2.4.7-1.3-.8L14.5 3z" stroke-linejoin="round"/><circle cx="12" cy="12.25" r="3.25"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" stroke-linecap="round"/>',
 dots:'<circle cx="12" cy="5.5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor"/>',
 eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" stroke-linejoin="round"/><circle cx="12" cy="12" r="3"/>',
 eyeoff:'<path d="M9.9 5.8A9.5 9.5 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 01-2.6 3.4M6.3 7.4C3.9 9.1 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1.1M9.9 9.9a3 3 0 004.2 4.2M4 4l16 16" stroke-linecap="round" stroke-linejoin="round"/>',
 lock:'<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
 plus:'<path d="M12 5v14M5 12h14" stroke-linecap="round"/>',
 clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2" stroke-linecap="round" stroke-linejoin="round"/>',
 moon:'<path d="M20 14.2A8.2 8.2 0 019.8 4a8.4 8.4 0 102 10.4 8.2 8.2 0 008.2-.2z" stroke-linejoin="round"/>'};
function coinIcon(size=20){return `<svg class="zi-icon zc-coin" data-icon="coin" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="25" r="22" fill="#A76512"/><circle cx="24" cy="23" r="21.5" fill="#E8AC32" stroke="#FCE29A"/><circle cx="24" cy="23" r="17.5" fill="#F6C653" stroke="#BC7F1B" stroke-width="1.5"/><path d="M10 18a15 15 0 0 1 24-7" stroke="#FFE9A5" stroke-width="2" stroke-linecap="round"/><path d="M16 15h9.5a4.5 4.5 0 0 1 0 9h1a5 5 0 0 1 0 10H16zm4.5 3.5v3.5h4.25a1.75 1.75 0 0 0 0-3.5zm0 8v4h5.5a2 2 0 0 0 0-4z" fill="#B27615" fill-rule="evenodd"/><path d="M16 13h9.5a4.5 4.5 0 0 1 0 9h1a5 5 0 0 1 0 10H16zm4.5 3.5v3.5h4.25a1.75 1.75 0 0 0 0-3.5zm0 8v4h5.5a2 2 0 0 0 0-4z" fill="#FFF0B6" fill-rule="evenodd"/><path d="m35 32 1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="#FFF0B6"/></svg>`}
/* The BinzoLive wordmark, embedded by scripts/build-web.mjs. */
const BRAND_LOGO="__BRAND_LOGO__";
/* Every icon carries data-icon so icons.css can give it its own press animation. */
const I=(k,s)=>['coin','rings'].includes(k)?coinIcon(s||20):`<svg class="zi-icon" data-icon="${k}" viewBox="0 0 24 24" width="${s||20}" height="${s||20}" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${P[k]}</svg>`;
const coin=coinIcon(17);
/* One currency mark everywhere: balances, gifts, targets, calls and purchases. */
const gem=coin;
const th=()=>"";
function setTheme(m){document.documentElement.dataset.theme=m;r()}
function toggleTheme(){setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark")}
function toggleFollow(id,e){if(e)e.stopPropagation();S.following[id]=!S.following[id];Native.send("follow.set",{id,on:!!S.following[id]});r()}
function go(v,id,{returnRoute}={}){
 if(v==='thread'&&id==='bingo-live-official'&&window.ZimiOfficialChat)return window.ZimiOfficialChat.open('chats');
 /* A minimized call stays the only call until it ends (web/ongoing-call.js). */
 if(S.bgCall&&["dial","dialback","call","voice","hcall"].includes(v)){appNotice("Finish your current call first.");return}
 if(v==='kyc'&&window.ZimiAgency&&!isApprovedHost()&&!window.ZimiAgency.linked())return window.ZimiAgency.open();
 if(v==='explore'||(v==='board'&&!window.ZIMI_CREATOR_LEADERBOARD_ENABLED))v='home';
 if(window.ZimiHostAccess?.financialHost()&&['precall','dial'].includes(v)){if(!isApprovedHost())window.ZimiHostAccess.guard();else appNotice('Use your host calling tools to contact users.');return}
 if(window.ZimiHostAccess?.financialHost()&&['coins','refer'].includes(v)){appNotice('Your host account earns diamonds. Open your wallet to view them.');v='wallet'}
 if(v==='payout-history'&&window.ZimiHostAccess&&!window.ZimiHostAccess.financialHost()){appNotice('Withdrawals are available to host accounts.');return}
 if(!window.ZIMI_LIVE_STREAMING_ENABLED&&['live','broadcast'].includes(v)){appNotice('Live streaming is temporarily unavailable. Connect with a creator in a 1:1 call.');return}
 if(v==='thread'&&window.zcGuardChat&&!zcGuardChat(id||S.h))return;
 if(window.ZimiHostAccess&&["broadcast","setup","waiting","ring","hcall","dialback","awards","payout","host-statistics"].includes(v)&&!isApprovedHost()&&!hostCallChecking(v)){window.ZimiHostAccess.guard();return}
 if(window.ZimiHome&&S.v==='live'&&v!=='live'&&Home.stream){
  homeRequestStreamClose(Home.stream.id,Home.hosting);
  window.ZimiMedia?.stop();Home.stream=null;Home.messages=[];
 }
 if(!DEMO&&window.ZimiHome){
  if(v==='voice'&&!S.callId){S.nextCallVoice=true;v='dial'}
  if(['dial','dialback'].includes(v)&&!S.allowPreparedCall)return homePrepareCall(v,id);
 }
 /* A minimized call keeps its clock running behind other screens. */
 if(S.t&&!S.bgCall){clearInterval(S.t);S.t=null}if(S.rt&&!S.bgCall?.preserveIncoming){clearTimeout(S.rt);S.rt=null}
 if(!S.bgCall?.preserveIncoming){clearTimeout(S.wt);clearTimeout(S.it);clearTimeout(S.ct);S.inc=null;S.connecting=null}S.cmp=0;S.sh=0;
 if(v==="setup"&&isHost()&&A().kyc!=="verified")v="kyc";
 if(v==="kyc"){S.kerr=0;S.creatorSetup=true}
 /* Opening a call setup never changes a minimized call's camera or kind. */
 if(v==="precall"&&!S.bgCall){S.scam=0;S.nextCallVoice=false;if(S.automaticCall?.hostId!==(id||S.h))S.automaticCall=null}
 /* targets are set before going online; a fresh setup brings both cards back */
 if(v==="setup")S.hcel={ask:0,mission:0};
 if(v==="call"||v==="voice")S.cel={ask:0,mission:0};
 if(v==="hcall")S.cel=S.hcel;
 S.more=0;
 window.ZimiPublicProfile?.beforeNavigate(v,id,returnRoute);
 if(v==='host'&&id!==S.h)S.ht='posts';
 if(v==='user'){S.back='host';S.backId=S.h;S.u=id;id=null}
 if(v==='search')S.sq=returnRoute?.query??'';
 if(S.v==='editprofile'&&v!=='editprofile'){mediaSequence++;obResetProfileDraft()}
 if(S.v!==v&&S.mediaPreparing){mediaSequence++;S.mediaPreparing=false}
 if(v==='editprofile'){S.editBack=['settings','settings-detail'].includes(S.v)?'settings':'profile';obResetProfileDraft()}
 window.ZimiThemes?.beforeNavigate(v);
 window.ZimiAds?.beforeNavigate(v);
 const navigationChange=window.ZimiNavigation?.before(v);
 S.v=v;if(id)S.h=id;S.tray=0;
 if(S.answering&&v!==S.answering.view){
  const held=v==='coins'&&typeof CallInvitations!=='undefined'&&CallInvitations.topup?.callId===S.answering.callId;
  retireIncomingAnswer(held,held);
 }
 if(window.contentBeforeNavigate)contentBeforeNavigate(v);
 window.ZimiPublicProfile?.afterNavigate(v,returnRoute);
 if((v==="call"||v==="voice")&&!S.answering){S.sec=0;S.gifted=0;S.favGot=0;S.cmp=0;S.swap=0;
  S.rmsgs=[["sys","",DEMO&&!window.ZimiHome?`Connected &middot; entry fee ${n(g(S.h).fee)} coins charged`:S.callRate?`Connected · ${n(S.callRate)} coins a minute, billed by the second`:'Connected · Free call']].concat(DEMO?[["host",g(S.h).n.split(" ")[0],"hey, you made it"]]:[]);S.giftN=0;S.spent=DEMO&&!window.ZimiHome?g(S.h).fee:0;
  if(DEMO&&!window.ZimiHome)S.bal-=g(S.h).fee;S.t=setInterval(()=>{S.sec++;if(DEMO&&!window.ZimiHome&&S.sec%60===0){S.bal=Math.max(0,S.bal-g(S.h).rate);S.spent+=g(S.h).rate}tick()},1000)}
 /* outgoing calls: the preview picks up by itself, the app waits for call.connected */
 if(v==="dial"){if(DEMO)S.wt=setTimeout(()=>go(S.nextCallVoice?"voice":"call",S.h),2600);else if(S.callInvitationIntent?.hostId===S.h){const invitation=S.callInvitationIntent;S.callInvitationIntent=null;Native.send("call.invitation.connect",{id:invitation.id,requestId:invitation.requestId,expectedCoinsPerMinute:invitation.expectedCoinsPerMinute,expectedEntryFeeCoins:invitation.expectedEntryFeeCoins})}else{S.automaticCall=null;Native.send("call.start",{to:S.h,voice:!!S.nextCallVoice})}}
 if(v==="dialback"){S.caller.voice=!!S.nextCallVoice;if(DEMO)S.wt=setTimeout(()=>go("hcall"),2600);else Native.send("call.start",{to:S.caller.id,voice:!!S.nextCallVoice})}
 if(v==="waiting"){const t=S.tasks.find(x=>x.k==="sessions");if(t&&!S.online)t.p++;S.online=1;
  if(!window.ZimiHome)Native.send("presence.set",{online:true,visible:!!S.vis});
  if(DEMO)S.wt=setTimeout(()=>{S.ringBack={view:"waiting"};S.caller=nextCaller();go("ring")},3200)}
 if(v==="hcall"&&!S.answering){S.sec=0;S.earned=0;S.recvN=0;S.callersN=1;S.tray=0;S.gifted=0;S.favGot=0;S.swap=0;
  S.cstart=0;S.feeOk=0;S.feeHide=0;S.confirm=0;S.feeLog=[];
  /* The preview has no server: it shows the default terms. */
  if(DEMO){S.callRate=S.callRate||MY_RATE;S.callFee=MY_FEE;S.feeHold=FEE_HOLD;S.earlyLimit=EARLY_LIMIT;S.penaltyCoins=MY_FEE}
  S.rmsgs=[["sys","",`Connected with ${S.caller.n}`]].concat(DEMO?[["host",first(S.caller.n),"hi! finally got through"]]:[]);
  S.t=setInterval(hostTick,1000)}
  if(v==="thread"){
   S.msgs=DEMO?zcDemoThread(g(S.h)):[];
   const peer=String(S.h||"");
   if(DEMO)Native.send("chat.open",{with:peer});
   else contentAfterLoadingPaint(()=>{if(S.v==="thread"&&String(S.h)===peer)Native.send("chat.open",{with:peer})});
  }
 if(v==="voice"&&DEMO)Native.send("call.start",{to:S.h,voice:true});
 if(v!=="precall")S.pcerr="";
 r();document.getElementById("screen").scrollTop=0;document.dispatchEvent(new CustomEvent("aurora:navigate"));window.ZimiNavigation?.after(navigationChange)}

/* Content loading follows bridge requests; cached previews are already ready. */
function loading(key){return !DEMO&&!!window.contentPending?.(key)}
function skCards(k){return `<div class="grid">${Array.from({length:k},()=>
 `<div class="sk skcard"></div>`).join("")}</div>`}
function skRows(k){return Array.from({length:k},()=>
 `<div class="skrow"><div class="sk" style="width:42px;height:42px;border-radius:99px"></div>
  <div style="flex:1"><div class="sk" style="height:11px;width:52%;border-radius:5px"></div>
  <div class="sk" style="height:10px;width:76%;border-radius:5px;margin-top:7px"></div></div></div>`).join("")}
function skGifts(k){return `<div class="ggrid">${Array.from({length:k},()=>
 `<div class="sk dark" style="height:78px;border-radius:15px"></div>`).join("")}</div>`}

function nav(){const el=document.getElementById("nav");
 if(S.v==='create-post'){el.style.display='none';el.replaceChildren();return}
 if(window.ZimiHome&&window.ZimiHome.nav())return;
 if(['broadcast','live'].includes(S.v)){el.style.display='none';return}
 if(["welcome","login","precall","dial","dialback","waiting","ring","incoming","hcall","summary","kyc","agency","payout","awards","host","call","voice","thread","setup","board","search","post","user","coins","all-creators","wallet","transactions","calls","blocked","safety","help","editprofile"].includes(S.v)){el.style.display="none";return}el.style.display="flex";
 el.innerHTML=[["home","Home","home"],["chats","Chat","chat"],["profile","Profile","user"],["settings","Settings","set"]]
  .map(([v,l,i])=>`<button class="${S.v===v?"on":""}" onclick="go('${v}')"><span class="ic">${I(i)}</span>${l}</button>`).join("")}

function card(h){
 if(window.ZimiHome)return homeTile(h);
 return `<div class="card" role="button" tabindex="0" aria-label="Open ${esc(h.n)} profile" onclick="go('host','${domId(h.id)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();go('host','${domId(h.id)}')} ">${portrait(h)}<span class="scrim"></span>
 ${h.top?`<span class="top10">TOP 10 &middot; Hourly</span>`:`<span class="cat">${esc(h.tag)}</span>`}
 <button class="lv" aria-label="Join ${esc(h.n)} live" onclick="event.stopPropagation();go('call','${domId(h.id)}')">${I("vid",11)}LIVE</button>
 <span class="cbot"><span class="cnm">${esc(h.n)} &#127470;&#127475;</span></span></div>`}

function vHome(){
 if(window.ZimiHome)return window.ZimiHome.render();
 const T=[["following","Following"],["explore","Explore"],["foryou","For You"],["new","New"]];
 let L=H.slice();
 if(S.tab==="following")L=L.filter(h=>h.fol);
 else if(S.tab==="new")L=L.filter(h=>h.nw);
 else if(S.tab==="foryou")L=L.sort((a,b)=>parseFloat(b.v)-parseFloat(a.v));
 L=L.sort((a,b)=>b.live-a.live||b.on-a.on);
 const cards=L.map(card);
 if(isHost()&&S.online&&S.vis&&S.tab!=="following")cards.unshift(myCard());
 return ` ${hostStrip()}${loading("home")?skCards(8):cards.length?`<div class="grid fade">${cards.join("")}</div>`:
  `<div class="s13 muted" style="text-align:center;padding:48px 20px">Nobody here yet. Try another tab or filter.</div>`}
 <div style="height:10px"></div>`}
function setTab(t){S.tab=t;r()}

/* One source of truth for a host's posts, shared by the grid and the viewer. */
/* Senders who spend on a host. Stable ids so their profiles are linkable. */
function sid(nm){return "u_"+nm.toLowerCase().replace(/[^a-z]/g,"")}
const SCITY=["Delhi","Pune","Kolkata","Jaipur","Surat","Kochi","Bhopal","Nagpur","Patna","Indore"];
function sender(id){
 if(PEOPLE[id])return PEOPLE[id];
 const nm=SENDERS.find(x=>sid(x)===id);
 if(!nm)return null;
 const i=SENDERS.indexOf(nm);
 return {id,n:nm,seed:(i*37)%60+3,live:0,on:1,host:0,
  tag:"Supporter",c:SCITY[i%SCITY.length],
  lvl:(i*7)%28+6,
  sent:((i*613)%740+160)*1000,
  recv:((i*271)%120+8)*1000,
  v:((i*83)%900+40)+"",
  hosts:(i%6)+3,
  joined:["Jan","Mar","May","Aug","Oct"][i%5]+" 2026"};
}

/* Hosts and senders render through the same profile shape. */
function asProfile(x,isHost){
 return isHost
  ? {id:x.id,n:x.n,seed:x.seed,on:x.on,tag:x.tag,c:x.c,host:1,avatarUrl:x.avatarUrl,coverUrl:x.coverUrl,gender:x.gender,
     lvl:(x.seed%40)+8,recv:lifetime(x),sent:((x.seed*409)%260+18)*1000,
     fol:x.v,following:(x.seed%400)+90}
  : {id:x.id,n:x.n,seed:x.seed,on:1,tag:x.tag,c:x.c,host:0,avatarUrl:x.avatarUrl,coverUrl:x.coverUrl,gender:x.gender,
     lvl:x.lvl,recv:x.recv,sent:x.sent,fol:x.v,following:x.hosts*7};
}
function mvpsFor(h){
 return SENDERS.map((nm,i)=>({id:sid(nm),n:nm,seed:(h.seed*3+i*29)%60+2,live:0,on:1,
  c:Math.round(((h.seed*197+i*911)%520+80)*1000/(i*0.55+1))}))
  .sort((a,b)=>b.c-a.c);
}

function postsFor(h){
 if(!DEMO)return [];
 return Array.from({length:12},(_,i)=>({
  i,
  seed:(h.seed*7+i*13)%42+i,
  vid:(h.seed+i)%3===0,
  likes:((h.seed*31+i*137)%480)+14,
  cap:CAPS[(h.seed+i)%CAPS.length]}));
}

function vHost(){if(window.ZimiPublicProfile)return window.ZimiPublicProfile.render();return profilePage(asProfile(g(S.h),true),g(S.h))}
function vUser(){
 if(window.ZimiPublicProfile)return window.ZimiPublicProfile.render();
 const u=sender(S.u);
 if(!u)return `<div class="empty">That supporter is no longer here.</div>`;
 return profilePage(asProfile(u,false),u);
}

/* One page for hosts, supporters and the signed-in user's own profile. */
function profilePage(p,raw,self){
 const t=S.ht||"posts";
 let posts=postsFor(raw);
 if(self&&S.postData.length)posts=S.postData.map((src,i)=>({i,custom:src,vid:0,likes:0})).concat(posts).slice(0,12);
 const list=self?myMvps():p.host?(raw.fresh?(p.recv?[{id:"me",n:"You",seed:me.seed,c:p.recv}]:[]):mvpsFor(raw)):backedFor(raw);
 const back=p.host?"go('home')":"history_back()";
 const followed=!!S.following[p.id];
 const coverSource=imageSrc(self?S.coverData:p.coverUrl||raw.coverUrl);
 const cover=coverSource?`<img src="${coverSource}" alt="${self?"Your cover":esc(p.n+"'s cover")}">`:artC(p.seed);
 const avatar=self&&S.avatarData?`<span class="av" style="width:54px;height:54px"><img src="${imageSrc(S.avatarData)}" alt="Your profile photo"></span>`:av(p,54,"none");

 return `<div class="hp">
  <div class="hpcover">
   ${cover}
   ${self?"":`${backButton(back,{media:true,slot:"hpc"})}`}
   ${p.on?`<span class="hplive">Online</span>`:""}
  </div>

  <div class="hpid">
   <span class="hpav">${avatar}</span>

   <div class="hpname"><span class="nm">${esc(p.n)}</span>
    ${(self?p.verified:p.host)?`<span class="hpverified" role="img" aria-label="Verified user" title="Verified user">${I("check",13)}</span>`:""}
    ${self?`<button class="hpfollow" onclick="go('editprofile')">Edit profile</button>`:p.host?`<button class="hpfollow ${followed?'on':''}" onclick="toggleFollow('${domId(p.id)}',event)">${followed?'Following':'+ Follow'}</button>`:""}</div>

   <div class="hpmeta">
    <span class="hpchip">Lv ${esc(p.lvl)}</span>
    <span class="hpchip">${esc(p.tag)}</span>
    <span class="hpchip">ID ${66200000+p.seed*137} ${I("copy",11)}</span></div>

   <div class="hpfol"><b>${esc(p.following)}</b> Following <span class="faint">&middot;</span>
    <b>${esc(p.fol)}</b> Followers <span class="faint">&middot;</span> ${esc(p.c)}</div>

   <div class="hpcards">
    <button class="hpcard"><span class="t">${I("gift",13)} Gift gallery</span>
     <span class="v">${gem}${n(p.recv)}</span></button>
    <button class="hpcard"><span class="t">${I("send",13)} Coins sent</span>
     <span class="v">${gem}${n(p.sent)}</span></button>
    <button class="hpcard"><span class="t">${I("heart",13)} Followers</span>
     <span class="v">${esc(p.fol)}</span></button></div>
  </div>

  <div class="hptabs">
   ${[["posts","grid","Posts"],["mvp","cup",p.host||self?"MVPs":"Backing"]].map(([k,ic,lb])=>
    `<button class="${t===k?"on":""}" onclick="S.ht='${k}';r()">${I(ic,17)}<span>${lb}</span></button>`).join("")}</div>

  ${t==="mvp"&&(p.host||self)?mvpBlock(p,raw,self,list):t==="mvp"
   ? `<div class="mvp">${list.map((m,i)=>`<button class="mrow ${i<3?"p"+(i+1):""}" onclick="${m.host?`go('host','${domId(m.id)}')`:`go('user','${domId(m.id)}')`}">
       <span class="mrank r${i<3?i+1:0}">${i+1}</span>
       <span class="bav">${avc(m,40)}</span>
       <span class="mname">${esc(m.n)}${i===0?`<span class="mtag">${p.host?"TOP MVP":"TOP HOST"}</span>`:""}</span>
       <span class="mcoin">${gem}${n(m.c)}</span></button>`).join("")}</div>`
   : self&&window.contentSurface?.('posts','posts','Loading your posts')?contentSurface('posts','posts','Loading your posts') : `<div class="hpgrid">${posts.map(x=>`<button class="post" ${self?'':`onclick="openPost(${x.i})"`}>
       ${x.custom?`<img src="${imageSrc(x.custom)}" alt="Your post">`:artC(x.seed)}
       ${x.vid?`<span class="pl">&#9654;</span>`:""}
       <span class="lk">${I("heart",11)}${x.likes}</span></button>`).join("")}</div>`}
 </div>

 ${self?'':`<div class="hpbar">
  <button class="msg" aria-label="Message" ${!DEMO&&window.zcCanChat&&!zcCanChat(p.id)?'disabled':''} onclick="go('thread','${domId(p.id)}')">${I("chat",20)}</button>
  ${p.host
   ? `<button class="msg" aria-label="Start voice call" onclick="go('voice','${domId(p.id)}')">${I("ph",20)}</button>
      <button class="cta" onclick="go('precall','${domId(p.id)}')">${I("vid",19)} Start video call</button>`
   : `<button class="cta" style="background:var(--raised);color:var(--ink)">${I("heart",18)} Follow</button>`}
 </div>`}`}

/* The hosts a sender backs, biggest first. */
function backedFor(u){
 return H.concat(EXTRA).map((h,i)=>({id:h.id,n:h.n,seed:h.seed,on:h.on,live:h.live,host:1,avatarUrl:h.avatarUrl,coverUrl:h.coverUrl,gender:h.gender,
  c:Math.round(((u.seed*173+i*577)%420+60)*1000/(i*0.4+1))}))
  .sort((a,b)=>b.c-a.c).slice(0,8);
}

function vSetup(){
 if(window.ZimiHome)return homeCallSetup();
 const h=me, tierIdx=1;
 return `<div class="setup">
 <div class="stage">
  ${S.cam?art(h.seed):`<div class="camoff"><span>${I("camoff",26)}</span><b>Camera is off</b>
    <i>Viewers will see your profile photo</i></div>`}
  <div class="guide"></div>
  <div class="stopbar">
   ${backButton("go('home')",{label:"Cancel",media:true,slot:"sicon"})}
   <span style="flex:1"></span>
   <button class="sicon ${S.mic?"":"off"}" aria-pressed="${S.mic?"false":"true"}"
    aria-label="${S.mic?"Mute microphone":"Unmute microphone"}"
    onclick="S.mic=S.mic?0:1;r()">${I(S.mic?"mic":"micoff",18)}</button>
   <button class="sicon ${S.cam?"":"off"}" aria-pressed="${S.cam?"false":"true"}"
    aria-label="${S.cam?"Turn camera off":"Turn camera on"}"
    onclick="S.cam=S.cam?0:1;r()">${I(S.cam?"flip":"camoff",18)}</button></div>

  <div class="scard">
   <div style="display:flex;align-items:center;gap:7px">
    <span style="font-size:12.5px;font-weight:700;color:#ff5cae;font-variant-numeric:tabular-nums">${n(TIERS[tierIdx])}/h</span>
    <span style="font-size:10.5px;color:rgba(255,255,255,.45)">${n(150000)} left to upgrade</span></div>
   <div class="gchip" style="margin-top:7px">${TIERS.map((t,i)=>`<button class="${i===tierIdx?"on":""}">${n(t)}/h</button>`).join("")}</div>
   <button class="visrow" onclick="toggleVis()" aria-pressed="${!!S.vis}">
    <span class="tx"><b>${S.vis?"Online":"Offline"} on Home during calls</b>
     <span>${S.vis?"Others can still find you and call while you're on a call.":"You disappear from Home while on a call. Incoming calls still ring."}</span></span>
    <span class="switch ${S.vis?"on":""}"></span></button>
  </div>

  <div class="hint">Keep centred, head and shoulders in frame</div>
 </div>

 <div class="actbar">
  <button class="rnd" aria-label="Beauty and effects" onclick="S.sh='fx';r()">${I("star",19)}</button>
  <button class="gb" onclick="go('waiting')">${S.cam?"Go online":"Go online · camera off"}</button>
  <button class="rnd" aria-label="Mission" onclick="S.sh='mission';r()">${I("cup",19)}</button>
  <button class="rnd" aria-label="Gift target" onclick="S.sh='gift';r()">${I("gift",19)}</button></div>
 ${S.sh==="fx"?fxSheet():S.sh==="mission"?missionSheet():S.sh==="gift"?giftSheet():""}
</div>`}

function shWrap(title,sub,inner){
 return `<div class="tray"><div class="veil" onclick="S.sh=0;r()"></div>
  <div class="panel">
   <div class="thead"><span><span class="tt">${esc(title)}</span><br><span class="sub">${esc(sub)}</span></span>
    <button class="xbtn" aria-label="Close" onclick="S.sh=0;r()">&times;</button></div>
   <div class="shbody">${inner}</div></div></div>`}

function fxSheet(){
 return shWrap("Beauty and effects",S.v==="setup"?"Applies to your camera before your next call":"Changes apply now and stay on for your next calls",
 window.ZimiBeauty?.picker?ZimiBeauty.picker():'')}

function missionSheet(){
 const goal=S.goal, prog=S.gifted||0, pct=Math.min(100,goal?prog/goal*100:0);
 const gl=GOALS.find(x=>x[0]===goal)[1];
 return shWrap("Mission","Your target rises as coins come in",
 `<div class="gchip">${GOALS.map(([v,l])=>`<button class="${S.goal===v?"on":""}" onclick="S.goal=${v};r()">${l}</button>`).join("")}</div>
  <div class="msum"><span class="big">${n(prog)}</span><span class="of">of ${gl} &middot; ${pct.toFixed(1)}%</span></div>
  <div class="mbar"><i style="width:${pct}%"></i></div>
  <div class="sech" style="margin-top:18px"><b>Tasks</b><span>resets at midnight</span></div>
  ${TASKS.map(([t,d,rw],i)=>{const done=[0,0,0][i],tot=[60,20,500][i];
   return `<div class="task">
    <span class="ti">${I(["cup","gift","star"][i],17)}</span>
    <span class="tx"><span class="tn">${t}</span><span class="td">${d}</span>
     <span class="tb"><i style="width:${(done/tot*100).toFixed(0)}%"></i></span></span>
    <span class="rw">${gem}${rw}</span></div>`}).join("")}`)}

function giftSheet(){
 const f=GIFTS[S.fav];
 return shWrap("Gift target","Pick the gift you'll ask viewers for",
 `<div class="favrow">${GIFTS.map(([l,e,v],i)=>`<button class="${S.fav===i?"on":""}" onclick="S.fav=${i};r()" aria-label="${l}">
    <span class="gl">${e}</span><span class="gc">${n(v)}</span></button>`).join("")}</div>
  <div class="gchip" style="margin-top:10px">${FAVN.map(c=>`<button class="${S.favn===c?"on":""}" onclick="S.favn=${c};r()">${c} &times;</button>`).join("")}</div>
  <div class="pnum" style="margin-top:9px"><span>${f[1]} ${f[0]}</span><span>${S.favGot||0} / ${S.favn} &middot; ${n(f[2]*S.favn)} coins</span></div>`)}

function pickFx(i){S.bsel[S.btab]=i;if(window.ZimiBeauty)ZimiBeauty.sync();r()}
function setFxStrength(value){if(window.ZimiBeauty)ZimiBeauty.setStrength(S.btab,S.bsel[S.btab],value)}
function resetFx(){S.bsel={Beauty:0,Makeup:0,Sticker:0,Filters:0,"Image quality":0};if(window.ZimiBeauty)ZimiBeauty.reset();r()}

/* A rough on-screen stand-in for the chosen beauty filter, so changes are visible. */
function fxCss(){
 const f=["","saturate(1.25) contrast(1.05)","sepia(.35) saturate(1.3)","hue-rotate(-12deg) saturate(1.2)","grayscale(.35) contrast(1.15)","hue-rotate(25deg) saturate(1.1)"][S.bsel.Filters]||"";
 return (S.bsel.Beauty?"brightness(1.08) ":"")+f}
function hostCallCamera(){return S.v==='hcall'||S.bgCall?.view==='hcall'||isHost()}
function camOn(){return hostCallCamera()?S.cam:S.scam}
function toggleCam(){if(hostCallCamera())S.cam=S.cam?0:1;else S.scam=S.scam?0:1;r()}
function video(p){
 if(p===me&&!camOn())return `<div class="vcoff">${I("camoff",22)}<span>Camera off</span></div>`;
 if(!DEMO&&window.ZimiMedia)return `<video class="zh-call-video ${p===me?'zh-call-local':''}" ${p===me?'data-zimi-local muted':'data-zimi-remote'} autoplay playsinline></video>`;
 return p===me?`<div style="position:absolute;inset:0;filter:${fxCss()||"none"}">${art(p.seed)}</div>`:art(p.seed)}
function fxOn(){return window.ZimiBeauty&&!DEMO?ZimiBeauty.getState().status==='ready':Object.values(S.bsel).some(Boolean)}
/* One ⋯ button under the video tile; beauty, mute and camera live in its menu. */
function more(){
 const warn=!S.mic||!camOn();
 return `<div class="more">
  <button class="morebtn ${S.more?"open":""}" aria-label="More options" aria-expanded="${!!S.more}" onclick="S.more=!S.more;r()">${I("dots",18)}${warn?`<i></i>`:""}</button>
  </div>
  ${S.more?`<div class="moreveil" onclick="S.more=0;r()"></div><div class="moremenu" role="menu">
   <button role="menuitem" onclick="S.more=0;S.btab=S.btab||'Beauty';S.sh='fx';r()">${I("star",17)}<span>Beauty &amp; filters</span><em class="${fxOn()?"on":""}">${fxOn()?"On":"Off"}</em></button>
   <button role="menuitem" onclick="S.mic=S.mic?0:1;r()">${I(S.mic?"mic":"micoff",17)}<span>${S.mic?"Mute":"Unmute"}</span><em class="${S.mic?"on":"off"}">${S.mic?"Mic on":"Muted"}</em></button>
   <button role="menuitem" onclick="toggleCam()">${I(camOn()?"flip":"camoff",17)}<span>${camOn()?"Turn camera off":"Turn camera on"}</span><em class="${camOn()?"on":"off"}">${camOn()?"On":"Off"}</em></button>
  </div>`:""}`}
/* Main video plus a small tile; tapping the tile swaps who is in the middle. */
function stage(main,tile){
 const [a,b]=S.swap?[tile,main]:[main,tile];
 return `<div style="position:absolute;inset:0">${video(a)}<div class="vshade"></div></div>
 <button class="pip" aria-label="Swap videos" onclick="S.swap=!S.swap;r()">${video(b)}<span>${b===me?"You":esc(first(b.n))}</span></button>`}
/* One slim bar: back, timer (+ Home visibility for hosts), then earnings (hosts) and ⋯. */
function topBar(host){
 return `<div class="ctop">
  ${backButton(host?"hostEnd('end')":"endCall()",{label:"End call",media:true,slot:"cback"})}
  <span class="cstat"><i class="rec"></i><span id="ck">${clock(S.sec)}</span>
   ${host?`<span class="csep"></span><button class="cvis ${S.vis?"on":""}" aria-pressed="${!!S.vis}" aria-label="${S.vis?"Visible on Home, tap to hide":"Hidden from Home, tap to show"}" onclick="toggleVis()">${I(S.vis?"eye":"eyeoff",14)}${S.vis?"Visible":"Hidden"}</button>`:""}</span>
  <span style="flex:1"></span>
  ${host?`<span class="cearn" title="${n(Math.round(S.earned))} coins this session"><span>This session</span><b id="earn">${gem}+${kfmt(Math.round(S.earned))}</b></span>`:""}
  ${more()}</div>
 <div class="goalrow" id="gch"></div>
 ${host&&feeShown()?`<div class="feechip ${S.feeOk?"ok":""}" id="fee">${feeChip()}</div>`:""}`}
function idPill(p,coins){
 return `<div class="idpill">
   ${avc(p,38)}
   <span class="tx"><span class="nm">${esc(p.n)}</span>
    <span class="co ${coins?"coins":""}">${coins?gem+n(lifetime(p)):`ID ${66200000+p.seed*137}`}</span></span>
   <button class="quickfollow ${S.following[p.id]?'on':''}" aria-label="${S.following[p.id]?'Unfollow':'Follow'} ${esc(p.n)}" onclick="toggleFollow('${domId(p.id)}',event)">${S.following[p.id]?'✓':'+'}</button></div>`}

function vCall(){const h=g(S.h);
 if(window.ZimiHome)return homeCallView(false);
 return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;background:#000;overflow:hidden">
 ${stage(h,me)}
 ${topBar(0)}
 <div class="fx" id="fl"></div>
 <div id="wn" style="position:relative;margin-top:auto;padding:0 14px"></div>
 <div class="lvfeed" id="rfeed"></div>
 <div class="lvstrip">${GIFTS.map(([l,e,v,k])=>`<button aria-label="Send ${l}"
   onclick="sendGift('${l}','${e}',${v},'${k||""}')">${giftSticker(l)?`<span class="em media"><img src="${giftStillUrl(l)}" alt=""></span>`:`<span class="em">${e}</span>`}<span class="pr">${gem}${n(v)}</span></button>`).join("")}</div>

 ${S.cmp?"":`<div class="lvbar">
  <button class="rndb" aria-label="Chat" onclick="S.cmp=!S.cmp;r()">${I("chat",21)}</button>
  ${idPill(h,1)}
  <button class="rndb endb" aria-label="End call" onclick="endCall()">${I("ph",21)}</button>
  <button class="rndb giftb" aria-label="All gifts" onclick="S.tray=1;r()">${I("gift",21)}</button></div>`}
 ${S.cmp?`<div class="lvcomp">
   ${av(me,34,"none")}
   <input id="rmsg" placeholder="Say something..." onkeydown="if(event.key==='Enter')rsay()">
   <button class="csend" onclick="rsay()" aria-label="Send">${I("send",19)}</button>
   <button class="cclose" onclick="S.cmp=0;r()" aria-label="Close">&times;</button></div>`:""}
 ${S.tray?giftTray():S.sh==="fx"?fxSheet():""}</div>`}

function vVoice(){const h=g(S.h);
 if(window.ZimiHome)return homeCallView(false);
 return `<div class="voicecall">
  ${backButton("endCall()",{label:"End call",media:true,slot:"voiceback"})}
  <div class="voiceorb">${avc(h,104)}</div>
  <h2>${esc(h.n)}</h2>
  <p>Voice call</p>
  <strong id="ck">00:00</strong>
  <div class="voiceactions">
   <button class="voiceaction ${S.spk?'on':''}" aria-label="${S.spk?'Turn speaker off':'Turn speaker on'}" onclick="S.spk=S.spk?0:1;r()">${I("vol",22)}<span>Speaker</span></button>
   <button class="voiceend" aria-label="End voice call" onclick="endCall()">${I("ph",25)}</button>
   <button class="voiceaction ${S.mic?'':'on'}" aria-label="${S.mic?'Mute microphone':'Unmute microphone'}" onclick="S.mic=S.mic?0:1;r()">${I(S.mic?"mic":"micoff",22)}<span>Mute</span></button>
  </div>
 </div>`}

/* coins the host has taken in, all time */
function lifetime(h){if(h.fresh)return S.giftedTo[h.id]||0;return ((h.seed*97531)%8600000)+920000+(S.gifted||0)}

/* Room chat. Painted on its own so typing never loses focus. */
const REPLIES=["haha okay","yes, one second","tell me more","that's a good one",
 "you're too kind","let me try that next","I hear you","noted, coming up"];

function rsay(){
 const i=document.getElementById("rmsg");
 if(!i||!i.value.trim())return;
 const text=i.value.trim();
 S.rmsgs.push(["me","You",text]);
 i.value=""; paintFeed(); i.focus();
 Native.send("chat.send",{to:S.v==="hcall"?S.caller.id:S.h,text,inCall:true});
 hostReply();
}

/* the host answers so the feed reads as a conversation, not a monologue */
function hostReply(){
 if(!DEMO)return;
 clearTimeout(S.rt);
 S.rt=setTimeout(()=>{
  if(S.v!=="call"&&S.v!=="hcall")return;
  const h=S.v==="hcall"?S.caller:g(S.h);
  S.rmsgs.push(["host",h.n.split(" ")[0],REPLIES[Math.floor(Math.random()*REPLIES.length)]]);
  paintFeed();
 },1100+Math.random()*900);
}
function paintFeed(){
 // Call chat is transient; bound gifts, sent messages and system notices too,
 // so long calls cannot accumulate an ever-growing layout and message array.
 if(S.rmsgs.length>100)S.rmsgs.splice(0,S.rmsgs.length-100);
 const f=document.getElementById("rfeed");
 if(!f)return;
 f.innerHTML=S.rmsgs.map(([k,w,t])=>`<div class="lvmsg ${["me","host","sys","gift"].includes(k)?k:"host"}">
  ${w?`<span class="who">${esc(w)}</span>`:""}<span class="txt">${escChat(t)}</span></div>`).join("");
 f.scrollTop=f.scrollHeight;
}

function giftTray(){
 if(window.ZimiHome){Home.giftTo=S.v==='hcall'?S.caller.id:S.h;return homeGiftSheet()}
 const tier=v=>v>=19999?"epic":v>=5999?"rare":"";
 const lab=v=>v>=19999?"LGD":v>=5999?"RARE":"";
 return `<div class="tray"><div class="veil" onclick="S.tray=0;r()"></div>
  <div class="panel">
   <div class="thead">
    <span><span class="tt">Send a gift</span><br><span class="sub">Coins go straight to ${S.v==="hcall"?esc(first(S.caller.n)):"the host"}</span></span>
    <button class="addc" onclick="go('coins')">${gem}${window.contentBalance?contentBalance():n(S.bal)} &nbsp;+</button>
    <button class="xbtn" aria-label="Close" onclick="S.tray=0;r()">&times;</button></div>
   ${loading("gifts",420)?skGifts(12):`<div class="ggrid fade">${GIFTS.map(([l,e,v,k])=>`<button class="gi ${tier(v)} ${giftSticker(l)?"media":""}" onclick="sendGift('${l}','${e}',${v},'${k||""}')">
     ${lab(v)?`<span class="tier">${lab(v)}</span>`:""}
     ${giftSticker(l)?`<span class="gl"><img src="${giftStillUrl(l)}" alt=""></span>`:`<span class="gl">${e}</span>`}<span class="gn">${l}</span><span class="gc">${gem}${n(v)}</span></button>`).join("")}</div>`}
  </div></div>`}

function sendGift(l,e,v,k){
 if(S.bal<v)return coinRequireRecharge();
 if(!DEMO){Native.send("gift.send",{to:S.v==="hcall"?S.caller.id:S.h,gift:l,coins:v,inCall:S.v!=="thread"});return}
 S.bal-=v; S.tray=0; S.sh=0;
 Native.send("gift.send",{to:S.v==="hcall"?S.caller.id:S.h,gift:l,coins:v,inCall:S.v!=="thread"});
 if(S.v==="thread"){
  S.msgs.push({kind:"gift",mine:true,at:new Date().toISOString(),status:"sent",gift:{name:l,html:e,coins:v}});
  r(); paint(); playGift(l,e,v,k); return}
 if(S.v==="hcall"){
  S.rmsgs.push(["gift","You",`sent ${e} ${l} to ${first(S.caller.n)}`]);
  r(); playGift(l,e,v,k,`You sent ${first(S.caller.n)} ${l} &middot; ${n(v)}`); hostReply(); return}
 S.gifted=(S.gifted||0)+v; S.giftN=(S.giftN||0)+1; S.giftedTo[S.h]=(S.giftedTo[S.h]||0)+v;
 if(GIFTS[S.fav] && GIFTS[S.fav][0]===l)S.favGot=(S.favGot||0)+1;
 S.rmsgs.push(["gift","You",`sent ${e} ${l} &middot; ${n(v)}`]);
 r(); playGift(l,e,v,k); hostReply();
}

/* Render only the supplied transparent gift; its file owns the animation. */
function playGift(l,e,v,k,label,mediaUrl){
 const f=document.getElementById("fl");if(!f)return;
 const media=giftMotionUrl(l,mediaUrl),frag=document.createElement("div");
 frag.style.cssText="position:absolute;inset:0;pointer-events:none";
 const art=document.createElement("div");art.className="fxg";
 if(media){const img=document.createElement("img");img.src=media;img.alt=l;art.appendChild(img)}
 else{const emoji=document.createElement("span");emoji.className="em";emoji.innerHTML=giftGlyph(e);art.appendChild(emoji)}
 frag.appendChild(art);f.appendChild(frag);
 setTimeout(()=>frag.remove(),media?8000:2400);
}

function tick(){if(!["call","voice"].includes(S.v))return;const h=g(S.h);
 const cost=document.getElementById("zr-call-cost");if(cost&&window.zrCallCost)cost.textContent=zrCallCost(false);
 const c=document.getElementById("ck");if(c)c.textContent=String(Math.floor(S.sec/60)).padStart(2,"0")+":"+String(S.sec%60).padStart(2,"0");
 const b=document.getElementById("bl");if(b)b.innerHTML=gem+n(S.bal);
 const lc=document.querySelector(".idpill .co.coins");
 if(lc)lc.innerHTML=gem+n(lifetime(h));
 paintGoal();
 const w=document.getElementById("wn");
 if(w)w.innerHTML=S.bal<h.rate?`<div style="background:rgba(0,0,0,.65);border:1px solid var(--live);border-radius:16px;padding:12px;margin-bottom:10px">
  <div style="color:#fff;font-size:13.5px;font-weight:600">Balance runs out next minute</div>
  <div class="s12" style="color:rgba(255,255,255,.65);margin-top:2px">The line drops automatically at zero.</div></div>`:""}

/* The host's mission (coin target) and the gift they ask for. Shown on both sides of a call. */
function paintGoal(){
 const gc=document.getElementById("gch");if(!gc)return;
 const host=S.v==="hcall",goal=S.goal,h=host?null:g(S.h),who=host?"Your":`${first(h.n)}'s`;
 /* senders see the host's whole mission, including gifts from the host's other supporters */
 const base=h?Math.round(((h.seed*7919)%1000)/1000*goal*.6):0,baseAsk=h?h.seed%Math.max(1,S.favn-2):0;
 const prog=(S.gifted||0)+base,pct=Math.min(100,goal?prog/goal*100:0),f=GIFTS[S.fav];
 const gl=GOALS.find(x=>x[0]===goal)[1],done=pct>=100;
 const got=(S.favGot||0)+baseAsk,fpct=Math.min(100,got/S.favn*100),fdone=fpct>=100;
 const C=S.cel;
 if(fdone&&!C.ask){C.ask=1;celebrate("ask",host?`Gift target complete! You received ${S.favn} &times; ${f[0]}.`:`${who} gift target is complete. Thanks for being part of it!`)}
 if(done&&!C.mission){C.mission=1;celebrate("mission",host?`Mission accomplished! You reached ${gl} coins.`:`${who} mission is accomplished: ${gl} coins reached!`)}
 gc.innerHTML=`${C.ask===2?"":`<button class="gcard ask ${fdone?"done":""}" ${host?"":`onclick="sendAsk()"`} aria-label="Gift target: ${f[0]}, ${Math.min(got,S.favn)} of ${S.favn}">
   <span class="gem">${f[1]}</span>
   <span class="gbody"><span class="gtop"><span class="glab">Gift target</span><span class="gval">${fdone?"&#10003;":`${Math.min(got,S.favn)}/${S.favn}`}</span></span>
    <span class="gsub">${gem}${kfmt(f[2])}</span>
    <span class="gbar"><i style="width:${fpct}%"></i></span></span></button>`}
  ${C.mission===2?"":`<div class="gcard mission ${done?"done":""}" aria-label="Mission ${gl}, ${pct.toFixed(0)} percent">
   <span class="gbody"><span class="gtop"><span class="glab">Mission <em>${gl}</em></span><span class="gval">${done?"&#10003;":`${pct<1&&pct>0?"<1":pct.toFixed(0)}%`}</span></span>
    <span class="gsub">${gem}${n(prog)} <i>/ ${gl}</i></span>
    <span class="gbar"><i style="width:${pct}%"></i></span></span></div>`}`}

/* Completion pop-ups. They live outside #screen so re-renders don't restart them;
   after 3 seconds the finished card is removed and the other one moves up. */
function celebrate(kind,text){S.celq.push({kind,text});if(S.celq.length===1)nextCeleb()}
function nextCeleb(){
 const c=S.celq[0];if(!c)return;
 const el=document.createElement("div");
 el.className="celeb";el.setAttribute("role","status");
 el.innerHTML=`<div class="celcard"><span class="celico">${c.kind==="ask"?"&#127873;":"&#127942;"}</span>
  <b>Congratulations!</b><span>${esc(c.text)}</span></div>`;
 document.querySelector(".app").appendChild(el);
 setTimeout(()=>{el.classList.add("out")},2600);
 setTimeout(()=>{el.remove();S.cel[c.kind]=2;S.celq.shift();
  if(S.v==="call"||S.v==="hcall")paintGoal();nextCeleb()},3000)}
/* A sender tapping the asked-for gift sends it. */
function sendAsk(){const [l,e,v,k]=GIFTS[S.fav];if(S.bal<v)return coinRequireRecharge();sendGift(l,e,v,k||"")}

/* Compact coin count for tight spots, in the same K / M style as the mission goals. */
function kfmt(v){return v>=1e6?(v/1e6).toFixed(v>=1e7?1:2).replace(/\.0+$/,"")+"M":v>=1e5?(v/1e3).toFixed(1).replace(/\.0$/,"")+"K":n(v)}
/* Missed calls, per role: senders miss hosts, hosts miss senders. */
function missedRows(){
 return S.missed[S.role].map(m=>{const p=callPerson(m.id);return p&&{...m,p}}).filter(Boolean)}
function callBack(id){
 S.missed[S.role]=S.missed[S.role].filter(m=>m.id!==id);
 if(isHost()){S.caller=sender(id);S.nextCallVoice=false;S.dialFrom={view:"calls"};go("dialback")}else go("precall",id)}
function missedList(){
 const pending=window.contentSurface?.('missed','rows','Loading missed calls');if(pending)return pending;
 const L=missedRows();
 if(!L.length)return `<div class="acctcard emptycompact" style="margin:14px"><span class="acctico">${I("ph",22)}</span>
  <h3>No missed calls</h3><p>Calls you miss will show up here so you can call back.</p></div>`;
 return `<div class="msec"><div class="mcard">${L.map(m=>`<div class="mcrow">
   <span class="callav">${avc(m.p,42)}<span class="badge miss">${I(m.kind==="voice"?"ph":"vid",9)}</span></span>
   <span class="mctx"><b>${esc(m.p.n)}</b><span>${m.kind==="voice"?"Voice":"Video"} &middot; ${esc(m.when)}</span></span>
   <button class="mcback" aria-label="Call ${esc(m.p.n)} back" onclick="callBack('${domId(m.id)}')">${I(m.kind==="voice"?"ph":"vid",16)}<span>Call back</span></button></div>`).join("")}</div></div>`}

function vChats(){
 const q=(S.q||"").toLowerCase(), tab=S.ctab||"msgs", miss=missedRows().length;
 const L=CH.filter(([id,l])=>{const h=g(id);return !q||h.n.toLowerCase().includes(q)||l.toLowerCase().includes(q)});
 const unread=CH.reduce((a,c)=>a+c[3],0);
 return `<div class="ctabs" role="tablist">
   <button role="tab" aria-selected="${tab==="msgs"}" class="${tab==="msgs"?"on":""}" onclick="S.ctab='msgs';r()">Messages${unread?`<b>${unread}</b>`:""}</button>
   <button role="tab" aria-selected="${tab==="missed"}" class="${tab==="missed"?"on":""}" onclick="S.ctab='missed';r()">Missed calls${miss?`<b class="miss">${miss}</b>`:""}</button></div>
 ${tab==="missed"?missedList():`<div class="srch"><div>${I("srch",17)}<input id="cq" placeholder="Search conversations" value="${esc(S.q||"")}" oninput="S.q=this.value;paintList()"></div></div>
 <div class="clist" id="clist">${window.contentSurface?.('chats','rows','Loading conversations')||
   (L.length?`<div class="fade">${L.map(row).join("")}</div>`:`<div class="empty">No conversations match that search.</div>`)}</div>`}
 <div style="height:12px"></div>`}
function row([id,l,t,u]){const h=g(id);
 return `<button class="rowlink" onclick="go('thread','${domId(id)}')">
  ${av(h,44)}
  <span style="flex:1;min-width:0">
   <span style="display:flex;align-items:baseline;gap:8px">
    <span class="s15" style="flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.n)}</span>
    <span class="s11" style="color:${u?"var(--accent-ink)":"var(--faint)"};font-weight:${u?600:400}">${esc(t)}</span></span>
   <span style="display:flex;align-items:center;gap:8px;margin-top:2px">
    <span class="s13" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${u?"var(--ink)":"var(--muted)"};font-weight:${u?500:400}">${esc(l)}</span>
    ${u?`<span class="tab" style="background:var(--accent);color:var(--cta-ink);border-radius:99px;min-width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:700;padding:0 5px">${esc(u)}</span>`:""}</span>
  </span></button>`}
function paintList(){const pending=window.contentSurface?.('chats','rows','Loading conversations');if(pending){const el=document.getElementById('clist');if(el)el.innerHTML=pending;return}const q=(S.q||"").toLowerCase();
 const L=CH.filter(([id,l])=>{const h=g(id);return !q||h.n.toLowerCase().includes(q)||l.toLowerCase().includes(q)});
 const el=document.getElementById("clist");
 if(el)el.innerHTML=L.length?L.map(row).join(""):`<div class="empty">No conversations match that search.</div>`}

function focusField(id){const i=document.getElementById(id);
 if(i){i.focus();setTimeout(()=>i.scrollIntoView({block:"nearest"}),260)}}
/* The conversation thread lives in chats.js; loading and server events repaint it through here. */
function paint(){zcPaintThread()}

function vSearch(){ return `<div class="clist" id="sres"></div><div style="height:16px"></div>`}

function searchRows(){
 const q=(S.sq||"").trim().toLowerCase();
 const all=H.concat(EXTRA);
 const L=q?all.filter(h=>h.n.toLowerCase().includes(q)||h.tag.toLowerCase().includes(q)
   ||h.c.toLowerCase().includes(q)):all;
 if(!L.length)return `<div class="empty">No creator matches &ldquo;${esc(S.sq)}&rdquo;.</div>`;
 return (q?"":`<div class="s12 muted" style="padding:12px 16px 4px">Suggested creators</div>`)+
  L.map(h=>`<button class="rowlink" onclick="go('host','${domId(h.id)}')">
   ${av(h,44)}
   <span style="flex:1;min-width:0">
    <span style="display:flex;align-items:center;gap:6px">
     <span class="s15" style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.n)}</span>
     ${window.ZIMI_LIVE_STREAMING_ENABLED&&h.live?`<span class="blive" style="position:static;transform:none">LIVE</span>`:""}</span>
    <span class="s12 muted" style="display:block;margin-top:1px">${esc(h.tag)} &middot; ${esc(h.c)} &middot; ${esc(h.v)} followers</span></span>
   <span class="s12" style="color:var(--accent-ink);font-weight:700">${n(h.rate)}/min</span></button>`).join("")}

function paintSearch(){const el=document.getElementById("sres");if(el)el.innerHTML=searchRows()}

function vPost(){
 const h=g(S.h), posts=postsFor(h);
 return `<div class="pv" id="pv">
  ${posts.map(p=>`<div class="pvi">
   ${artC(p.seed)}
   ${p.vid?`<span class="pvplay">&#9654;</span>`:""}
  </div>`).join("")}
 </div>
 <div class="pvtop">
  ${backButton(`go('host','${domId(h.id)}')`,{label:"Close",media:true,slot:"pvclose"})}
  <span class="pvcount" id="pvc">${(S.pi||0)+1} / ${posts.length}</span></div>
 `}

function openPost(i){S.pi=i;go("post")}
/* Jump the viewer to the tapped post, then keep the counter in step. */
function scrollPost(){
 const pv=document.getElementById("pv");
 if(!pv)return;
 pv.scrollLeft=(S.pi||0)*pv.clientWidth;
 pv.onscroll=()=>{
  const i=Math.round(pv.scrollLeft/pv.clientWidth);
  if(i!==S.pi){S.pi=i;const c=document.getElementById("pvc");
   if(c)c.textContent=`${i+1} / ${postsFor(g(S.h)).length}`}};
}

function history_back(){go(S.back||"home",S.backId)}

// home.js is always bundled and owns the coin packs and PayPlus checkout.
function vCoins(){return window.ZimiHome.coins()}

const TXNS=[
 ["Call with Priya","Today, 11:42 AM",-420,"call"],
 ["Coin pack","Yesterday, 8:16 PM",3400,"topup"],
 ["Gift to Meera","Yesterday, 7:02 PM",-120,"gift"],
 ["Call with Ananya","2 Sep, 10:24 PM",-285,"call"],
 ["Bonus coins","1 Sep, 9:00 AM",250,"topup"]];

function vWallet(){const pending=window.contentSurface?.('wallet','wallet','Loading wallet');if(pending)return '<div class="acct zwallet-page">'+pending+'</div>';const activity=window.contentSurface?.('transactions','rows','Loading recent transactions'),host=isHostWallet(),w=diamondOwnWallet(),checking=!!window.ZimiHostAccess?.checking(),units=Number.isSafeInteger(w?.profileDiamondUnits)&&w.profileDiamondUnits>=0?w.profileDiamondUnits:w?.diamondUnits,ready=!checking&&diamondReady(w);return `<div class="acct zwallet-page">
 <section class="accthero zwallet-balance" aria-label="${host?'Diamond':'Coin'} balance"><div><div class="eyebrow">${host?'Diamond':'Coin'} balance</div><div class="big">${host?diamondIcon(25)+(checking?'<span class="zh-skeleton" role="status" aria-label="Loading diamond balance" aria-busy="true">'+skeletonLine('110px',34)+'</span>':ready?diamondFormat(units):'—'):coinIcon(25)+contentBalance()}</div><p class="sub">${host?'Call & gift earnings':'Available for calls and gifts'}</p>${host&&!checking&&!ready?'<p class="zwallet-earnings-note">Diamond balance unavailable. <button type="button" onclick="contentRetry(\'wallet\')">Retry</button></p>':''}</div>
  ${host?'':`<button type="button" class="cta" onclick="go('coins')">Add coins</button>`}</section>
 ${earnCard()}
 <section class="acctsec zwallet-recent"><div class="accttitle"><h2>Recent activity</h2><button type="button" onclick="go('transactions')">View all</button></div>
  <div class="acctcard zwallet-activity">${activity||(TXNS.length?TXNS.slice(0,3).map(txRow).join(""):`<div class="zwallet-empty">${I('clock',25)}<h3>No activity yet</h3><p>${host?'Your call and gift earnings will appear here.':'Your coin purchases, calls and gifts will appear here.'}</p></div>`)}</div></section></div>`}

function txDiamond(x){return isHostWallet()&&x[6]===1000000&&Number.isSafeInteger(x[5])?x[5]:null}
function txAmount(x){const diamonds=txDiamond(x);return diamonds!==null?diamonds:x[2]===0&&Number.isSafeInteger(x[4])&&x[4]!==0?x[4]:x[2]}
function txRow(x){const [title,time,coins,type,paise]=x,amount=txAmount(x),diamonds=txDiamond(x),money=diamonds===null&&coins===0&&Number.isSafeInteger(paise)&&paise!==0;return `<div class="acctrow">
 <span class="acctico">${I(type==='call'?'ph':type==='gift'?'gift':'wal',16)}</span>
 <span style="flex:1;min-width:0"><span class="main">${esc(title)}</span><span class="meta">${esc(time)}</span></span>
 <span class="end tx-amount ${amount>0?'pos':'neg'}">${amount>0?'+':'−'}${diamonds!==null?diamondFormat(Math.abs(diamonds))+' diamonds':money?'₹'+(Math.abs(amount)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):n(Math.abs(amount))+' coins'}</span></div>`}

function vTransactions(){const pending=window.contentSurface?.('transactions','rows','Loading transactions');if(pending)return '<div class="acct">'+pending+'</div>';const L=TXNS.filter(x=>S.txf==='all'||(S.txf==='in'?txAmount(x)>0:txAmount(x)<0));return `<div class="acct">
 <div class="accttabs">${[['all','All'],['in','Added'],['out','Spent']].map(([k,l])=>`<button class="${S.txf===k?'on':''}" onclick="S.txf='${k}';r()">${l}</button>`).join('')}</div>
 <div class="acctcard">${L.map(txRow).join('')}</div>
 ${L.length?"":`<div class="s13 muted" style="text-align:center;padding:36px 20px">No activity yet.</div>`}
 ${DEMO?`<div class="s11 muted" style="padding:11px 3px;text-align:center">Showing recent demo activity</div>`:""}</div>`}

/* Call history, newest first: who, when, how long, coins, voice or video, who placed
   it and how it ended (status). The other person is a creator, or a member for hosts. */
const CALLS=[
 {id:"aanya",time:"Today, 11:42 AM",at:new Date(Date.now()-2*36e5).toISOString(),duration:"7:00",coins:420,kind:"video",direction:"outgoing",status:"ended"},
 {id:"noor",time:"2 Sep, 10:24 PM",duration:"5:42",coins:285,kind:"voice",direction:"outgoing",status:"ended"},
 {id:"tara",time:"31 Aug, 9:08 PM",duration:"0:00",coins:0,kind:"video",direction:"outgoing",status:"missed"},
 {id:"meher",time:"29 Aug, 8:31 PM",duration:"11:04",coins:552,kind:"video",direction:"incoming",status:"ended"}];
function callPerson(id){return g(id)||sender(id)}
function vCalls(){const pending=window.contentSurface?.('calls','rows','Loading call history');if(pending)return '<div class="acct">'+pending+'</div>';return `<div class="acct"><div class="acctcard">${CALLS.map(({id,time,duration,coins})=>{const h=callPerson(id);if(!h)return '';return `<div class="acctrow">
 <span class="callav">${av(h,38,'none')}<span class="badge">${I('ph',9)}</span></span>
 <span style="flex:1;min-width:0"><span class="main">${esc(h.n)}</span><span class="meta">${esc(time)} · ${esc(duration)}</span></span>
 <span class="end"><span class="meta">${gem}${n(coins)}</span><button onclick="go('precall','${domId(id)}')" style="display:block;margin-top:3px;color:var(--accent-ink);font-size:11.5px;font-weight:750">Call again</button></span></div>`}).join('')}</div></div>`}

function vBlocked(){return `<div class="acct">${S.blocked.length?`<div class="acctcard">${S.blocked.map(id=>{const h=g(id);return `<div class="acctrow">${av(h,38,'none')}<span style="flex:1"><span class="main">${esc(h.n)}</span><span class="meta">Blocked host</span></span><button class="softbtn" style="margin:0" onclick="S.blocked=S.blocked.filter(x=>x!=='${domId(id)}');r()">Unblock</button></div>`}).join('')}</div>`:`<div class="acctcard emptycompact"><span class="acctico">${I('shield',22)}</span><h3>No blocked hosts</h3><p>People you block can’t call or message you. You can manage them here anytime.</p><button class="softbtn" onclick="go('home')">Browse creators</button></div>`}</div>`}

function flipSafe(k){S.safe[k]=S.safe[k]?0:1;r()}
function vSafety(){const prefs=[['discover','Discoverable profile','Let people find you in search'],['requests','Message requests','Allow new people to send requests'],['activity','Activity status','Show when you are online']];return `<div class="acct">
 <div class="acctsec" style="margin-top:0"><div class="accttitle"><span>Privacy controls</span></div><div class="acctcard">${prefs.map(([k,t,d])=>`<button class="acctrow" onclick="flipSafe('${k}')"><span class="acctico">${I('shield',16)}</span><span style="flex:1"><span class="main">${t}</span><span class="meta">${d}</span></span><span class="switch ${S.safe[k]?'on':''}"></span></button>`).join('')}</div></div>
 <div class="acctsec"><div class="accttitle"><span>Safety center</span></div><div class="acctcard">
  <button class="acctrow" onclick="go('blocked')"><span class="acctico">${I('user',16)}</span><span style="flex:1"><span class="main">Blocked accounts</span><span class="meta">Review people you blocked</span></span><span class="ch">›</span></button>
  <button class="acctrow" onclick="S.faq=3;go('help')"><span class="acctico">${I('shield',16)}</span><span style="flex:1"><span class="main">Child safety</span><span class="meta">Age rules and family resources</span></span><span class="ch">›</span></button>
  <button class="acctrow" onclick="S.faq=2;go('help')"><span class="acctico">${I('doc',16)}</span><span style="flex:1"><span class="main">Terms & privacy</span><span class="meta">How BinzoLive protects your information</span></span><span class="ch">›</span></button></div></div></div>`}

const FAQ=[
 ['How do refunds work?','If a recharge fails, coins are not deducted. Completed coin purchases are final in this demo.'],
 ['Why was I charged for a call?','A connection fee starts the call, then coins are deducted per minute at the host’s displayed rate.'],
 ['Your account','You can edit your profile from Settings. Logging out removes this device’s saved sign-in session.'],
 ['Child safety','BinzoLive is designed for adults. Report suspected underage use immediately and avoid sharing personal information.']];
function vHelp(){return `<div class="acct">
 <div class="acctsec" style="margin-top:0"><div class="accttitle"><span>Popular questions</span></div><div class="acctcard">${FAQ.map(([q,a],i)=>`<div><button class="acctrow" onclick="S.faq=S.faq===${i}?-1:${i};r()"><span class="acctico">${I(i<2?'wal':'shield',16)}</span><span class="main" style="flex:1">${q}</span><span class="ch">${S.faq===i?'⌃':'›'}</span></button>${S.faq===i?`<div class="faqbody">${a}</div>`:''}</div>`).join('')}</div></div>
 <div class="acctsec"><div class="accttitle"><span>Contact us</span></div><div class="support"><button onclick="S.faq=0;r()"><b>Billing help</b><span>Refunds and recharges</span></button><button onclick="S.faq=1;r()"><b>Call support</b><span>Charges and connections</span></button></div></div>
 <div class="s11 muted" style="padding:14px 3px;text-align:center">Typical reply time: under 24 hours</div></div>`}

const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/'/g,"&#39;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
/* The server replaces phone numbers and abusive words in chat with █; they show as a blur, never as text. */
const escChat=v=>esc(v).replace(/█+/g,m=>`<span class="chat-hidden" role="img" aria-label="Hidden">${m}</span>`);
// IDs enter inline handlers, so accept only identifier characters rather than
// relying on HTML escaping (which is decoded before JavaScript runs).
const domId=v=>/^[a-zA-Z0-9_-]{1,128}$/.test(String(v??""))?String(v):"";
const imageSrc=v=>typeof v==="string"&&(/^https:\/\/[^\s"'<>]+$/.test(v)||/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(v))?esc(v):"";
const videoSrc=v=>typeof v==="string"&&/^https:\/\/[^\s"'<>]+$/.test(v)?esc(v):"";
const giftGlyph=v=>GIFTS.some(g=>g[1]===v)?v:esc(v);
let mediaSequence=0;
async function pickMedia(e,k){
 const files=Array.from(e.target.files||[]);e.target.value="";
 if(!files.length||S.profileSaving||S.mediaPreparing||S.postPublishing||!["avatar","cover","posts"].includes(k))return;
 const owner=S.user?.id,view=S.v,selection=++mediaSequence;
 const current=()=>S.user?.id===owner&&S.v===view&&mediaSequence===selection;
 S.mediaPreparing=true;S.mediaError="";r();
 try{
  const image=await obReadPhoto(files[0]);
  if(!current())return;
  if(image.length>2*1024*1024)throw new Error("This photo is still too large. Choose a smaller image.");
  if(k==="posts"){S.postDraftData=image;S.postError=""}
  else{S[k+"Data"]=image;S.mediaDirty={...(S.mediaDirty||{}),[k]:true}}
  obHaptic("selection");
 }catch(error){if(current()){S.mediaError=error.message||"This image could not be prepared. Please choose another photo.";obHaptic("error")}}
 finally{if(S.user?.id===owner&&mediaSequence===selection){S.mediaPreparing=false;r()}}
}
function publishPost(){
 if(S.postPublishing||S.profileSaving||S.mediaPreparing||!S.postDraftData)return;
 if(DEMO){S.postData=[S.postDraftData,...S.postData];S.postDraftData="";S.postCaption="";if(S.v==='create-post')go('profile');else r();return appNotice("Preview post added.")}
 S.postPublishing=true;S.postError="";S.postRequestId=++mediaSequence;
 Native.send("media.post.create",{photo:S.postDraftData,caption:S.postCaption||"",requestId:S.postRequestId});r();
}
function saveProfile(){
 if(S.profileSaving||S.mediaPreparing||S.postPublishing)return;
 const profile={name:(S.editName??me.n).trim(),city:(S.editCity||"").trim(),country:(S.editCountry||"").trim(),about:(S.editAbout||"").trim(),...(S.editGender?{gender:S.editGender}:{})};
 if(profile.name.length<2)return appNotice("Use at least two characters for your name.");
 if(DEMO){me.n=profile.name;me.c=profile.city;me.country=profile.country;me.about=profile.about;me.gender=S.editGender||me.gender;return go(S.editBack||"profile")}
 if(S.mediaDirty?.avatar)profile.avatar=S.avatarData;
 if(S.mediaDirty?.cover)profile.cover=S.coverData||null;
 S.profileSaving=true;S.mediaError="";S.profileProgress="Saving…";S.profileRequestId=++mediaSequence;Native.send("profile.save",{...profile,requestId:S.profileRequestId});r()}
function vEditProfile(){const busy=S.profileSaving||S.mediaPreparing||S.postPublishing,disabled=busy?"disabled":"",aboutLength=String(S.editAbout||"").length;return `<main class="editwrap edit-profile-page">
 <section class="editmedia" aria-label="Profile photos"><div class="editcover">${S.coverData?`<img src="${imageSrc(S.coverData)}" alt="Cover preview">`:`<span class="editcover-placeholder" aria-hidden="true">${I('flip',22)}</span>`}
  <label class="mediaedit coveredit" aria-label="Change cover photo"><span>${I('flip',14)} Change cover</span><input class="hiddenfile" type="file" accept="image/*" onchange="pickMedia(event,'cover')" ${disabled}></label></div>
  <div class="editavatar"><span class="pic">${S.avatarData?`<img src="${imageSrc(S.avatarData)}" alt="Profile preview" data-face="${faceKind({gender:S.editGender||me.gender})}">`:face({gender:S.editGender||me.gender})}</span>
   <label class="mediaedit" aria-label="Change profile photo"><span>${I('flip',13)}</span><input class="hiddenfile" type="file" accept="image/*" onchange="pickMedia(event,'avatar')" ${disabled}></label></div></section>
 ${S.mediaPreparing?'<p class="editstatus" role="status">Preparing your photo…</p>':""}${S.mediaError?`<div class="ob-error editerror" role="alert">${esc(S.mediaError)}</div>`:""}
 <section class="editsection" aria-labelledby="editdetails-title"><header class="editsection-head"><div><h2 id="editdetails-title">Profile details</h2><p>Shown on your public profile</p></div></header>
  <div class="editdetails-card">
   <div class="editgroup"><label class="editlabel" for="editname">Display name</label><input class="editinput" id="editname" maxlength="32" autocomplete="nickname" placeholder="Your display name" value="${esc(S.editName)}" oninput="S.editName=this.value" ${disabled}></div>
   <div class="editgroup editgender"><span class="editlabel" id="editgender">Gender</span><div class="editchoices" role="group" aria-labelledby="editgender">${GENDERS.map(([value,label])=>`<button type="button" class="${(S.editGender||me.gender)===value?"on":""}" aria-pressed="${(S.editGender||me.gender)===value}" onclick="S.editGender='${value}';r()" ${disabled}>${label}</button>`).join("")}</div></div>
   <div class="editlocation-grid"><div class="editgroup"><label class="editlabel" for="editcity">Location</label><input class="editinput" id="editcity" maxlength="40" autocomplete="address-level2" placeholder="City" value="${esc(S.editCity)}" oninput="S.editCity=this.value" ${disabled}></div>
    <div class="editgroup"><label class="editlabel" for="editcountry">Country</label><input class="editinput" id="editcountry" maxlength="100" autocomplete="country-name" placeholder="Country" value="${esc(S.editCountry)}" oninput="S.editCountry=this.value" ${disabled}></div></div>
   <div class="editgroup editdevice-location"><button type="button" id="editdevice-location" onclick="profileLocationSync()" ${disabled}>${zi('location',16)}<span>Use device location</span></button><small>Only your city and country will be shown.</small></div>
   <div class="editgroup editabout"><div class="editlabel-row"><label class="editlabel" for="editabout">About</label><span class="editcount" id="editabout-count">${aboutLength}/180</span></div><textarea class="editinput" id="editabout" maxlength="180" aria-describedby="editabout-count" placeholder="Tell people about yourself" oninput="S.editAbout=this.value;document.getElementById('editabout-count').textContent=this.value.length+'/180'" ${disabled}>${esc(S.editAbout)}</textarea></div>
  </div>
 </section>
 <button type="button" class="zpost-editor-link editpost-link" aria-label="Create a post" onclick="ZimiPostCreate.open()" ${disabled}><span class="editpost-icon">${I('plus',18)}</span><span class="editpost-copy"><strong>Create a post</strong><small>Share a photo on your profile</small></span>${I('chev',16)}</button>
 <div class="edit-save-bar"><button class="editsave" onclick="saveProfile()" ${disabled}>${S.profileSaving?esc(S.profileProgress||"Saving…"):"Save profile"}</button></div></main>`}

function vProfile(){
 const host=isHost();
 const p={id:"me",n:me.n,seed:me.seed,on:1,host,lvl:7,tag:host?"Host":"Supporter",c:me.c,gender:me.gender,
  verified:host&&A().kyc==="verified",
  recv:host?2090372+A().earn-184250:A().earn,sent:246000+(S.gifted||0),fol:host?"2.4K":"38",following:181};
 return profilePage(p,me,true)}

function kycLabel(){
 if(isHost())return "Host verified";
 const status=S.hostAccess?.hostStatus||S.user?.hostStatus;
 if(status==="pending"||A().kyc==="pending")return "Legacy application under review";
 if(status==="suspended")return "Host access suspended";
 if(status==="rejected")return "Contact support about your application";
 return "Activate with an Agency Owner code"}

function vSettings(){
 const rows=[
  ["wal","Wallet","Recharge, balance and history","wallet"],
  ["doc","Transactions","Top ups and deductions","transactions"],
  ["ph","Call history","Who you called and for how long","calls"],
  ["chat","Blocked hosts","Nobody blocked yet","blocked"],
  ["shield","Privacy and safety","Terms, reporting, child safety","safety"],
  ["cup","Help","Refunds, billing questions, contact","help"]];
 return `<div class="pwrap">

  <button class="phero" onclick="go('editprofile')" style="width:100%;text-align:left">
   ${av(me,64,"none")}
   <div style="min-width:0">
    <div class="disp nm">${esc(me.n)}</div>
    <div class="id">ID 858350921 ${I("copy",13)}</div>
    <div class="lvlchip">LEVEL 7 &middot; ${isHost()?"HOST":"SENDER"}</div></div><span class="ch" style="margin-left:auto;color:var(--faint);font-size:22px">&rsaquo;</span></button>

  <div class="pstats">
   <div><div class="v tab">${window.contentBalance?contentBalance():n(S.bal)}</div><div class="k">Coins</div></div>
   <div><div class="v tab">${n(S.gifted||0)}</div><div class="k">Gifted</div></div>
   <div><div class="v tab">${CH.length}</div><div class="k">Chats</div></div></div>

  <div class="pbal">
   <span class="orb"></span>
   <div class="amt"><div class="k">Balance</div>
    <div class="v">${gem}${window.contentBalance?contentBalance():n(S.bal)}</div></div>
   <button class="go" onclick="go('coins')">Add coins</button></div>

  <div class="psec"><h3>Your profile</h3><div class="plist">
   <button class="pitem" onclick="go('editprofile')"><span class="pico">${I('user',17)}</span>
    <span class="tx"><span class="t1" style="display:block">Edit profile</span><span class="t2" style="display:block">Cover, photo, posts and about</span></span><span class="ch">&rsaquo;</span></button>
   <button class="pitem" onclick="toggleMvp()" aria-pressed="${!!A().mvp}"><span class="pico">${I('cup',17)}</span>
    <span class="tx"><span class="t1" style="display:block">Show MVPs on my profile</span><span class="t2" style="display:block">${A().mvp?"Everyone can see your top supporters":"Only you can see your top supporters"}</span></span><span class="switch ${A().mvp?'on':''}"></span></button>
  </div></div>

  <div class="psec"><h3>Creator account</h3><div class="plist">
   <button class="pitem" onclick="${isHost()?"go('kyc')":"ZimiAgency.open('settings')"}"><span class="pico">${I('shield',17)}</span>
    <span class="tx"><span class="t1" style="display:block">${isHost()?"Host verification":"Become a Host"}</span><span class="t2" style="display:block">${kycLabel()}</span></span><span class="ch">&rsaquo;</span></button>
   ${isHost()?`<button class="pitem" onclick="go('awards')"><span class="pico">${I('star',17)}</span>
    <span class="tx"><span class="t1" style="display:block">Awards</span><span class="t2" style="display:block">${S.tasks.filter(t=>t.p>=t.goal&&!t.claimed).length||"No"} reward(s) ready to receive</span></span><span class="ch">&rsaquo;</span></button>`:""}
  </div></div>

  <div class="psec"><h3>Appearance</h3>
   <button class="themerow" onclick="toggleTheme()" aria-label="Toggle dark mode" aria-pressed="${document.documentElement.dataset.theme==='dark'}">
    <span class="themeico">${I(document.documentElement.dataset.theme==='dark'?'moon':'sun',16)}</span>
    <span class="themetx"><b>${document.documentElement.dataset.theme==='dark'?'Dark':'Light'} mode</b><span>Tap to switch appearance</span></span>
    <span class="themeswitch ${document.documentElement.dataset.theme==='dark'?'on':''}"><i></i></span></button></div>

  <div class="psec"><h3>Account</h3>
   <div class="plist">${rows.map(([ic,t1,t2,go_])=>`<button class="pitem" ${go_?`onclick="go('${go_}')"`:""}>
     <span class="pico">${I(ic,17)}</span>
     <span class="tx"><span class="t1" style="display:block">${t1}</span><span class="t2" style="display:block">${t2}</span></span>
     <span class="ch">&rsaquo;</span></button>`).join("")}</div></div>

  <button class="pout" onclick="logout()">Log out</button>
  <div class="s12 faint" style="text-align:center;padding:16px 0 0">BinzoLive v0.1</div>
 </div>`}


/* ---- Roles -------------------------------------------------------------
   Two kinds of account share one app. A sender calls hosts and gifts them;
   a host goes online, takes calls and earns. Both can buy coins and gift,
   both have a wallet; only admin-approved hosts can withdraw earnings. */
const A=()=>S.acct[S.role];
const isHost=()=>S.role==="host"&&(!window.ZimiHostAccess||isApprovedHost());
/* A reconnect approval lookup cannot discard an existing incoming/accepted
   call. The native bridge still revalidates authority before accepting it. */
function hostCallChecking(view){return !!window.ZimiHostAccess?.checking()&&!!(view==='ring'&&S.v==='ring'&&S.caller?.callId||view==='hcall'&&S.callId&&S.caller?.callId===S.callId)}
const MY_RATE=TIERS[1]/60;              /* host per-minute rate: 3,000/h tier */
/* Entry fee rules. The sender pays when the host picks up and it is not refundable.
   The host is only paid the fee once the call passes FEE_HOLD seconds; a call that
   ends sooner sends the fee to BinzoLive. Ending calls early is counted toward a
   penalty whose terms are still to be decided (EARLY_LIMIT is the warning line). */
const MY_FEE=60, FEE_HOLD=60, EARLY_LIMIT=2;
const PAYOUT_MIN=10000;                 /* senders unlock payouts past this */
const WITHDRAW_MIN=1000;
const INR_PER_COIN=0.25;
const inr=c=>"&#8377;"+(c*INR_PER_COIN).toLocaleString("en-IN",{maximumFractionDigits:0});
const first=nm=>nm.split(" ")[0];
function fmtDur(s){const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;
 return h?`${h} hr ${m} min`:m?`${m} min${x?` ${x} sec`:""}`:`${x} sec`}
function clock(s){return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
function pickRole(k){S.wsel=k;if(S.loggedIn){if(DEMO)S.role=k;go("home")}else obStart("login")}
function hostMode(mode){obStart(mode)}
function sendOtp(){obSendOtp()}
function verifyOtp(){obVerifyOtp()}
function signedIn(){obSignedIn()}
const CATS=["Dance","Music","Talk","Gaming","Astrology","Fitness","Comedy"],LANGS=["Hindi","English","Tamil","Telugu","Bengali","Marathi","Punjabi"];
function logout(){Native.send("auth.logout");obResetSession()}
function vLogin(){return obLogin()}

/* ---- Welcome: the first screen, where an account picks its side ---- */
function vWelcome(){return obWelcome()}

/* ---- Host strip on Home: go-online entry point and KYC nudge ---- */
function hostStrip(){
 if(!isHost()&&!S.creatorSetup)return "";
 const k=A().kyc;
 if(k==="verified"&&S.online)return `<div class="hoststrip online">
  <span class="hsdot"></span>
  <span class="hstx"><b>You're online</b><span>Receiving calls${S.vis?" &middot; shown on Home":""}. You can leave the app.</span></span>
  <button onclick="goOffline()">Go offline</button></div>`;
 const [t,d,b,go_]=k==="verified"?["You're offline","Go online to start receiving video calls","Go online","setup"]
  :k==="pending"?["Verification in progress","You can receive 1:1 calls as soon as your account is approved","View status","kyc"]
  :["Verify your account to receive calls","A quick check gets you the verified badge and payouts","Verify now","kyc"];
 return `<div class="hoststrip ${k}">
  <span class="hsdot"></span>
  <span class="hstx"><b>${t}</b><span>${d}</span></span>
  <button onclick="go('${go_}')">${b}</button></div>`}
function myCard(){
 return `<div class="card mine" role="button" tabindex="0" onclick="go('profile')">${portrait(me)}<span class="scrim"></span>
  <span class="cat">You &middot; Online</span>
  <span class="cbot"><span class="cnm">${esc(me.n)} &#127470;&#127475;</span></span></div>`}

/* ---- Sender: before the call ---- */
function talkTime(m){return m>=120?`about ${n(Math.floor(m/60))} hr`:`about ${n(m)} min`}
function vPrecall(){
 if(window.ZimiHome)return homePrecall();
 const h=g(S.h), need=h.fee+h.rate, mins=Math.floor(Math.max(0,S.bal-h.fee)/h.rate), low=S.bal<need;
 return `<div class="pcall">
 <div class="pcbg">${art(h.seed)}</div><span class="pcshade"></span>
 <div class="pctop">
  ${backButton(`go('host','${domId(h.id)}')`,{media:true,slot:"pcic"})}
  <span class="pctitle">Video call</span>
  <span style="width:38px"></span></div>

 <div class="pcself ${S.scam?"":"off"}">${S.scam?art(me.seed+2):`<span>${I("camoff",18)}</span>`}<i>You</i></div>

 <div class="pcmain">
  <div class="pcav">${avc(h,96)}<span class="pcon"></span></div>
  <h2 class="disp">${esc(h.n)}</h2>
  <p class="pcsub">${esc(h.tag)} &middot; ${esc(h.c)}</p>
  <span class="pcbadge"><i></i>Online now &middot; usually answers in seconds</span>
 </div>

 <div class="pcsheet">
  <div class="pcprice">
   <div><span class="k">Entry fee</span><span class="v">${gem}${n(h.fee)}</span></div>
   <div><span class="k">Per minute</span><span class="v">${gem}${n(h.rate)}</span></div>
   <div><span class="k">Your balance</span><span class="v ${low?"low":""}">${gem}${window.contentBalance?contentBalance():n(S.bal)}</span></div></div>
  <div class="pcmeta">${low
   ?`<span class="warn">${I("wal",14)} You need at least ${n(need)} coins to start this call.</span>`
   :`<span>${I("ph",14)} Your balance covers ${talkTime(mins)} of talk time</span>`}</div>
  <div class="pcctl">
   <button class="${S.mic?"":"off"}" aria-pressed="${!S.mic}" onclick="S.mic=S.mic?0:1;r()">${I(S.mic?"mic":"micoff",18)}<span>${S.mic?"Mic on":"Mic off"}</span></button>
   <button class="${S.scam?"":"off"}" aria-pressed="${!S.scam}" onclick="S.scam=S.scam?0:1;r()">${I(S.scam?"flip":"camoff",18)}<span>${S.scam?"Camera on":"Camera off"}</span></button></div>
  ${low?`<button class="pcgo" onclick="go('coins')">${gem} Add coins</button>`
   :`<button class="pcgo" onclick="go('dial','${domId(h.id)}')">${I("vid",19)} Start video call</button>`}
  ${S.pcerr?`<div class="pcerr" role="alert">${esc(S.pcerr)}</div>`:""}
  <div class="pcfine">The entry fee is charged only when ${esc(first(h.n))} picks up and is non-refundable. Your camera starts off; turn it on from &#8942; in the call.</div>
 </div></div>`}

/* ringing out: no "busy" state, a host on another call still gets the ring */
function vDial(){
 const out=S.v==="dialback",p=out?S.caller:g(S.h),voice=out?!!p.voice:!!S.nextCallVoice;
 /* A video call rings over the caller's own camera, full screen. The video stays in the page
    while the camera is off, so turning it back on is instant, and moves into the call on answer. */
 const video=!voice&&!!camOn()&&(DEMO||!!window.ZimiMedia?.hasVideo?.());
 /* A redraw continues the rings in step with the ringback tone (web/call-ringback.js). */
 const phase=window.ZimiRingback?window.ZimiRingback.phase():0;
 const tool=(icon,label,text,action,pressed)=>`<span class="rbtn"><button class="zr-round dialtool" aria-label="${label}" ${pressed==null?"":`aria-pressed="${pressed}"`} onclick="${action}">${I(icon,22)}</button><span aria-hidden="true">${text}</span></span>`;
 return `<div class="ringscr dial ${video?"is-video":""} ${voice?"is-voice":""}" style="--dial-phase:-${phase.toFixed(2)}s" role="region" aria-label="Calling ${esc(p.n)}">
  <div class="ringbg" aria-hidden="true">${voice?"":`${DEMO?art(me.seed+2):""}<video data-zimi-local autoplay muted playsinline></video><i class="dialscrim"></i>`}</div>
  ${backButton("callMinimize()",{label:"Minimize call",media:video,slot:"dialmin"})}
  <span class="ringeye">${I(voice?"ph":"vid",13)}${voice?"Voice":"Video"} call</span>
  <div class="ringorb">${avc(p,video?72:104)}</div>
  <h2>${esc(p.n)}</h2><p class="dialstatus">Calling<span class="dialdots" aria-hidden="true"><i></i><i></i><i></i></span></p>
  ${out?"":`<span class="dialnote">${I("wal",13)} ${n(p.fee)} coins charged only if ${esc(first(p.n))} picks up</span>`}
  <div class="ringact dialdock">${voice?"":tool("flip","Flip camera","Flip","zrFlip()")+tool(camOn()?"vid":"camoff",camOn()?"Turn camera off":"Turn camera on","Camera","zrCamera()",!camOn())}${tool(S.mic?"mic":"micoff",S.mic?"Mute microphone":"Unmute microphone","Mute","zrMic()",!S.mic)}<span class="rbtn"><button class="voiceend" aria-label="Cancel call" onclick="cancelDial()">${I("ph",25)}</button><span aria-hidden="true">Cancel</span></span></div>
 </div>`}

function cancelDial(){if(window.ZimiMedia)window.ZimiMedia.stop();Native.send("call.end",{reason:"cancelled"});S.callId=null;if(S.v==="dialback")dialReturn();else{go("precall",S.h);ringQueued()}}
/* A host's call to a member ended before it connected: back to where it was placed. */
function dialReturn(notice){if(notice)appNotice(notice);const from=S.dialFrom||{};S.dialFrom=null;go(from.view||"chats",from.id);ringQueued()}

/* ---- Host: going online, waiting, and the incoming ring ---- */
function vWaiting(){
 if(window.ZimiHome)return homeWaiting();
 return `<div class="ringscr host">
  <div class="ringorb">${avc(me,104)}</div>
  <h2>You're online</h2>
  <p>Waiting for callers&hellip; ${S.vis?"you're visible on Home.":"you're hidden from Home."}</p>
  <div class="waitnote">You stay online even if you leave this screen, close the app or lock your phone. Incoming calls ring as notifications, and nobody sees you as busy.</div>
  <div class="ringact col"><button class="pcgo" onclick="go('home')">Browse the app</button>
   <button class="softbtn" onclick="goOffline()">Go offline</button></div>
 </div>`}
function goOffline(){S.online=0;Native.send("presence.set",{online:false,visible:!!S.vis});go("home")}
function toggleVis(){S.vis=S.vis?0:1;Native.send("presence.set",{online:!!S.online,visible:!!S.vis});r()}
/* Preview only: while online and not in a call, a caller rings wherever the host is in the app. */
if(DEMO)setInterval(()=>{
 if(!isHost()||!S.online||["ring","hcall","dialback","waiting"].includes(S.v)){S.idle=0;return}
 if((S.idle=(S.idle||0)+1)>=25){S.idle=0;S.ringBack=ringOrigin();S.caller=nextCaller();go("ring")}},1000);

function nextCaller(){
 const nm=SENDERS[(S.ci=(S.ci||0)+1)%SENDERS.length];
 return sender(sid(nm))}

/* Incoming calls: one shared stage for hosts (a member is calling) and members
   (a host is calling). The caller's photo washes the top of the screen, the
   avatar ripples like a ringing phone and Answer invites the tap. Answering
   still runs the guarded media/accept path; the server stays authoritative. */
function ringStage(o){const p=o.person,photo=avatarSource(p),busy=!!S.acceptingCall;
 return `<div class="ringscr host ring ${busy?'is-connecting':''}" role="region" aria-label="Incoming ${o.voice?'voice':'video'} call from ${esc(p.n)}">
  <div class="ringbg${photo?' has-photo':''}" aria-hidden="true">${photo?`<img src="${photo}" alt="" decoding="async" onerror="this.parentNode.classList.remove('has-photo');this.remove()">`:''}</div>
  <div class="ring-heading"><span class="ring-brand">BinzoLive</span><span class="ringeye"><i aria-hidden="true"></i>${I(o.voice?'ph':'vid',16)}Incoming ${o.voice?'voice':'video'} call</span></div>
  <div class="ring-identity">
  <div class="ringorb pulse">${hcIdentityAvatar(p,124)}</div>
  <h2>${esc(p.n)}</h2>${o.about?`<p>${o.about}</p>`:''}
  ${o.terms}
  ${ringFeedback(o.voice,o.error)}</div>
  <div class="ringact two">
   <span class="rbtn"><button class="voiceend" aria-label="Decline" onclick="${o.decline}()">${I("ph",26)}</button><span>Decline</span></span>
   <span class="rbtn"><button class="accept" aria-label="Answer" aria-busy="${busy}" ${busy?'disabled':''} onclick="${o.accept}()">${busy?'<span class="ring-spinner" aria-hidden="true"></span>':I(o.voice?'ph':'vid',28)}</button><span>${busy?'Connecting…':'Answer'}</span></span></div>
  ${o.replies&&!busy?ringReplies():''}
 </div>`}
function vRing(){const c=S.caller;
 /* The preview shows the default terms; the app shows the ones locked onto this call. */
 const rate=DEMO?MY_RATE:c.rate||0,fee=DEMO?MY_FEE:c.fee||0,hold=DEMO?FEE_HOLD:c.hold||0;
 const about=[c.lvl?`Lv ${c.lvl}`:'',c.c,DEMO?`${c.v} followers`:''].filter(Boolean).map(esc).join(' &middot; ');
 return ringStage({person:c,voice:c.voice,about,error:c.error,accept:'acceptRing',decline:'declineRing',replies:true,
  terms:`<span class="ringearn">${rate?`User pays ${n(rate)} coins/min`:'Free call &middot; gifts are optional'}</span>
  ${fee?`<span class="ringfee">User entry fee: ${n(fee)} coins. Your eligible host share is credited as diamonds after ${hcHold(hold)}.</span>`:''}`})}
function ringFeedback(voice,error){return `<div class="ring-feedback">${error?`<span class="ring-connecting-note ring-error" role="alert">${esc(error)}</span>`:S.acceptingCall?`<span class="ring-connecting-note" role="status">Preparing your ${voice?'microphone':'camera and microphone'}…</span>`:'<span class="ring-connecting-note">Only you and your caller can join</span>'}</div>`}
/* A host who can't pick up declines with a short message instead (hosts may
   message members at any time; members are never charged for receiving it). */
const RING_REPLIES=["Busy right now. I'll call you back soon.","Can't talk now. Message me here.","Give me 5 minutes, I'll call you back."];
function ringReplies(){const open=!!S.ringReplies;
 return `<div class="ring-replies">${open?`<div class="ring-reply-list" role="group" aria-label="Decline and send a message">${RING_REPLIES.map((text,i)=>`<button type="button" onclick="declineRingWith(${i})">${esc(text)}</button>`).join('')}</div>`:''}
  <button type="button" class="ring-reply-toggle" aria-expanded="${open}" onclick="ringToggleReplies()">${I('chat',16)}<span>${open?'Hide messages':'Decline with a message'}</span></button></div>`}
function ringToggleReplies(){if(S.acceptingCall||S.v!=='ring')return;S.ringReplies=!S.ringReplies;r()}
function declineRingWith(i){const c=S.caller,text=RING_REPLIES[i];if(!c||!text||S.acceptingCall||S.v!=='ring')return;
 const to=c.id,name=first(c.n),clientId='ring-reply-'+Date.now().toString(36);S.ringReplies=false;declineRing();
 if(DEMO){appNotice(`Message sent to ${name}`);return}
 S.ringReplySent={clientId,name};Native.send('chat.send',{to,text,clientId})}
Native.on('chat.sent',d=>{const sent=S.ringReplySent;if(sent&&d.clientId===sent.clientId){S.ringReplySent=null;appNotice(`Message sent to ${sent.name}`)}});
Native.on('operation.error',d=>{const sent=S.ringReplySent;if(sent&&d.action==='chat.send'&&d.clientId===sent.clientId){S.ringReplySent=null;appNotice(d.message||`Your message to ${sent.name} wasn't sent.`)}});

/* ---- Member: a host they follow back, or allowed to video call, is calling ---- */
function memberIncoming(d){
 if(window.ZimiCallInvitations?.receiveIncoming(d))return;
 /* Socket reconnects and the native handoff can deliver the same ring. Keep
    its pending media request, explicit answer and any retry error intact. */
 if(S.memberRing?.callId===d.callId)return;
 /* S.callId outlives a finished call, so only the screen tells whether the member is busy. */
 const busy=["dial","call","voice","incoming"].includes(S.v)||!!S.bgCall||window.Home?.preparingCall;
 if(busy&&S.memberRing?.callId!==d.callId){Native.send("call.decline",{callId:d.callId});return}
 const from=d.from||{},h=knowHost({id:from.id,name:from.name,avatarUrl:from.avatarUrl,city:from.city,gender:from.gender,verified:true,role:"host",serverRole:"host"});
 S.memberRing={callId:d.callId,id:h.id,voice:!!d.voice,rate:d.rate||0,error:""};
 S.acceptingCall=false;if(S.v!=="incoming")S.ringBack=ringOrigin();go("incoming");Native.send('call.ringing',{callId:d.callId})}
function ringOrigin(){return window.ZimiPublicProfile?.returnRoute()??{view:S.v}}
function ringReturn(fallback="home"){
 const back=S.ringBack;S.ringBack=null;
 if(!back?.view||["incoming","ring"].includes(back.view))return go(fallback);
 go(back.view,back.id,{returnRoute:back});
}
function vMemberRing(){const m=S.memberRing,h=m&&g(m.id);if(!h)return "";
 const short=!!m.topupRequired||m.rate>0&&S.bal<m.rate;
 return ringStage({person:h,voice:m.voice,about:'Verified creator',error:m.error,accept:'acceptMemberRing',decline:'declineMemberRing',
  terms:`<span class="ringearn">${m.rate>0?`${gem}${n(m.rate)} coins/min · charged once you answer`:'Free call &middot; gifts are optional'}</span>
  ${short?`<span class="ringfee">You need ${n(m.rate)} coins to answer. Add coins while the caller waits, then return and choose Answer.</span><button type="button" class="ring-add-coins" onclick="memberRingAddCoins()">Add coins</button>`:''}`})}
async function acceptMemberRing(nativeAnswer=false){const m=S.memberRing;if(!m||S.acceptingCall)return;
 if(nativeAnswer&&(m.topupRequired||m.rate>0&&coinWalletReady()&&S.bal<m.rate)){
  beginIncomingAnswer(false);m.topupRequired=true;failIncomingAnswer('Add coins to connect this call.');return;
 }
 if(m.topupRequired)return coinRequireRecharge(memberRingAddCoins);
 if(m.rate>0&&!nativeAnswer&&!coinWalletReady())return;
 if(m.rate>0&&coinWalletReady()&&S.bal<m.rate)return coinRequireRecharge(memberRingAddCoins);
 return prepareIncomingAnswer(beginIncomingAnswer(false),()=>S.memberRing===m)}
/* Answer immediately mounts the real call stage. Capture and server acceptance
   are provisional: only call.connected starts the clock, gifts and billing UI. */
function beginIncomingAnswer(host){
 const person=host?S.caller:S.memberRing;
 if(!person?.callId||S.acceptingCall)return null;
 if(!host&&!person.voice&&!S.answering)S.scam=1;
 const submitted=S.answering?.callId===person.callId&&S.answering.submitted===true;
 const answer={callId:person.callId,host,voice:!!person.voice,peerId:person.id,view:host?'hcall':person.voice?'voice':'call',submitted,error:''};
 S.answering=answer;S.acceptingCall=true;S.callId=answer.callId;person.error='';
 S.callRate=0;S.callFee=0;S.callEnd=null;S.sec=0;S.earned=0;S.spent=0;S.gifted=0;S.rmsgs=[];S.swap=0;
 if(typeof Home!=='undefined')Home.mediaStatus='Connecting…';
 go(answer.view,host?undefined:person.id);
 return answer;
}
async function prepareIncomingAnswer(answer,allowed=()=>true){
 if(!answer)return;
 try{
  await window.ZimiMedia?.prepare(!answer.voice);
  if(S.answering!==answer||S.v!==answer.view||!allowed())return;
  answer.submitted=true;
  if(typeof Home!=='undefined')Home.mediaStatus='Connecting…';
  r();Native.send('call.accept',{callId:answer.callId});
 }catch(error){
  if(S.answering!==answer||S.v!==answer.view)return;
  failIncomingAnswer(error?.message||'Your camera or microphone could not be started. Try again.');
 }
}
function failIncomingAnswer(message){
 if(!S.answering)return;
 S.acceptingCall=false;S.answering.error=message;window.ZimiMedia?.stop();r();
}
function retryIncomingAnswer(){
 const answer=S.answering;if(!answer?.error||S.acceptingCall)return;
 if(!answer.host&&S.memberRing?.topupRequired)return incomingAnswerAddCoins();
 return answer.host?homeAcceptCall():acceptMemberRing();
}
function incomingAnswerAddCoins(){
 if(!S.answering||S.answering.host||S.acceptingCall)return;
 // Checkout holds the same real incoming call; it does not auto-answer later.
 memberRingAddCoins();
}
function retireIncomingAnswer(remote=false,keepMember=false){
 const answer=S.answering;if(!answer)return;
 if(answer.host)hostIncomingRetire(answer.callId);
 S.answering=null;S.acceptingCall=false;S.callId=null;S.callRate=0;S.callFee=0;if(!keepMember)S.memberRing=null;
 window.ZimiMedia?.stop();
 if(!remote)Native.send(answer.submitted?'call.end':'call.decline',{callId:answer.callId,...(answer.submitted?{reason:'cancelled'}:{})});
 return answer;
}
function cancelIncomingAnswer(remote=false){
 const answer=retireIncomingAnswer(remote);if(!answer)return;
 ringReturn(answer.host?'waiting':'home');if(answer.host)ringQueued();
}
function declineMemberRing(){const m=S.memberRing;if(!m)return;S.memberRing=null;S.acceptingCall=false;window.ZimiMedia?.stop();Native.send("call.decline",{callId:m.callId});ringReturn()}
function memberRingAddCoins(){if(window.ZimiCallInvitations)return ZimiCallInvitations.topupIncoming();appNotice("Coin purchases for this call are unavailable right now.")}

/* ---- Host: in the call ---- */
function vHostCall(){const c=S.caller;
 if(window.ZimiHome)return homeCallView(true);
 return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;background:#000;overflow:hidden">
 ${stage(me,c)}
 ${topBar(1)}
 <div class="fx" id="fl"></div>
 <div style="margin-top:auto"></div>

 <div class="lvfeed" id="rfeed"></div>
 <div class="lvstrip">${GIFTS.map(([l,e,v,k])=>`<button aria-label="Send ${l}"
   onclick="sendGift('${l}','${e}',${v},'${k||""}')">${giftSticker(l)?`<span class="em media"><img src="${giftStillUrl(l)}" alt=""></span>`:`<span class="em">${e}</span>`}<span class="pr">${gem}${n(v)}</span></button>`).join("")}</div>
 ${S.cmp?`<div class="lvcomp">
   ${av(me,34,"none")}
   <input id="rmsg" placeholder="Say something..." onkeydown="if(event.key==='Enter')rsay()">
   <button class="csend" onclick="rsay()" aria-label="Send">${I("send",19)}</button>
   <button class="cclose" onclick="S.cmp=0;r()" aria-label="Close">&times;</button></div>`
 :`<div class="lvbar">
  <button class="rndb" aria-label="Chat" onclick="S.cmp=1;r()">${I("chat",21)}</button>
  ${idPill(c,0)}
  <button class="rndb endb" aria-label="End call" onclick="hostEnd('end')">${I("ph",21)}</button>
  <button class="rndb giftb" aria-label="All gifts" onclick="S.tray=1;r()">${I("gift",21)}</button></div>`}
 ${S.inc?incBanner():""}
 ${S.tray?giftTray():S.sh==="gift"?giftSheet():S.sh==="mission"?missionSheet():S.sh==="fx"?fxSheet():""}
 ${S.confirm?confirmEnd():""}
 ${S.connecting?connectingScreen():""}</div>`}

function incBanner(){const c=S.inc;
 return `<div class="incban">${avc(c,40)}
  <span class="tx"><b>${esc(c.n)}</b><span>is calling you &middot; Lv ${esc(c.lvl)}</span></span>
  <button class="no" aria-label="Decline" onclick="declineInc()">${I("ph",17)}</button>
  <button class="yes" aria-label="Switch to this call" onclick="hostEnd('switch')">${I("vid",17)}</button></div>`}

/* Keep every distinct waiting caller, in arrival order. The visible ring/banner
   never changes underneath an Answer/Switch gesture when another caller arrives. */
const HostIncoming={queue:[],retired:new Map(),owner:'',timer:0,limit:100};
function hostIncomingLive(c){return !!c&&(!c.callOwner||c.callOwner===(S.user?.id||''))&&(!c.ringDeadline||c.ringDeadline>Date.now())&&!HostIncoming.retired.has(c.callId)}
function hostQueueSync(){
 const now=Date.now();for(const [id,until] of HostIncoming.retired)if(until<=now)HostIncoming.retired.delete(id);
 HostIncoming.queue=HostIncoming.queue.filter(hostIncomingLive);S.queuedInc=HostIncoming.queue[0]||null;
 clearTimeout(HostIncoming.timer);HostIncoming.timer=0;
 const visible=S.bgCall?.view==='ring'?S.bgCall.caller:S.v==='ring'?S.caller:null;
 const deadlines=[...HostIncoming.queue,visible,S.inc].filter(c=>hostIncomingLive(c)&&c.ringDeadline).map(c=>c.ringDeadline);
 if(deadlines.length)HostIncoming.timer=setTimeout(hostIncomingExpire,Math.max(1,Math.min(...deadlines)-now));
}
function hostQueueAdd(c,first=false){
 hostQueueSync();if(!hostIncomingLive(c)||HostIncoming.queue.some(row=>row.callId===c.callId))return;
 if(HostIncoming.queue.length>=HostIncoming.limit){Native.send('call.decline',{callId:c.callId});hostIncomingRetire(c.callId);return}
 if(first)HostIncoming.queue.unshift(c);else HostIncoming.queue.push(c);hostQueueSync();
}
function hostQueueTake(id){hostQueueSync();const at=id===undefined?0:HostIncoming.queue.findIndex(c=>c.callId===id);if(at<0)return null;const c=HostIncoming.queue.splice(at,1)[0]||null;hostQueueSync();return c}
function hostIncomingRetire(id){
 if(!id)return;HostIncoming.queue=HostIncoming.queue.filter(c=>c.callId!==id);
 HostIncoming.retired.set(id,Date.now()+180000);while(HostIncoming.retired.size>200)HostIncoming.retired.delete(HostIncoming.retired.keys().next().value);hostQueueSync();
}
function hostIncomingShown(c){if(c?.callId)Native.send('call.ringing',{callId:c.callId});hostQueueSync()}
function hostIncomingReset(owner=''){
 clearTimeout(HostIncoming.timer);HostIncoming.timer=0;HostIncoming.queue=[];HostIncoming.retired.clear();HostIncoming.owner=owner;S.queuedInc=null;
}
function hostIncomingExpire(){
 hostQueueSync();const parked=S.bgCall?.view==='ring'?S.bgCall.caller:null;
 if(parked&&!hostIncomingLive(parked)){hostIncomingRetire(parked.callId);finishParkedIncoming(parked.callId)}
 else if(S.v==='ring'&&S.caller&&!hostIncomingLive(S.caller)){hostIncomingRetire(S.caller.callId);addMissed(S.caller);S.acceptingCall=false;ringReturn('waiting');ringQueued()}
 if(S.inc&&!hostIncomingLive(S.inc)){
  if(S.bgCall?.view==='hcall')finishParkedIncoming(S.inc.callId);else missInc();
 }
 hostQueueSync();
}
/* An explicit native action can select a queued caller without discarding the
   previous ring. An active call still requires the existing Switch choice. */
function hostSelectIncoming(id){
 if(S.answering||S.connecting||!isApprovedHost())return false;
 const next=hostQueueTake(id);if(!next)return false;
 if(S.bgCall&&['ring','hcall'].includes(S.bgCall.view))callRestore(false);
 if(S.v==='hcall'){if(S.inc)hostQueueAdd(S.inc,true);S.inc=null;ringIncoming(next);return true}
 if(S.v==='ring'){if(S.caller?.callId!==id)hostQueueAdd(S.caller,true);S.caller=next;S.acceptingCall=false;S.ringReplies=false;go('ring');hostIncomingShown(next);return true}
 hostQueueAdd(next,true);ringQueued();return true;
}
for(const type of ['session.none','session.expired','session.restoring'])Native.on(type,()=>hostIncomingReset());
for(const type of ['session','auth.ok'])Native.on(type,d=>{const owner=d.user?.id||'';if(HostIncoming.owner!==owner)hostIncomingReset(owner)});
Native.on('host.access',d=>{if(!d.checking&&!d.approved)hostIncomingReset(S.user?.id||'');else if(d.approved)queueMicrotask(()=>ringQueued())});
function declineRing(){S.acceptingCall=false;hostIncomingRetire(S.caller.callId);Native.send("call.decline",{callId:S.caller.callId});addMissed(S.caller);ringReturn("waiting");ringQueued()}
function acceptRing(){if(!DEMO&&window.ZimiHome)return homeAcceptCall();if(window.ZimiHostAccess&&!window.ZimiHostAccess.guard())return;Native.send("call.accept",{callId:S.caller.callId});go("hcall")}
/* A second caller while the host is in a call: a banner, never a busy signal. */
function ringIncoming(c){
 if(c&&!hostIncomingLive(c))return;
 if(S.inc){if(c&&S.inc.callId!==c.callId)hostQueueAdd(c);return}
 if(S.connecting||S.answering){if(c)hostQueueAdd(c);return}
 S.inc=c||nextCaller();
 if(navigator.vibrate)try{navigator.vibrate([300,200,300])}catch(e){}
 r();hostIncomingShown(S.inc);
 clearTimeout(S.it);
 /* the app hears call.missed from the server instead */
 if(DEMO)S.it=setTimeout(missInc,12000)}
function missInc(){if(S.inc&&S.v==="hcall"){
  S.rmsgs.push(["sys","",`Missed call from ${S.inc.n}`]);addMissed(S.inc);hostIncomingRetire(S.inc.callId);S.inc=null;if(S.confirm==="switch")S.confirm=0;ringQueued();r()}}
function addMissed(c){S.missed.host=[{id:c.id,when:"Just now",kind:"video"}].concat(S.missed.host.filter(m=>m.id!==c.id))}
function declineInc(){if(!S.inc)return;clearTimeout(S.it);Native.send("call.decline",{callId:S.inc.callId});S.rmsgs.push(["sys","",`Declined ${S.inc.n}`]);addMissed(S.inc);hostIncomingRetire(S.inc.callId);S.inc=null;if(S.confirm==='switch')S.confirm=0;ringQueued();r()}
/* Switching keeps one session: earnings and time carry over to the summary.
   Only a host who hangs up or switches before the entry fee unlocks makes an early ending. */
function logFee(byHost){
 if(!S.callFee)return null;
 const early=!!byHost&&!S.feeOk;if(early)S.early=(S.early||0)+1;
 const entry={n:S.caller.n,fee:S.callFee,ok:!!S.feeOk,early};S.feeLog.push(entry);return entry}
function hostEnd(kind){
 if(S.answering)return cancelIncomingAnswer();
 if(kind==='switch'&&(!S.inc||S.connecting))return;
 if(hcFeePending()){S.confirm=kind;S.more=0;S.tray=0;if(window.Room)Room.sheet='';return r()}
 kind==="switch"?acceptInc():endCall()}
function confirmEnd(){
 const k=S.confirm,left=Math.max(0,FEE_HOLD-(S.sec-S.cstart)),nth=S.early+1;
 return `<div class="tray"><div class="veil" onclick="S.confirm=0;r()"></div>
  <div class="panel cfm">
   <span class="cfmico">${I("clock",22)}</span>
   <b>${k==="switch"?`Switch before 1 minute?`:`End call before 1 minute?`}</b>
   <p>${esc(first(S.caller.n))}'s ${MY_FEE}-coin entry fee unlocks in <b>${clock(left)}</b>. If you ${k==="switch"?"switch":"end"} now, you won't receive it and it goes to BinzoLive.</p>
   <p class="warn">This would be early ending ${nth} today. Ending more than ${EARLY_LIMIT} calls before 1 minute can lead to a penalty or a temporary pause on calls.</p>
   <button class="keep" onclick="S.confirm=0;r()">Keep talking</button>
   <button class="anyway" onclick="S.confirm=0;${k==="switch"?"acceptInc()":"endCall()"}">${k==="switch"?"Switch anyway":"End call anyway"}</button></div></div>`}
async function acceptInc(){if(window.ZimiHostAccess&&!hostCallChecking(S.v)&&!window.ZimiHostAccess.guard())return;clearTimeout(S.it);
 if(!S.inc||S.connecting)return r();
 const from=S.caller,to=S.inc;
 S.inc=null;S.tray=0;S.more=0;S.confirm=0;if(window.Room)Room.sheet='';
 S.connecting={from,to,log:logFee(true)};r();
 /* the preview switches by itself; the app finishes on call.connected */
 if(DEMO){S.ct=setTimeout(finishSwitch,2200);return}
 /* The server ends the current call as a switch when the new one is accepted. */
 window.ZimiMedia?.handoff(from.callId);
 try{await window.ZimiMedia.prepare(!to.voice)}catch(error){hcSwitchFailed(error.message);return}
 if(S.v!=='hcall'||S.connecting?.to!==to)return;
 Native.send("call.accept",{callId:to.callId})}
function finishSwitch(d){if(S.v!=="hcall"||!S.connecting)return;const {from,to}=S.connecting;
  S.rmsgs.push(["sys","",`Switched from ${first(from.n)} to ${first(to.n)}`]);
  S.caller=to;S.callId=to.callId||S.callId;S.connecting=null;S.callersN++;S.swap=0;S.cstart=S.sec;S.feeOk=0;S.feeHide=0;
  if(d)hcCallTerms(d);
  if(window.Room)Room.chatOpen=false;
  r();ringQueued()}
function connectingScreen(){const {from,to}=S.connecting;
 return `<div class="conn" role="status" aria-live="polite">
  <div class="connbg">${art(to.seed)}</div>
  <div class="connorb">${avc(to,96)}<span class="connring"></span></div>
  <span class="conneye">Connecting</span>
  <h2>Connecting to ${esc(to.n)}</h2>
  <p>Lv ${esc(to.lvl)} &middot; ${esc(to.c)}</p>
  <div class="connbar"><i></i></div>
  <span class="connnote">Your call with ${esc(first(from.n))} has ended. Your camera, mic and beauty settings stay the same.</span>
 </div>`}

const IN_GIFTS=[1,2,3,4,5,6,8];
function hostTick(){
 S.sec++;
 /* Estimates of what the session has earned; the wallet shows what the server credited. */
 if(!S.connecting&&S.callRate)S.earned+=S.callRate/60;
 if(hcFeePending()&&!S.connecting&&S.sec-S.cstart>=S.feeHold){S.feeOk=1;S.feeHide=S.sec+3;S.earned+=S.callFee;
  S.rmsgs.push(["sys","",`Entry fee unlocked from ${first(S.caller.n)} · +${n(S.callFee)}`]);paintFeed();
  if(S.confirm){S.confirm=0;r()}}
 if(window.ZimiHome){
  /* The interactive preview feeds sample gifts through the same visual lifecycle. */
  if(DEMO&&!S.connecting&&S.sec%9===0&&Home.gifts.length&&window.zrReceiveGift){
   const gift=Home.gifts[(Math.floor(S.sec/9)-1)%Home.gifts.length];
   zrReceiveGift({id:`preview-gift-${S.callId||'call'}-${S.sec}`,callId:S.callId||undefined,senderId:S.caller.id,senderName:S.caller.n,giftName:gift.name,emoji:gift.emoji,mediaUrl:gift.mediaUrl,coins:gift.coins})}
  paintHostTick();return}
 if(DEMO&&S.sec%9===0){
  const ask=(S.sec/9)%3===0;
  const [l,e,v]=ask?GIFTS[S.fav]:GIFTS[IN_GIFTS[(S.sec/9+S.ci)%IN_GIFTS.length]];
  hostGotGift(l,e,v)}
 if(DEMO&&S.sec===16&&!S.inc)ringIncoming();
 paintHostTick()}
function hostGotGift(l,e,v){
 S.earned+=v;S.recvN++;S.gifted+=v;if(GIFTS[S.fav]&&GIFTS[S.fav][0]===l)S.favGot++;
 S.rmsgs.push(["gift",first(S.caller.n),`sent ${e} ${l} &middot; ${n(v)}`]);
 paintFeed();playGift(l,e,v,"",`${first(S.caller.n)} sent ${l} &middot; +${n(v)}`)}
function feeShown(){return !!S.callFee&&(!S.feeOk||S.sec<S.feeHide)}
function feeChip(){
 const left=Math.max(0,(S.feeHold||0)-(S.sec-S.cstart));
 return S.feeOk?`${I("check",13)}<span>Entry fee ${gem}${n(S.callFee)} unlocked</span>`
  :`${I("clock",13)}<span>Entry fee ${gem}${n(S.callFee)} unlocks in <b>${clock(left)}</b></span>`}
function paintHostTick(){
 const cost=document.getElementById("zr-call-cost");if(cost&&window.zrCallCost)cost.textContent=zrCallCost(true);
 const c=document.getElementById("ck");if(c)c.textContent=clock(S.sec);
 const left=document.getElementById("hc-left");if(left)left.textContent=clock(Math.max(0,(S.feeHold||0)-(S.sec-S.cstart)));
 const fc=document.getElementById("fee");if(fc){if(feeShown()){fc.innerHTML=feeChip();fc.classList.toggle("ok",!!S.feeOk)}else fc.remove()}
 const e=document.getElementById("earn");if(e)e.innerHTML=window.ZimiHome&&typeof hcEarningsValue==='function'?hcEarningsValue():`${gem}+${kfmt(Math.round(S.earned))}`
 paintGoal();}

/* ---- Ending a call: both sides land on a summary ---- */
/* remote: the other side hung up, so there is nothing to tell the server */
function endCall(remote){
 if(S.answering)return cancelIncomingAnswer(remote);
 if(window.ZimiMedia)window.ZimiMedia.stop();
 const callId=S.v==="hcall"?S.caller.callId:S.callId,rate=S.callRate||0,end=S.callEnd?.callId===callId?S.callEnd:null;
 if(S.v==='hcall')hostIncomingRetire(callId);
 /* A caller still waiting on the server rings as soon as this call ends. */
 const waiting=S.v==="hcall"&&!DEMO&&hostIncomingLive(S.inc)?S.inc:null;
 /* Until the server reports the charge, estimate it the way it bills: whole seconds at the call's price. */
 const charge={callId,rate,entryFee:S.callFee||0,coins:end?.coins??Math.ceil(S.sec*rate/60),outOfCoins:end?.reason==='out_of_coins'};
 S.callRate=0;S.callEnd=null;
 if(!remote)Native.send("call.end",{callId});
 if(S.v==="hcall"){
  logFee(!remote);
  const mins=Math.max(1,Math.ceil(S.sec/60)),earned=Math.round(S.earned);
  const before=S.tasks.map(t=>t.p>=t.goal);
  const add={mins,gifts:S.recvN,callers:S.callersN,earn:earned};
  S.tasks.forEach(t=>{if(add[t.k])t.p+=add[t.k]});
  if(DEMO)A().earn+=earned;
  S.sum={...charge,k:"host",sec:S.sec,earned,gifts:S.recvN,callers:S.callersN,fees:S.feeLog.slice(),
   early:S.early||0,earlyLimit:S.earlyLimit,penaltyCoins:S.penaltyCoins,
   done:S.tasks.filter((t,i)=>!before[i]&&t.p>=t.goal)};
 } else {
  const h=g(S.h);
  S.rate=0;
  S.sum={...charge,k:"sender",h:h.id,sec:S.sec,spent:S.spent+(S.gifted||0),giftV:S.gifted||0,gifts:S.giftN||0};
 }
 S.callFee=0;
 go("summary");
 if(waiting){S.ringBack={view:"summary"};S.caller=waiting;go("ring");hostIncomingShown(waiting)}else if(isHost())ringQueued()}

/* Where this session's spend sits among the host's recent callers. */
function supportPct(h,spent){
 const xs=Array.from({length:40},(_,i)=>h.fee+h.rate*(1+(h.seed*7+i*5)%9)+((h.seed+i*13)%5===0?(i*331)%2400:0));
 return Math.min(99,Math.round(xs.filter(x=>x<spent).length/xs.length*100))}

function vSummary(){const s=S.sum;
 if(window.ZimiHome&&(!DEMO||s?.k==='host'))return homeCallSummary();
 if(!s)return "";
 if(s.k==="sender"){
  const h=g(s.h),f=first(h.n),pct=supportPct(h,s.spent),big=pct>=50;
  const fee=Math.min(s.spent,h.fee),mins=Math.max(0,s.spent-fee-s.giftV),stars=S.rate||0;
  return `<div class="sum ssum">
   <div class="ssduo">${avc(me,64)}<span class="sslink">${I("heart",14)}</span>${avc(h,64)}</div>
   <span class="sseye">Call ended &middot; ${fmtDur(s.sec)}</span>
   <h1 class="disp">${big?`Bravo, ${esc(first(me.n))}!`:`Great call with ${esc(f)}`}</h1>
   <p>${big?`You supported ${esc(f)} more than <b>${pct}%</b> of their callers this week.`
    :`Thanks for spending time with ${esc(f)}. A gift next time puts you on ${esc(f)}'s MVP board.`}</p>
   ${big?`<div class="ssmeter"><div class="ssml"><span>Your support this week</span><b>Top ${Math.max(1,100-pct)}%</b></div>
     <div class="ssbar"><i style="width:${pct}%"></i></div></div>`:""}
   <div class="ssreceipt">
    <div><span>Call time</span><b>${fmtDur(s.sec)}</b></div>
    <div><span>Entry fee</span><b>${gem}${n(fee)}</b></div>
    <div><span>Minutes billed</span><b>${gem}${n(mins)}</b></div>
    <div><span>Gifts${s.gifts?` (${s.gifts})`:""}</span><b>${gem}${n(s.giftV)}</b></div>
    <div class="tot"><span>Total spent</span><b>${gem}${n(s.spent)}</b></div></div>
   <div class="sumbtns">
    <button class="pri" onclick="go('precall','${domId(h.id)}')">${I("vid",17)} Call again</button></div>
   <div class="sumbtns two">
    <button class="sec" onclick="go('thread','${domId(h.id)}')">${I("chat",16)} Message</button>
    <button class="sec ${S.following[h.id]?"done":""}" onclick="toggleFollow('${domId(h.id)}')">${I(S.following[h.id]?"check":"heart",16)} ${S.following[h.id]?"Following":"Follow"}</button></div>
   <button class="sumhome" onclick="go('home')">Back to Home</button></div>`}
 const next=S.tasks.find(t=>t.p<t.goal),awardSum=s.done.reduce((a,t)=>a+t.rw,0);
 return `<div class="sum hsum">
  <div class="sumhero">${avc(me,80)}<span class="sumbadge">&#127942;</span></div>
  <h1 class="disp">Congratulations!</h1>
  <p>You earned <b>${n(s.earned)} coins</b> in this session and completed <b>${fmtDur(s.sec)}</b> on calls.</p>
  <div class="hstats">
   <div class="big"><span>Earned</span><b>${gem}${n(s.earned)}</b></div>
   <div><span>Gifts</span><b>${n(s.gifts)}</b></div>
   <div><span>${s.callers===1?"Caller":"Callers"}</span><b>${s.callers}</b></div></div>
  ${s.done.length?`<div class="awardcard">
    <div class="awhead"><span class="awt">${s.done.length} award${s.done.length>1?"s":""} unlocked</span><b>${gem}+${n(awardSum)}</b></div>
    ${s.done.map(t=>`<div class="awrow">${I(t.ico,15)}<span>${t.t}</span><b>${gem}${n(t.rw)}</b></div>`).join("")}
    <button onclick="go('awards')">Go receive your awards</button></div>`
  :next?`<div class="awardcard soft"><div class="awt">Next award</div>
    <div class="awrow">${I(next.ico,15)}<span>${t_left(next)}</span><b>${gem}${n(next.rw)}</b></div></div>`:""}
  ${feeSummary(s.fees)}
  <button class="hgo" onclick="go('setup')">${I("vid",18)}<span>${S.online?"Set targets &amp; continue":"Go online again"}</span></button>
  <div class="hsec">
   <button onclick="go('wallet')">${I("wal",16)} Wallet</button>
   <button onclick="go('home')">${I("home",16)} Home</button></div></div>`}
function feeSummary(F){
 if(!F||!F.length)return "";
 const lost=F.filter(f=>!f.ok);
 return `<div class="feesum">
  <div class="fshead"><span>Entry fees</span><b>${gem}+${n(F.filter(f=>f.ok).length*MY_FEE)}</b></div>
  ${F.map(f=>`<div class="fsrow ${f.ok?"ok":"no"}">${I(f.ok?"check":"clock",14)}<span>${esc(first(f.n))}</span>
   <em>${f.ok?`+${MY_FEE} received`:"Ended before 1 min, went to BinzoLive"}</em></div>`).join("")}
  ${lost.length?`<div class="fswarn">Early endings today: <b>${S.early}</b>. Past ${EARLY_LIMIT} a day, each early ending takes ${MY_FEE} coins from your earnings.</div>`:""}</div>`}
function t_left(t){const left=t.goal-t.p;return `${n(left)} ${t.u} to go: ${t.t}`}

/* ---- Awards (host tasks) ---- */
function claimAward(i){if(isHostWallet()){appNotice('Host call rewards are credited as diamonds. View your reward progress in Withdraw.');return}if(window.ZimiHostAccess&&!window.ZimiHostAccess.guard())return;const t=S.tasks[i];if(t.p<t.goal||t.claimed)return;if(!DEMO){Native.send("awards.claim",{task:t.k});return}t.claimed=1;A().earn+=t.rw;r()}
function resetIn(){const now=new Date(),mid=new Date(now);mid.setHours(24,0,0,0);
 const m=Math.floor((mid-now)/60000);return `${Math.floor(m/60)}h ${m%60}m`}
function vAwards(){
 if(isHostWallet())return '<div class="acct"><div class="acctcard emptycompact"><h3>Diamond call rewards</h3><p>View your weekly reward progress and earning rules in Payments → Withdraw.</p><button type="button" class="softbtn" onclick="go(\'payout\')">View host rewards</button></div></div>';
 const T=S.tasks, ready=T.filter(t=>t.p>=t.goal&&!t.claimed), done=T.filter(t=>t.p>=t.goal).length;
 const readyCoins=ready.reduce((a,t)=>a+t.rw,0);
 const order=t=>t.claimed?2:t.p>=t.goal?0:1;
 return `<div class="acct awd">
  <div class="awhero">
   <div class="awtop"><span class="eyebrow">Daily awards</span><span class="awreset">${I("clock",12)} Resets in ${resetIn()}</span></div>
   <div class="awnums">
    <div><b>${done}/${T.length}</b><span>Tasks completed</span></div>
    <div><b>${gem}${n(readyCoins)}</b><span>Ready to receive</span></div></div>
   <div class="awbar"><i style="width:${(done/T.length*100).toFixed(0)}%"></i></div>
   <p>Receive your coins before the daily reset. Unclaimed rewards expire and tasks restart every 24 hours.</p>
   ${ready.length>1?`<button class="awall" onclick="claimAll()">Receive all &middot; ${gem}${n(readyCoins)}</button>`:""}</div>
  <div class="awlist">${T.map((t,i)=>({t,i})).sort((a,b)=>order(a.t)-order(b.t)).map(({t,i})=>{
   const comp=t.p>=t.goal, pct=Math.min(100,t.p/t.goal*100);
   return `<div class="awitem ${t.claimed?"got":comp?"ready":""}">
    <span class="awico">${I(t.ico,18)}</span>
    <span class="awtx"><span class="awname">${t.t}${comp&&!t.claimed?`<em>Completed</em>`:""}</span>
     <span class="awdesc">${t.d}</span>
     ${comp?"":`<span class="awprog"><span class="tb"><i style="width:${pct.toFixed(0)}%"></i></span><span>${n(t.p)}/${n(t.goal)}</span></span>`}</span>
    <span class="awend"><span class="awcoin">${gem}${n(t.rw)}</span>
     ${t.claimed?`<span class="claimed">${I("check",13)} Received</span>`
      :comp?`<button class="claim" onclick="claimAward(${i})">Receive</button>`
      :`<span class="awlock">In progress</span>`}</span></div>`}).join("")}</div>
  <div class="awnote">${I("shield",13)} Received coins go to your earnings and can be withdrawn once you're verified.</div></div>`}
function claimAll(){S.tasks.forEach((t,i)=>claimAward(i))}

/* ---- MVPs on profiles ---- */
function myMvps(){
 if(isHost())return mvpsFor(me).filter(m=>m.n!=="Rohit S.");
 const e=A().earn;if(!e)return [];
 return mvpsFor({seed:me.seed+9}).slice(0,5).map((m,i)=>({...m,c:Math.round(e*[.38,.24,.16,.12,.1][i])}))}
function mvpEmpty(p,self){
 return `<div class="acctcard emptycompact mvpempty"><span class="acctico">${I("cup",22)}</span>
  <h3>${self?"Your MVPs are on their way":"MVP spots are still open"}</h3>
  <p>${self?(isHost()?"The first person to send you a gift takes the #1 spot. Go online, say hi, and your board starts filling up."
    :"When someone sends you a gift, your top supporters will show up here.")
   :`Nobody has gifted ${esc(first(p.n))} yet. Send the first gift and claim the #1 spot.`}</p>
  ${self&&isHost()?`<button class="softbtn" onclick="go('setup')">Go online</button>`:""}</div>`}
function mvpBlock(p,raw,self,list){
 if(!self&&raw.hideMvp)return `<div class="mvp"><div class="acctcard emptycompact"><span class="acctico">${I("shield",22)}</span>
  <h3>MVPs are private</h3><p>${esc(first(p.n))} has chosen to keep their top supporters private.</p></div></div>`;
 if(!list.length)return `<div class="mvp">${mvpEmpty(p,self)}</div>`;
 const hidden=self&&!A().mvp;
 return `<div class="mvp">${hidden?`<div class="mvphid">${I("shield",14)}<span>Hidden from your profile. Only you can see this list.</span>
   <button onclick="toggleMvp()">Show</button></div>`:""}
  ${list.map((m,i)=>`<button class="mrow ${i<3?"p"+(i+1):""}" onclick="${m.id==="me"?"go('profile')":m.host?`go('host','${domId(m.id)}')`:`go('user','${domId(m.id)}')`}">
   <span class="mrank r${i<3?i+1:0}">${i+1}</span>
   <span class="bav">${avc(m,40)}</span>
   <span class="mname">${esc(m.n)}${i===0?`<span class="mtag">${p.host||self?"TOP MVP":"TOP HOST"}</span>`:""}</span>
   <span class="mcoin">${gem}${n(m.c)}</span></button>`).join("")}</div>`}
function toggleMvp(){A().mvp=A().mvp?0:1;Native.send("settings.set",{showMvps:!!A().mvp});r()}

/* ---- Wallet earnings, KYC and payouts ---- */
function earnCard(){
 if(!isHostWallet()||window.ZimiHostAccess?.checking())return "";
 const own=!!S.walletSnapshot&&S.walletSnapshot.owner===S.user?.id,w=own?S.walletSnapshot.data:null,ready=!DEMO&&!contentPending('wallet')&&!ContentLoading.wallet.error&&Number.isSafeInteger(w?.earningsPaise)&&w.earningsPaise>=0;
 const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2}).format(value/100);
 const minimum=Number.isSafeInteger(w?.minimumWithdrawalPaise)&&w.minimumWithdrawalPaise>0,canWithdraw=isApprovedHost()&&ready&&w.withdrawalsEnabled===true&&minimum&&w.earningsPaise>=w.minimumWithdrawalPaise;
 const copy=DEMO?'Sign in to view your creator earnings.':!ready?'Refresh your wallet to view available earnings.':!isApprovedHost()?'Host approval is required to withdraw diamonds.':w.withdrawalsEnabled===false?'Withdrawals are currently paused.':minimum?'Minimum withdrawal '+money(w.minimumWithdrawalPaise):'Refresh your wallet to check withdrawal availability.';
 return `<section class="acctsec zwallet-earnings"><div class="accttitle"><h2>Creator earnings</h2></div><div class="earnbox"><div class="zwallet-earnings-heading"><span>Available earnings</span><span>INR</span></div><strong class="zwallet-earnings-amount">${ready?money(diamondProfilePaise(w)):'—'}</strong>${ready&&Number.isSafeInteger(diamondProfileReservedPaise(w))&&diamondProfileReservedPaise(w)>0?`<p class="zwallet-reserved">${money(diamondProfileReservedPaise(w))} reserved for withdrawals</p>`:''}<p class="zwallet-earnings-note">${copy}</p><div class="zwallet-earnings-actions"><button type="button" class="ebtn" onclick="go('payout')" ${canWithdraw?'':'disabled'}>Withdraw</button><button type="button" class="zwallet-history" onclick="go('payout-history')">Withdrawal history</button></div>${!ready&&!DEMO?`<button type="button" class="zwallet-refresh" onclick="contentStart('wallet');r();Native.send('wallet.load')">Refresh earnings</button>`:''}</div></section>`}

function kf(k,ph,label,type){return `<div class="editgroup"><label class="editlabel" for="kf_${k}">${label}</label>
 <input class="editinput" id="kf_${k}" ${type?`type="${type}"`:""} placeholder="${ph}" value="${esc(S.kf[k]||"")}" oninput="S.kf['${k}']=this.value"></div>`}
function readImgs(e,cb){
 Promise.all(Array.from(e.target.files||[]).map(f=>new Promise(res=>{const rd=new FileReader();rd.onload=()=>res(rd.result);rd.readAsDataURL(f)})))
  .then(cb)}
/* Accounts are verified with an email address and at least MIN_PHOTOS photos; no ID documents. */
const MIN_PHOTOS=3, MAX_PHOTOS=6;
const okEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v||"").trim());
function photoGrid(list,addFn,dropFn){
 return `<div class="kphotos">${list.map((src,i)=>`<span class="kph"><img src="${imageSrc(src)}" alt="Photo ${i+1}"><button aria-label="Remove photo ${i+1}" onclick="${dropFn}(${i})">&times;</button></span>`).join("")}
  ${list.length<MAX_PHOTOS?`<label class="kph add">${I("flip",18)}<span>${list.length?"Add":"Upload"}</span><input class="hiddenfile" type="file" accept="image/*" multiple onchange="${addFn}(event)"></label>`:""}</div>
  <div class="khint">${list.length<MIN_PHOTOS?`Add at least ${MIN_PHOTOS} clear photos of your face (${list.length} of ${MIN_PHOTOS})`:`${list.length} photos added. You can add up to ${MAX_PHOTOS}.`}</div>`}
function signPhotos(e){S.auth.name=(document.getElementById("pn")||{}).value||S.auth.name;S.auth.email=(document.getElementById("pe")||{}).value||S.auth.email;
 readImgs(e,d=>{S.auth.err="";S.auth.photos=(S.auth.photos||[]).concat(d).slice(0,MAX_PHOTOS);r()})}
function dropSignPhoto(i){S.auth.photos.splice(i,1);r()}
function kycPhotos(e){readImgs(e,d=>{S.kerr=0;S.kf.photos=(S.kf.photos||[]).concat(d).slice(0,MAX_PHOTOS);r()})}
function dropPhoto(i){S.kf.photos.splice(i,1);r()}
function submitKyc(){
 if(S.kycBusy)return;
 if(window.ZimiAgency&&!isApprovedHost()&&!window.ZimiAgency.linked())return window.ZimiAgency.open();
 if(!isHost()&&!S.creatorSetup){
  if(!DEMO)return appNotice("Payout verification is not available in this version.");
  if(!String(S.kf.name||"").trim()||!String(S.kf.pan||"").trim()){S.kerr="Please fill in every field to continue.";return r()}
  S.kerr="";A().kyc="pending";return r();
 }
 if((S.kf.name||"").trim().length<2||(S.kf.bio||"").trim().length<20||!(S.kf.langs||[]).length){S.kerr="Add your name, a bio of at least 20 characters, and a language.";return r()}
 S.kerr="";S.kycBusy=true;
 if(DEMO){S.kycBusy=false;A().kyc="pending";return r()}
 Native.send("verification.submit",{name:S.kf.name.trim(),bio:S.kf.bio.trim(),langs:S.kf.langs});r()}
function toggleKycLang(index){const lang=LANGS[index];if(!lang||S.kycBusy)return;
 const langs=S.kf.langs||(S.kf.langs=[]);langs.includes(lang)?langs.splice(langs.indexOf(lang),1):langs.push(lang);r()}
function approveKyc(){A().kyc="verified";r()}
function kycStatus(host){
 const step=(done,on,t)=>`<div class="kst ${done?"done":on?"on":""}"><span class="kdot">${done?I("check",12):""}</span><span>${t}</span></div>`;
 return `<div class="ktrack">${step(1,0,"Details submitted")}${step(0,1,"Verification in progress")}${step(0,0,host?"Ready to receive calls":"Payouts unlocked")}</div>`}
function vKyc(){
 const a=A(),host=isHost()||S.creatorSetup;
 if(!host&&a.earn<PAYOUT_MIN)return `<div class="acct"><div class="acctcard emptycompact"><span class="acctico">${I("wal",22)}</span>
  <h3>Payouts unlock at ${n(PAYOUT_MIN)} coins</h3><p>Senders who receive gifts can withdraw once they pass ${n(PAYOUT_MIN)} earned coins. You have ${n(a.earn)} so far.</p>
  <button class="softbtn" onclick="go('wallet')">Back to wallet</button></div></div>`;
 if(a.kyc==="pending")return `<div class="acct"><div class="kpend">
  <span class="kspin">${I("shield",26)}</span>
  <h2 class="disp">Your account is under review</h2>
  <p>${host?"Your creator application has been submitted. Your profile will be reviewed before you can receive calls. You can return here to check its status."
   :"Thank you for submitting your details. We're verifying them now, which usually takes just a few minutes. Once approved, you can withdraw your earnings."}</p>
  ${kycStatus(host)}
  <button class="editsave" onclick="go('home')">Back to Home</button>
</div></div>`;
 if(a.kyc==="verified"&&isHost())return `<div class="acct"><div class="kpend">
  <span class="kspin ok">${I("check",26)}</span>
  <h2 class="disp">${host?"You're verified":"Payouts verified"}</h2>
  <p>${host?"Your verified badge is now on your profile. You can receive private calls and withdraw your earnings anytime.":"You can withdraw your earnings anytime."}</p>
  ${host?`<button class="editsave" onclick="go('setup')">Go online for calls</button>`:""}
  <button class="${host?"kdemo":"editsave"}" onclick="S.pdone=0;go('payout')">Withdraw earnings</button></div></div>`;
 if(host)return `<div class="acct kyc"><div class="kycnote">${I("shield",15)}<span>Introduce yourself to the BinzoLive team. You can receive calls once your creator application is approved.</span></div>
  ${kf("name","Your creator name","Creator name")}
  <div class="editgroup"><label class="editlabel" for="kf_bio">A little about you</label><textarea class="editinput" id="kf_bio" rows="4" minlength="20" maxlength="1000" placeholder="Tell us what you love and the conversations you want to share." oninput="S.kf.bio=this.value" ${S.kycBusy?"disabled":""}>${esc(S.kf.bio||"")}</textarea><div class="khint">At least 20 characters.</div></div>
  <div class="editgroup"><span class="editlabel">Languages you speak</span><div class="ob-options">${LANGS.map((lang,i)=>`<button class="${(S.kf.langs||[]).includes(lang)?"selected":""}" aria-pressed="${(S.kf.langs||[]).includes(lang)}" onclick="toggleKycLang(${i})" ${S.kycBusy?"disabled":""}>${esc(lang)}</button>`).join("")}</div></div>
  ${S.kerr?`<div class="kycerr" role="alert">${esc(S.kerr)}</div>`:""}<button class="editsave" onclick="submitKyc()" ${S.kycBusy?"disabled":""}>${S.kycBusy?"Submitting…":"Submit for review"}</button></div>`;
 if(!DEMO)return `<div class="acct"><div class="kycnote">Payout verification is not available in this version.</div><button class="editsave" onclick="go('wallet')">Back to wallet</button></div>`;
 const ph=S.kf.photos||[];
 return `<div class="acct kyc">
  ${host&&S.fromSignup?`<span class="lgstep">Step 3 of 3 &middot; Verify your identity</span>`:""}
  ${host?`<div class="kycsteps"><span class="on">1 Details</span><span class="${ph.length>=MIN_PHOTOS?"on":""}">2 Photos</span></div>
   <div class="kycnote">${I("shield",15)}<span>Verify once to receive calls, get the <b>verified badge</b> and take payouts. No ID documents needed; we'll email you a link to confirm your address.</span></div>
   ${kf("name","Your full name","Full name")}
   ${kf("dob","DD / MM / YYYY","Date of birth")}
   ${kf("email","name@example.com","Email address","email")}
   <div class="editgroup"><span class="editlabel">Your photos</span>${photoGrid(ph,"kycPhotos","dropPhoto")}</div>`
  :`<div class="kycnote">${I("doc",15)}<span><b>Quick payout check.</b> Only needed to send money to you. It takes about a minute and doesn't change your profile.</span></div>
   ${kf("name","As on your PAN card","Full name")}
   ${kf("pan","ABCDE1234F","PAN number")}`}
  ${S.kerr?`<div class="kycerr">${host?`Please fill in every field, use a valid email address and add at least ${MIN_PHOTOS} photos.`:"Please fill in every field to continue."}</div>`:""}
  <button class="editsave" onclick="submitKyc()">Submit for verification</button></div>`}

function vPayout(){
 const a=A(),amt=Math.min(a.earn,Math.max(0,parseInt(S.pamt||a.earn,10)||0));
 if(a.kyc!=="verified")return vKyc();
 if(S.pdone)return `<div class="acct"><div class="acctcard emptycompact"><span class="acctico ok">${I("check",22)}</span>
  <h3>Withdrawal requested</h3><p>${inr(S.pdone)} is on its way to ${esc(S.kf.payout||"your account")}. Payouts to UPI are usually instant.</p>
  <button class="softbtn" onclick="go('wallet')">Back to wallet</button></div></div>`;
 const ok=amt>=WITHDRAW_MIN;
 return `<div class="acct">
  <div class="accthero"><div class="eyebrow">Available to withdraw</div><div class="big">${gem}${n(a.earn)}</div>
   <div class="sub">1,000 coins = ${inr(1000)}. Minimum ${n(WITHDRAW_MIN)} coins.</div></div>
  <div class="editgroup"><label class="editlabel" for="pamt">Coins to withdraw</label>
   <input class="editinput" id="pamt" inputmode="numeric" value="${amt}" oninput="S.pamt=this.value" onchange="r()"></div>
  <div class="editgroup"><label class="editlabel" for="kf_payout">UPI ID</label>
   <input class="editinput" id="kf_payout" placeholder="name@upi" value="${esc(S.kf.payout||"")}" oninput="S.kf.payout=this.value"></div>
  ${S.perr?`<div class="kycerr">Enter the UPI ID to send your money to.</div>`:""}
  <div class="pyamt"><span>You receive</span><b>${inr(amt)}</b></div>
  <button class="editsave" ${ok?"":"disabled"} onclick="withdraw()">Withdraw ${inr(amt)}</button></div>`}
function withdraw(){if(window.ZimiHostAccess&&!window.ZimiHostAccess.guard())return;const i=document.getElementById("pamt"),a=A();
 if(!(S.kf.payout||"").trim()){S.perr=1;S.pamt=i?i.value:S.pamt;return r()}S.perr=0;
 const amt=Math.min(a.earn,parseInt(i?i.value:S.pamt,10)||0);
 if(amt<WITHDRAW_MIN){S.pamt=String(amt);return r()}
 Native.send("payout.request",{coins:amt,upi:S.kf.payout.trim()});
 if(!DEMO)return;
 a.earn-=amt;S.pdone=amt;S.pamt="";r()}

/* Chrome lives outside the scroller, so it cannot drift while scrolling. */
function topFor(){
 if(window.ZimiHome){const chrome=window.ZimiHome.header();if(chrome!==null)return chrome}
 if(S.v==="home"){
  const T=[["following","Following"],["explore","Explore"],["foryou","For You"],["new","New"]];
  return `<div class="stabs">
   ${T.map(([k,l])=>`<button class="stab ${S.tab===k?"on":""}" onclick="setTab('${k}')">${l}</button>`).join("")}
   <span class="sicons">
    <button class="ibtn" aria-label="Search creators" onclick="go('search')">${I("srch",19)}</button>
    ${window.ZIMI_CREATOR_LEADERBOARD_ENABLED?`<button class="tbadge" aria-label="Leaderboard" onclick="go('board')">${I("cup",19)}</button>`:""}</span></div>`}
 if(S.v==="search")return `<div class="hdr" style="gap:8px">
   ${backButton("go('home')")}
   <span class="sfield">${I("srch",17)}
    <input id="sq" placeholder="Search creators by name" value="${esc(S.sq||"")}" oninput="S.sq=this.value;paintSearch()">
    ${S.sq?`<button aria-label="Clear" onclick="S.sq='';r()" style="color:var(--faint);font-size:16px">&times;</button>`:""}
   </span></div>`;
 if(S.v==="coins")return `<div class="hdr" style="gap:8px">
   ${backButton("go('settings')")}
   <span class="disp title">Add coins</span></div>`;
 const acctTitles={wallet:"Wallet",transactions:"Transactions",calls:"Call history",blocked:"Blocked hosts",safety:"Privacy and safety",help:"Help",editprofile:"Edit profile",
  kyc:isHost()||S.creatorSetup?"Creator application":"Payout verification",payout:"Withdraw",awards:"Awards"};
 const backTo={editprofile:S.editBack||'profile',kyc:window.ZimiAgency?.linked()?'agency':'settings',payout:'wallet'}[S.v]||'settings';
 if(acctTitles[S.v])return `<div class="hdr" style="gap:8px">
   ${S.v==='payout'?backButton('zpPaymentsBack()',{label:'Back to payments'}):backButton(`go('${backTo}')`)}
   <span class="disp title">${acctTitles[S.v]}</span>
   ${S.v==='wallet'?`<button onclick="go('transactions')" style="margin-left:auto;color:var(--accent-ink);font-size:12px;font-weight:700">History</button>`:''}</div>`;
 if(S.v==="chats")return `<div class="hdr"><span class="disp title">Chats</span>
   <button class="bal" onclick="go('profile')">${gem}${window.contentBalance?contentBalance():n(S.bal)}</button></div>`;
 if(S.v==="settings")return `<div class="hdr"><span class="disp title">Settings</span></div>`;
 return ""}

let appNoticeTimer;
function appNotice(message){
 let notice=document.getElementById("app-notice");
 if(!notice){notice=document.createElement("div");notice.id="app-notice";notice.className="ob-toast";notice.setAttribute("role","status");document.body.appendChild(notice)}
 notice.textContent=message||"That action could not be completed. Please try again.";
 clearTimeout(appNoticeTimer);appNoticeTimer=setTimeout(()=>notice.remove(),7000);
}
function appNetworkMessage(){return S.loggedIn&&!['call','voice','hcall'].includes(S.v)?S.dataError||S.realtimeError||'':''}
function appNetworkNote(){const message=appNetworkMessage();return message?`<div id="app-network-note" class="app-network-note" role="status"><span>${esc(message)}</span>${S.dataError?'<button onclick="Native.send(\'data.reload\')">Retry</button>':''}</div>`:''}
function paintAppNetworkNote(){
 const message=appNetworkMessage(),note=document.getElementById('app-network-note');
 if(!message){note?.remove();return}
 if(!note){document.getElementById('screen')?.insertAdjacentHTML('afterbegin',appNetworkNote());return}
 const text=note.querySelector('span');if(text.textContent!==message)text.textContent=message;
 const retry=note.querySelector('button');
 if(S.dataError&&!retry)note.insertAdjacentHTML('beforeend','<button onclick="Native.send(\'data.reload\')">Retry</button>');
 else if(!S.dataError)retry?.remove();
}
/* Private calls and chats can't be screenshotted or recorded; the app is told only when that changes, and once on load. */
let zimiSecured=null;
function zimiSecureScreen(){const on=["call","voice","hcall","chats","thread","support-chat","official-chat","payout-kyc"].includes(S.v)||!!document.getElementById("zv-call")||!!S.bgCall;if(on!==zimiSecured){zimiSecured=on;Native.send("screen.secure",{on})}}
function r(){
 if(S.v==='explore'||(S.v==='board'&&!window.ZIMI_CREATOR_LEADERBOARD_ENABLED))S.v='home';
 if(!window.ZIMI_LIVE_STREAMING_ENABLED&&['live','broadcast'].includes(S.v))S.v='home';
 if(window.ZimiHostAccess&&["broadcast","setup","waiting","ring","hcall","dialback","awards","payout","host-statistics"].includes(S.v)&&!isApprovedHost()&&!hostCallChecking(S.v))S.v="home";
 const inboxFocus=window.zcCaptureFocus?.();
 const searchScroll=window.homeSearchCaptureScroll?.();
 const supportFocus=window.ZimiSupport?.capture();
 const officialFocus=window.ZimiOfficialChat?.capture();
 const postFocus=window.ZimiPostCreate?.capture();
 const roomFocus=window.zrCapture?.();
 obSyncTheme();
 if(window.ZimiHome)window.ZimiHome.theme();
 const top=document.getElementById("top"),header=topFor();
 if(S.v==='home'&&window.ZimiHomeRender)window.ZimiHomeRender.render(top,header);else top.innerHTML=header;
 const el=document.getElementById("screen");
 let html={home:vHome,host:vHost,setup:vSetup,call:vCall,voice:vVoice,chats:vChats,search:vSearch,post:vPost,user:vUser,coins:vCoins,profile:vProfile,settings:vSettings,wallet:vWallet,transactions:vTransactions,calls:vCalls,blocked:vBlocked,safety:vSafety,help:vHelp,editprofile:vEditProfile,'create-post':()=>ZimiPostCreate.render(),
  welcome:vWelcome,login:vLogin,precall:vPrecall,dial:vDial,waiting:vWaiting,dialback:vDial,ring:vRing,incoming:vMemberRing,hcall:vHostCall,summary:vSummary,kyc:vKyc,payout:vPayout,awards:vAwards,...(window.ZimiHome?window.ZimiHome.views:{})}[S.v]();
 html=appNetworkNote()+html;
 if(S.v==='home'&&window.ZimiHomeRender)window.ZimiHomeRender.render(el,html);
 else if(window.ZimiMedia)window.ZimiMedia.render(el,html);else el.innerHTML=html;
 el.style.overflowY=["call","voice","thread","setup","post","precall","dial","dialback","waiting","ring","hcall"].includes(S.v)?"hidden":"auto";
 nav();
 if(S.v==="call"){tick();paintFeed();
  if(S.cmp){const i=document.getElementById("rmsg");
   if(i){i.focus();setTimeout(()=>i.scrollIntoView({block:"nearest"}),260)}}}
 if(S.v==="voice"){tick();paintFeed()}
 /* a redraw while the code screen is open must not leave the boxes unfocused */
 if(S.v==="login"&&S.auth&&S.auth.step==="otp"){const e=Array.from({length:obOtpLength()},(_,k)=>document.getElementById("o"+k)).find(x=>x&&!x.value);if(e)e.focus()}
 if(S.v==="call"&&!S.cmp)paintGoal();
 if(S.v==="hcall"){paintHostTick();paintFeed();
  if(S.cmp){const i=document.getElementById("rmsg");if(i)i.focus()}}
 if(S.v==="search"){paintSearch();const i=document.getElementById("sq");if(i){i.focus({preventScroll:true});i.setSelectionRange(i.value.length,i.value.length)}}
 if(S.v==="post")scrollPost();
 if(S.v==="thread")paint();
 obAfterRender();if(window.ZimiHome)window.ZimiHome.afterRender();window.ZimiBeauty?.afterRender?.();if(window.ZimiMedia)window.ZimiMedia.attach();window.ZimiCardVideo?.attach();window.zcRestoreFocus?.(inboxFocus);window.homeSearchRestoreScroll?.(searchScroll);window.ZimiSupport?.after(supportFocus);window.ZimiOfficialChat?.after(officialFocus);window.ZimiPostCreate?.after(postFocus);window.zrAfter?.(roomFocus);window.zpcAfter?.();window.hcAfterRender?.();zimiSecureScreen();window.ZimiOffline?.render();window.ZimiCallAlerts?.afterRender();window.ZimiLaunch?.check()}

/* ---- Server events, delivered by the app (src/bridge.ts) ----
   The preview never receives these; the app build starts empty and fills in
   from the server. People arrive with readable field names and are mapped to
   the short keys the screens use. */
const PEOPLE={};
const seedOf=id=>{let x=7;for(const c of String(id))x=(x*31+c.charCodeAt(0))%997;return x};
/* Members can ring every approved host, including admin-created and offline profiles.
   The server validates approval, blocks, wallet balance and the final call price.
   `ready` keeps the server's own availability for lists that promise an instant answer. */
function isHostPayload(p){return p.serverRole==="host"||p.role==="host"||p.verified===true}
function hostShownOnline(p){return p.online===true&&p.onlineForCalls!==false}
function hostCallable(p){return p.availableForCall===true||isHostPayload(p)&&!isHost()}
function hostFrom(p){const id=String(p.id);
 // A fresh server quote supersedes a previous insufficient-coins response.
 if(S.callFunds?.hostId===id&&Number.isFinite(p.ratePerMin)&&Number.isFinite(p.entryFee))S.callFunds=null;
 return {id,n:p.name||"Creator",c:p.city||"",cat:p.category||"",tag:p.tag||p.category||"",lang:(p.languages||[]).join(", "),
  ...(Object.prototype.hasOwnProperty.call(p,'country')?{country:typeof p.country==='string'&&p.country.trim().length<=100&&!/[\u0000-\u001f\u007f]/.test(p.country)?p.country.trim():''}:{}),
  role:p.role,serverRole:p.serverRole,verified:p.verified===true,available:hostCallable(p),ready:p.availableForCall===true,
  avatarUrl:obPhotoUrl(p.avatarUrl||""),coverUrl:obPhotoUrl(p.coverUrl||""),gender:p.gender,
  ...(Object.prototype.hasOwnProperty.call(p,'creatorCardUrl')?{creatorCardUrl:obPhotoUrl(p.creatorCardUrl||'')}:{}),
  age:p.age||0,rate:p.ratePerMin||0,fee:p.entryFee||0,on:hostShownOnline(p)?1:0,live:window.ZIMI_LIVE_STREAMING_ENABLED&&p.live?1:0,seed:seedOf(id),
  v:kfmt(p.followers||0),pk:0,top:p.top?1:0,fol:p.following?1:0,nw:p.isNew?1:0,fresh:p.isNew?1:0}}
// Public location is limited to the supplied city and country; never infer an address.
function personLocation(p){
 const part=value=>typeof value==='string'&&value.trim().length<=100&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():'';
 const city=part(p?.city??p?.c),country=part(p?.country);
 return [city,country&&country.toLocaleLowerCase()!==city.toLocaleLowerCase()?country:''].filter(Boolean).join(', ');
}
function personFrom(p){const id=String(p.id);
 return PEOPLE[id]={id,n:p.name||"BinzoLive user",seed:seedOf(id),live:0,on:1,host:0,tag:"Supporter",c:p.city||"",
  country:typeof p.country==='string'?p.country:'',
  avatarUrl:obPhotoUrl(p.avatarUrl||""),coverUrl:obPhotoUrl(p.coverUrl||""),gender:p.gender,
  lvl:p.level||1,sent:p.coinsSent||0,recv:p.coinsReceived||0,v:String(p.followers||0),hosts:0,joined:p.joined||"",callId:p.callId}}
/* hosts can show up in chats or missed calls before the Home list arrives */
function knowHost(p){const h=hostFrom(p);if(!g(h.id))EXTRA.push(h);return h}
const LIST_VIEWS=["home","all-creators","board","search","chats","calls","wallet","coins","transactions","profile","awards","kyc","payout"];
function refresh(){if(LIST_VIEWS.includes(S.v))r()}

if(!DEMO){
 H.length=0;EXTRA.length=0;CH.length=0;SENDERS.length=0;TXNS.length=0;CALLS.length=0;
 S.missed={sender:[],host:[]};S.bal=0;S.acct.sender.earn=0;S.acct.host.earn=0;
 S.tasks.forEach(t=>t.p=0);me.n="";S.editName="";
}

Native.on("session.restoring",()=>{S.sessionState="restoring";go("welcome")});
Native.on("session.none",()=>{S.sessionState="";r()});
Native.on("session.error",d=>{S.sessionState="error";S.sessionError=d.message;go("welcome")});
Native.on("session.expired",d=>obResetSession(d.message||"Your session has expired. Please log in again."));
Native.on("session",d=>{
 S.sessionState="";obApplyAccount(d);
 if(d.requiresOnboarding)return obResumeOnboarding(d);
 if(obResumePermissionSetup(d))return;
 S.loggedIn=1;S.kf={name:me.n,bio:me.about,langs:(d.user||{}).languages||[]};
 go(S.creatorSetup&&!isHost()?"kyc":"home");
});
Native.on("auth.ok",d=>{
 if(S.v!=="login"||!obMatches(d))return;
 clearInterval(S.otpT);clearTimeout(obRequestTimer);S.auth.busy=false;S.sessionState="";
 const creator=S.auth.creatorIntent;obApplyAccount(d);
 if(d.requiresOnboarding){obResumeOnboarding(d,creator);obHaptic("success");return}
 if(obResumePermissionSetup(d))return;
 S.auth.mode="login";S.auth.creatorIntent=creator;signedIn();
});
Native.on("auth.error",obAuthError);
Native.on("profile.account",d=>{if(d.user?.id!==S.user?.id)return;obApplyAccount(d,true);if(S.v!=='editprofile')refresh()});
// These events only change the notice. Patch it even on Settings/details, which
// are outside LIST_VIEWS, without rebuilding forms or moving playing media.
Native.on("data.error",d=>{S.dataError=d.message;paintAppNetworkNote()});
Native.on("data.loaded",()=>{S.dataError="";paintAppNetworkNote()});
Native.on("realtime.status",d=>{S.realtimeError=d.connected?"":d.message||"Live updates are reconnecting…";paintAppNetworkNote()});
Native.on("operation.error",d=>{if(String(d.action||'').startsWith('support.')||typeof coinOwnsPaymentError==='function'&&!coinOwnsPaymentError(d))return;if(d.code==='INSUFFICIENT_COINS')window.ZimiCoins?.requireRecharge();else appNotice(d.message);if(d.action==="presence.set")refresh()});
Native.on("profile.saved",d=>{if(d.onboarding||(d.requestId!==undefined&&d.requestId!==S.profileRequestId))return;S.profileSaving=false;S.mediaError="";S.mediaDirty={};if(d.account)obApplyAccount(d.account);if(S.v==='editprofile')go(S.editBack||"profile");else refresh();appNotice("Profile saved.");obHaptic("success")});
Native.on("profile.error",d=>{if(d.onboarding||(d.requestId!==undefined&&d.requestId!==S.profileRequestId))return;S.profileSaving=false;S.mediaError=d.message||"Your changes could not be saved. Please try again.";r();obHaptic("error")});
Native.on("profile.progress",d=>{if(!S.profileSaving||d.requestId!==S.profileRequestId)return;S.profileProgress=d.done<d.total?`Uploading photo ${d.done+1} of ${d.total}…`:"Saving profile…";if(S.v==="editprofile")r()});
Native.on("data.posts",d=>{S.postData=(d.posts||[]).filter(p=>p.kind==="photo").map(p=>obPhotoUrl(p.mediaUrl)).filter(Boolean);refresh()});
Native.on("post.saved",d=>{if(d.requestId!==S.postRequestId)return;S.postPublishing=false;S.postError="";S.postDraftData="";S.postCaption="";const url=obPhotoUrl(d.post?.mediaUrl);if(url)S.postData=[url,...S.postData.filter(src=>src!==url)];if(S.v==='create-post')go('profile');else r();appNotice("Your photo is published.");obHaptic("success")});
Native.on("post.error",d=>{if(d.requestId!==S.postRequestId)return;S.postPublishing=false;S.postError=d.message||"Your photo could not be published. Please try again.";r();obHaptic("error")});

Native.on("data.hosts",d=>{H.splice(0,H.length,...(d.hosts||[]).map(hostFrom));refresh()});
Native.on("data.chats",d=>{CH.splice(0,CH.length,...(d.chats||[]).map(c=>[knowHost(c.user).id,c.last||"",c.time||"",c.unread||0]));refresh()});
Native.on("data.missed",d=>{S.missed[S.role]=(d.calls||[]).map(c=>({id:(isHost()?personFrom(c.user):knowHost(c.user)).id,when:c.when||"",at:c.at||"",kind:c.kind||"video"}));refresh()});
Native.on("data.transactions",d=>{TXNS.splice(0,TXNS.length,...(d.items||[]).map(x=>[x.title,x.time,x.coins,x.kind,x.displayAmountPaise,x.diamondUnits,x.diamondScale]));refresh()});
Native.on("data.calls",d=>{CALLS.splice(0,CALLS.length,...(d.calls||[]).map(c=>({id:knowHost(c.user).id,time:c.time||"",at:c.at||"",duration:c.duration||"",coins:c.coins||0,
 kind:c.kind==="voice"?"voice":"video",direction:c.direction==="incoming"?"incoming":"outgoing",status:c.status||""})));refresh()});
Native.on("data.thread",d=>{if(S.v!=="thread"||S.h!==String(d.with))return;
 S.msgs=zcThreadMessages(d);paint()});
// Capture the authenticated payload before refresh: later module handlers also
// consume this event, so reading their caches here would lag by one response.
Native.on("wallet.balance",d=>{const owner=S.user?.id;if(owner)S.walletSnapshot={owner,data:{...(S.walletSnapshot?.owner===owner?S.walletSnapshot.data:{}),...d}};else S.walletSnapshot=null;if(d.coins!=null)S.bal=d.coins;if(d.earned!=null)A().earn=d.earned;refresh()});
for(const type of ['session','auth.ok','session.none','session.expired'])Native.on(type,()=>{S.walletSnapshot=null;S.callFunds=null});
Native.on("verification.status",d=>{S.kycBusy=false;A().kyc=d.status==="rejected"?"none":d.status;S.kerr=d.message||(d.status==="rejected"?"Your application needs an update before it can be approved.":"");if(!DEMO&&d.status==="verified"&&!isHost()){Native.send("session.resume");return}refresh();obHaptic(d.message?"error":"success")});

Native.on("call.connected",d=>{
 if(S.answering){
  const answer=S.answering;if(d.callId!==answer.callId)return;
  S.answering=null;S.acceptingCall=false;S.memberRing=null;S.callRate=d.rate||0;S.callFee=d.entryFee||0;
  if(answer.host)hcCallTerms(d);
  go(answer.view,answer.host?undefined:answer.peerId);if(answer.host)ringQueued();return;
 }
 /* An answer to a minimized outgoing call opens the call screen. */
 if(["dial","dialback"].includes(S.bgCall?.view))callRestore(false);
 /* A minimized host call only takes its own updated terms. */
 if(S.bgCall?.view==="hcall"){if(d.callId===S.bgCall.callId)hcCallTerms(d);return}
 /* A host mid-call only hears about the call they are on or switching to. */
 if(S.v==="hcall"&&d.callId!==S.callId&&d.callId!==S.connecting?.to.callId)return;
 S.callRate=d.rate||0;
 if(S.v==="dial"){S.callId=d.callId;S.callFee=d.entryFee||0;go(d.voice?'voice':"call",S.h)}
 else if(S.v==="dialback"){S.caller.callId=d.callId;S.caller.voice=!!d.voice;hcCallTerms(d);go("hcall");ringQueued()}
 else if(S.v==="incoming"&&S.memberRing?.callId===d.callId){const m=S.memberRing;S.memberRing=null;S.acceptingCall=false;S.callId=d.callId;S.callFee=0;go(m.voice?"voice":"call",m.id)}
 else if(S.v==="ring"&&S.caller.callId===d.callId){hcCallTerms(d);S.callId=d.callId;S.acceptingCall=false;go('hcall');ringQueued()}
 else if(S.v==="hcall"&&S.connecting)finishSwitch(d);
 /* The answer and the realtime event both report the call; the answer adds today's early endings. */
 else if(S.v==="hcall")hcCallTerms(d)});
Native.on("call.failed",d=>{
 if(S.answering){if(!d.callId||d.callId===S.answering.callId)failIncomingAnswer(d.message||"The call couldn't connect. Try again.");return}
 /* A failed waiting-call switch must leave the original peer and choice flow intact. */
 if(S.v==="hcall"&&S.connecting&&d.callId===S.connecting.to.callId)return hcSwitchFailed(d.message||"The call couldn't be answered. Try again.");
 if((S.v==="hcall"||S.bgCall?.view==="hcall")&&d.callId&&d.callId!==(S.bgCall?.callId||S.callId))return;
 /* A minimized call fails where it would on screen: a ringing one returns with the reason. */
 if(S.bgCall)callRestore(!["dial","dialback"].includes(S.bgCall.view));
 S.callId=null;S.acceptingCall=false;if(window.ZimiMedia)window.ZimiMedia.stop();
 if(S.v==="dial"){const id=S.h;if(d.code==='INSUFFICIENT_COINS')S.callFunds={hostId:id,requiredCoins:Number.isSafeInteger(d.requiredCoins)&&d.requiredCoins>0?d.requiredCoins:S.bal+1};go("precall",id);S.pcerr=d.message||"The call didn't go through. Try again.";r();ringQueued()}
 else if(S.v==="dialback")dialReturn(d.message||"The call didn't go through. Try again.");
 else if(S.v==="incoming"&&d.callId&&S.memberRing?.callId===d.callId){S.memberRing.error=d.message||"The call couldn't be answered. Try again.";r()}
 else if(S.v==="ring"){S.caller.error=d.message||"The call didn't connect. Please try again.";appNotice(S.caller.error);r()}});
Native.on("call.incoming",d=>{
 if(HostIncoming.owner!==(S.user?.id||''))hostIncomingReset(S.user?.id||'');
 hostQueueSync();if(HostIncoming.retired.has(d.callId))return;
 if(d.expiresAt!==undefined&&(!Number.isFinite(Date.parse(d.expiresAt))||Date.parse(d.expiresAt)<=Date.now()))return;
 /* A delayed ring for the call being answered is never a second waiting call. */
 if(d.callId&&(S.bgCall?.callId===d.callId||["hcall","call","voice"].includes(S.v)&&S.callId===d.callId||S.connecting?.to.callId===d.callId))return;
 if(d.fromHost&&!isHost())return memberIncoming(d);
 const checkingHost=window.ZimiHostAccess?.checking()&&window.ZimiHostAccess.financialHost();
 if(window.ZimiHostAccess&&!isApprovedHost()&&!checkingHost){Native.send("call.decline",{callId:d.callId});return}const c=personFrom({...d.from,callId:d.callId});
 if(window.ZimiHome&&S.v==='live'&&Home.hosting){Native.send('call.decline',{callId:d.callId});appNotice('Finish your live session before accepting a private call.');return}
 c.voice=!!d.voice;c.rate=d.rate||0;c.fee=d.entryFee||0;c.hold=d.feeHoldSeconds||0;c.callOwner=S.user?.id||'';c.ringDeadline=Math.min(Date.parse(d.expiresAt)||Date.now()+180000,Date.now()+180000);
 if(checkingHost){if(S.v==='ring'&&S.caller?.callId===c.callId||S.inc?.callId===c.callId)return;hostQueueAdd(c);return}
 /* A minimized connected host call shows the banner; outgoing calls retain
    new callers until they connect or finish. */
 if(S.bgCall?.view==="hcall"){if(S.inc?.callId===c.callId)return;if(S.inc){hostQueueAdd(c);return}callRestore();return ringIncoming(c)}
 if(S.bgCall?.view==='ring'){if(S.bgCall.callId!==c.callId)hostQueueAdd(c);return}
 if(S.bgCall){hostQueueAdd(c);return}
 if(S.answering){hostQueueAdd(c);return}
 /* Already in a call: the new caller rings as a banner, never a busy signal. */
 if(S.v==="hcall")return ringIncoming(c);
 /* One ring screen at a time: a caller arriving meanwhile rings once that one is answered or declined. */
 if(S.v==="ring"){if(S.caller?.callId!==c.callId)hostQueueAdd(c);return}
 if(["dial","dialback","call","voice"].includes(S.v)){hostQueueAdd(c);return}
 S.acceptingCall=false;S.ringReplies=false;S.ringBack=ringOrigin();S.caller=c;go("ring");hostIncomingShown(c)});
/* The caller who arrived while another call was ringing: a banner on the call, or the next ring. */
function ringQueued(){
 if(!isApprovedHost()||S.answering||S.connecting||S.bgCall||S.v==='ring'||['dial','dialback','call','voice'].includes(S.v)||S.v==='hcall'&&S.inc)return;
 const q=hostQueueTake();if(!q)return;
 if(S.v==="hcall")return ringIncoming(q);
 S.acceptingCall=false;S.ringReplies=false;S.ringBack=ringOrigin();S.caller=q;go("ring");hostIncomingShown(q)}
/* the other side hung up, or a ringing call was given up */
Native.on("call.ended",d=>{const id=d.callId;
 const queued=HostIncoming.queue.find(c=>c.callId===id);hostIncomingRetire(id);
 if(queued){addMissed(queued);return}
 if(S.answering&&S.answering.callId===id)return cancelIncomingAnswer(true);
 if(typeof finishParkedIncoming==='function'&&finishParkedIncoming(id))return;
 /* A minimized call ends as it would on screen: a summary, or the unanswered notice. */
 if(ongoingMatches(id))callRestore(false);
 /* The server's charge replaces the summary's estimate once it arrives. */
 if(S.v==='summary'&&S.sum?.callId===id){if(d.coins!=null)S.sum.coins=d.coins;if(d.reason==='out_of_coins')S.sum.outOfCoins=true;return r()}
 /* Switching: the call being left ends first; the new caller hanging up leaves the host where they were. */
 if(S.v==="hcall"&&S.connecting){const c=S.connecting;
  if(c.from.callId===id){c.fromEnded=true;return}
  if(c.to.callId===id)return hcSwitchFailed(`${first(c.to.n)} ended the call before it connected`)}
 if(S.v==="incoming"&&S.memberRing?.callId===id){const m=S.memberRing;S.memberRing=null;S.acceptingCall=false;if(window.ZimiMedia)window.ZimiMedia.stop();appNotice(`Missed call from ${first(g(m.id)?.n||"a creator")}`);return ringReturn()}
 if(S.v==="dialback"&&(!S.callId||S.callId===id)){S.callId=null;if(window.ZimiMedia)window.ZimiMedia.stop();return dialReturn(d.reason==='host_unavailable'?'Host can’t accept the call.':`${first(S.caller?.n||"They")} didn't pick up. Try again later.`)}
 S.callEnd={callId:id,coins:d.coins,reason:d.reason};
 if(S.v==='dial'&&(!S.callId||S.callId===id)){S.callId=null;go('precall',S.h);S.pcerr=d.reason==='host_unavailable'?'Host can’t accept the call.':'The call was not answered. Please try again later.';r();ringQueued();return}
 if(S.inc&&S.inc.callId===id)return missInc();
 if(S.v==="ring"&&S.caller.callId===id){S.acceptingCall=false;addMissed(S.caller);ringReturn("waiting");return ringQueued()}
 if(S.v==="hcall"&&S.caller.callId===id)return endCall(true);
 if((S.v==="call"||S.v==="voice")&&(!S.callId||S.callId===id))endCall(true)});
/* A balance update can let the member answer: show it on the ring screen at once. */
Native.on("wallet.balance",()=>{if(S.v==="incoming")r()});
Native.on("gift.received",d=>{if(window.zrIsCall||S.v!=="hcall")return;
 const gf=GIFTS.find(x=>x[0]===d.gift)||["Gift","&#127873;",d.coins||0];
 hostGotGift(gf[0],gf[1],d.coins||gf[2])});
/* Late welcome events can arrive after a call starts. Keep them out of call chat
   and unread previews while preserving real messages from either participant. */
function ignoreAutomatedCallMessage(d){return d.automated===true&&(d.inCall===true||["dial","dialback","ring","incoming","call","hcall","voice"].includes(S.v)||!!S.connecting||!!S.memberRing||!!S.inc||!!S.queuedInc)}
/* Messages and gifts sent during a call stay in that call's feed: never the chat preview, thread or unread count. */
function callFeedMessage(d){
 const onCall=["call","hcall","voice"].includes(S.v),host=S.v==="hcall"||(!onCall&&!!S.caller?.id),peer=String(host?S.caller?.id:S.h);
 if(d.kind==="gift"||String(d.from)!==peer||!(onCall||S.callId)||(d.callId&&S.callId&&String(d.callId)!==String(S.callId)))return;
 S.rmsgs.push(["host",first(d.name||(host?S.caller?.n:g(S.h)?.n)||"Them"),d.text]);if(S.rmsgs.length>100)S.rmsgs.splice(0,S.rmsgs.length-100);if(onCall)paintFeed()}
Native.on("chat.message",d=>{if(ignoreAutomatedCallMessage(d))return;const t=new Date().toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit"});
 if(d.inCall===true||d.callId||d.giftCallId)return callFeedMessage(d);
 const advance=window.zcAdvanceSummary?zcAdvanceSummary(String(d.from),d,false):true;
 if(d.kind==="gift"&&["call","hcall","voice"].includes(S.v))return;
 if(["call","hcall","voice"].includes(S.v)&&String(d.from)===String(S.v==="hcall"?S.caller?.id:S.h))return callFeedMessage(d);
 if(window.zcIncomingMessage&&zcIncomingMessage(d))return;
 const c=CH.find(x=>x[0]===String(d.from));if(c&&advance){c[1]=d.text;c[2]=t;c[3]++}refresh()});

const st=document.createElement("style");
st.textContent="@keyframes up{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1;transform:translateY(-10px) scale(1.1)}100%{transform:translateY(-180px);opacity:0}}";
document.head.appendChild(st);
/* const globals are not window properties; expose state so the design preview can drive the app. */
if(DEMO){window.S=S;window.A=A}
/* build-web initializes after all screen and loading handlers are registered. */
