'use strict';
let past=[],future=[],before=null,saveQueue=Promise.resolve(),unsaved=0,failed=false,busyImport=false,renderJob=null;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function beginChange(){if(before==null)before=copy(P);gesture=true}
function historyButtons(){
 $('undo').disabled=!past.length;$('redo').disabled=!future.length;

 const c=current(),ok=c&&!C.row(P,c.track).lock;
 for(let k of ['duplicate','split','remove','timing'])$(k).disabled=!ok;
 $('detach').disabled=!(ok&&c.track[0]==='V'&&DB[c.asset]?.sound&&!c.silence)
}
function submit(info){
 const draft=copy(P);unsaved++;$('saved').textContent='保存中…';
 saveQueue=saveQueue.then(async()=>{
  try{
    const r=await api('save',{pid,base:rev,doc:draft,info});
    rev=r.rev;failed=false
  }catch(e){
    if(e.code===409){
      const x=await api('save',{doc:{...draft,name:(draft.name.slice(0,50)+' · 本地副本')},info:'同步时保留冲突修改'});
      pid=x.pid;rev=x.rev;P.name=x.doc.name;$('name').textContent=P.name;failed=false;message('同时有其他修改，已为本地操作另存一份副本。')
    }else{failed=true;failure(e)}
  }finally{unsaved--;$('saved').textContent=unsaved?'保存中…':failed?'保存失败，点击重试':'已保存 · V'+rev}
 });
 return saveQueue
}
function commit(info){
 const old=before;before=null;gesture=false;
 if(!old||same(old,P))return;
 past.push(old);if(past.length>80)past.shift();future=[];
 historyButtons();submit(info)
}
async function refreshLib(){DB=Object.fromEntries((await api('library')).map(o=>[o.id,o]));library()}

function setDoc(doc,f=0,prefer=focusId){
 pause();P=doc;F=clamp(Math.round(f),0,Math.max(0,C.duration(P)-1));
 focusId=C.find(P,prefer)?.id||activeAt(F)?.id||'';
 $('name').textContent=P.name;$('ratio').value=P.ratio;$('fps').value=P.fps;
 $('picture').hidden=!P.items.length;$('busy').hidden=true;
 if(current()?.track[0]==='A')tab='sound';
 else if(current()?.track[0]==='T')tab='title';
 else if(tab==='title'||(tab==='sound'&&field!=='gain'))tab='motion';
 timeline();inspector();sync(true);layout();pointer()
}
function undo(isRedo){
 const queue=isRedo?future:past;if(!queue.length)return;
 (isRedo?past:future).push(copy(P));setDoc(queue.pop(),F);submit(isRedo?'重做':'撤销')
}
$('undo').onclick=()=>undo(false);$('redo').onclick=()=>undo(true);
async function loadProject(id='',isNew=false){
 pause();await saveQueue;if(failed)return message('请先重试保存。');
 const s=await api('project'+(id?'?pid='+id:''));
 await refreshLib();pid=s.pid;rev=s.rev;past=[];future=[];before=null;gesture=false;
 $('saved').textContent='已保存 · V'+rev;

 tab='motion';field='zoom';$('zoomTL').value=1;
 setDoc(s.doc,0,'')
}
let polling=false;
const clientId=gen();
async function poll(){
 if(moveCursor||!pid||gesture||unsaved||failed||polling||$('modal').open||document.hidden)return;
 polling=true;const active=pid,version=rev;
 try{
    const r=await api('follow',{pid:active,rev:version,tab:clientId,active:document.hasFocus(),clip:focusId,position:playTime(),playing});
    if(!r.doc){if($('saved').textContent==='等待连接'&&pid===active&&!unsaved)$('saved').textContent='已保存 · V'+rev;return}
    await refreshLib();
    if(pid!==active||version!==rev||gesture||unsaved||failed||$('modal').open)return;
    const was=playing;
    past.push(copy(P));future=[];rev=r.rev;
    setDoc(r.doc,F);
    $('saved').textContent='已同步 · V'+rev;
    message(r.author+' 更新了工程 · '+r.info);
    if(was)play()
 }catch(e){$('saved').textContent='等待连接'}finally{polling=false}
}

