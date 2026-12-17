/* One edit model for the browser and the local assistant. Frames are integers, out points exclusive. */
'use strict';
const Cut=(()=>{
 const id=()=>(globalThis.crypto || require('node:crypto')).randomUUID().replaceAll('-','').slice(0,16);
 const check=(v,s)=>{if(!v)throw Error(s)};
 const clamp=(x,a,z)=>Math.min(z,Math.max(a,x));
 const ranges={x:[-120,120],y:[-120,120],zoom:[1,400],rotation:[-180,180],alpha:[0,100],gain:[0,100]};
 const curves={smooth:[0,1],linear:[1/3,2/3],in:[0,.35],out:[.65,1]};
 const neutral=()=>({ev:0,contrast:0,sat:0,warm:0,tint:0,shadows:0,highlights:0});
 const track=(key,name)=>({id:key,name,mute:false,lock:false,gain:100});
 const fresh=(name='未命名')=>({name,format:2,fps:24,ratio:'16:9',tracks:[track('T1','字幕'),track('V2','叠加'),track('V1','主画面'),track('A1','声音'),track('A2','配乐')],items:[]});
 const row=(p,t)=>p.tracks.find(a=>a.id===t);
 const find=(p,k)=>p.items.find(x=>x.id===k);
 const list=(p,t)=>p.items.filter(c=>c.track===t).sort((a,b)=>a.at-b.at);
 const end=c=>c.at+c.len;
 const duration=p=>Math.max(0,...p.items.map(end));
 const active=(c,f)=>c.at<=f&&f<end(c);
 const local=(c,f)=>clamp(f-c.at,0,c.len-1);
 const reset=()=>({x:0,y:0,zoom:100,rotation:0,alpha:100,gain:100});
 function value(c,k,f){
   const a=c.keys[k];if(!a?.length)return c[k];
   const t=local(c,f),i=a.findIndex(x=>x.f>=t);
   if(i<0)return a.at(-1).v;
   const b=a[i];if(i===0||b.f===t)return b.v;
   const z=a[i-1],u=(t-z.f)/(b.f-z.f),r=1-u;
   return z.v+(b.v-z.v)*(3*r*r*u*z.a+3*r*u*u*z.b+u**3);
 }
 function key(c,k,f,v,kind='smooth'){
   let a=c.keys[k]??=[],z=a.find(t=>t.f===f);
   if(v===null){c.keys[k]=a.filter(t=>t!==z);if(!c.keys[k].length){delete c.keys[k];if(z)c[k]=z.v}return}
   check(k in ranges&&Number.isFinite(v)&&v>=ranges[k][0]&&v<=ranges[k][1],'关键帧数值超出范围。');
   if(z){z.v=v;return z}
   const [a1,b1]=curves[kind]||curves.smooth;
   z={f,v,a:a1,b:b1};a.push(z);a.sort((i,j)=>i.f-j.f);return z
 }
 const fade=(c,f,rate)=>Math.max(0,Math.min(1,c.fi?(f-c.at)/(rate*c.fi):1,c.fo?(end(c)-f)/(rate*c.fo):1));
 // Integral of a linear speed ramp. Offset survives trims and splits.
 function integral(r,t){
   if(!r)return t;
   if(t<0)return t*(1-r.s);
   if(t>r.d)return r.d+(t-r.d)*(1+r.s);
   return t*(1-r.s+r.s*t/r.d)
 }
 function inverse(r,t){
   if(!r)return t;
   if(t<0)return t/(1-r.s);
   if(t>r.d)return r.d+(t-r.d)/(1+r.s);
   return 2*t/(1-r.s+Math.sqrt((1-r.s)**2+4*r.s*t/r.d))
 }
 function elapsed(c,t){
   const r=c.ramp,o=r?.o||0;
   return c.speed*(integral(r,o+t)-integral(r,o))
 }
 function rateAt(c,t){
   const r=c.ramp;
   return c.speed*(r?1+r.s*(2*clamp((r.o+t)/r.d,0,1)-1):1)
 }
 function mediaTime(c,src){
   const r=c.ramp,o=r?.o||0;
   return inverse(r,integral(r,o)+(src-c.src)/c.speed)-o
 }
 function offset(c,t){
   c.src=Math.max(0,c.src+elapsed(c,t));if(c.ramp)c.ramp.o+=t
 }
 const props=(c,f)=>Object.fromEntries(Object.keys(ranges).map(k=>[k,value(c,k,f)]));
 const unlocked=(p,t)=>check(row(p,t)&&!row(p,t).lock,'请先解锁这条轨道。');
 const available=(p,c)=>!p.items.some(x=>x.id!==c.id&&x.track===c.track&&x.at<end(c)&&c.at<end(x));
 function freeAt(p,c,t){
   t=Math.max(0,Math.round(t));
   for(let a of list(p,c.track))if(a.id!==c.id&&t<end(a)&&t+c.len>a.at)t=end(a);
   return t
 }
 function make(p,t,a,at,options={}){
    return {id:id(),track:t,asset:a?.id||'',at,len:a?Math.max(1,Math.round(a.duration*p.fps)):3*p.fps,src:0,speed:1,...reset(),keys:{},grade:neutral(),silence:false,fi:0,fo:0,text:'画面标题',color:'#FFFFFF',size:8,...options}
 }
 function addTrack(p,type,name){
    check(['V','T','A'].includes(type),'轨道种类无效。');
    const n=p.tracks.filter(a=>a.id[0]===type).length+1;
    check(n<=({V:4,T:3,A:6})[type],'该类轨道已达上限。');
    const t=track(type+n,name||({V:'叠加',T:'文字',A:'声音'})[type]);
    if(type==='A')p.tracks.push(t);else p.tracks.splice(p.tracks.findIndex(a=>a.id.startsWith(type)),0,t);
    return t
 }
 function shiftKeys(c,delta){
    for(let a of Object.values(c.keys))for(let k of a)k.f+=delta
 }
 function trim(p,c,start,stop,a){
    const t=c.track[0]==='T',fps=p.fps;
    let lo=t?0:Math.max(0,c.at+Math.ceil(mediaTime(c,0)*fps-1e-5));
    let hi=t?fps*21600:c.at+Math.max(1,Math.round(mediaTime(c,a.duration)*fps));
    for(let x of list(p,c.track)){
       if(end(x)<=c.at)lo=Math.max(lo,end(x));
       if(x.at>=end(c))hi=Math.min(hi,x.at);
    }
    start=clamp(Math.round(start),lo,end(c)-1);stop=clamp(Math.round(stop),start+1,hi);
    if(!t)offset(c,(start-c.at)/fps);
    shiftKeys(c,c.at-start);c.at=start;c.len=stop-start;
 }
 function split(p,c,f){
    check(f>c.at&&f<end(c),'把播放头放在选段内部再分割。');
    const right=structuredClone(c),n=f-c.at;
    right.id=id();right.at=f;right.len-=n;
    if(c.asset)offset(right,n/p.fps);
    shiftKeys(right,-n);
    c.len=n;c.fo=0;right.fi=0;
    p.items.push(right);return right
 }
 function detach(p,c,lib){
    check(c.track.startsWith('V')&&lib[c.asset].sound&&!c.silence,'这个片段没有可分离的原声。');
    const a=structuredClone(c);a.id=id();
    let target=p.tracks.find(t=>t.id[0]==='A'&&!t.lock&&!t.mute&&available(p,{...a,track:t.id}));
    if(!target)target=addTrack(p,'A');
    a.track=target.id;a.keys=a.keys.gain?{gain:a.keys.gain}:{};
    a.gain=c.gain;a.silence=false;c.silence=true;p.items.push(a);return a
 }
 function swap(p,c,dir){
    check(dir===1||dir===-1,'换位方向无效。');
    const lane=list(p,c.track),other=lane[lane.indexOf(c)+dir];
    check(other,'该方向没有相邻片段。');
    const [a,b]=dir===1?[c,other]:[other,c],gap=b.at-end(a);
    b.at=a.at;a.at=end(b)+gap;
    return c
 }
 function rate(p,fps,lib){
    check([24,25,30,50,60].includes(fps),'不支持此帧率。');
    const scale=fps/p.fps;
    for(let c of p.items){
       const at=Math.round(c.at*scale);
       c.len=Math.max(1,Math.round(end(c)*scale)-at);c.at=at;
       if(c.asset&&lib)c.len=Math.min(c.len,Math.max(1,Math.ceil(mediaTime(c,lib[c.asset].duration)*fps-1e-6)));
       for(let [k,a] of Object.entries(c.keys)){
          a.forEach(x=>x.f=Math.round(x.f*scale));c.keys[k]=[...new Map(a.map(x=>[x.f,x])).values()]
       }
    }
    p.fps=fps
 }
 function speed(p,c,v,a){
    check(v>=.5&&v<=2,'倍速范围为 0.5 到 2。');
    const scale=c.speed/v,n=Math.max(1,Math.min(Math.round(c.len*scale),Math.round(mediaTime(c,a.duration)*scale*p.fps)));
    if(c.ramp){c.ramp.d*=scale;c.ramp.o*=scale}
    for(let [k,arr] of Object.entries(c.keys)){
       arr.forEach(z=>z.f=Math.round(z.f*(n-1)/Math.max(1,c.len-1)));
       c.keys[k]=[...new Map(arr.map(x=>[x.f,x])).values()]
    }
    c.len=n;c.speed=v;
    check(available(p,c),'减速后会与后一段重叠，请先留出空间。')
 }
 function assign(o,d,ok){for(let [k,v] of Object.entries(d)){check(ok.includes(k),'不支持的字段 '+k);o[k]=v}}
 function op(p,lib,o,prev){
    let c=find(p,o.id==='last'?prev:o.id);
    const kind=o.op;
    if(kind==='newTrack'){addTrack(p,o.kind,o.name);return}
    if(kind==='project'){if(o.fps)rate(p,o.fps,lib);if(o.ratio)p.ratio=o.ratio;if(o.name)p.name=o.name;return}
    if(kind==='track'){assign(row(p,o.track),o.set,['lock','mute','gain','name']);return}
    if(kind==='add'){
       unlocked(p,o.track);
       c=make(p,o.track,lib[o.asset],o.at??0);
       if(o.len)c.len=o.len;
       if(o.src!=null)c.src=o.src;
       p.items.push(c)
    }
    check(c,'请先选择一个片段。');unlocked(p,c.track);
    if(kind==='split')return split(p,c,o.frame);
    if(kind==='ramp'){
       check(c.track[0]==='V'&&Number.isFinite(o.amount)&&Math.abs(o.amount)<=.5,'请为视频指定 -0.5 到 0.5 之间的渐变幅度。');
       const a=lib[c.asset];
       if(o.amount&&a.sound&&!c.silence)detach(p,c,lib);
       if(!o.amount)delete c.ramp;
       else c.ramp={s:o.amount,d:c.len/p.fps,o:0};
       c.len=Math.min(c.len,Math.max(1,Math.round(mediaTime(c,a.duration)*p.fps)));
       return c
    }
    if(kind==='detach')return detach(p,c,lib);
    if(kind==='swap')return swap(p,c,o.direction);
    if(kind==='remove'){
       if(o.ripple===true)for(const other of list(p,c.track))if(other.at>=end(c))other.at-=c.len;
       p.items.splice(p.items.indexOf(c),1);return
    }
    if(kind==='duplicate'){c=structuredClone(c);c.id=id();c.at=freeAt(p,c,o.at??end(c));p.items.push(c)}
    if(kind==='move'){
       const t=o.track||c.track;unlocked(p,t);check(t[0]===c.track[0],'请选择同种轨道。');c.track=t;c.at=o.at;
    }
    if(kind==='trim')trim(p,c,o.at??c.at,o.end??end(c),lib[c.asset]);
    if(kind==='key'){
       check(o.frame>=c.at&&o.frame<end(c),'关键帧须位于选段内。');
       check(Object.hasOwn(ranges,o.field),'无效的关键帧属性。');
       const z=key(c,o.field,o.frame-c.at,o.value,o.ease);
       if(z&&o.ease&&Object.hasOwn(curves,o.ease))[z.a,z.b]=curves[o.ease];
       if(z&&o.curve)[z.a,z.b]=o.curve
    }
    check(['add','edit','duplicate','move','trim','key'].includes(kind),'未知操作 '+kind);
    if(o.set){
       for(let k of Object.keys(o.set))check(!c.keys[k]?.length||o.clearKeys===k,'该属性已设动画，请指定关键帧或先清除 '+k+' 动画。');
       assign(c,o.set,[...Object.keys(ranges),'text','size','color','silence','fi','fo','shape','mw','mh','soft','invert','mix'])
    }
    if(o.grade)assign(c.grade,o.grade,Object.keys(neutral()));
    if(o.speed!=null)speed(p,c,o.speed,lib[c.asset]);
    if(o.clearKeys){check(Object.hasOwn(ranges,o.clearKeys),'无效关键帧字段');delete c.keys[o.clearKeys]}
    check(available(p,c),'此处与同轨其他片段重叠，已保留原位置。');
    return c
 }
 return {fresh,check,range:ranges,curves,neutral,reset,id,row,find,list,active,end,duration,local,value,props,fade,key,unlocked,available,freeAt,make,trim,op,rate,addTrack,elapsed,rateAt,mediaTime}
})();
if(typeof module!=='undefined')module.exports=Cut;
