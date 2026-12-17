'use strict';
const toolsPane=$('tools');
const presets={
  '原色':{},'暖阳':{warm:27,tint:5,contrast:9,sat:7,highlights:-18,shadows:9},
  '清透':{ev:.12,contrast:10,sat:13,warm:-11,tint:-4,shadows:17,highlights:-14},
  '暮色':{ev:-.23,warm:-23,tint:12,shadows:4,sat:-13,contrast:20},
  '黑白':{contrast:19,sat:-100,shadows:6,highlights:-10}
};
const params=[['ev','曝光',-2,2,.05],['contrast','对比度',-70,80,1],['sat','饱和度',-100,100,1],['warm','色温',-100,100,1],['tint','色调',-100,100,1],['highlights','高光',-100,100,1],['shadows','阴影',-100,100,1]];
function subhead(t){return push('div','subhead',t,toolsPane)}
function hint(t){return push('p','caption',t,toolsPane)}
function changeTab(name){tab=name;inspector();toolsPane.scrollTop=0}
$('tabs').onclick=e=>{if(e.target.dataset.tab)changeTab(e.target.dataset.tab)};
function refreshSlider(k,v){
 const slider=$('s_'+k),num=$('n_'+k);if(!slider&&!num)return;
 if(num)num.value=Number(v.toFixed(k==='zoom'||k==='rotation'||k==='alpha'||k==='gain'?1:2));
 if(!slider)return;
 slider.value=v;
 const tone={warm:'linear-gradient(90deg,#769ce5,#aeb7c0,#f0b171)',tint:'linear-gradient(90deg,#54c893,#abb5c0,#df7ec8)',sat:'linear-gradient(90deg,#566379,#9eacb9,#e49b92)'};
 let percent=100*(v-Number(slider.min))/(Number(slider.max)-Number(slider.min)||1);
 let zero=100*clamp(-Number(slider.min)/(Number(slider.max)-Number(slider.min)||1),0,1);
 let a=Math.min(percent,zero)+'%',b=Math.max(percent,zero)+'%';
 slider.style.setProperty('--track',tone[k]||'linear-gradient(to right,#414651 '+a+',#81d6bf '+a+' '+b+',#414651 '+b+')')
}