function mutate(label,fn){
 pause();beginChange();
 const oldF=F,oldId=focusId;
 try{
    fn();
    C.check(P.items.length<=240,'最多添加 240 个片段。');
    for(let c of P.items){
       C.check(c.at+c.len<=P.fps*21600,'工程不能超过 6 小时。');
       C.check(C.available(P,c),'这次操作会让同轨片段重叠，请先留好空间。')
    }
    commit(label)
 }catch(e){P=before||P;F=oldF;focusId=oldId;gesture=false;before=null;failure(e)}
 setDoc(P,F)
}
function command(o,label){
 mutate(label,()=>{
    const c=C.op(P,DB,{id:focusId,...o});
    if(c){focusId=c.id;if(!C.active(c,F))F=c.at;field=c.track[0]==='A'?'gain':'zoom'}
    else if(o.op==='remove')focusId=''
 })
}
$('ratio').onchange=e=>mutate('调整画幅',()=>P.ratio=e.target.value);
$('fps').onchange=e=>mutate('调整帧率',()=>{F=Math.round(F*Number(e.target.value)/P.fps);C.rate(P,+e.target.value,DB)});
function addToTimeline(id,track,frame){
 const a=DB[id];
 track=track||(a?.kind==='video'?'V1':'A2');
 if(track[0]==='V'&&a?.kind!=='video')return message('请选择视频素材。');
 if(track[0]==='A'&&!a?.sound)return message('这段素材没有声音。');
 if(track[0]==='T'&&a)return message('请拖到视频或声音轨道。');
 mutate('添加'+(a?.name||'字幕'),()=>{
    C.unlocked(P,track);
    if(!P.items.some(x=>x.track.startsWith('V'))&&a&&a.height>a.width&&track[0]==='V')P.ratio='9:16';
    const group=C.list(P,track);
    let start=frame??(group.length?C.end(group.at(-1)):0);
    let c=C.make(P,track,a,start);
    if(track[0]==='A'&&a.kind==='audio'){
       c.gain=55;
       const pictureEnd=Math.max(0,...P.items.filter(x=>x.track[0]==='V').map(C.end));
       if(c.at<pictureEnd&&C.end(c)>pictureEnd){
          c.len=pictureEnd-c.at;
          message('配乐已对齐画面末尾，仍可向右拖长。')
       }
    }
    if(frame!=null){
       c.at=Math.max(0,snapped(c.at,c));
       if(!C.available(P,c)){
          const next=group.find(x=>x.at>c.at);
          if(next&&next.at-c.at>=2)c.len=Math.min(c.len,next.at-c.at);
          if(!C.available(P,c)&&track[0]==='T')c.track=C.addTrack(P,'T').id
       }
    }
    P.items.push(c);focusId=c.id;F=c.at+Math.min(4,c.len-1);
    field=c.track[0]==='A'?'gain':'zoom'
 })
}
function waveform(host,a,color,start=0,end=a.duration,scale=1){
 const el=push('canvas','','',host),w=el.width=clamp(Math.round(host.clientWidth*1.5)||250,64,3200),h=el.height=80;
 const gc=el.getContext('2d');gc.fillStyle=color;
 const src=a.wave,lo=start/a.duration,range=(end-start)/a.duration,n=src.length;
 for(let i=0;i<w;i+=2){
    const k=clamp(Math.floor(n*(lo+i/w*range)),0,n-1),v=clamp((src[k]||0)*.0095*scale,0,1);
    let ht=Math.max(1,h*v);gc.fillRect(i,(h-ht)/2,1.5,ht)
 }
}
function library(){
 const shelf=$('library');shelf.replaceChildren();
 const all=Object.values(DB);$('total').textContent=all.length;
 for(const a of all){
    if(selectKind!=='all'&&a.kind!==selectKind)continue;
    const card=push('div','card '+a.kind,'',shelf);card.draggable=true;card.dataset.id=a.id;
    card.title=a.name+' · '+a.duration.toFixed(2)+' 秒'+(a.kind==='video'?' · '+a.width+' × '+a.height:'')+(a.proxy?' · 使用预览代理':'');
    let mini=push('div','mini','',card);
    if(a.kind==='video')mini.style.backgroundImage='url('+mediaUrl(a.id,'strip')+')';
    else waveform(mini,a,'#bc9afa');
    push('span','time',tc(a.duration,false),mini);push('strong','',a.name,card);
    let plus=btn('',e=>{e.stopPropagation();addToTimeline(a.id)});plus.innerHTML=icon('plus');plus.title=a.kind==='video'?'添加到时间线':'添加到配乐轨';plus.ariaLabel=plus.title+' '+a.name;
    card.append(plus);
    card.ondblclick=e=>{if(!e.target.closest('button'))addToTimeline(a.id)};
    card.onclick=e=>{if(e.target.closest('button'))return;previewMedia(a)};
    card.ondragstart=e=>{e.dataTransfer.setData('application/x-shore',a.id);e.dataTransfer.effectAllowed='copy'};
 }
 markSelected()
}
let previewTimer;
function previewMedia(a){
 clearTimeout(previewTimer);
 previewTimer=setTimeout(()=>{
    pause();let d=dialog(a.name);let m=push(a.kind,'','',d);m.src=mediaUrl(a.id);m.controls=true;m.style.cssText='width:100%;max-height:48vh;background:#111';
    push('p','',a.duration.toFixed(2)+' 秒'+(a.kind==='video'?'　'+a.width+' × '+a.height:'')+(a.proxy?'　剪辑时使用代理':'') ,d);
    d.addEventListener('close',()=>m.pause(),{once:true});actions(btn('返回',close),btn(a.kind==='audio'?'添加到配乐轨':'添加到时间线',()=>{close();addToTimeline(a.id)},'primary'))
 },260)
}
$('library').addEventListener('dblclick',()=>clearTimeout(previewTimer));
$('library').addEventListener('dragstart',()=>clearTimeout(previewTimer));
$('filter').onclick=e=>{if(!e.target.dataset.kind)return;selectKind=e.target.dataset.kind;for(let b of $('filter').children)b.classList.toggle('on',b===e.target);library()};
async function ingestFiles(list){
 if(busyImport)return message('还有素材正在导入。');
 let files=Array.from(list);if(!files.length)return;
 busyImport=true;$('import').disabled=true;let count=0,first=null;
 const label=$('importLabel');
 for(const f of files){
    label.textContent='导入 '+(files.indexOf(f)+1)+' / '+files.length+' · 生成预览…';
    try{
       let r=await fetch('/api/import',{method:'POST',body:f,headers:{'X-Editor':'baby-davinci-v1','X-Filename':encodeURIComponent(f.name),'Content-Type':'application/octet-stream'}});
       let data=await r.json();if(!r.ok)throw Error(data.error||'导入失败');
       count++;first=first||data.id
    }catch(e){failure(e)}
 }
 label.innerHTML=icon('inbox')+' 双击添加，或拖到指定轨道';
 $('files').value='';$('import').disabled=false;busyImport=false;
 await refreshLib();$('filter').children[0].click();
 if(first){if(!P.items.length&&DB[first].kind==='video')addToTimeline(first);message(count+' 个素材已就绪');if(tab==='sound')inspector();$('library').scrollTop=$('library').scrollHeight}
}
$('import').onclick=$('empty').onclick=()=>$('files').click();
$('files').onchange=e=>ingestFiles(e.target.files);
window.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))$('shelf').classList.add('dropping')});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('shelf').classList.remove('dropping')});
window.addEventListener('drop',e=>{e.preventDefault();$('shelf').classList.remove('dropping');if(e.dataTransfer.files.length)ingestFiles(e.dataTransfer.files)});

