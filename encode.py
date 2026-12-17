"""Frame renderer. Separate input clocks, timeline in integer frames, audio on the 48kHz sample grid."""
from project import *
from runtime import caption_font
from PIL import Image,ImageFont,ImageDraw
import cv2,time
from functools import lru_cache
from contextlib import ExitStack
cv2.setNumThreads(6)
def sizefor(ratio,quality):
 guard(quality in (540,720,1080,2160),'未知尺寸')
 w=quality*16//9
 return {'16:9':(w,quality),'9:16':(quality,w),'1:1':(quality,quality),'20:9':(w,round(w*.45))}[ratio]
def rgb(rgb0,g):
 y=(rgb0*2.**g['ev']-.45)*(1.+g['contrast']*.01)+.45
 y=y+g['warm']*.0012*np.array([1,.12,-1])+g['tint']*.00092*np.array([.47,-1,.47])
 l=y@np.array([.2126,.7152,.0722])
 lum=np.clip(l,0.,1.)
 sh=.00185*(g['shadows']*(1.-lum)**2+g['highlights']*lum**2)
 return np.clip(l[:,None]+(y-l[:,None])*(1.+g['sat']*.01)+sh[:,None],0.,1.)
def lutfile(p,g):
 n=33
 if p.exists():return
 arr=np.linspace(0,1,n)
 b,gx,r=np.meshgrid(arr,arr,arr,indexing='ij')
 v=rgb(np.column_stack((r.ravel(),gx.ravel(),b.ravel())),g)
 with p.open('x',encoding='ascii') as f:
    f.write(f'LUT_3D_SIZE {n}\n')
    np.savetxt(f,v,fmt='%.6f')
def safe_name(name):
 return re.sub(r'[^\w\u4e00-\u9fff· -]','',name,flags=re.U).strip()[:42] or '剪辑'

def value(c,k,f):
 a=c['keys'].get(k)
 if not a:return c[k]
 t=max(0,min(f-c['at'],c['len']-1))
 if t<=a[0]['f']:return a[0]['v']
 for u,v in zip(a,a[1:]):
    if t<=v['f']:
        x=(t-u['f'])/(v['f']-u['f']);r=1-x
        return u['v']+(v['v']-u['v'])*(3*r*r*x*u['a']+3*r*x*x*u['b']+x**3)
 return a[-1]['v']
def fade(c,f,fps):
 return max(0,min(1,(f-c['at'])/(c['fi']*fps) if c['fi'] else 1,(c['at']+c['len']-f)/(c['fo']*fps) if c['fo'] else 1))

def gain(c,track,fps):
 # Evaluate automation in 10 ms audio blocks on the same cubic curve as the viewer.
 keys=c['keys'].get('gain')
 if not keys:return f"{c['gain']*track['gain']/10000:.8f}"
 expr=str(keys[-1]['v'])
 for a,b in reversed(list(zip(keys,keys[1:]))):
    u=f"((t*{fps}-({a['f']}))/{b['f']-a['f']})"
    x=f"({a['v']}+({b['v']-a['v']})*(3*(1-{u})^2*{u}*{a['a']}+3*(1-{u})*{u}^2*{a['b']}+{u}^3))"
    expr=f"if(lt(t*{fps},{b['f']}),{x},{expr})"
 return f"'{track['gain']*.0001}*if(lte(t*{fps},{keys[0]['f']}),{keys[0]['v']},{expr})':eval=frame"