let rowsLive=[],field='zoom',graphDraw=null;
const labels={x:'水平',y:'垂直',zoom:'缩放',rotation:'旋转',alpha:'不透明度',gain:'音量'};
function param(c,k,v){
 v=round5(v);
 if(c.keys[k]?.length)C.key(c,k,C.local(c,F),v);
 else c[k]=v
}
function prepare(c){
 if(!c)return;
 pause();if(!C.active(c,F))seek(clamp(F,c.at,C.end(c)-1));
}
function updateValues(){
 for(let r of rowsLive)r();
 graphDraw?.()
}
function action(t,fn,style=''){
 let el=btn(t,()=>{try{fn()}catch(e){failure(e)}},style);return el
}
function slider(obj,k,t,min,max,step=1,{anim=false,uid=k,apply=null,sound=false}={}){
 const root=push('div','row'+(anim?' animate':''),'',toolsPane),label=push('label','',t,root),s=push('input','','',root),n=push('input','','',root);
 s.type='range';s.id='s_'+uid;n.type='number';n.id='n_'+uid;label.htmlFor=s.id;
 for(let a of [s,n]){a.min=min;a.max=max;a.step=step;a.ariaLabel=t}
 const value=()=>anim?C.value(obj,k,F):obj[k];
 let diamond;
 if(anim){
   diamond=btn('',()=>{
      prepare(obj);const f=C.local(obj,F),z=obj.keys[k]?.find(z=>z.f===f);
      field=k;
      mutate((z?'移除':'添加')+t+'关键帧',()=>C.key(obj,k,f,z?null:round5(clamp(value(),min,max))))
   },'diamond');diamond.innerHTML=icon('key');diamond.id='key_'+k;root.append(diamond);
   label.title='查看'+t+'曲线';label.onclick=e=>{e.preventDefault();field=k;inspector()};
 }
 const refresh=()=>{
    if(document.activeElement!==n)refreshSlider(uid,value());
    if(diamond){
       let on=obj.keys[k]?.some(z=>z.f===F-obj.at);
       diamond.title=(on?'移除':'添加')+t+'关键帧';
       diamond.className='diamond'+(on?' here':obj.keys[k]?.length?' keyed':'');
       root.classList.toggle('watch',field===k)
    }
 };
 rowsLive.push(refresh);refresh();
 const start=()=>{if(anim)prepare(obj);if(anim&&field!==k){field=k;mountCurve(obj)}};
 const update=v=>{
    if(!gesture)start();beginChange();v=round5(clamp(v,min,max));
    if(anim)param(obj,k,v);else if(apply)apply(v);else obj[k]=v;
    refreshSlider(uid,v);if(sound)sync();schedule();updateValues()
 };
 const finish=()=>{if(gesture){commit('调整'+t);timeline();if(anim)mountCurve(obj)}};
 s.oninput=()=>update(Number(s.value));s.onchange=finish;
 s.onblur=finish;s.onpointercancel=finish;
 n.onchange=()=>{update(n.value===''?value():Number(n.value));finish()};n.onkeydown=e=>{if(e.key==='Enter')n.blur()};
 return root
}
function moving(c,k){
 const ab=C.range[k];return slider(c,k,labels[k],...ab,k==='gain'||k==='alpha'?1:.1,{anim:true,sound:k==='gain'})
}
function mountCurve(c){
 const h=$('curveBox');if(!h)return;
 h.replaceChildren();
 const k=field,pts=c.keys[k]||[],visible=pts.filter(z=>z.f>=0&&z.f<c.len);
 const top=push('div','curveTop','',h);
 push('span','curveName',labels[k]+'曲线',top);
 const nav=push('div','curveNav','',top);
 for(const dir of [-1,1]){
    const el=btn('',()=>{
       const f=F-c.at,z=dir===1?visible.find(x=>x.f>f):visible.findLast(x=>x.f<f);
       if(z)editAt(z.f+c.at)
    });el.innerHTML=icon(dir===1?'right':'left');el.title=dir===1?'下一关键帧':'上一关键帧';nav.append(el)
 }
 const select=push('select','','',top);select.ariaLabel='曲线缓动';
 for(let [id,t] of Object.entries({smooth:'平滑',linear:'线性',in:'缓入',out:'缓出',custom:'自定义'}))select.add(new Option(t,id));
 select.lastChild.disabled=true;
 const reset=action('清除',()=>mutate('清除'+labels[k]+'动画',()=>{c[k]=round5(C.value(c,k,F));delete c.keys[k]}));reset.disabled=!pts.length;top.append(reset);
 const cn=push('canvas','','',h);cn.id='curve';cn.width=620;cn.height=160;
 const g=cn.getContext('2d');
 const base=pts.map(z=>z.v);base.push(c[k]);
 let lo=Math.min(...base),hi=Math.max(...base);
 if(hi-lo<1){lo-=2;hi+=2}
 const xp=f=>16+f/Math.max(1,c.len-1)*588,yp=v=>137-(v-lo)/(hi-lo)*114;
 const seg=()=>{
    if(pts.length<2)return [];
    let i=clamp(pts.findLastIndex(z=>z.f<=F-c.at),0,pts.length-2);
    return [pts[i],pts[i+1]]
 };
 select.onchange=()=>{const [a]=seg();if(!a||!C.curves[select.value])return;mutate('更改缓动',()=>{[a.a,a.b]=C.curves[select.value]})};
 function dot(x,y,r,color){
    g.beginPath();g.fillStyle=color;g.arc(x,y,r,0,Math.PI*2);g.fill()
 }
 const ctrl=(a,b)=>[['a',xp(a.f+(b.f-a.f)/3),yp(a.v+(b.v-a.v)*a.a)],['b',xp(a.f+(b.f-a.f)*2/3),yp(a.v+(b.v-a.v)*a.b)]];
 graphDraw=()=>{
    const [a,b]=seg();
    select.disabled=!a;
    if(a)select.value=Object.keys(C.curves).find(id=>C.curves[id][0]===a.a&&C.curves[id][1]===a.b)||'custom';
    g.clearRect(0,0,620,160);g.strokeStyle='#2a303a';g.lineWidth=1;g.beginPath();
    for(let i=0;i<=8;i++){let x=xp(i*(c.len-1)/8);g.moveTo(x,10);g.lineTo(x,150)}
    for(let i=0;i<=4;i++){g.moveTo(12,23+i*28.5);g.lineTo(608,23+i*28.5)}
    g.stroke();
    if(a&&a.v!==b.v){
       const [u,v]=ctrl(a,b);
       g.beginPath();g.strokeStyle='#819098';g.lineWidth=2;g.moveTo(xp(a.f),yp(a.v));g.lineTo(u[1],u[2]);g.moveTo(xp(b.f),yp(b.v));g.lineTo(v[1],v[2]);g.stroke();
       for(let [,x,y] of [u,v])dot(x,y,7,'#ffc081')
    }
    g.beginPath();g.strokeStyle='#90e4cb';g.lineWidth=3;
    for(let i=0;i<=240;i++){const f=(c.len-1)*i/240;g.lineTo(xp(f),yp(C.value(c,k,c.at+f)))}
    g.stroke();
    for(let z of visible){dot(xp(z.f),yp(z.v),7,'#a7eddc')}
    let x=xp(C.local(c,F));
    g.strokeStyle='#ff9579';g.lineWidth=2;g.beginPath();g.moveTo(x,4);g.lineTo(x,156);g.stroke();dot(x,yp(C.value(c,k,F)),6,'#fff');
    if(!visible.length){g.font='22px Microsoft YaHei';g.fillStyle='#bac2cd';g.textAlign='center';g.fillText('点参数旁的菱形，记录当前值',310,54)}
 };
 cn.title='点击曲线定位。上下拖动橙色控制点调节贝塞尔缓动，拖动青色节点可改变数值。';
 cn.onpointerdown=e=>{
    e.preventDefault();pause();
    const r=cn.getBoundingClientRect(),pt=m=>[(m.clientX-r.left)*620/r.width,(m.clientY-r.top)*160/r.height];
    const [x,y]=pt(e),[a,b]=seg(),near=(u,v)=>Math.hypot(x-u,y-v)<16;
    const handle=a&&a.v!==b.v&&ctrl(a,b).find(([,u,v])=>near(u,v));
    const z=visible.find(z=>near(xp(z.f),yp(z.v)));
    const pos=m=>seek(c.at+clamp(Math.round((pt(m)[0]-16)*(c.len-1)/588),0,c.len-1));
    if(!z&&!handle)pos(e);else if(z&&!handle)seek(c.at+z.f);
    drag(e,m=>{
       const v=lo+(137-pt(m)[1])*(hi-lo)/114;
       if(handle){beginChange();a[handle[0]]=round5(clamp((v-a.v)/(b.v-a.v),0,1))}
       else if(z){beginChange();z.v=round5(clamp(v,...C.range[k]))}
       else return pos(m);
       updateValues();schedule()
    },()=>{if(gesture){commit('调整'+labels[k]+'曲线');timeline();mountCurve(c)}})
 };
 graphDraw()
}
function curve(c){push('div','curveBox','',toolsPane).id='curveBox';mountCurve(c)}
function fadeControls(c){
 subhead('渐变  ·  秒');
 slider(c,'fi','淡入',0,Math.min(12,c.len/P.fps),.01,{sound:true});
 slider(c,'fo','淡出',0,Math.min(12,c.len/P.fps),.01,{sound:true})
}