async function newProject(clone){
 askName(clone?(P.name.slice(0,53)+' · 副本'):'',clone?'另存为副本':'新建工程',async name=>{
    const r=await api('save',{doc:{...(clone?copy(P):fresh()),name}});await loadProject(r.pid,true)
 })
}
$('rename').onclick=()=>askName(P.name,'工程名称',name=>{beginChange();P.name=name;commit('修改工程名');$('name').textContent=name});
$('projects').onclick=async()=>{
 pause();await saveQueue;
 const d=dialog('本机工程'),list=push('div','list','',d);
 for(let p of await api('projects')){
    let b=btn('',async()=>{close();await loadProject(p.id)});
    push('b','',(pid===p.id?'●　':'')+p.name,b);push('span','','V'+p.rev+' · '+p.time.slice(5,16),b);list.append(b)
 }
 push('p','','项目保存在本机。另存副本会沿用相同素材，剪辑相互独立。',d);
 push('p','','当前工程编号　'+pid,d);
 actions(btn('返回',close),btn('另存副本',()=>newProject(true)),btn('新建工程',()=>newProject(false),'primary'))
};
$('history').onclick=async()=>{
 pause();await saveQueue;if(failed){submit('重新保存');return}
 const d=dialog('版本记录');push('p','','最近 60 次修改。选择旧版本会生成一条新的恢复记录，当前版本仍然保留。',d);
 const list=push('div','list','',d);
 for(const v of await api('history?pid='+pid)){
    let b=btn('',async()=>{const st=await api('project?pid='+pid+'&rev='+v.rev);close();mutate('恢复 V'+v.rev,()=>P=st.doc)});
    push('b','','V'+v.rev+'　'+v.info,b);push('span','',v.author+' · '+v.t.slice(11),b);b.disabled=v.rev===rev;list.append(b)
 }
 actions(btn('返回',close))
};
$('help').onclick=()=>{
 const d=dialog('从第一刀开始');
 for(const [a,b] of [

  ['01　先动手试试','空格播放，左右键逐帧，Shift 加方向键跳一秒。拖动标尺定位，点片段选中，拖中间移动、两端裁切。S 分割，Delete 移出时间线。'],
  ['02　多轨画面','把视频拖到 V1 或 V2，上层画面覆盖下层。缩放到 100 以下可做画中画。点“轨道”增加轨道，点眼睛隐藏、小锁锁定。右键片段或点“时序”可精确设置位置、与相邻片段换位，或在移除后收拢本轨。'],
  ['03　制作动画','在选段里点参数旁的菱形，移动播放头再调参数，自动产生下一个关键帧。点参数名查看曲线，橙点可调缓动，青点可改数值。'],
  ['04　声音','选择有原声的镜头，点“分离声音”，把新音频向左拖几帧就能让声音提前进入。音量也能打关键帧。Alt 加左右键微调选段位置。'],
  ['05　字幕和颜色','点击字幕添加独立文字，直接在预览中拖动。调色时按住 A 暂看原色，点对比可左右同看。F 全屏。'],
  ['06　叠画与变速','选上层视频，在效果里切换滤色、正片叠底或羽化蒙版。渐快、渐慢会将有声画面的原声分离，保持独立音轨的速度。'],
  ['07　与 Codex 协作','暂停并选中片段，保持页面可见，如果本机已连接 Codex，可回到对话提出修改。界面会同步新版本。Ctrl + Z 撤销，Ctrl + Y 重做。右上角可恢复历史版本。'],
  ['08　输出','导出使用原件。预览精度只影响本机显示。片段或轨道静音会影响成片，播放器的静音按钮只管试听。']
 ]){push('h3','',a,d);push('p','',b,d)}
 actions(btn('明白了',close,'primary'))
};
function renderDialog(){
 const job=renderJob;
 const d=dialog(job.done?(job.error?'导出未完成':'导出完成'):'正在导出');d.dataset.type='render';
 if(job.error){push('p','',job.error,d);actions(btn('关闭',close));return}
 if(job.done){
    push('p','','已另存到剪辑台的“导出”文件夹。',d);push('p','',job.file,d);
    const a=textlink('播放成片','/result/'+encodeURIComponent(job.file));a.classList.add('primary');actions(btn('返回',close),a)
 }else{
    push('p','','正在按 V'+job.rev+' 渲染。你可以继续编辑，新的修改会保存在后续版本。',d);
    let bar=push('progress','','',d);bar.value=job.progress;bar.max=1;
    push('p','',Math.round(job.progress*100)+'%',d).id='pc';actions(btn('后台导出',close))
 }
}
async function monitorExport(){
 let pending=renderJob;
 while(!pending.done){
    await new Promise(resolve=>setTimeout(resolve,620));
    pending=renderJob=await api('jobs/'+pending.id);
    let percent=Math.floor(pending.progress*100)+'%';$('export').lastElementChild.textContent=percent;
    if($('modal').open&&$('pc')&&$('modal').querySelector('progress')){
       $('modal').querySelector('progress').value=pending.progress;$('pc').textContent=percent;
       if(pending.done)renderDialog()
    }
 }
 $('export').lastElementChild.textContent='导出';
 if(!$('modal').open)message(pending.error?'导出失败 · '+pending.error:'导出完成 · '+pending.file,5300)
}
$('export').onclick=async()=>{
 pause();await saveQueue;if(failed)return message('工程尚未保存成功。');
 if(renderJob&&!renderJob.done)return renderDialog();
 const d=dialog('导出视频');
 const dim=q=>({'20:9':[q*16/9,q*.8],'16:9':[q*16/9,q],'9:16':[q,q*16/9],'1:1':[q,q]})[P.ratio];
 push('p','',P.name+'　·　'+total().toFixed(2)+' 秒　·　'+P.fps+' fps',d);
 const row=push('div','box','输出尺寸',d);
 const select=push('select','','',row);
 for(const q of [540,720,1080,2160])select.append(new Option(dim(q).join(' × ')+(q===540?'　快速预览':q===1080?'　推荐':''),q));
 select.value='1080';select.ariaLabel='导出尺寸';
 const enc=push('select','','',push('div','box','编码器',d));enc.id='encoder';
 const caps=await api('engines');
 for(let k of [caps.preferred,...caps.modes.filter(m=>m!==caps.preferred)])enc.add(new Option(({nvenc:'NVIDIA NVENC',qsv:'Intel Quick Sync',cpu:'软件编码 · x264'})[k]+(k===caps.preferred?'　推荐':''),k));

 push('p','','MP4　/　H.264　/　AAC 立体声。使用导入原件渲染，每次另存新文件。',d);
 const out=await api('outputs');if(out.length){
    push('h3','','最近导出',d);const list=push('div','list','',d);
    out.slice(0,4).forEach(p=>{let a=textlink('','/result/'+encodeURIComponent(p.name));push('b','',p.name,a);push('span','',(p.bytes/1e6).toFixed(1)+' MB',a);list.append(a)})
 }
 const submitBtn=btn('开始导出',async()=>{
    submitBtn.disabled=true;
    try{renderJob=await api('render',{pid,rev,quality:Number(select.value),engine:enc.value});renderDialog();await monitorExport()}
    catch(e){renderJob=null;$('export').lastElementChild.textContent='导出';dialog('导出中断').append(tag('p','',e.message));actions(btn('返回',close))}
 },'primary');submitBtn.disabled=!P.items.length;actions(btn('取消',close),submitBtn)
};
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}});
window.addEventListener('keydown',e=>{
 if($('modal').open||e.isComposing||['TEXTAREA','SELECT'].includes(e.target.tagName)||(e.target.tagName==='INPUT'&&e.target.type!=='range'))return;
 if(e.ctrlKey||e.metaKey){
    if(e.code==='KeyD'){e.preventDefault();$('duplicate').click()}
    const key=e.key.toLowerCase();if(key==='z'||key==='y'){e.preventDefault();undo(key==='y'||e.shiftKey)}
    if(key==='s'){e.preventDefault();if(failed)submit('重试保存');else message('自动保存已开启 · V'+rev)}
    return
 }
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)play()}
 if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();let delta=(e.code==='ArrowLeft'?-1:1)*(e.shiftKey?P.fps:1);if(e.altKey&&current())command({op:'move',at:Math.max(0,current().at+delta)},'微调位置');else step(delta)}
 if(e.key.toLowerCase()==='a'&&!e.repeat){rawHeld=true;passCompare()}
 if(e.key.toLowerCase()==='s'&&!e.repeat)$('split').click();
 if(e.key==='Delete'&&!e.repeat)$('remove').click();
 if(e.key.toLowerCase()==='f'&&!e.repeat)$('full').click()
});
function releaseA(){if(rawHeld){rawHeld=false;passCompare()}}
window.addEventListener('blur',()=>{releaseA();poll()});window.addEventListener('keyup',e=>{if(e.code==='KeyA')releaseA()});
window.addEventListener('beforeunload',e=>{if(unsaved||gesture||failed||busyImport){e.preventDefault();e.returnValue=''}});
document.onvisibilitychange=()=>{if(document.hidden)pause();else poll()};
(async()=>{
 await loadProject();
 setInterval(poll,800);
})()
