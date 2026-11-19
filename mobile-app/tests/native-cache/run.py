from pathlib import Path
import subprocess,tempfile,os
root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix='soulgolf-synthetic-cache-') as directory:
 os.chmod(directory,0o700);p=Path(directory)
 for args in [ ['openssl','ecparam','-name','prime256v1','-genkey','-noout','-out',str(p/'signer.pem')],['openssl','req','-new','-x509','-key',str(p/'signer.pem'),'-subj','/CN=SOULGOLF-SYNTHETIC-CACHE-TEST','-days','1','-outform','DER','-out',str(p/'certificate.der')]]:
  subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=30)
 os.chmod(p/'signer.pem',0o600)
 subprocess.run(['xcrun','swiftc',str(root/'native/SoulGolfDeviceCourseCache.swift'),str(root/'tests/native-cache/main.swift'),'-o',str(p/'test')],check=True,timeout=60)
 subprocess.run([str(p/'test'),directory],check=True,timeout=30)
