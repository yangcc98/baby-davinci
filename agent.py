"""Read and update the editor's local timeline. No external service required."""
import argparse,copy,json,sys,urllib.request,urllib.error,hashlib
from pathlib import Path
import project as db
from project import guard
from encode import export

def apply(pid,base,ops,info='调整时间线',preview=False):
    guard(type(base) is int and base>=1 and pid,'请提供工程编号和当前版本号。')
    latest=db.state(pid)
    if latest['rev']!=base:raise db.Conflict(f'已更新到 V{latest["rev"]}，请先读取新版本。')
    guard(type(ops) is list and 0<len(ops)<=500,'一次请提交 1 至 500 个操作。')
    r=db.core(latest['doc'],ops)
    if preview:return dict(pid=pid,base=base,preview=True,**r)
    if r['doc']==latest['doc']:return latest
    return db.save(r['doc'],pid,base,author='Codex',info=info)

def summary(record):
    p=record['doc']
    return {**{k:v for k,v in record.items() if k!='doc'},'name':p['name'],'clips':len(p['items']),'seconds':round(db.runtime(p),5)}

def focus(port=18646):
    guard(1024<=port<=65535,'端口错误。')
    address=f'http://127.0.0.1:{port}/api/'
    http=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with http.open(address+'ping',timeout=2) as resp:
            guard(json.load(resp)['key']==hashlib.sha256(str(db.HOME).encode()).hexdigest()[:12],'请确认使用同一个剪辑台目录。')
        with http.open(address+'focus',timeout=2) as resp:
            current=json.load(resp)
    except urllib.error.HTTPError as ex:raise ValueError('页面还没有同步，请在剪辑台选中镜头再试。') from ex
    except OSError as ex:raise ValueError('本机剪辑台未启动。') from ex
    if current['clip'] and current['clip']['asset']:current['source']=db.assets()[current['clip']['asset']]['name']
    return current

def main():
    cmd=argparse.ArgumentParser(description='婴儿达芬奇 · 本机工程接口')
    commands=cmd.add_subparsers(dest='cmd',required=True)
    for name in ['list','focus','media','show','new','import','apply','export','history']:
        opt=commands.add_parser(name)
        if name=='focus':opt.add_argument('--port',type=int,default=18646)
        if name in ('show','history','export'):opt.add_argument('--project')
        if name in ('show','export'):opt.add_argument('--revision',type=int)
        if name=='import':opt.add_argument('source',nargs='+')
        if name=='new':opt.add_argument('name')
        if name=='apply':
            opt.add_argument('plan',help='UTF-8 JSON 文件路径或 - 代表标准输入')
            opt.add_argument('--dry-run',action='store_true')
        if name=='export':opt.add_argument('--engine',choices=['auto','cpu','nvenc','qsv'],default='auto')
        if name=='export':opt.add_argument('--quality',type=int,choices=[540,720,1080,2160],default=1080)
    args=cmd.parse_args()
    db.boot()
    if args.cmd=='list':out=db.all_projects()
    if args.cmd=='focus':out=focus(args.port)
    if args.cmd=='media':out=[{k:v for k,v in a.items() if k not in ('hash','wave')} for a in db.published()]
    if args.cmd=='show':out=db.state(args.project,args.revision)
    if args.cmd=='history':out=db.history(args.project or db.state()['pid'])
    if args.cmd=='import':out=[db.import_file(f) for f in args.source]
    if args.cmd=='new':out=summary(db.save(db.empty(args.name),author='Codex',info='新建工程'))
    if args.cmd=='apply':
        spec=json.loads((sys.stdin.buffer.read() if args.plan=='-' else Path(args.plan).read_bytes()).decode('utf-8-sig'))
        v=apply(spec['pid'],spec['base'],spec['ops'],spec.get('info','调整时间线'),args.dry_run)
        out=v if args.dry_run else summary(v)
    if args.cmd=='export':
        s=db.state(args.project,args.revision)
        out={**summary(s),'file':str(export(s['doc'],args.quality,mode=args.engine))}
    print(json.dumps(out,ensure_ascii=False,indent=2))
if __name__=='__main__':
    try:main()
    except (ValueError,KeyError,IndexError,TypeError,db.Conflict,OSError) as e:
        print('未完成。',str(e),file=sys.stderr)
        sys.exit(2)
