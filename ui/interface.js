'use strict';
const $=s=>document.getElementById(s);
const pathIcons={
 magnet:'M4 4h4v10a4 4 0 0 0 8 0V4h4v10a8 8 0 0 1-16 0V4Zm0 5h4m8 0h4',
 lock:'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3',unlock:'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0',
 eye:'M2 12C8 2 16 2 22 12C16 22 8 22 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
 off:'M3 3l18 18M2 12C8 2 16 2 22 12C16 22 8 22 2 12Z',detach:'M4 11V4h16v7H4ZM3 17h2m3-3v6m4-5v4m4-5v6m3-3h2',
 key:'M12 3 21 12 12 21 3 12Z',
 folder:'M3 7V5c0-1 .7-2 2-2h5l3 3h6c1.1 0 2 .9 2 2v2M2 9h20l-2 10c-.2 1.2-.8 2-2 2H6c-1.1 0-1.8-.8-2-2L2 9Z',
 clock:'M3 10a9 9 0 1 1 2 8M3 4v6h6m3-3v5l3 2',
 help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9.3 9a2.8 2.8 0 0 1 5.5.5c0 2.4-2.8 2.5-2.8 4.5m0 3h.01',
 upload:'M12 16V2m-5 5 5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5',down:'m6 9 6 6 6-6',
 pen:'m14 5 5 5M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1Z',plus:'M12 4v16M4 12h16',minus:'M4 12h16',right:'m9 5 7 7-7 7',left:'m15 5-7 7 7 7',inbox:'M3 14 5 4h14l2 10v6H3V14h5l1.5 3h5l1.5-3h5', compare:'M12 2v20M9 5H3v14h6M15 5h6v14h-6',
 first:'M5 5v14M19 5 8 12l11 7Z',last:'M19 5v14M5 5l11 7-11 7Z',back:'M20 6v12L11 12ZM10 6v12L2 12Z',forward:'M4 6v12l9-6ZM14 6v12l8-6Z',play:'M6.5 4 20 12 6.5 20Z',pause:'M6 4h4v16H6ZM14 4h4v16h-4Z',sound:'M3 9v6h4l5 5V4L7 9ZM16 8q3 4 0 8M19 5q5 7 0 14',silent:'M3 9v6h4l5 5V4L7 9ZM16 9l6 6M22 9l-6 6',
 full:'M9 4H4v5M15 4h5v5m0 6v5h-5m-6 0H4v-5',reset:'M4 9a8 8 0 1 1 1 8M4 3v6h6',undo:'M8 4 3 9l5 5M3 9h10a7 7 0 0 1 7 7v3',redo:'M16 4l5 5-5 5m5-5H11a7 7 0 0 0-7 7v3',
 cut:'M9 6.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M9 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M8.3 8.6 21 20M8 15.4 21 4',
 copy:'M16 7V3H3v13h4M8 8h13v13H8Z',trash:'M3 6h18M9 6V3h6v3M5.5 6l1 15h11l1-15M10 10v7M14 10v7',fit:'M3 3v18M21 3v18M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3',
 text:'M4 6V4h16v2m-8-2v16m-3 0h6',music:'M9 17V5l11-2v13M9 9l11-2M9 17.5A3.5 2.5 0 1 1 2 17.5a3.5 2.5 0 1 1 7 0M20 15.5a3.5 2.5 0 1 1-7 0 3.5 2.5 0 1 1 7 0',video:'M3 4h18v16H3ZM3 8h18M3 16h18M8 4v4M16 4v4M8 16v4M16 16v4'
};
function icon(s){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+pathIcons[s]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i));
function tag(k,c,t){const e=document.createElement(k);if(c)e.className=c;if(t!=null)e.textContent=t;return e}
function push(k,c,t,p){const e=tag(k,c,t);p.append(e);return e}
function btn(t,f,cls=''){const el=tag('button',cls,t);el.type='button';el.onclick=f;return el}
function textlink(label,url){let a=tag('a','btn',label);a.href=url;a.target='_blank';a.rel='noopener';return a}
const clamp=(x,a,z)=>Math.min(z,Math.max(a,x)),copy=x=>structuredClone(x),round5=x=>Math.round(x*1e5)/1e5;

const C=Cut, gen=C.id, fresh=C.fresh,blankGrade=C.neutral;
let P=fresh(),DB={},pid='',rev=0,F=0,focusId='',tab='motion',playing=false,muted=false,comp=false,rawHeld=false,selectKind='all',gesture=false;
let pasteGrade=null;
const current=()=>C.find(P,focusId);
const total=()=>C.duration(P)/P.fps;
const playTime=()=>F/P.fps;
const activeAt=(f,track='V1')=>P.items.find(c=>c.track===track&&C.active(c,f))||P.items.find(c=>c.track.startsWith('V')&&C.active(c,f))||P.items.find(c=>C.active(c,f));
const clipName=c=>!c?'':c.asset?DB[c.asset]?.name||'未知素材':c.text||'空字幕';
const pad=n=>String(n).padStart(2,'0');
function tc(sec,fr=true){let f=Math.round(Math.max(0,sec)*P.fps),s=Math.floor(f/P.fps);return (s>=3600?pad(Math.floor(s/3600))+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60)+(fr?':'+pad(f%P.fps):'')}
const ratio=()=>{let [w,h]=P.ratio.split(':');return w/h};
const mediaUrl=(id,mode='preview')=>'/media/'+id+'/'+mode;
async function api(path,body){
 const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Editor':'baby-davinci-v1'},body:JSON.stringify(body)}:{});
 const r=await res.json();if(!res.ok)throw Object.assign(new Error(r.error||'请求失败'),{code:res.status});return r
}
function message(t,delay=2900){let a=push('div','',String(t),$('messages'));setTimeout(()=>a.remove(),delay)}
function failure(e){message(e.message||String(e),5000);console.warn(e.message||String(e))}
function dialog(label){let a=$('modal');a.replaceChildren(tag('h2','',label));if(!a.open)a.showModal();return a}
function close(){ $('modal').close() }
function actions(...buttons){let a=push('div','actions','',$('modal'));a.append(...buttons)}
function askName(init,caption,cb){
 const d=dialog(caption);const b=push('div','box','',d);const input=push('input','','',b);input.value=init;input.maxLength=60;input.placeholder='输入工程名称';input.select();
 function submit(){if(!input.value.trim())return;close();cb(input.value.trim())}
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit()};actions(btn('取消',close),btn('确定',submit,'primary'))
}
window.addEventListener('unhandledrejection',e=>{e.preventDefault();failure(e.reason)});
