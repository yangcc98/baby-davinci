from project import *
from encode import export,engines,preferred
from fastapi import FastAPI,Request
from fastapi.responses import FileResponse,JSONResponse
from fastapi.concurrency import run_in_threadpool
import uvicorn,sys,time,socket,threading,webbrowser,urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
pool=ThreadPoolExecutor(1)
jobs={}
host='127.0.0.1'
port=18646
last_seen=time.monotonic()
def err(message,status=400):return JSONResponse({'error':str(message)},status_code=status)
@app.middleware('http')
async def local_only(request:Request,call_next):
    global last_seen
    local=f'{host}:{port}'
    headers=request.headers
    landing=request.method=='GET' and request.url.path=='/' and headers.get('sec-fetch-mode')=='navigate'
    if headers.get('host')!=local or not landing and (headers.get('origin',f'http://{local}')!=f'http://{local}' or headers.get('sec-fetch-site')=='cross-site'):return err('仅允许本机同源访问。',403)
    if request.method not in ('GET','HEAD') and headers.get('x-editor')!='baby-davinci-v1':return err('缺少本地剪辑台标记。',403)
    last_seen=time.monotonic()
    try:
        rsp=await call_next(request)
    except Conflict as c:return err(c,409)
    except (ValueError,KeyError,IndexError,TypeError,FileNotFoundError) as e:return err(e)
    except Exception as e:return err('操作失败。'+str(e)[-280:],500)
    rsp.headers['X-Content-Type-Options']='nosniff'
    rsp.headers['Referrer-Policy']='no-referrer'
    rsp.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"
    if not request.url.path.startswith(('/media/','/result/')):rsp.headers['Cache-Control']='no-store'
    return rsp
@app.get('/')
def index():return FileResponse(HOME/'ui'/'index.html')
@app.get('/api/ping')
def ping():return {'editor':'baby-davinci','key':hashlib.sha256(str(HOME).encode()).hexdigest()[:12]}
@app.get('/api/engines')
def modes():return dict(modes=list(engines()),preferred=preferred())
@app.get('/api/library')
def library():return published()
@app.get('/api/projects')
def projects():return all_projects()
@app.get('/api/project')
def live(pid:str='',rev:int=0,since:int=0):
 s=state(pid,rev)
 if since==s['rev']:return {'rev':since}
 return s
selection=None
@app.post('/api/follow')
def follow(body:dict):
 global selection
 s=state(body['pid'])
 if s['rev']!=body['rev']:return s
 if body.get('active') or selection is None or selection['tab']==body['tab'] or time.monotonic()-selection['seen']>4:
    clips=s['doc']['items']
    ix=next((i for i,c in enumerate(clips) if c['id']==body['clip']),None)
    frame=round(float(body['position'])*s['doc']['fps'])
    lanes={t['id'] for t in s['doc']['tracks'] if not t['mute']}
    visible=[c['id'] for c in clips if c['track'] in lanes and c['at']<=frame<c['at']+c['len']]
    selection=dict(tab=body['tab'],seen=time.monotonic(),pid=s['pid'],rev=s['rev'],name=s['doc']['name'],
       at=ix+1 if ix is not None else None,clip=clips[ix] if ix is not None else None,
       fps=s['doc']['fps'],frame=frame,activeIds=visible,
       seconds=round(float(body['position']),4),playing=bool(body['playing']))
 return {'rev':s['rev']}
@app.get('/api/focus')
def focus():
 view=selection
 if not view:return err('请先在剪辑台选一个镜头。',404)
 elapsed=round(time.monotonic()-view['seen'],2)
 s=state(view['pid'])
 return {**{k:v for k,v in view.items() if k not in ('tab','seen')},'ageSeconds':elapsed,
         'stale':elapsed>12 or s['rev']!=view['rev'],'latestRev':s['rev']}
@app.get('/api/history')
def versions(pid:str):return history(pid)
@app.post('/api/save')
def commit(body:dict):
 if not body.get('pid'):return save(body['doc'],info='新建工程')
 return save(body['doc'],body['pid'],body['base'],info=body.get('info','剪辑调整'))