function effectPanel(c){
 const area=toolsPane;
 function choices(name,title,items,initial,handler){
    const select=push('select','','',push('div','cap opt',title,area));
    select.id=name;select.ariaLabel=title;
    for(const [v,s] of items)select.add(new Option(s,v));
    select.value=initial;select.onchange=()=>handler(select.value)
 }
 subhead('叠画');
 choices('mix','混合模式',[['normal','正常'],['screen','滤色'],['multiply','正片叠底']],c.mix||'normal',
    v=>mutate('更改混合模式',()=>c.mix=v));
 choices('shape','蒙版形状',[['none','无蒙版'],['ellipse','椭圆'],['rect','矩形']],c.shape||'none',
    v=>mutate('切换蒙版',()=>c.shape=v));
 if(c.shape&&c.shape!=='none'){
    const m={mw:c.mw??76,mh:c.mh??76,soft:c.soft??10};
    for(const [k,label] of [['mw','宽度 %'],['mh','高度 %'],['soft','羽化 %']])
       slider(m,k,label,k==='soft'?0:2,100,1,{apply:v=>{c[k]=v;m[k]=v}});
    const b=push('label','checkOpt','',area),inv=push('input','','',b);inv.type='checkbox';inv.id='invert';inv.checked=!!c.invert;
    b.append('反转蒙版');inv.onchange=()=>mutate('反转蒙版',()=>c.invert=inv.checked)
 }
 if(c.track==='V1')hint('叠画时请选上层视频。主画面下方是黑底，使用正片叠底会变黑。');
 subhead('速度渐变');
 const amount=c.ramp?.s||0;
 const controls=push('div','presets ramp','',area);
 function ramp(v){
    const linked=!c.silence&&DB[c.asset].sound;
    command({op:'ramp',amount:v},'更改速度渐变');
    if(linked&&c.ramp)message('已将原声移至独立音轨，声音速度保持不变。')
 }
 for(let [t,v] of [['渐慢',-.5],['恒速',0],['渐快',.5]]){
    controls.append(btn(t,()=>ramp(v),v===amount?'on':''))
 }
 const bar=push('div','cap','',area);
 const desc=push('span','speedInfo','',bar);
 const detail=push('input','','',bar);detail.type='range';detail.min=-50;detail.max=50;detail.value=amount*100;detail.id='ramp';
 detail.ariaLabel='变速渐变幅度';
 function describe(s,e){desc.textContent=s.toFixed(2)+'× → '+e.toFixed(2)+'×'}
 describe(C.rateAt(c,0),C.rateAt(c,c.len/P.fps));
 detail.oninput=()=>describe((1-Number(detail.value)/100)*c.speed,(1+Number(detail.value)/100)*c.speed);
 detail.onchange=()=>ramp(Number(detail.value)/100);
 hint('速度在片段内逐渐变化。开启渐变时会将未静音的原声分离到独立轨道。人物对白建议使用恒速。')
}
function inspector(){
 const c=current(),t=toolsPane,old=t.scrollTop,type=c?.track[0],track=c&&C.row(P,c.track);
 t.replaceChildren();rowsLive=[];graphDraw=null;
 for(let b of $('tabs').children)b.classList.toggle('on',b.dataset.tab===tab);
 $('target').textContent=c?c.track+'　'+clipName(c):'未选择片段';
 $('reset').disabled=!!(!c||track.lock);
 if(!c){hint('点击时间线上的一个片段进行调整。素材可以直接拖到不同轨道。');return}
 if(track.lock){hint('轨道已锁定。请先点击轨道左侧的小锁。');return}
 const info=push('span','frameInfo','',t);
 info.textContent=tc(c.at/P.fps)+' — '+tc(C.end(c)/P.fps)+'　·　'+c.len+' 帧';
 if(type==='A'&&tab!=='sound'){hint('此处选中的是声音，请切换到音频，或选择一个画面片段。');return}
 if(tab==='effects'){
    if(type!=='V'){hint('请选择视频片段。');return}
    effectPanel(c)
 }else if(tab==='grade'){
    if(type!=='V'){hint('请选择视频片段进行调色。');return}
    const panel=push('div','hist','',t),hist=push('canvas','','',panel);
    hist.id='scope';hist.width=510;hist.height=147;push('span','','RGB',panel);
    let list=push('div','presets','',t);
    for(const [name,g] of Object.entries(presets)){
       list.append(btn(name,()=>mutate('应用'+name,()=>c.grade={...blankGrade(),...g})))
    }
    for(const args of params)slider(c.grade,...args);
    let l=push('div','cap','',t);
    l.append(btn('复制调色',()=>{pasteGrade=copy(c.grade);message('调色已复制');inspector()}));
    let paste=btn('粘贴',()=>mutate('粘贴调色',()=>c.grade=copy(pasteGrade)));paste.disabled=!pasteGrade;l.append(paste);
    l.append(btn('应用到本轨',()=>mutate('统一本轨调色',()=>C.list(P,c.track).forEach(b=>b.grade=copy(c.grade)))));
    schedule()
 }else if(tab==='motion'||tab==='title'){
    if(tab==='title'&&type!=='T'){
       t.append(btn('＋ 在播放头处添加字幕',()=>$('addText').click(),'choice'));
       hint('字幕独立在 T 轨，可以拖动两端限定时长，也可以在预览中直接拖动文字。');return
    }
    if(field==='gain')field='zoom';
    if(type==='T'){
       const txt=push('input','','',t);txt.placeholder='输入一句话…';txt.value=c.text;txt.maxLength=100;txt.id='titleInput';
       txt.oninput=()=>{pause();beginChange();c.text=txt.value;schedule()};
       txt.onblur=txt.onchange=()=>{if(gesture){commit('修改字幕');timeline();$('target').textContent=c.track+'　'+clipName(c)}};
       txt.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)txt.blur()};
       let line=push('div','cap','文字颜色',t);
       let col=push('input','','',line);col.type='color';col.value=c.color;col.ariaLabel='字幕颜色';
       col.oninput=()=>{beginChange();c.color=col.value;schedule()};col.onchange=()=>commit('字幕颜色');
       slider(c,'size','字号 %',2,30,.1)
    }
    for(const k of ['zoom','x','y','rotation','alpha'])moving(c,k);
    curve(c);
    if(type==='V'){
       subhead('时长与取景');
       let l=push('div','cap','播放速度',t);
       const speed=push('select','','',l);speed.id='speed';
       for(let v of [...new Set([.5,.75,1,1.25,1.5,1.75,2,c.speed])])speed.add(new Option(v+' ×',v));
       speed.value=c.speed;speed.onchange=()=>command({op:'edit',speed:+speed.value},'调整倍速');
       const pip=btn('画中画',()=>mutate('画中画布局',()=>{
          const rel=DB[c.asset].width/DB[c.asset].height/ratio();
          const frame={zoom:Math.max(1,32*Math.min(rel,1/rel)),x:46-16*Math.min(1,rel),y:46-16*Math.min(1,1/rel),rotation:0};
          for(const [k,v] of Object.entries(frame)){delete c.keys[k];c[k]=round5(v)}
       }));
       pip.title='按当前画幅摆放在右下角，会重设位置、旋转、缩放动画，可撤销';l.append(pip);
       const a=DB[c.asset];hint(a.width+' × '+a.height+'　'+(a.proxy?'使用预览代理':'原件预览')+'　起点 '+c.src.toFixed(3)+' 秒')
    }
    fadeControls(c)
 }else{
    if(type==='T'){hint('字幕没有声音，请选视频或声音片段。');return}
    if(!DB[c.asset].sound){hint('这条素材没有声音。');return}
    field='gain';
    const h=subhead(type==='A'?'独立声音':'视频原声');
    if(c.ramp){hint('变速渐变只作用于画面。请选择独立声音轨调整原声。');return}
    h.append(btn(c.silence?'恢复声音':'片段静音',()=>mutate('片段静音',()=>c.silence=!c.silence)));
    if(type==='V'&&!c.silence)h.append(btn('分离原声',()=>$('detach').click()));
    moving(c,'gain');curve(c);fadeControls(c);
    subhead(c.track+' · 整轨混音');
    slider(track,'gain','总音量',0,100,1,{uid:'trackGain',sound:true});
    hint('播放时可拖动整轨总音量。片段音量支持关键帧。分离声音后，移动声音片段就能让声音先进入或晚退出。')
 }
 t.scrollTop=old;updateValues()
}
$('reset').onclick=()=>{
 const c=current();if(!c)return;
 mutate('重置面板',()=>{
   if(tab==='effects'){
      for(let k of ['shape','mw','mh','soft','invert','mix'])delete c[k];
      if(c.ramp)C.op(P,DB,{op:'ramp',id:c.id,amount:0})
   }
   else if(tab==='grade')c.grade=blankGrade();
   else if(tab==='sound'){c.gain=100;delete c.keys.gain;if(c.track[0]==='A'){c.fi=c.fo=0;c.silence=false}}
   else{
      for(const [k,v] of Object.entries(C.reset()))if(k!=='gain'){c[k]=v;delete c.keys[k]}
      if(c.track[0]==='T'){c.size=8;c.color='#FFFFFF'}
   }
 })
};
