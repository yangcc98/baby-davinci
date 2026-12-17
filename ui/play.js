'use strict';
// One frame graph for scrubbing, transport, comparison and live grading.
const canvas=$('surface'),overlay=$('letter'),ink=overlay.getContext('2d');
const gl=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,preserveDrawingBuffer:true});

let ctx=null,fx=null,shaderLoc={},raf=0,paintToken=0,scopeTS=-1e4,anchor=0,baseFrame=0,lastPaint=-1,showing=[],captions=[];
const media=new Map(),renderName=gl?'实时预览':'兼容预览';
$('engine').textContent=renderName;
if(gl){
 const program=gl.createProgram();
 function attach(kind,code){const s=gl.createShader(kind);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s)}
 attach(gl.VERTEX_SHADER,`#version 300 es
 out vec2 uv;
 void main(){
  vec2 corner=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=vec2(corner.x,1.0-corner.y);
  gl_Position=vec4(corner*2.0-1.0,0.,1.);
 }`);
 attach(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in vec2 uv;
 out vec4 color;
 uniform sampler2D pic;
 uniform vec4 geom;uniform vec4 spin;uniform vec4 p;uniform vec4 q;uniform float split;
 uniform vec4 matte;
 void main(){
  vec2 d=(uv-vec2(.5)-geom.xy)*spin.zw;
  vec2 local=vec2(d.x*spin.x+d.y*spin.y,-d.x*spin.y+d.y*spin.x);
  vec2 q0=local/geom.zw+vec2(.5);
  if(q0.x<0.||q0.y<0.||q0.x>1.||q0.y>1.)discard;
  vec3 org=texture(pic,q0).rgb;
  vec3 c=(org*exp2(p.x)-.45)*(1.+p.y*.01)+.45;
  c+=p.w*.0012*vec3(1.,.12,-1.)+q.x*.00092*vec3(.47,-1.,.47);
  float L=dot(c,vec3(.2126,.7152,.0722));float l=clamp(L,0.,1.);
  float sh=.00185*(q.y*(1.-l)*(1.-l)+q.z*l*l);
  vec3 grade=clamp(vec3(L)+(c-vec3(L))*(1.+p.z*.01)+sh,0.,1.);
  float a=q.w;
  if(matte.w!=0.){
     vec2 radius=abs(local)/matte.xy;
     float dist=abs(matte.w)>1.5?length(radius):max(radius.x,radius.y);
     float maskAlpha=smoothstep(0.,matte.z,1.-dist);
     a*=matte.w<0.?1.-maskAlpha:maskAlpha;
  }
  color=vec4((uv.x<split?org:grade)*a,a);
 }`);
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 for(let k of ['geom','spin','p','q','split','matte'])shaderLoc[k]=gl.getUniformLocation(program,k)
}else{
 ctx=canvas.getContext('2d',{alpha:false});fx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
}
const thumb=document.createElement('canvas');thumb.width=164;thumb.height=92;
const tCtx=thumb.getContext('2d',{willReadFrequently:true});
function scope(now){
 const hist=$('scope');if(!hist)return;
 if(now-scopeTS<105&&playing)return;
 scopeTS=now;tCtx.drawImage(canvas,0,0,164,92);
 const data=tCtx.getImageData(0,0,164,92).data,g=hist.getContext('2d'),w=hist.width,h=hist.height;
 g.clearRect(0,0,w,h);g.strokeStyle='#ffffff13';g.lineWidth=1;
 for(let i=1;i<8;i++){g.beginPath();g.moveTo(i*w/8,0);g.lineTo(i*w/8,h);g.stroke()}
 g.globalCompositeOperation='lighter';
 for(let ch=0;ch<3;ch++){
    let bins=new Float32Array(128);for(let p=ch;p<data.length;p+=4)bins[data[p]>>1]++;
    const color=['247,81,82','73,204,149','76,131,253'][ch];
    g.beginPath();g.moveTo(0,h);
    for(let i=0;i<128;i++){
      let a=(bins[i]*2+(bins[i-1]||0)+(bins[i+1]||0))/4;
      g.lineTo((i+.5)*w/128,h*(1-Math.min(.96,Math.sqrt(a/845))))
    }
    g.lineTo(w,h);g.closePath();g.fillStyle='rgba('+color+',.42)';g.strokeStyle='rgba('+color+',.76)';g.lineWidth=1.6;g.fill();g.stroke();
 }
 g.globalCompositeOperation='source-over'
}

function layout(){
 const s=$('stage'),r=ratio(),w=Math.min(s.clientWidth,s.clientHeight*r);
 Object.assign($('picture').style,{width:w+'px',height:w/r+'px'});
 const max=gl?Number($('previewQ').value):800,W=Math.round(Math.min(1,r)*max),H=Math.round(W/r);
 if(canvas.width!==W||canvas.height!==H){canvas.width=overlay.width=W;canvas.height=overlay.height=H}
 schedule()
}
function pixels(g,w,h,split,fade){
 const im=fx.getImageData(0,0,w,h),d=im.data;
 const k=2**g.ev*(1+g.contrast*.01)/255,sub=-.45*g.contrast*.01,t=g.warm*.0012,p=g.tint*.00092;
 for(let j=0;j<d.length;j+=4){
   if((j/4)%w<w*split){d[j]*=fade;d[j+1]*=fade;d[j+2]*=fade;continue}
   let r=d[j]*k+sub+t+.47*p,b=d[j+2]*k+sub-t+.47*p,a=d[j+1]*k+sub+.12*t-p;
   let L=.2126*r+.7152*a+.0722*b,l=clamp(L,0,1);
   const sh=.00185*(g.shadows*(1-l)*(1-l)+g.highlights*l*l);
   d[j]=255*fade*clamp(r+(r-L)*g.sat*.01+sh,0,1);d[j+1]=255*fade*clamp(a+(a-L)*g.sat*.01+sh,0,1);d[j+2]=255*fade*clamp(b+(b-L)*g.sat*.01+sh,0,1)
 }
 fx.putImageData(im,0,0)
}

function raster(c,v,e){
 const w=canvas.width,h=canvas.height,g=c.grade,o=C.props(c,F);
 const scale=Math.max(w/v.videoWidth,h/v.videoHeight)*o.zoom/100,sw=v.videoWidth*scale,sh=v.videoHeight*scale;
 const ang=o.rotation*Math.PI/180,alpha=o.alpha*.01*C.fade(c,F,P.fps),split=rawHeld?1:comp?.5:0;
 const shape=(c.shape==='ellipse'?2:c.shape==='rect'?1:0)*(c.invert?-1:1);
 const width=w*o.zoom*(c.mw??76)/20000,height=h*o.zoom*(c.mh??76)/20000,edge=Math.max((c.soft??10)/100,.00001);
 if(gl){
    if(!e.tex){
       e.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,e.tex);
       for(let k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
       for(let k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR)
    }else gl.bindTexture(gl.TEXTURE_2D,e.tex);
    if(e.dirty||e.t!==v.currentTime){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,v);e.t=v.currentTime;e.dirty=false}
    gl.uniform4f(shaderLoc.geom,o.x*.01,o.y*.01,sw,sh);
    gl.uniform4f(shaderLoc.spin,Math.cos(ang),Math.sin(ang),w,h);
    gl.uniform4f(shaderLoc.matte,width,height,edge,shape);
    if(c.mix==='screen')gl.blendFunc(gl.ONE_MINUS_DST_COLOR,gl.ONE);
    else gl.blendFunc(c.mix==='multiply'?gl.DST_COLOR:gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(shaderLoc.p,g.ev,g.contrast,g.sat,g.warm);
    gl.uniform4f(shaderLoc.q,g.tint,g.shadows,g.highlights,alpha);
    gl.uniform1f(shaderLoc.split,split);gl.drawArrays(gl.TRIANGLES,0,3)
 }else{
    fx.canvas.width=w;fx.canvas.height=h;
    fx.save();fx.translate(w*(.5+o.x/100),h*(.5+o.y/100));fx.rotate(ang);fx.drawImage(v,-sw*.5,-sh*.5,sw,sh);fx.restore();
    if(Object.values(g).some(Boolean))pixels(g,w,h,split,1);
    if(shape){
       const im=fx.getImageData(0,0,w,h),d=im.data,cos=Math.cos(ang),sin=Math.sin(ang);
       for(let i=0;i<w*h;i++){
          const x=i%w+.5-w*(.5+o.x/100),y=Math.floor(i/w)+.5-h*(.5+o.y/100);
          const dx=(x*cos+y*sin)/width,dy=(y*cos-x*sin)/height;
          const dist=Math.abs(shape)===2?Math.sqrt(dx*dx+dy*dy):Math.max(Math.abs(dx),Math.abs(dy));
          const u=clamp((1-dist)/edge,0,1),a=u*u*(3-2*u);d[4*i+3]*=shape<0?1-a:a
       }
       fx.putImageData(im,0,0)
    }
    ctx.save();ctx.globalCompositeOperation=c.mix&&c.mix!=='normal'?c.mix:'source-over';
    ctx.globalAlpha=alpha;ctx.drawImage(fx.canvas,0,0);ctx.restore()
 }
}
function label(c){
 const w=overlay.width,h=overlay.height,o=C.props(c,F);
 let s=c.size*.01*Math.min(w,h),x=w*(.5+o.x*.01),y=h*(.5+o.y*.01);
 ink.save();
 function font(){ink.font='700 '+s+'px "Microsoft YaHei", sans-serif'}
 font();let m=ink.measureText(c.text).width;
 if(m>w*.96){s*=w*.96/m;m=w*.96;font()}
 ink.translate(x,y);ink.rotate(o.rotation*Math.PI/180);ink.scale(o.zoom/100,o.zoom/100);
 ink.textAlign='center';ink.textBaseline='middle';ink.globalAlpha=C.fade(c,F,P.fps)*o.alpha/100;
 ink.shadowColor='rgba(0,0,0,.67)';ink.shadowOffsetY=s*.04;ink.shadowOffsetX=s*.018;ink.shadowBlur=s*.035;
 ink.fillStyle=c.color;ink.fillText(c.text,0,0);ink.restore();
 captions.push({c,x,y,w:m*o.zoom/100+18,h:s*o.zoom*.012+12})
}
function visible(f){
 const out=[];
 for(let i=P.tracks.length-1;i>=0;i--){
    let t=P.tracks[i];if(t.mute)continue;
    const c=P.items.find(c=>c.track===t.id&&C.active(c,f));
    if(c)out.push(c)
 }
 return out
}
let lag=0;
function draw(){
 const stack=visible(F),vs=stack.filter(c=>c.track[0]==='V');
 $('empty').hidden=!!P.items.length;$('picture').hidden=!P.items.length;
 const missing=vs.some(c=>{const v=media.get(c.id)?.el;return !v||v.readyState<2||v.seeking});
 if(missing){
    if(!lag)lag=setTimeout(()=>{$('busy').hidden=false},330);
    if(!playing||vs.length===1)return
 }
 if(!missing){clearTimeout(lag);lag=0;$('busy').hidden=true}
 if(gl){gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT)}
 else{ctx.fillStyle='black';ctx.fillRect(0,0,canvas.width,canvas.height)}
 for(let c of vs){
    const e=media.get(c.id);
    if(e?.el.readyState>=2&&!e.el.seeking)raster(c,e.el,e)
 }
 captions=[];ink.clearRect(0,0,overlay.width,overlay.height);
 for(let c of stack)if(c.track[0]==='T')label(c);
 scope(performance.now());showing=vs.map(c=>c.id);lastPaint=F
}
function schedule(){if(!paintToken)paintToken=requestAnimationFrame(()=>{paintToken=0;draw()})}
let context=null,bus=null,meters=[],meterFrames=new Float32Array(1024);
function soundOn(){
 if(!context){
    context=new AudioContext();bus=context.createDynamicsCompressor();
    bus.threshold.value=-.5;bus.knee.value=0;bus.ratio.value=18;bus.attack.value=.003;bus.release.value=.05;
    const stereo=context.createChannelSplitter(2);bus.connect(stereo);bus.connect(context.destination);
    for(let i=0;i<2;i++){let a=context.createAnalyser();a.fftSize=1024;stereo.connect(a,i);meters.push(a)}
 }
 if(context.state==='suspended')context.resume()
}
function meter(){
 meters.forEach((a,i)=>{
    if(!playing){$('meter').children[i].style.setProperty('--pk','0%');return}
    a.getFloatTimeDomainData(meterFrames);let peak=0;
    for(let v of meterFrames)peak=Math.max(peak,Math.abs(v));
    $('meter').children[i].style.setProperty('--pk',clamp(100+45*Math.log10(peak+.0001),0,100)+'%')
 })
}
function acquire(c){
 let e=media.get(c.id);if(e)return e;
 const el=document.createElement(c.track[0]==='V'?'video':'audio');
 e={el,dirty:true,pending:0,seen:performance.now(),source:c.asset};
 media.set(c.id,e);el.preload='auto';el.playsInline=true;el.disablePictureInPicture=true;
 el.onloadedmetadata=()=>{if(e.pending>0)el.currentTime=e.pending};
 el.onseeked=el.onloadeddata=()=>{e.dirty=true;if(!playing)schedule()};
 el.onerror=()=>{if(el.getAttribute('src')){pause();message('无法解码 '+clipName(c)+'，请检查源文件。')}};
 el.src=mediaUrl(c.asset);
 return e
}
function dispose(id,e){
 e.el.pause();e.el.removeAttribute('src');e.el.load();
 if(e.tex)gl.deleteTexture(e.tex);
 e.node?.disconnect();e.level?.disconnect();media.delete(id)
}
function sync(force=false){
 const stamp=performance.now(),used=new Set();
 for(let c of P.items){
    const t=C.row(P,c.track);
    if(t.mute||!c.asset)continue;
    const active=C.active(c,F),soon=c.at>F&&c.at-F<=P.fps*.68;
    if(!active&&!soon)continue;
    const e=acquire(c),v=e.el;e.seen=stamp;used.add(c.id);
    const localTime=(active?F-c.at:0)/P.fps;
    const at=clamp(c.src+C.elapsed(c,localTime),0,Math.max(0,DB[c.asset].duration-.002));
    e.pending=at;
    const speed=C.rateAt(c,localTime);
    if(Math.abs(v.playbackRate-speed)>.0001)v.playbackRate=speed;
    if(v.readyState>=1&&Math.abs(v.currentTime-at)>(force||!playing||!active||!e.active?.001:.115)&&(!v.seeking||force)){
       v.currentTime=at;e.dirty=true
    }
    e.active=active;
    if(!active||!playing){v.pause();continue}
    const vol=muted||c.silence?0:C.fade(c,F,P.fps)*C.value(c,'gain',F)*t.gain/10000;
    if(context&&DB[c.asset].sound){
       if(!e.node){
          e.node=context.createMediaElementSource(v);e.level=context.createGain();e.node.connect(e.level);e.level.connect(bus);
          e.level.gain.value=vol
       }
       e.level.gain.setTargetAtTime(vol,context.currentTime,.006)
    }else v.volume=vol;
    if(v.paused&&!v.ended)v.play().catch(err=>{if(err.name!=='AbortError'){pause();failure(err)}})
 }
 for(let [k,e] of media)if(!used.has(k)){
    e.el.pause();e.active=false;
    if(stamp-e.seen>3000||media.size>12||!C.find(P,k))dispose(k,e)
 }
 if(force||!playing)schedule()
}
function pause(){
 playing=false;cancelAnimationFrame(raf);for(const e of media.values())e.el.pause();
 $('play').innerHTML=icon('play');meter()
}
function tick(now){
 if(!playing)return;
 let f=baseFrame+Math.max(0,Math.floor((now-anchor)*P.fps/1000));
 if(f>=C.duration(P)){pause();seek(C.duration(P)-1);return}
 if(f!==F){
    F=f;
    if(!gesture&&current()&&!C.active(current(),F)){
       const next=activeAt(F,current().track);
       if(next)selectItem(next.id)
    }
    sync();draw();pointer();updateValues();meter()
 }else if(lastPaint!==F||lag)draw();
 raf=requestAnimationFrame(tick)
}
function play(){
 if(playing)return pause();
 if(!P.items.length)return;
 if(F>=C.duration(P)-1)seek(0);
 soundOn();playing=true;baseFrame=F;anchor=performance.now();sync(true);$('play').innerHTML=icon('pause');raf=requestAnimationFrame(tick)
}
function seek(frame,choose=false){
 F=clamp(Math.round(frame),0,Math.max(0,C.duration(P)-1));
 if(choose&&(!current()||!C.active(current(),F)))selectItem(activeAt(F,current()?.track)?.id||'');
 sync(true);pointer();updateValues()
}
function editAt(frame,choose=false){pause();seek(frame,choose)}
function step(d){editAt(F+d,true)}
function passCompare(){$('picture').classList.toggle('compare',comp&&!rawHeld);$('compare').classList.toggle('on',comp);schedule()}
$('compare').onclick=()=>{comp=!comp;passCompare()};
$('home').onclick=()=>editAt(0,true);$('end').onclick=()=>editAt(C.duration(P)-1,true);
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('play').onclick=play;
$('previewQ').onchange=layout;
$('scrub').oninput=e=>editAt(Number(e.target.value)*C.duration(P)/10000,true);
$('mute').onclick=()=>{muted=!muted;$('mute').innerHTML=icon(muted?'silent':'sound');$('mute').classList.toggle('on',muted);sync()};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('monitor').requestFullscreen();
new ResizeObserver(layout).observe($('stage'));
function hit(ev){
 const r=overlay.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width*overlay.width,y=(ev.clientY-r.top)/r.height*overlay.height;
 return captions.findLast(b=>Math.abs(x-b.x)<b.w/2&&Math.abs(y-b.y)<b.h/2)?.c
}
overlay.onpointermove=e=>overlay.style.cursor=hit(e)?'move':'grab';
overlay.onpointerdown=e=>{
 if(e.button!==0)return;
 const c=hit(e)||((current()?.track[0]==='V'&&C.active(current(),F))?current():visible(F).findLast(x=>x.track[0]==='V'));
 if(!c||C.row(P,c.track).lock)return play();
 const rect=overlay.getBoundingClientRect(),x=C.value(c,'x',F),y=C.value(c,'y',F);let moved=false;
 drag(e,m=>{
    let dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
    if(!moved&&Math.hypot(dx,dy)<3)return;
    if(!moved){pause();selectItem(c.id);beginChange();moved=true}
    param(c,'x',clamp(x+dx*100/rect.width,-120,120));param(c,'y',clamp(y+dy*100/rect.height,-120,120));
    schedule();updateValues()
 },()=>{if(moved){commit('移动画面');timeline();inspector()}else if(c.track[0]==='T'){pause();selectItem(c.id)}else play()})
};
