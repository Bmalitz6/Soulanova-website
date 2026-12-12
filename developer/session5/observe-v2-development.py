"""Observe only service state and source/config digests over existing pinned SSH."""
from pathlib import Path
import json
import runpy
import shlex
import sys

ops = runpy.run_path(str(Path.home() / 'Library/Application Support/Soulanova Session3 Delivery/tools/remote_ops.py'))
paths = ['/var/lib/soulgolf-dev/synthetic.json', *('/opt/soulgolf-dev/' + path for path in sys.argv[1:])]
probe = """import hashlib,json,os,subprocess,sys
unit='soulgolf-synthetic.service'
values=subprocess.check_output(['systemctl','show',unit,'-p','ActiveState','-p','MainPID','-p','ActiveEnterTimestamp'],text=True)
state=dict(line.split('=',1) for line in values.splitlines())
started=int(subprocess.check_output(['date','-d',state['ActiveEnterTimestamp'],'+%s'],text=True))
def inspect(path):
    with open(path,'rb') as file:
        first=os.fstat(file.fileno())
        digest=hashlib.file_digest(file,'sha256').hexdigest()
        last=os.fstat(file.fileno())
    if (first.st_mtime_ns,first.st_size,first.st_ino)!=(last.st_mtime_ns,last.st_size,last.st_ino):
        raise RuntimeError('Runtime file changed during observation')
    return {'sha256':digest,'updatedAt':last.st_mtime}
before=state['MainPID']
files={p:inspect(p) for p in sys.argv[1:]}
if before=='0' or subprocess.check_output(['systemctl','show',unit,'-p','MainPID','--value'],text=True).strip()!=before:
    raise RuntimeError('Gateway process changed during observation')
print(json.dumps({'state':state['ActiveState'],'startedAt':started,'files':files}))
"""
command = shlex.join(['sudo','-n','python3','-c',probe,*paths])
result = ops['run'](command, timeout=20)
if result.returncode:
    raise SystemExit('Read-only Development gateway observation failed.')
print(json.dumps(json.loads(result.stdout)))
