// Small plastic beads knocking together (Beadlock), synthesized from impacts: a
// tiny burst of contact noise plus a few unrelated resonances that die within
// milliseconds, too fast to be heard as a note. Pure, like synth.js.
//   kind  tap | turn | flip | lift | rest | place      n  beads in the piece (3-5)

export function plastic(kind,n,tone,sr,rnd=Math.random){
 const len=Math.ceil(sr*({tap:.04,turn:.08,flip:.11,lift:.13,rest:.12,place:.13}[kind])),out=new Float32Array(len),j=a=>1+(rnd()-.5)*2*a;
 const hit=(at,f,ms,amp,snap)=>{const s0=Math.max(0,at*sr|0),modes=[1,1.47,2.09,2.76,3.61].map((r,k)=>({w:2*Math.PI*f*r*j(.05)/sr,p:rnd()*6.3,a:[.8,1,.75,.5,.3][k]*j(.25),d:1/(ms/1000*sr/r**.5)}));let last=0;
  for(let i=s0;i<len;i++){const t=i-s0,w=rnd()*2-1,hiss=w-last;last=w;let v=hiss*snap*.6*Math.exp(-t/(sr*.0007))+w*snap*.5*Math.exp(-t/(sr*.0028));if(t>sr*.09)break;
   for(const m of modes)if(m.w<3)v+=m.a*.45*Math.sin(m.w*t+m.p)*Math.exp(-t*m.d);out[i]+=v*amp*Math.min(1,t/(sr*.00015))}};
 const big=(5-n)*.09+tone; // fewer beads means a lighter, higher clack
 if(kind=='tap')hit(0,2300*(1+big)*j(.08),1.5,1,.35);
 if(kind=='turn'){hit(0,2500*(1+big)*j(.05),2.2,1,.9);hit(.024*j(.2),2900*(1+big)*j(.08),1.6,.32,.6)}
 if(kind=='flip'){hit(0,2150*(1+big)*j(.05),2.4,.7,.7);hit(.044*j(.12),2450*(1+big)*j(.05),2.2,1,.9)}
 if(kind=='lift'){hit(0,1750*(1+big)*j(.05),3,1,.5);let t=0,a=.6;for(let k=0;k<n-2;k++){t+=.017*j(.35);hit(t,2100*(1+big)*j(.14),2,a,.45);a*=.62}}
 if(kind=='rest'){hit(0,1450*(1+big)*j(.05),3.2,1,.4);hit(.026*j(.2),1900*(1+big)*j(.1),2,.35,.35);hit(.045*j(.2),2000*(1+big)*j(.1),1.8,.15,.3)}
 if(kind=='place'){for(let k=0;k<n-1;k++)hit(k*.0022*j(.5),2000*(1+big)*j(.15),1.8,.22,.6); // each bead meets its socket
  hit(.011,1020*(1+big)*j(.04),4.5,1,1);hit(.0115,300*(1+big*.6)*j(.04),6,.55,0);hit(.040*j(.1),1500*(1+big)*j(.1),2,.1,.3)}
 // soften the top end so contact noise reads as plastic, not hiss (two gentle low-pass passes)
 const c=1-Math.exp(-2*Math.PI*{tap:2600,turn:4200,flip:3800,lift:3000,rest:2400,place:3600}[kind]/sr);for(let z=0;z<2;z++){let y=0;for(let i=0;i<len;i++)out[i]=y+=(out[i]-y)*c}
 let pk=0;for(const v of out)pk=Math.max(pk,Math.abs(v));const f=sr*.008;for(let i=0;i<len;i++)out[i]*=Math.min(1,(len-i)/f)/pk;return out}

const KINDS = { tap: 0.12, turn: 0.38, flip: 0.38, lift: 0.34, rest: 0.26, place: 0.9 };

/** Sound slots named bead:<kind>:<beads>:<take>. Rendered the first time they play. */
export const PLASTIC_SOUNDS = Object.fromEntries(Object.entries(KINDS).flatMap(([kind, volume]) => [3, 4, 5].flatMap((n) => [0, 1, 2].map((k) => [
  `bead:${kind}:${n}:${k}`,
  { where: 'phone', volume, jitter: 0.04, render: (sr) => plastic(kind, n, (k - 1) * 0.04, sr) },
]))));
