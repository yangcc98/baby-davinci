"""婴儿达芬奇 • Local, non-destructive project store shared by the editor and the CLI."""
from pathlib import Path
from contextlib import closing,contextmanager
from datetime import datetime
import json,os,re,secrets,sqlite3,subprocess,math,shutil,hashlib
import numpy as np
HOME=Path(__file__).resolve().parent
from runtime import FF, NODE, probe
DB=HOME/'工作区'; MEDIA=DB/'导入'; PREV=DB/'预览'; OUT=HOME/'导出'
for d in (DB,MEDIA,PREV,OUT):d.mkdir(parents=True,exist_ok=True)
def uid():return secrets.token_hex(8)
def now():return datetime.now().strftime('%Y-%m-%d %H:%M:%S')
def dumps(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def guard(ok,msg):
 if not ok:raise ValueError(msg)
@contextmanager
def connect(write=False):
 with closing(sqlite3.connect(DB/'editor.sqlite',timeout=12.0)) as db:
    db.row_factory=sqlite3.Row
    with db:
        if write:db.execute("BEGIN IMMEDIATE")
        yield db
def init_db():
 with connect(True) as db:
    db.execute("CREATE TABLE IF NOT EXISTS materials(uid TEXT PRIMARY KEY, item TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS revisions(pid TEXT, rev INTEGER, t TEXT, author TEXT, info TEXT, doc TEXT NOT NULL, PRIMARY KEY(pid,rev))")
def run(args):
 p=subprocess.run([str(x) for x in args],capture_output=True)
 if p.returncode:raise ValueError('处理媒体失败。'+p.stderr.decode('utf-8','replace')[-370:])
 return p.stdout
def normal(path):
 x=(HOME/path).resolve()
 guard(any(x.is_relative_to(d.resolve()) for d in (MEDIA,PREV,OUT)),'路径不在媒体目录中')
 return x
def rel(p):return p.relative_to(HOME).as_posix()
def assets():
 with connect() as db:return {x[0]:json.loads(x[1]) for x in db.execute('SELECT uid,item FROM materials ORDER BY rowid')}
def published():
 return [{k:v for k,v in x.items() if k not in ('path','preview','strip')} for x in assets().values()]
def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
    while data:=f.read(2**20):h.update(data)
 return h.hexdigest()
def filmstrip(p,duration,folder):
 out=folder/'frames.jpg'
 fps=12/duration
 run([FF,'-nostdin','-n','-v','error','-threads','3','-i',p,'-an','-vf',f'fps={fps:.9f}:round=up,scale=216:122:force_original_aspect_ratio=increase,crop=216:122,setsar=1,tile=12x1','-frames:v','1','-q:v','3',out])
 guard(out.exists(),'无法生成画面预览')
 return rel(out)
def peaks(p,duration):
 # Bucket the waveform into at most 1600 peaks irrespective of source length.
 audio=run([FF,'-v','error','-nostdin','-n','-threads','2','-i',p,'-vn','-ar','2000','-ac','1','-f','s16le','-'])
 y=np.abs(np.frombuffer(audio,'<i2').astype(np.float32))
 if len(y)<3:return []
 n=min(1600,max(80,round(duration*32)));k=math.ceil(len(y)/n)
 y=np.pad(y,(0,k*n-len(y))).reshape(n,k).max(axis=1)
 return np.round(np.sqrt(np.minimum(1.,y/max(360,float(np.percentile(y,99)))))*100).astype(int).tolist()
supported={'.mp4','.mov','.m4v','.webm','.mkv','.avi','.mts','.m2ts','.mp3','.m4a','.aac','.wav','.ogg','.flac'}
def ingest(path,name=None):
 path=normal(path);name=name or path.name
 ext=path.suffix.lower()
 guard(ext in supported,'请选择常见的视频或音频文件。')
 h=digest(path)
 for a in assets().values():
    if a['hash']==h:return a['id']
 meta=probe(path);streams=meta['streams']
 v=next((x for x in streams if x.get('codec_type')=='video' and not x.get('disposition',{}).get('attached_pic')),None)
 a=next((x for x in streams if x.get('codec_type')=='audio'),None)
 guard(a or v,'未发现视频或音频轨。')
 duration=float((v or a).get('duration') or meta['format'].get('duration') or 0)
 guard(.08<=duration<=21600,'支持长度介于 0.08 秒至 6 小时的本地素材。')
 video=v is not None
 k=uid();folder=PREV/k;folder.mkdir()
 w,hgt=(v['width'],v['height']) if v else (0,0)
 if v and any(abs(x.get('rotation',0))%180==90 for x in v.get('side_data_list',[])):w,hgt=hgt,w
 preview=path
 if video and (ext!='.mp4' or v['codec_name']!='h264' or v.get('pix_fmt') not in ['yuv420p','yuvj420p'] or max(w,hgt)>2048 or a and a['codec_name']!='aac' or v.get('sample_aspect_ratio','1:1') not in ('1:1','0:1')):
    preview=folder/'proxy.mp4'
    run([FF,'-v','error','-nostdin','-n','-threads','4','-i',path,'-map','0:V:0','-map','0:a:0?','-vf',"scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",'-c:v','libx264','-threads','6','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-g','24','-c:a','aac','-ac','2','-movflags','+faststart',preview])
 elif not video and (ext not in ('.m4a','.mp3') or a['codec_name'] not in ('aac','mp3')):
    preview=folder/'proxy.m4a'
    run([FF,'-v','error','-nostdin','-n','-i',path,'-vn','-ar','48000','-ac','2','-c:a','aac','-b:a','192k',preview])
 item=dict(id=k,kind='video' if v else 'audio',name=Path(name).stem[:100],path=rel(path),preview=rel(preview),
  width=w,height=hgt,duration=duration,sound=bool(a),proxy=preview!=path,hash=h,
  wave=peaks(preview,duration) if a else [],strip=filmstrip(preview,duration,folder) if v else None)
 with connect(True) as db:
    existed=next((json.loads(row[0])['id'] for row in db.execute('SELECT item FROM materials') if json.loads(row[0])['hash']==h),None)
    if existed:return existed
    db.execute('INSERT INTO materials VALUES(?,?)',(k,dumps(item)))
 return k
def import_file(src):
 src=Path(src).resolve()
 guard(src.is_file() and src.suffix.lower() in supported,'请选择本机媒体文件。')
 h=digest(src)
 for item in assets().values():
    if item['hash']==h:return item['id']
 p=MEDIA/(uid()+src.suffix.lower())
 with src.open('rb') as a,p.open('xb') as b:shutil.copyfileobj(a,b,2**20)
 return ingest(p,src.name)
grade_ranges={'ev':(-2,2),'contrast':(-70,80),'sat':(-100,100),'warm':(-100,100),'tint':(-100,100),'shadows':(-100,100),'highlights':(-100,100)}
basegrade={k:0 for k in grade_ranges}

anim={'zoom':(1,400),'rotation':(-180,180),'x':(-120,120),'y':(-120,120),'gain':(0,100),'alpha':(0,100)}
def number(x,lo,hi):
 guard(type(x) in (int,float) and math.isfinite(x) and lo-1e-6<=x<=hi+1e-6,f'请输入 {lo} 到 {hi} 之间的数。')
def frame(x,lo,hi):
 guard(type(x) is int and lo<=x<=hi,'帧数无效。')
def count(p):return max([0]+[x['at']+x['len'] for x in p['items']])
def runtime(p):return count(p)/p['fps']
def integral(r,t):
 if not r:return t
 if t<0:return t*(1-r['s'])
 if t>r['d']:return r['d']+(t-r['d'])*(1+r['s'])
 return t*(1-r['s']+r['s']*t/r['d'])
def source_delta(c,t):
 r=c.get('ramp');o=r['o'] if r else 0
 return c['speed']*(integral(r,o+t)-integral(r,o))
def validate(p,media):
 guard(p['format']==2 and type(p['name']) is str and 0<len(p['name'].strip())<=60,'请检查工程格式或名称。')
 guard(p['ratio'] in ('16:9','20:9','9:16','1:1') and p['fps'] in (24,25,30,50,60),'画幅或帧率无效。')
 guard(type(p['items']) is list and len(p['items'])<=240,'单工程最多 240 个片段。')
 guard(type(p['tracks']) is list and len(p['tracks'])<=13,'轨道数量超出范围。')
 fps=p['fps'];maxf=fps*21600
 tracks={}
 for t in p['tracks']:
    key=t['id']
    guard(re.fullmatch(r'T[1-3]|V[1-4]|A[1-6]',key) and key not in tracks,'轨道编号无效。')
    guard(type(t['name']) is str and 0<len(t['name'])<=16 and type(t['mute'])==type(t['lock'])==bool,'轨道设置无效。')
    number(t['gain'],0,100)
    tracks[key]=0
 guard({'V1','T1','A1'}<=tracks.keys(),'缺少主轨道。')
 seen=set()
 for c in sorted(p['items'],key=lambda x:x['at']):
    k=c['id'];tid=c['track']
    guard(re.fullmatch(r'[a-f0-9]{16}',k) and k not in seen,'片段编号重复或无效。')
    seen.add(k);guard(tid in tracks,'没有此轨道。')
    frame(c['at'],0,maxf);frame(c['len'],1,maxf-c['at'])
    guard(c['at']>=tracks[tid],tid+' 同轨片段不能重叠。')
    tracks[tid]=c['at']+c['len']
    number(c['src'],0,21600);number(c['speed'],.5,2)
    if tid[0]!='T':
       a=media[c['asset']]
       guard((a['kind']=='video' if tid[0]=='V' else a['sound']),'素材与轨道类型不匹配。')
       r=c.get('ramp')
       if r is not None:
          guard(type(r) is dict and tid[0]=='V' and (c['silence'] or not a['sound']),'变速渐变需分离声音。')
          number(r['s'],-.5,.5);number(r['d'],.001,86400);number(r['o'],-86400,86400)
       guard(c['src']<a['duration'] and c['src']+source_delta(c,(c['len']-1.05)/fps)<=a['duration']+1e-6,'片段超出了源素材长度。')
    else:guard(c['asset']=='','字幕不能引用媒体文件。')
    guard(type(c['silence']) is bool and type(c['text']) is str and len(c['text'])<=100 and not re.search(r'[\x00-\x1f]',c['text']),'请输入 100 字以内的单行字幕。')
    guard(re.fullmatch('#[0-9a-fA-F]{6}',c['color']),'字幕颜色无效。')
    number(c['size'],2,30)
    guard(c.get('mix','normal') in ('normal','screen','multiply') and c.get('shape','none') in ('none','rect','ellipse') and type(c.get('invert',False))==bool,'不支持此合成效果。')
    for k in ('mw','mh'):number(c.get(k,76),2,100)
    number(c.get('soft',10),0,100)
    number(c['fi'],0,12);number(c['fo'],0,12)
    for key,ab in anim.items():number(c[key],*ab)
    for key,ab in grade_ranges.items():number(c['grade'][key],*ab)
    for key,arr in c['keys'].items():
        guard(key in anim and type(arr) is list and 0<len(arr)<=180,'请检查关键帧数量。')
        last=-maxf*6
        for point in arr:
            frame(point['f'],last+1,maxf*6);last=point['f']
            number(point['a'],0,1);number(point['b'],0,1);number(point['v'],*anim[key])
 return p
def core(doc=None,ops=None,name='我的项目'):
 guard(NODE,'命令行批量编辑需要 Node.js 20 或更新版本。')
 media=assets()
 packet=dict(doc=doc,ops=ops,name=name,media=[{k:v for k,v in x.items() if k in ('id','kind','duration','name','sound')} for x in media.values()])
 result=subprocess.run([NODE,HOME/'tools'/'commands.cjs'],input=dumps(packet).encode(),capture_output=True,timeout=15)
 if result.returncode:raise ValueError(result.stderr.decode('utf8','replace')[:260])
 r=json.loads(result.stdout);validate(r['doc'],media);return r
def empty(name):
 tracks=[dict(id=t,name=n,mute=False,lock=False,gain=100) for t,n in
         [('T1','字幕'),('V2','叠加'),('V1','主画面'),('A1','声音'),('A2','配乐')]]
 return dict(name=name,format=2,fps=24,ratio='16:9',tracks=tracks,items=[])
def state(pid=None,rev=None):
 with connect() as db:
    if pid and rev:q=db.execute("SELECT * FROM revisions WHERE pid=? AND rev=?",(pid,rev)).fetchone()
    elif pid:q=db.execute("SELECT * FROM revisions WHERE pid=? ORDER BY rev DESC LIMIT 1",(pid,)).fetchone()
    else:q=db.execute("SELECT * FROM revisions ORDER BY rowid DESC LIMIT 1").fetchone()
 if q is None:raise ValueError('找不到所选工程。')
 return {**dict(q),'doc':json.loads(q['doc'])}
def all_projects():
 with connect() as db:
    rows=db.execute('SELECT pid,rev,t,doc FROM revisions WHERE rowid IN (SELECT MAX(rowid) FROM revisions GROUP BY pid) ORDER BY rowid DESC').fetchall()
 return [dict(id=r[0],rev=r[1],time=r[2],name=json.loads(r[3])['name']) for r in rows]
def history(pid):
 with connect() as db:
    return [dict(x) for x in db.execute('SELECT rev,t,author,info FROM revisions WHERE pid=? ORDER BY rev DESC LIMIT 60',(pid,))]
class Conflict(Exception):pass
def save(p,pid=None,base=0,author='界面',info='调整片段'):
 validate(p,assets());pid=pid or uid()
 guard(re.fullmatch('[a-f0-9]{16}',pid),'工程编号无效。')
 with connect(True) as db:
    n=db.execute('SELECT MAX(rev) FROM revisions WHERE pid=?',(pid,)).fetchone()[0] or 0
    if n!=base:raise Conflict('已有新版本，保留本地修改并重新同步。')
    db.execute('INSERT INTO revisions VALUES(?,?,?,?,?,?)',(pid,n+1,now(),author,info[:54],dumps(p)))
 return state(pid,n+1)
def boot():
 init_db()
 if all_projects():return
 save(empty('我的第一个项目'),author='本机',info='新建空工程')
