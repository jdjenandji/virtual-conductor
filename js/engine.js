/* ===================================================================
   engine.js — reusable conducting mechanics, ported from the prototype.
   Hand tracking, beat detection, dynamics, fingertip trails, MIDI parse,
   and a small Web Audio synth (with an AnalyserNode for the oscilloscope).
   =================================================================== */
import { HandLandmarker, FilesetResolver }
  from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

/* ---- constants / helpers ---- */
export const WRIST = 0, INDEX_TIP = 8;
export const COLORS = { Left: "#3b82f6", Right: "#ef4444" };
export const FALLBACK = ["#3b82f6", "#ef4444"];
export const WRIST_COLOR = "#ffd400";
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const A4 = 440;
export const midiToFreq = m => A4 * Math.pow(2, (m - 69) / 12);
export function fmtTime(s){ if(!isFinite(s)) return "0:00"; const m=Math.floor(s/60), ss=Math.floor(s%60); return m+":"+String(ss).padStart(2,"0"); }
export function roundRect(ctx,x,y,w,h,r){ ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

/* ===================== Hand tracking ===================== */
const MODEL_URL="https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const WASM_URL ="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
let handLandmarker=null, lastVideoTime=-1, lastResults=null, lastDetectT=0;
export let HAND_CONNECTIONS=[];
const isIOS = ()=> /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
const isMobileUA = ()=> isIOS() || /Android|IEMobile|Opera Mini/i.test(navigator.userAgent);
export const isIOSDevice = isIOS;
export const DETECT_INTERVAL_MS = isIOS() ? 80 : 48; // ~12fps iOS, ~20fps other mobile

export async function initTracking(){
  const vision=await FilesetResolver.forVisionTasks(WASM_URL);
  const withTimeout=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error("init timed out")),ms))]);
  const delegates=isIOS()?["CPU"]:["GPU","CPU"];
  const numHands=isIOS()?1:2;
  for(const delegate of delegates){
    try{
      const create=HandLandmarker.createFromOptions(vision,{
        baseOptions:{ modelAssetPath:MODEL_URL, delegate },
        runningMode:"VIDEO", numHands });
      handLandmarker=await (delegate==="GPU"?withTimeout(create,12000):create);
      HAND_CONNECTIONS=HandLandmarker.HAND_CONNECTIONS;
      return delegate;
    }catch(e){ if(delegate==="CPU") throw e; }
  }
}
export async function startCamera(video){
  const mob=isMobileUA();
  const width=isIOS()?384:mob?480:1280;
  const height=isIOS()?288:mob?360:720;
  const videoOpts={ width:{ideal:width}, height:{ideal:height} };
  if(mob) videoOpts.frameRate={ ideal:15, max:24 };
  const stream=await navigator.mediaDevices.getUserMedia({ video:videoOpts, audio:false });
  video.srcObject=stream; await video.play();
}
export function detect(video, now, throttleMs=0){
  if(!handLandmarker) return null;
  if(video.readyState<2) return lastResults;
  const newFrame=video.currentTime!==lastVideoTime;
  if(!newFrame) return lastResults;
  lastVideoTime=video.currentTime;
  const gap=throttleMs||0;
  if(gap && now-lastDetectT<gap) return lastResults;
  lastDetectT=now;
  lastResults=handLandmarker.detectForVideo(video, now);
  return lastResults;
}
export function resetDetectThrottle(){ lastVideoTime=-1; lastDetectT=0; lastResults=null; }
export function drawHand(ctx,canvas,lm,color){
  const W=canvas.width,H=canvas.height, toPx=p=>[p.x*W,p.y*H];
  ctx.strokeStyle=color; ctx.lineWidth=Math.max(2,W/320); ctx.lineCap="round";
  for(const c of HAND_CONNECTIONS){ const[a,b]=[toPx(lm[c.start]),toPx(lm[c.end])];
    ctx.beginPath(); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); ctx.stroke(); }
  const r=Math.max(3,W/220); ctx.fillStyle=color;
  for(let j=0;j<lm.length;j++){ if(j===WRIST) continue; const[x,y]=toPx(lm[j]);
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); }
  const[wx,wy]=toPx(lm[WRIST]); ctx.fillStyle=WRIST_COLOR;
  ctx.beginPath(); ctx.arc(wx,wy,r*2.6,0,Math.PI*2); ctx.fill();
}