def audio(p,lib,temp):
 fps=p['fps'];frames=count(p);n=round(frames*48000/fps)
 tracks={t['id']:t for t in p['tracks']}
 cmd=[FF,'-v','error','-nostdin','-n','-filter_complex_threads','3']
 chain=[f'anullsrc=r=48000:cl=stereo,atrim=end_sample={n},aformat=sample_fmts=fltp[base]']
 streams=['[base]']
 for c in p['items']:
    t=tracks[c['track']]
    if t['mute'] or c['silence'] or not c['asset'] or not lib[c['asset']]['sound']:continue
    i=len(streams)-1;dur=c['len']/fps;tempo=c['speed'];n0=round(48000*c['at']/fps)
    path=normal(lib[c['asset']]['path'])
    cmd.extend(['-threads','1','-vn','-ss',f"{c['src']:.9f}",'-t',f'{dur*tempo+.08:.9f}','-i',path])
    s=f'[{i}:a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
    if tempo!=1:s+=f',atempo={tempo:.8f}'
    s+=f',apad,atrim=end_sample={round(48000*dur)},asetpts=PTS-STARTPTS,asetnsamples=n=480:p=0,volume='+gain(c,t,fps)
    if c['fi']:s+=f",afade=t=in:d={c['fi']:.6f}"
    if c['fo']:
        out=min(c['fo'],dur)
        s+=f",afade=t=out:st={dur-out:.9f}:d={out:.9f}"
        if out<c['fo']:s+=f",volume={out/c['fo']:.7f}"
    chain.append(s+f',adelay={n0}S:all=1[a{i}]');streams.append(f'[a{i}]')
 chain.append(''.join(streams)+f'amix=inputs={len(streams)}:normalize=0:duration=first,alimiter=level=false:limit=0.97:latency=1,apad,atrim=end_sample={n}[mix]')
 with (temp/'mix.txt').open('x',encoding='utf8') as fp:fp.write(';\n'.join(chain))
 dst=temp/'mix.m4a'
 run(cmd+['-filter_complex_script',temp/'mix.txt','-map','[mix]','-c:a','aac','-ar','48000','-b:a','256k',dst])
 return dst
@lru_cache(1)
def engines():
 opts={'cpu':(FF,'libx264',['-preset','fast','-crf','16'])}
 try:
    import imageio_ffmpeg
    nv=Path(imageio_ffmpeg.get_ffmpeg_exe())
 except Exception:nv=FF
 for mode,exe,codec,args in [('nvenc',nv,'h264_nvenc',['-preset','p5','-rc','vbr','-cq','17','-b:v','0']),('qsv',FF,'h264_qsv',['-global_quality','17'])]:
    try:
       cp=subprocess.run([exe,'-v','error','-nostdin','-f','lavfi','-i','testsrc2=size=1280x720:rate=24:duration=0.25','-c:v',codec,*args,'-f','null','-'],capture_output=True,timeout=10)
       if not cp.returncode:opts[mode]=(exe,codec,args)
    except (OSError,subprocess.TimeoutExpired):pass
 return opts
def preferred():
 return next(k for k in ('nvenc','qsv','cpu') if k in engines())

def pts_clock(c):
    r=c.get('ramp')
    if not r:return f"(PTS-STARTPTS)/{c['speed']:.9f}"
    # Invert the integrated rate, including the offset after a trim or a split.
    s=r['s'];d=r['d'];o=r['o']
    y=f"((PTS-STARTPTS)*TB/{c['speed']:.10f}+({integral(r,o):.12f}))"
    curved=f"(2*{y}/({1-s:.10f}+sqrt(max(0,{(1-s)**2:.12f}+({4*s/d:.12f})*{y}))))"
    tail=f"({d:.12f}+({y}-{d:.12f})/{1+s:.10f})"
    return f"'(if(lt({y},0),{y}/{1-s:.10f},if(gt({y},{d:.12f}),{tail},{curved}))-({o:.12f}))/TB'"

class Decoder:
 def __init__(self,c,a,temp,fps,log):
    self.w,self.h=a['width'],a['height']
    filters=f"settb=AVTB,setpts={pts_clock(c)},fps={fps}:round=near,tpad=stop_mode=clone:stop_duration=1"
    if any(c['grade'].values()):
        kk=hashlib.sha256(dumps(c['grade']).encode()).hexdigest()[:14]+'.cube'
        lutfile(temp/kk,c['grade'])
        filters+=f',format=gbrp,lut3d=file={kk}:interp=trilinear'
    cmd=[FF,'-nostdin','-v','error','-threads','3','-filter_threads','3','-ss',f"{c['src']:.9f}",'-i',normal(a['path']),
          '-map','0:V:0','-an','-sn','-vf',filters,'-frames:v',str(c['len']),'-pix_fmt','bgr24','-f','rawvideo','-']
    self.proc=subprocess.Popen(cmd,cwd=temp,stdout=subprocess.PIPE,stderr=log,bufsize=2**20)
 def read(self):
    data=self.proc.stdout.read(self.w*self.h*3)
    guard(len(data)==self.w*self.h*3,'读取原素材时中断，请检查片段起点或文件。')
    return np.frombuffer(data,np.uint8).reshape(self.h,self.w,3)
 def close(self):
    self.proc.stdout.close()
    if self.proc.poll() is None:
       try:self.proc.wait(1)
       except subprocess.TimeoutExpired:self.proc.terminate();self.proc.wait()

