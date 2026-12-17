'use strict';
let ppf=1,magnetic=true,moveCursor=false;
const scroll=$('scroll');
function drag(e,onMove,onUp){
 const id=e.pointerId,m=o=>{if(o.pointerId===id)onMove(o)},end=o=>{
    if(o.pointerId!==id)return;
    window.removeEventListener('pointermove',m);
    window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);onUp(o)
 };
 window.addEventListener('pointermove',m);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end)
}
function pointer(){
 $('tc').textContent=tc(playTime());$('dur').textContent='/ '+tc(total());
 $('scrub').value=Math.round(F/(C.duration(P)||1)*10000);$('scrub').style.setProperty('--p',$('scrub').value/100+'%');
 const x=Math.max(1,F*ppf);$('head').style.left=x+'px';
 if(!moveCursor&&(x>scroll.scrollLeft+scroll.clientWidth-2||x<scroll.scrollLeft))scroll.scrollLeft=Math.max(0,x-scroll.clientWidth*.23)
}
function markSelected(){
 document.querySelectorAll('.shot').forEach(d=>d.classList.toggle('active',d.dataset.cid===focusId));
 document.querySelectorAll('.card').forEach(d=>d.classList.toggle('active',d.dataset.id===current()?.asset));
 historyButtons()
}
function selectItem(id,forceTab){
 focusId=id||'';const c=current(),type=c?.track[0];
 if(forceTab)tab=forceTab;
 else if(type==='A')tab='sound';else if(type==='T')tab='title';else if(tab==='title'||tab==='sound')tab='motion';
 markSelected();inspector()
}
function place(el,l,w){el.style.left=l+'px';el.style.width=Math.max(2,w-1.5)+'px';return el}
function atPointer(e){return Math.max(0,Math.round((e.clientX-$('strip').getBoundingClientRect().left)/ppf))}
function seekDrag(e){
 if(!P.items.length)return;
 e.preventDefault();pause();moveCursor=true;
 seek(atPointer(e),true);drag(e,m=>seek(atPointer(m),true),()=>{moveCursor=false;poll()})
}
function snapped(f,c,edges=[0]){
 if(!magnetic)return f;
 let d=7/ppf,adjust=0;
 const points=[0,F];
 for(let s of P.items)if(s.id!==c.id)points.push(s.at,C.end(s));
 for(let e of edges)for(let x of points)if(Math.abs(x-f-e)<d){adjust=x-f-e;d=Math.abs(adjust)}
 return f+adjust
}
function moveClip(e,c,side){
 if(e.button!==0)return;
 e.preventDefault();e.stopPropagation();pause();
 const at=clamp(atPointer(e),c.at,C.end(c)-1);
 if(C.row(P,c.track).lock){selectItem(c.id);seek(at);return message('轨道已锁定，可点击左侧小锁解锁。')}
 const old=copy(c),scale=ppf;
 selectItem(c.id);let moving=false;
 drag(e,m=>{
    let dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
    if(!moving&&Math.hypot(dx,dy)<4)return;
    if(!moving){beginChange();moving=true}
    const delta=Math.round(dx/scale);
    Object.assign(c,copy(old));
    if(side){
       const left=side==='in';
       const edge=snapped((left?old.at:C.end(old))+delta,old);
       C.trim(P,c,left?edge:old.at,left?C.end(old):edge,DB[c.asset]);
       F=left?c.at:C.end(c)-1;
    }else{
       const lane=document.elementFromPoint(m.clientX,m.clientY)?.closest('#rows .lane')?.dataset.track;
       if(lane&&lane[0]===old.track[0]&&!C.row(P,lane).lock)c.track=lane;
       c.at=clamp(snapped(old.at+delta,old,[0,c.len]),0,P.fps*21600-c.len);
       F=c.at+at-old.at
    }
    $('marker').hidden=false;$('marker').style.left=(side==='out'?C.end(c):c.at)*ppf+'px';
    timeline(scale);sync(true);updateValues()
 },()=>{
    $('marker').hidden=true;
    if(!moving){seek(at);return}
    if(!C.available(P,c)){Object.assign(c,old);F=at;message('同一轨道不能重叠，已回到原位。需要叠画请拖到另一条视频轨。')}
    commit(side?'裁切片段':'移动片段');timeline();inspector();sync(true)
 })
}
function trackAction(t,k){
 if(t.lock&&k!=='lock')return message('请先解锁轨道。');
 mutate(k==='lock'?'切换轨道锁定':'切换轨道开关',()=>t[k]=!t[k])
}
function laneType(t){return t.id[0]==='T'?'captionTrack':t.id[0]==='V'?'videoTrack':t.id==='A2'?'musicTrack':'audioTrack'}
function laneLabel(t){
 const node=push('div','lane '+laneType(t),'',$('railRows'));
 push('b','tid',t.id,node);
 let name=push('span','laneName',t.name,node);
 name.title='双击修改轨道名称';
 name.ondblclick=()=>{if(!t.lock)askName(t.name,'轨道名称',s=>mutate('修改轨道名称',()=>t.name=s.slice(0,16)))};
 for(let key of ['mute','lock']){
    let b=btn('',()=>trackAction(t,key),t[key]?'lit':'');
    b.innerHTML=icon(key==='lock'?(t.lock?'lock':'unlock'):t.id[0]==='A'?(t.mute?'silent':'sound'):(t.mute?'off':'eye'));
    b.title=key==='lock'?(t.lock?'解锁':'锁定'):(t.id[0]==='A'?'静音或恢复':'隐藏或显示整轨');b.dataset.action=key;node.append(b)
 }
 node.dataset.track=t.id
}
function soundStrip(node,c,a){
 const can=push('canvas','waveform','',node),w=can.width=clamp(Math.round(c.len*ppf*1.5),40,4100),h=can.height=76;
 const g=can.getContext('2d'),n=a.wave.length;
 for(let i=0;i<w;i+=2){
   let u=i/w,time=c.src+u*c.len*c.speed/P.fps,level=C.value(c,'gain',c.at+u*c.len)/100*C.fade(c,c.at+u*c.len,P.fps);
   const hi=Math.max(1,(a.wave[clamp(Math.floor(time/a.duration*n),0,n-1)]||0)*.73*level);
   g.fillStyle=c.track==='A2'?'#b497ed':'#63c1b6';g.fillRect(i,(h-hi)*.5,1.45,hi)
 }
 g.strokeStyle='#fff9';g.lineWidth=1.5;g.beginPath();
 for(let i=0;i<w;i+=2){
   let f=c.at+i/w*c.len,y=h-4-C.value(c,'gain',f)*.65*C.fade(c,f,P.fps);
   g.lineTo(i,y)
 }
 g.stroke()
}
function block(lane,c){
 const type=c.track[0],w=c.len*ppf,a=DB[c.asset];
 const node=place(push('div','shot','',lane),c.at*ppf,w);
 node.dataset.cid=c.id;node.title=clipName(c)+'　'+tc(c.at/P.fps)+'　共 '+c.len+' 帧';
 if(!C.available(P,c))node.classList.add('bad');
 if(type==='V'){
    const g=push('div','frames','',node),n=clamp(Math.round(w/Math.max(30,lane.clientHeight*1.74)),1,100);
    for(let j=0;j<n;j++){
       let tb=push('div','','',g),u=(c.src+C.elapsed(c,(j+.5)/n*c.len/P.fps))/a.duration;
       tb.style.backgroundImage='url('+mediaUrl(a.id,'strip')+')';
       tb.style.backgroundPosition=(100*clamp(Math.floor(u*12),0,11)/11)+'% center'
    }
 }else if(type==='A')soundStrip(node,c,a);
 if(w>36)push('span','clipname',clipName(c)+(c.ramp?(c.ramp.s>0?' · 渐快':' · 渐慢'):c.speed!==1?' · '+c.speed+'×':''),node);
 for(let side of ['fi','fo'])if(c[side]){
    const fill=push('div','slope '+side,'',node);
    fill.style.width=Math.min(w,c[side]*P.fps*ppf)+'px'
 }
 if(w>=16)for(let side of ['in','out'])push('div','grip '+side,'',node).onpointerdown=e=>moveClip(e,c,side);
 node.onpointerdown=e=>moveClip(e,c);
 node.oncontextmenu=e=>{
    e.preventDefault();pause();selectItem(c.id);
    if(C.row(P,c.track).lock)return message('轨道已锁定');
    timing()
 };
 const points=new Set(Object.values(c.keys).flatMap(a=>a.map(x=>x.f)));
 for(let f of points)if(f>=0&&f<c.len&&w>20){
    const diamond=push('i','kf','',node);diamond.style.left=clamp(f*ppf,7,w-10)+'px';
    diamond.title='定位到关键帧 '+tc((c.at+f)/P.fps);
    diamond.onpointerdown=e=>{e.stopPropagation();pause();selectItem(c.id);seek(c.at+f)}
 }
}
function timeline(fixed=0){
 let width=Math.max(40,scroll.clientWidth-18),frames=C.duration(P),factor=Number($('zoomTL').value);
 ppf=fixed||width*factor/(frames||P.fps*12);
 const ticks=$('ticks'),d=frames/P.fps||12,pps=ppf*P.fps;
 $('strip').style.width=Math.max(scroll.clientWidth,frames*ppf+16)+'px';ticks.replaceChildren();
 $('railRows').replaceChildren();$('rows').replaceChildren();
 const units=P.tracks.reduce((n,t)=>n+(t.id[0]==='T'?.85:t.id[0]==='V'?1.33:1),0);
 const h=Math.max(32,(scroll.clientHeight-ticks.offsetHeight-2)/units);
 $('timeline').style.setProperty('--unit',h+'px');
 const delta=[1/P.fps,2/P.fps,5/P.fps,.5,1,2,3,5,10,15,30,60,120,300,600,1200,2400,3600].find(n=>n*pps>=75)||Math.ceil(80/pps);
 for(let i=0;i*delta/5<=d+.001&&i<5500;i++){
    let x=i*delta*pps/5;
    let b=push('b',i%5?'':'major','',ticks);b.style.left=x+'px';
    if(i%5===0&&x<Math.max(width,d*pps)-34){
       let label=push('span','',tc(i*delta/5,delta<1),ticks);label.style.left=x+'px'
    }
 }
 for(const t of P.tracks){
    laneLabel(t);
    let lane=push('div','lane '+laneType(t)+(t.mute?' disabledTrack':'')+(t.lock?' lockTrack':''),'',$('rows'));
    lane.dataset.track=t.id;
    lane.onpointerdown=e=>{if(e.target===lane){pause();selectItem(C.list(P,t.id).find(c=>C.active(c,atPointer(e)))?.id);seek(atPointer(e))}};
    lane.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-shore')){
       e.preventDefault();lane.classList.add('dropzone');$('marker').hidden=false;$('marker').style.left=atPointer(e)*ppf+'px'
    }};
    lane.ondragleave=e=>{if(!lane.contains(e.relatedTarget)){lane.classList.remove('dropzone');$('marker').hidden=true}};
    lane.ondrop=e=>{const k=e.dataTransfer.getData('application/x-shore');$('marker').hidden=true;lane.classList.remove('dropzone');
       if(k&&DB[k]){e.preventDefault();addToTimeline(k,t.id,atPointer(e))}};
    for(let c of C.list(P,t.id))block(lane,c)
 }
 $('numclips').textContent=P.items.length+' 个片段';
 $('head').style.height=$('strip').offsetHeight+'px';
 $('marker').style.height=$('strip').offsetHeight+'px';syncScroll();markSelected();pointer()
}
function syncScroll(){$('railRows').style.transform='translateY(-'+scroll.scrollTop+'px)'}
scroll.onscroll=syncScroll;
$('rail').onwheel=e=>{scroll.scrollTop+=e.deltaY;e.preventDefault()};
$('ticks').onpointerdown=seekDrag;
function zoomtrack(x){$('zoomTL').value=x;timeline()}
$('zoomTL').max=50;$('zoomTL').oninput=()=>timeline();
$('min').onclick=()=>zoomtrack(Number($('zoomTL').value)/1.45);$('max').onclick=()=>zoomtrack(Number($('zoomTL').value)*1.45);$('fit').onclick=()=>zoomtrack(1);
$('snap').onclick=()=>{magnetic=!magnetic;$('snap').classList.toggle('on',magnetic)};
$('addTrack').onclick=()=>{
 pause();let d=dialog('添加轨道');
 for(let [k,v] of [['V','视频轨道'],['A','声音轨道'],['T','字幕轨道']]){
    d.append(btn('＋ '+v,()=>{close();command({op:'newTrack',kind:k},'新建'+v);scroll.scrollTop=k==='A'?scroll.scrollHeight:0},'choice'))
 }
 actions(btn('取消',close))
};
$('split').onclick=()=>command({op:'split',frame:F},'分割片段');
$('duplicate').onclick=()=>command({op:'duplicate'},'复制片段');
$('remove').onclick=()=>command({op:'remove'},'移除选段');
$('detach').onclick=()=>command({op:'detach'},'分离原声');
$('addText').onclick=()=>addToTimeline('','T1',F);
function timing(){
 const c=current();if(!c)return;
 pause();
 const d=dialog(c.track+'　'+clipName(c)),lane=C.list(P,c.track);
 const i=lane.indexOf(c),max=P.fps*21600;
 push('p','',P.fps+' 帧 / 秒　·　'+tc(c.at/P.fps)+' 至 '+tc(C.end(c)/P.fps),d);
 function number(label,n,hi,lo=0){
    const input=push('input','','',push('label','box',label,d));
    input.type='number';input.min=lo;input.max=hi;input.step=1;input.value=n;input.required=true;input.ariaLabel=label;return input
 }
 const pos=number('起始帧',c.at,max-1),len=number('持续帧数',c.len,max,1);
 const note=push('p','','调整只影响 '+c.track+'。其他轨道的声音和字幕保持原位。',d);
 const line=push('div','swapActions','',d);
 for(let [delta,label] of [[-1,'与前一段换位'],[1,'与后一段换位']]){
    let b=btn(label,()=>{close();command({op:'swap',direction:delta},'交换相邻片段')});
    b.disabled=!lane[i+delta];line.append(b)
 }
 const rip=btn('移除并收拢本轨',()=>{close();command({op:'remove',ripple:true},'移除并收拢本轨')});
 line.append(rip);
 const apply=()=>{
    if(!pos.reportValidity()||!len.reportValidity())return;
    const a=Number(pos.value),n=Number(len.value);
    if(a+n>max)return note.textContent='时间线超出六小时。';
    if(c.asset&&C.mediaTime(c,DB[c.asset].duration)*P.fps+1.05<n)return note.textContent='持续帧数超过了源素材长度。';
    if(!C.available(P,{...c,at:a,len:n}))return note.textContent='这个时间段与同轨片段重叠，请调整帧数。';
    close();mutate('按帧设置时序',()=>{c.at=a;c.len=n;F=a})
 };
 for(let input of [pos,len])input.onkeydown=e=>{if(e.key==='Enter')apply()};
 actions(btn('取消',close),btn('应用',apply,'primary'))
}
$('timing').onclick=timing;
new ResizeObserver(()=>timeline()).observe(scroll);