@app.post('/api/import')
async def upload(request:Request):
 name=unquote(request.headers.get('x-filename',''));ext=Path(name).suffix.lower()
 guard(ext in supported,'暂不支持此文件类型。')
 length=int(request.headers.get('content-length') or 0)
 guard(0<length<min(32*1024**3,shutil.disk_usage(DB).free-512*1024**2),'空文件、超过 32 GB 或剩余磁盘空间不足。')
 dest=MEDIA/(uid()+ext)
 received=0
 with dest.open('xb') as f:
    async for part in request.stream():
        received+=len(part)
        guard(received<=length,'上传长度异常。')
        f.write(part)
 guard(received==length,'媒体传输未完成。')
 key=await run_in_threadpool(ingest,dest,name)
 return {'id':key}
@app.get('/media/{item}/{which}')
def media(item:str,which:str):
 a=assets().get(item)
 if not a or which not in ('preview','strip') or not a[which]:return err('没有找到素材。',404)
 return FileResponse(normal(a[which]),headers={'Cache-Control':'private, max-age=86400'})
@app.post('/api/render')
def begin(body:dict):
 p=state(body['pid'],body['rev'])
 q=int(body.get('quality',1080))
 guard(q in (540,720,1080,2160),'输出尺寸不支持。')
 guard(p['doc']['items'],'没有可导出的画面。')
 if any(not j.get('done') for j in list(jobs.values())):return err('另一个导出任务仍在运行。')
 jobid=uid()
 j=jobs[jobid]={'id':jobid,'rev':p['rev'],'progress':0.,'done':False}
 def launch():
    try:
        result=export(p['doc'],q,lambda pc:j.update(progress=pc),body.get('engine','auto'))
        j.update(file=result.name,bytes=result.stat().st_size,done=True)
    except Exception as e:j.update(error=str(e),done=True)
 pool.submit(launch)
 return j
@app.get('/api/jobs/{key}')
def status(key:str):return jobs[key]
@app.get('/api/outputs')
def outputs():
 return [{'name':p.name,'bytes':p.stat().st_size} for p in sorted(OUT.glob('*.mp4'),key=lambda x:x.stat().st_mtime,reverse=True) if p.is_file()][:80]
@app.get('/result/{name}')
def result(name:str):
 if Path(name).name!=name or not name.endswith('.mp4') or not (OUT/name).is_file():return err('文件不存在。',404)
 return FileResponse(normal(OUT/name),media_type='video/mp4')
@app.get('/{resource}')
def resources(resource:str):
 if resource not in ['desk.css','play.js','app.js','interface.js','logo.svg','core.js','timeline.js','inspect.js','style.css']:return err('页面不存在。',404)
 return FileResponse(HOME/'ui'/resource)
def main():
 global port
 port=int(next((s.split('=')[1] for s in sys.argv[1:] if s.startswith('--port=')),str(port)))
 url=f'http://{host}:{port}/'
 trial='--preview' in sys.argv
 show='--no-open' not in sys.argv and not trial
 guard(1024<=port<=65535,'端口号无效。')
 try:
    with socket.socket() as s:s.bind((host,port))
 except OSError:
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(url+'api/ping',timeout=1.8) as r:own=json.load(r)==ping()
    except Exception:own=False
    if own:
        if show:webbrowser.open(url)
        print('剪辑台已启动',url);return
    raise RuntimeError('端口已被其他程序使用。请用 server.py --port=18647 启动。')
 boot()
 print('婴儿达芬奇 · 多轨版  |  本机网址',url,flush=True)
 print('保持本窗口运行。完成导出后按 Ctrl + C 关闭服务。',flush=True)
 if show:
    def browse():
        for i in range(90):
            try:
                with socket.create_connection((host,port),timeout=.5):pass
                webbrowser.open(url);break
            except OSError:time.sleep(.12)
    threading.Thread(target=browse,daemon=True).start()
 # Media seeks frequently cancel range requests. A socket selector handles these disconnects on Windows.
 loop='asyncio:SelectorEventLoop' if sys.platform=='win32' else 'auto'
 process=uvicorn.Server(uvicorn.Config(app,host=host,port=port,log_level='warning',access_log=False,ws='none',loop=loop,proxy_headers=False))
 if trial:
    def idle():
        while not process.should_exit:
            time.sleep(15)
            if time.monotonic()-last_seen>1800 and not any(not j['done'] for j in list(jobs.values())):
                process.should_exit=True
    threading.Thread(target=idle,daemon=True).start()
 process.run()
if __name__=='__main__':main()