def textlayer(c,w,h):
 sz=max(8,round(min(w,h)*c['size']/100))
 font=ImageFont.truetype(caption_font(),sz)
 tw=font.getlength(c['text'])
 if tw>.96*w:
    sz=max(2,int(sz*.96*w/tw));font=ImageFont.truetype(caption_font(),sz);tw=font.getlength(c['text'])
 ww=round(tw+sz*.6);hh=round(sz*1.8)
 img=Image.new('RGBA',(ww,hh))
 d=ImageDraw.Draw(img);xx=ww/2;yy=hh/2
 d.text((xx+sz*.018,yy+sz*.04),c['text'],font=font,anchor='mm',fill=(0,0,0,167),stroke_width=max(1,round(sz*.022)),stroke_fill=(0,0,0,40))
 d.text((xx,yy),c['text'],font=font,anchor='mm',fill=c['color'])
 return cv2.cvtColor(np.asarray(img),cv2.COLOR_RGBA2BGRA)

@lru_cache(3)
def matte(sw,sh,w,h,shape,mw,mh,soft,invert):
 factor=max(w/sw,h/sh)
 x=np.abs((np.arange(sw,dtype=np.float32)-(sw-1)*.5)*factor/(w*mw*.005))
 y=np.abs((np.arange(sh,dtype=np.float32)-(sh-1)*.5)*factor/(h*mh*.005))
 if shape=='ellipse':d=np.sqrt(np.square(x)[None,:]+np.square(y)[:,None])
 else:d=np.maximum(x[None,:],y[:,None])
 a=np.clip((1-d)/max(soft*.01,.00001),0,1)
 a=a*a*(3-2*a)
 return ((1-a if invert else a)*255+.5).astype(np.uint8)

def compose(bg,src,c,f,fps,w,h):
 opacity=value(c,'alpha',f)*.01*fade(c,f,fps)
 if opacity<=0:return bg
 sh,sw=src.shape[:2];txt=src.shape[2]==4
 scale=(1 if txt else max(w/sw,h/sh))*value(c,'zoom',f)/100
 angle=value(c,'rotation',f)
 x=value(c,'x',f)*w*.01;y=value(c,'y',f)*h*.01
 shape=c.get('shape','none');mix=c.get('mix','normal')
 simple=not txt and shape=='none' and mix=='normal'
 if simple and angle==0 and x==0 and y==0 and scale==1 and w==sw and h==sh:
    return src if opacity>=1 else cv2.addWeighted(bg,1-opacity,src,opacity,0)
 M=cv2.getRotationMatrix2D(((sw-1)*.5,(sh-1)*.5),-angle,scale)
 M[:,2]+=[(w-sw)*.5+x,(h-sh)*.5+y]
 if simple and angle==0 and abs(x)<=(sw*scale-w)*.5+.0001 and abs(y)<=(sh*scale-h)*.5+.0001:
    plane=cv2.warpAffine(src,M,(w,h),borderMode=cv2.BORDER_REPLICATE)
    return plane if opacity>=1 else cv2.addWeighted(bg,1-opacity,plane,opacity,0)
 # Restrict the blend to the transformed bounding box for small titles and inserts.
 rx=int((abs(M[0,0])*sw+abs(M[0,1])*sh)*.5)+3
 ry=int((abs(M[1,0])*sw+abs(M[1,1])*sh)*.5)+3
 cx=round(w*.5+x);cy=round(h*.5+y)
 l=max(0,cx-rx);r=min(w,cx+rx);t=max(0,cy-ry);b=min(h,cy+ry)
 if r<=l or b<=t:return bg
 M[:,2]-=[l,t]
 layer=src if txt else cv2.cvtColor(src,cv2.COLOR_BGR2BGRA)
 if not txt and shape!='none':
    layer[:,:,3]=matte(sw,sh,w,h,shape,c.get('mw',76),c.get('mh',76),c.get('soft',10),c.get('invert',False))
 plane=cv2.warpAffine(layer,M,(r-l,b-t))
 alpha=plane[:,:,3].astype('float32')*(opacity/255)
 out=bg.copy()
 first=bg[t:b,l:r];second=cv2.cvtColor(plane,cv2.COLOR_BGRA2BGR)
 if mix=='multiply':second=cv2.multiply(first,second,scale=1/255)
 if mix=='screen':second=255-cv2.multiply(255-first,255-second,scale=1/255)
 out[t:b,l:r]=cv2.blendLinear(first,second,1-alpha,alpha)
 return out