/* ===================== Beat detection (ictus) ===================== */
const BEAT_DEBOUNCE=200, Y_EMA=0.4;
export let INTERVAL_BUF=5, AMP_MIN=0.04;
let beatHands={}, lastBeatT=0, intervals=[], userBPM=0, lastBeatFlash=0;
export function resetBeats(){ beatHands={}; lastBeatT=0; intervals=[]; userBPM=0; lastBeatFlash=0; }
const median=a=>{ const s=[...a].sort((x,y)=>x-y); const m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; };
function registerBeat(now){
  const gap=lastBeatT?now-lastBeatT:Infinity;
  if(gap<2000){ intervals.push(gap); while(intervals.length>INTERVAL_BUF) intervals.shift(); userBPM=60000/median(intervals); }
  else intervals=[];
  lastBeatT=now; lastBeatFlash=now;
}
// Calls onBeat(now) at each detected ictus (bottom of a down-stroke), any hand.
export function detectBeats(results, now, onBeat){
  const seen=new Set();
  if(results?.landmarks){
    results.landmarks.forEach((lm,i)=>{
      const label=results.handednesses?.[i]?.[0]?.categoryName||("H"+i);
      seen.add(label);
      const y=lm[WRIST].y; let h=beatHands[label];
      if(!h){ h={ ySm:y, slopePrev:0, troughY:y, maxY:y, falling:false }; beatHands[label]=h; }
      const ySmPrev=h.ySm; h.ySm=ySmPrev+(y-ySmPrev)*Y_EMA;
      const slope=h.ySm-ySmPrev;
      if(slope>0){ h.falling=true; h.maxY=Math.max(h.maxY,h.ySm); }
      if(h.slopePrev>0 && slope<=0 && h.falling){
        if((h.maxY-h.troughY)>AMP_MIN && (now-lastBeatT)>BEAT_DEBOUNCE){ registerBeat(now); if(onBeat) onBeat(now); }
        h.troughY=h.maxY; h.falling=false;
      }
      if(h.slopePrev<0 && slope>=0){ h.troughY=h.ySm; h.maxY=h.ySm; }
      h.slopePrev=slope;
    });
  }
  for(const k in beatHands){ if(!seen.has(k)) delete beatHands[k]; }
}
export const getUserBPM=()=>userBPM;
export const getBeatFlash=()=>lastBeatFlash;
export const beatState=()=>({ bpm:userBPM, last:lastBeatT, n:intervals.length });
export function setBeatParams(amp, buf){ if(amp!=null) AMP_MIN=amp; if(buf!=null) INTERVAL_BUF=buf; }

/* ===================== Dynamics / motion ===================== */
// average hand height (0 = bottom of frame, 1 = top)
export function handHeight(results){
  let hy=0,hn=0;
  if(results?.landmarks) results.landmarks.forEach(lm=>{ hy+=lm[WRIST].y; hn++; });
  return hn ? { height:1-hy/hn, present:true } : { height:0, present:false };
}
// smoothed max wrist speed across hands (normalized units/sec) — prototype Motion mode
export const MOTION_MIN=0.12, MOTION_MAX=0.9;
let lastMotionT=0, lastPos=null, motionBuf=[], motionPeak=0; const MOTION_WINDOW=700;
export function resetMotion(){ lastMotionT=0; lastPos=null; motionBuf=[]; motionPeak=0; }
export function handMotion(results, now){
  const dt=lastMotionT? (now-lastMotionT)/1000 : 0; lastMotionT=now;
  const pos={}; let inst=0;
  if(results?.landmarks){
    results.landmarks.forEach((lm,i)=>{
      const label=results.handednesses?.[i]?.[0]?.categoryName||("H"+i);
      const w=lm[WRIST]; pos[label]=[w.x,w.y];
      if(lastPos && lastPos[label] && dt>0){ const dx=w.x-lastPos[label][0], dy=w.y-lastPos[label][1]; inst=Math.max(inst,Math.hypot(dx,dy)/dt); }
    });
  }
  lastPos=pos;
  motionBuf.push({t:now,v:inst}); while(motionBuf.length && now-motionBuf[0].t>MOTION_WINDOW) motionBuf.shift();
  motionPeak=inst;
  for(const s of motionBuf) if(s.v>motionPeak) motionPeak=s.v;
  let sum=0; for(const s of motionBuf) sum+=s.v; return motionBuf.length? sum/motionBuf.length : 0;
}
// true when tracked hands are actively moving (wrist peak speed)
export function handsAreMoving(results, now, threshold){
  const hh=handHeight(results);
  if(!hh.present) return { moving:false, motion:0, peak:0 };
  const motion=handMotion(results, now);
  const thr=threshold!=null? threshold : MOTION_MIN;
  return { moving:motionPeak>=thr, motion, peak:motionPeak };
}

/* ===================== Gyro conducting (iOS — no camera) ===================== */
const MOT_BEAT_MIN=0.75, MOT_BEAT_DEBOUNCE=220, MOT_ACTIVE_MIN=0.9, MOT_INTERVAL_BUF=5;
let motGranted=false, motListening=false, motLastT=0, motPeak=0, motBuf=[];
let motSig=0, motSigPrev=0, motRising=false, motMax=0, motTrough=0;
let motLastBeatT=0, motIntervals=[], motUserBPM=0, motBeatFlash=0, motVolSmooth=0.55;
const motMedian=a=>{ const s=[...a].sort((x,y)=>x-y); const m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; };
export function motionAvailable(){ return typeof DeviceMotionEvent!=="undefined"; }
export const isMotionGranted=()=>motGranted;
export async function requestMotionPermission(){
  if(!motionAvailable()) return false;
  if(typeof DeviceMotionEvent.requestPermission==="function"){
    try{ const s=await DeviceMotionEvent.requestPermission(); motGranted=s==="granted"; return motGranted; }
    catch(e){ motGranted=false; return false; }
  }
  motGranted=true; return true;
}
function registerMotBeat(now){
  const gap=motLastBeatT?now-motLastBeatT:Infinity;
  if(gap<2000){ motIntervals.push(gap); while(motIntervals.length>MOT_INTERVAL_BUF) motIntervals.shift();
    motUserBPM=60000/motMedian(motIntervals); }
  else motIntervals=[];
  motLastBeatT=now; motBeatFlash=now;
}
function onDeviceMotion(e){
  motLastT=performance.now();
  const rr=e.rotationRate, ag=e.accelerationIncludingGravity;
  let signal=0;
  if(rr) signal=Math.abs(rr.beta||0)*0.045+Math.abs(rr.gamma||0)*0.028+Math.abs(rr.alpha||0)*0.012;
  if(ag){
    const ay=ag.y||0, az=ag.z||0;
    signal=Math.max(signal, Math.abs(ay)*0.38+Math.abs(az)*0.16);
    motVolSmooth+=(clamp((-ay+9.8)/19.6,0,1)-motVolSmooth)*0.14;
  }
  motSig=signal;
  motBuf.push({t:motLastT,v:signal}); while(motBuf.length && motLastT-motBuf[0].t>700) motBuf.shift();
  motPeak=signal; for(const s of motBuf) if(s.v>motPeak) motPeak=s.v;
  const now=motLastT, slope=signal-motSigPrev;
  if(slope>0){ motRising=true; motMax=Math.max(motMax,signal); }
  if(motSigPrev>0 && slope<=0 && motRising){
    if((motMax-motTrough)>MOT_BEAT_MIN && (now-motLastBeatT)>MOT_BEAT_DEBOUNCE) registerMotBeat(now);
    motTrough=motMax; motRising=false;
  }
  if(motSigPrev<0 && slope>=0){ motTrough=signal; motMax=signal; }
  motSigPrev=signal;
}
export function startMotionConducting(){
  if(!motGranted||motListening) return;
  window.addEventListener("devicemotion",onDeviceMotion,{passive:true});
  motListening=true;
}
export function stopMotionConducting(){
  if(!motListening) return;
  window.removeEventListener("devicemotion",onDeviceMotion);
  motListening=false;
}
export function resetMotionConducting(){
  motBuf=[]; motPeak=0; motSig=0; motSigPrev=0; motRising=false; motMax=0; motTrough=0;
  motLastBeatT=0; motIntervals=[]; motUserBPM=0; motBeatFlash=0; motVolSmooth=0.55;
}
export function motionIsActive(now, threshold){
  const thr=threshold!=null?threshold:MOT_ACTIVE_MIN;
  const stale=now-motLastT>320;
  let avg=0; for(const s of motBuf) avg+=s.v; avg=motBuf.length?avg/motBuf.length:0;
  return { moving:!stale&&motPeak>=thr, motion:avg, peak:motPeak };
}
export function motionBeatState(){ return { bpm:motUserBPM, last:motLastBeatT, n:motIntervals.length }; }
export function motionHandHeight(){ return { height:motVolSmooth, present:motListening&&performance.now()-motLastT<450 }; }
export const getMotionBeatFlash=()=>motBeatFlash;
export const getUserBPMFromMotion=()=>motUserBPM;