def frames(p,lib,temp,log,w,h):
 tracks=[t['id'] for t in p['tracks'][::-1] if not t['mute'] and not t['id'].startswith('A')]
 layers=sorted([c for c in p['items'] if c['track'] in tracks],key=lambda c:tracks.index(c['track']))
 readers={};labels={};fps=p['fps'];blank=np.zeros((h,w,3),np.uint8)
 try:
    for i in range(count(p)):
       img=blank
       for c in layers:
          if not (c['at']<=i<c['at']+c['len']):continue
          k=c['id']
          if c['asset']:
             if k not in readers:readers[k]=Decoder(c,lib[c['asset']],temp,fps,log)
             src=readers[k].read()
             if i==c['at']+c['len']-1:readers.pop(k).close()
          else:
             if k not in labels:labels[k]=textlayer(c,w,h)
             src=labels[k]
          img=compose(img,src,c,i,fps,w,h)
       yield img
 finally:
    for v in readers.values():v.close()

def export(doc,q=1080,progress=lambda x:None,mode='auto'):
 lib=assets();validate(doc,lib)
 guard(doc['items'],'没有可导出的片段。')
 guard(any(x['id'][0] in 'TV' and not x['mute'] and any(c['track']==x['id'] for c in doc['items']) for x in doc['tracks']),'请添加或显示至少一个画面或字幕。')
 fps=doc['fps'];w,h=sizefor(doc['ratio'],q);n=count(doc)
 tag=datetime.now().strftime('%Y%m%d_%H%M%S')+'_'+uid()[:6]
 temp=DB/'渲染记录'/tag;temp.mkdir(parents=True)
 with (temp/'时间线.json').open('x',encoding='utf-8') as fp:fp.write(dumps(doc))
 progress(.01)
 audiofile=audio(doc,lib,temp)
 progress(.04)
 if mode=='auto':mode=preferred()
 guard(mode in engines(),'当前编码器不可用，请选择软件编码。')
 exe,codec,opts=engines()[mode]
 dest=OUT/(safe_name(doc['name'])+f'_{w}x{h}_{mode}_{tag}.mp4')
 cmd=[exe,'-nostdin','-n','-v','error','-filter_threads','4','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',str(fps),'-i','pipe:0','-i',audiofile,
 '-map','0:v:0','-map','1:a:0','-vf','scale=out_range=tv:out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v',codec,*opts,'-threads','6','-c:a','copy','-movflags','+faststart',dest]
 with (temp/'log.txt').open('xb') as log:
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE,stderr=log,bufsize=2**20)
    try:
       with closing(frames(doc,lib,temp,log,w,h)) as images:
          for i,frame in enumerate(images):
             proc.stdin.write(frame.data)
             progress(.04+.94*(i+1)/n)
    except (OSError,BrokenPipeError):pass
    finally:
       try:proc.stdin.close()
       except OSError:pass
       status=proc.wait()
 if status:raise ValueError('导出未完成。'+(temp/'log.txt').read_text('utf-8','replace')[-300:])
 info=probe(dest);v,a=info['streams'][:2]
 guard(int(v['nb_frames'])==n and abs(float(a['duration'])-n/fps)<.05,'画面帧数或音频时长与时间线不一致。')
 progress(1.)
 return dest