/* ===================== Fingertip trails ===================== */
const TRAIL_MS=2000, TRAIL_VREF=1.2, TRAIL_LITE_MS=900;
let trails={}, trailFrame=0;
export function resetTrails(){ trails={}; trailFrame=0; }
function catmullResample(pts, perSeg){
  if(pts.length<3) return pts.map(p=>({...p}));
  const out=[];
  for(let i=0;i<pts.length-1;i++){
    const p0=pts[i-1]||pts[i], p1=pts[i], p2=pts[i+1], p3=pts[i+2]||pts[i+1];
    for(let j=0;j<perSeg;j++){
      const t=j/perSeg, t2=t*t, t3=t2*t;
      out.push({
        x:0.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
        y:0.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3),
        t:p1.t+(p2.t-p1.t)*t, v:p1.v+(p2.v-p1.v)*t });
    }
  }
  out.push({...pts[pts.length-1]}); return out;
}
const lerpColor=(a,b,t)=>[a[0]+(b[0]-a[0])*t|0,a[1]+(b[1]-a[1])*t|0,a[2]+(b[2]-a[2])*t|0];
export function updateTrails(results, now){
  const lite=isIOS() || (typeof window!=="undefined" && window.innerWidth<800);
  const maxMs=lite?TRAIL_LITE_MS:TRAIL_MS;
  if(results?.landmarks){
    results.landmarks.forEach((lm,i)=>{
      const label=results.handednesses?.[i]?.[0]?.categoryName||("H"+i);
      const tip=lm[INDEX_TIP];
      let tr=trails[label]; if(!tr){ tr=[]; trails[label]=tr; }
      const last=tr[tr.length-1];
      const sx=last? last.x*0.35+tip.x*0.65 : tip.x;
      const sy=last? last.y*0.35+tip.y*0.65 : tip.y;
      let v=0; if(last){ const dt=(now-last.t)/1000; if(dt>0) v=Math.hypot(sx-last.x,sy-last.y)/dt; }
      if(!lite || !last || now-last.t>32) tr.push({ x:sx, y:sy, t:now, v });
    });
  }
  for(const k in trails){ const tr=trails[k]; while(tr.length && now-tr[0].t>maxMs) tr.shift(); if(tr.length===0) delete trails[k]; }
}
function drawTrailsLite(ctx, W, H, now){
  ctx.save(); ctx.lineCap="round"; ctx.lineJoin="round";
  for(const k in trails){
    const raw=trails[k]; if(raw.length<2) continue;
    ctx.strokeStyle="rgba(255,150,40,0.55)"; ctx.lineWidth=Math.max(2,W/180);
    ctx.beginPath();
    const step=Math.max(1, Math.floor(raw.length/24));
    let started=false;
    for(let i=0;i<raw.length;i+=step){
      const p=raw[i], age=clamp((now-p.t)/TRAIL_LITE_MS,0,1);
      if(age>=1) continue;
      const x=p.x*W, y=p.y*H;
      if(!started){ ctx.moveTo(x,y); started=true; } else ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
export function drawTrails(ctx, canvas, now){
  const W=canvas.width, H=canvas.height;
  const lite=isIOS() || W<800;
  if(lite){
    if(++trailFrame%3) return;
    drawTrailsLite(ctx,W,H,now); return;
  }
  ctx.save(); ctx.globalCompositeOperation="lighter"; ctx.lineCap="round"; ctx.lineJoin="round";
  for(const k in trails){
    const raw=trails[k]; if(raw.length<3) continue;
    const pts=catmullResample(raw,5), N=pts.length;
    const passes=[ {wm:4.0,am:0.07},{wm:2.0,am:0.16},{wm:1.0,am:0.85} ];
    for(const ps of passes){
      for(let i=1;i<N;i++){
        const p=pts[i], q=pts[i-1];
        const ageFrac=clamp((now-p.t)/TRAIL_MS,0,1), fade=1-ageFrac; if(fade<=0.01) continue;
        const velN=clamp(p.v/TRAIL_VREF,0,1), f=i/(N-1), endTaper=Math.sin(Math.PI*f);
        const w=(W/300)*(0.5+1.6*velN)*fade*(0.35+0.65*endTaper)*ps.wm; if(w<0.15) continue;
        const c=lerpColor([255,140,0],[255,208,128],velN);
        ctx.strokeStyle=`rgba(${c[0]},${c[1]},${c[2]},${ps.am*fade})`; ctx.lineWidth=w;
        ctx.beginPath(); ctx.moveTo(q.x*W,q.y*H); ctx.lineTo(p.x*W,p.y*H); ctx.stroke();
      }
    }
    const tip=raw[raw.length-1], velN=clamp(tip.v/TRAIL_VREF,0,1);
    const r=(W/90)*(0.5+0.9*velN), gx=tip.x*W, gy=tip.y*H;
    const grad=ctx.createRadialGradient(gx,gy,0,gx,gy,r);
    grad.addColorStop(0,"rgba(255,224,160,0.9)"); grad.addColorStop(0.4,"rgba(255,140,0,0.45)"); grad.addColorStop(1,"rgba(255,140,0,0)");
    ctx.fillStyle=grad; ctx.beginPath(); ctx.arc(gx,gy,r,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

/* ===================== MIDI parsing ===================== */
function closeNote(onmap,ch,note,tick,notes,ppq){
  const k=ch*128+note, s=onmap.get(k); if(s===undefined) return; onmap.delete(k);
  notes.push([ s[0]/ppq, note, Math.max(0.05,(tick-s[0])/ppq), ch, s[1] ]);
}
export function parseMidi(buf){
  const dv=new DataView(buf); let p=0;
  const u32=()=>{const v=dv.getUint32(p);p+=4;return v;};
  const u16=()=>{const v=dv.getUint16(p);p+=2;return v;};
  const u8=()=>dv.getUint8(p++);
  const str=n=>{let s="";for(let i=0;i<n;i++)s+=String.fromCharCode(dv.getUint8(p++));return s;};
  const vlq=()=>{let v=0,c;do{c=u8();v=(v<<7)|(c&0x7f);}while(c&0x80);return v;};
  if(str(4)!=="MThd") throw new Error("not a MIDI file");
  const hlen=u32(); u16(); const ntrk=u16(); const division=u16();
  if(hlen>6) p+=hlen-6;
  if(division & 0x8000) throw new Error("SMPTE timing not supported");
  const ppq=division||480;
  let bpm=0, maxTick=0; const notes=[];
  for(let tr=0; tr<ntrk; tr++){
    if(str(4)!=="MTrk"){ const l=u32(); p=Math.min(p+l,dv.byteLength); continue; }
    const tlen=u32(); const end=Math.min(p+tlen, dv.byteLength); let tick=0, running=0; const onmap=new Map(); const prog=new Array(16).fill(0);
    try{
    while(p<end){
      tick+=vlq();
      let st=dv.getUint8(p);
      if(st & 0x80){ p++; if(st<0xF0) running=st; } else st=running;
      const hi=st&0xf0, ch=st&0x0f;
      if(st===0xFF){ const type=u8(), l=vlq();
        if(type===0x51 && l===3 && !bpm){ const us=(dv.getUint8(p)<<16)|(dv.getUint8(p+1)<<8)|dv.getUint8(p+2); bpm=Math.round(60000000/us); }
        p+=l;
      } else if(st===0xF0||st===0xF7){ const l=vlq(); p+=l; }
      else if(hi===0x90){ const n=u8(), v=u8(); if(v>0) onmap.set(ch*128+n,[tick,prog[ch]]); else closeNote(onmap,ch,n,tick,notes,ppq); }
      else if(hi===0x80){ const n=u8(); u8(); closeNote(onmap,ch,n,tick,notes,ppq); }
      else if(hi===0xC0){ prog[ch]=u8(); }
      else if(hi===0xD0){ p+=1; }
      else if(hi===0xA0||hi===0xB0||hi===0xE0){ p+=2; }
      else p+=1;
      if(tick>maxTick) maxTick=tick;
    }
    }catch(e){ /* skip malformed track */ }
    p=end;
  }
  if(!notes.length) throw new Error("no notes found");
  let minB=Infinity; for(const n of notes) minB=Math.min(minB,n[0]); if(!isFinite(minB)) minB=0;
  for(const n of notes) n[0]-=minB;
  return { notes, lenBeats: Math.max(1, Math.ceil(maxTick/ppq - minB)), bpm: bpm||100 };
}

/* ===================== Synth + audio graph ===================== */
let audioCtx=null, scoreGain=null, analyser=null, noiseBuf=null, mediaSrc=null, sessionNode=null;
const isMobileDevice = ()=> /Android|iPhone|iPad|iPod|IEMobile/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
let MAX_VOICES=16, activeVoices=[];
export function setMaxVoices(n){ MAX_VOICES=n; }
export function ensureAudio(){
  if(audioCtx){
    if(audioCtx.state==="suspended") audioCtx.resume().catch(()=>{});
    return audioCtx;
  }
  audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  scoreGain=audioCtx.createGain(); scoreGain.gain.value=0.8;
  analyser=audioCtx.createAnalyser(); analyser.fftSize=isMobileDevice()?512:1024;
  scoreGain.connect(analyser); analyser.connect(audioCtx.destination);
  noiseBuf=audioCtx.createBuffer(1, audioCtx.sampleRate*0.3, audioCtx.sampleRate);
  const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  if(isMobileDevice()){ MAX_VOICES=Math.min(MAX_VOICES, 6); AMP_MIN=Math.min(AMP_MIN, 0.028); }
  return audioCtx;
}
// iOS/Safari: silent buffer loop at zero gain keeps the audio session open after a user gesture.
export function unlockSession(){
  const ctx=ensureAudio();
  ctx.resume().catch(()=>{});
  if(sessionNode) return;
  const g=ctx.createGain(); g.gain.value=0;
  g.connect(ctx.destination);
  const buf=ctx.createBuffer(1,1,ctx.sampleRate);
  const src=ctx.createBufferSource(); src.buffer=buf; src.loop=true;
  src.connect(g); src.start();
  sessionNode={ src, g };
}
export const getAudioCtx=()=>audioCtx;
export const getAnalyser=()=>analyser;
export async function resume(){ if(audioCtx && audioCtx.state==="suspended"){ try{ await audioCtx.resume(); }catch(e){} } }
// Route <audio> through scoreGain on all platforms (gain = volume; analyser = waveform).
export function connectMedia(el){
  ensureAudio();
  if(mediaSrc) return mediaSrc;
  mediaSrc=audioCtx.createMediaElementSource(el);
  mediaSrc.connect(scoreGain);
  return mediaSrc;
}
export function setMasterVolume(v){
  if(!scoreGain || !audioCtx) return;
  const t=audioCtx.currentTime, vol=clamp(v,0,1);
  if(vol<=0.001){ scoreGain.gain.cancelScheduledValues(t); scoreGain.gain.setValueAtTime(0,t); }
  else scoreGain.gain.setTargetAtTime(vol,t,0.04);
}
function patch(prog){
  if(prog<8)  return {type:"triangle",a:0.005,r:0.25,g:0.9};
  if(prog<16) return {type:"triangle",a:0.005,r:0.18,g:0.8};
  if(prog<24) return {type:"square",  a:0.02, r:0.15,g:0.5};
  if(prog<32) return {type:"sawtooth",a:0.005,r:0.25,g:0.6};
  if(prog<40) return {type:"triangle",a:0.01, r:0.2, g:0.95};
  if(prog<56) return {type:"sawtooth",a:0.07, r:0.3, g:0.55};
  if(prog<64) return {type:"square",  a:0.03, r:0.2, g:0.55};
  if(prog<72) return {type:"square",  a:0.03, r:0.2, g:0.5};
  if(prog<80) return {type:"sine",    a:0.03, r:0.25,g:0.85};
  if(prog<104)return {type:"sawtooth",a:0.04, r:0.3, g:0.6};
  return {type:"triangle",a:0.01,r:0.25,g:0.7};
}
// Schedule a note to start at audio time `when` (defaults to now).
export function playNote(midi, vel, durSec, prog, ch, when){
  const ctx=ensureAudio();
  if(ctx.state==="suspended") ctx.resume().catch(()=>{});
  const t=when!=null?when:audioCtx.currentTime, dur=Math.max(0.12,durSec);
  if(activeVoices.length>=MAX_VOICES){
    activeVoices.sort((a,b)=>a.start-b.start); const v=activeVoices.shift();
    try{ v.g.gain.cancelScheduledValues(t); v.g.gain.linearRampToValueAtTime(0,t+0.03); v.o.stop(t+0.06); }catch(e){}
  }
  const g=audioCtx.createGain(); let node;
  if(ch===9){
    node=audioCtx.createBufferSource(); node.buffer=noiseBuf;
    const bp=audioCtx.createBiquadFilter(); bp.type="bandpass"; bp.frequency.value=1200+midi*25; bp.Q.value=0.7;
    const peak=clamp(0.05+0.25*vel,0,0.35);
    g.gain.setValueAtTime(peak,t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.15);
    node.connect(bp).connect(g).connect(scoreGain); node.start(t); node.stop(t+0.25);
  } else {
    const pa=patch(prog||0);
    node=audioCtx.createOscillator(); node.type=pa.type; node.frequency.value=midiToFreq(midi);
    const peak=clamp((0.04+0.3*vel)*pa.g,0,0.4), sus=peak*0.7, rel=Math.min(pa.r,dur*0.5);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(peak,t+pa.a);
    g.gain.linearRampToValueAtTime(sus,t+pa.a+0.08);
    g.gain.setValueAtTime(sus,Math.max(t+pa.a+0.09,t+dur-rel));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    node.connect(g).connect(scoreGain); node.start(t); node.stop(t+dur+0.05);
  }
  const voice={g,o:node,start:t}; activeVoices.push(voice);
  node.onended=()=>{ const i=activeVoices.indexOf(voice); if(i>=0) activeVoices.splice(i,1); };
}
