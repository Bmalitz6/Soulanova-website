from pathlib import Path
import subprocess,tempfile,os,plistlib
root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix='soulgolf-synthetic-cache-') as directory:
 os.chmod(directory,0o700);p=Path(directory)
 for args in [ ['openssl','ecparam','-name','prime256v1','-genkey','-noout','-out',str(p/'signer.pem')],['openssl','req','-new','-x509','-key',str(p/'signer.pem'),'-subj','/CN=SOULGOLF-SYNTHETIC-CACHE-TEST','-days','1','-outform','DER','-out',str(p/'certificate.der')]]:
  subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=30)
 os.chmod(p/'signer.pem',0o600)
 source_plist=plistlib.loads((root/'ios/mobileapp/Info.plist').read_bytes())
 owner_plist=dict(source_plist)
 owner_plist['SoulGolfDevelopmentProjectRef']='rhkaerduobytsmezllpe'
 owner_plist['SoulGolfFieldOwnerUUID']='SYNTHETIC-MEMBER'
 owner_plist['SoulGolfLocalSnapshotValidationEnabled']='YES'
 owner_plist['SoulGolfDirectCacheWatchV3Enabled']='NO'
 owner_plist['SoulGolfCourseCacheReplacementEnabled']='NO'
 owner_plist['SoulGolfCacheAccessSignerEnvironment']='development-owner-field-test'
 owner_plist['SoulGolfCacheAccessSignerPins']=[{'keyId':'1e9be7bb2fe0ab8175f904948b2b59dc8c73301c29101bace303dc53dcbe8109','publicKeyX963Base64':'BC9rzVg+T0RYidzJ7HbXSa+dR/F1TVez8tAtPeHHedNj+za6qQ5/YJ7P68awsHc3KqvCVavWWXFH9SZRorJTwow='}]
 owner_plist_path=p/'owner-field-info.plist'
 owner_plist_path.write_bytes(plistlib.dumps(owner_plist))
 production_plist=dict(source_plist)
 production_plist['SoulGolfLocalSnapshotValidationEnabled']='NO'
 production_plist['SoulGolfCacheAccessSignerEnvironment']='$(SOULGOLF_CACHE_SIGNER_ENV)'
 production_plist['SoulGolfCacheAccessSignerPins']=[{'keyId':'$(SOULGOLF_CACHE_SIGNER_KEY_ID)','publicKeyX963Base64':'$(SOULGOLF_CACHE_SIGNER_PUBLIC_KEY_X963)'}]
 production_plist_path=p/'production-info.plist'
 production_plist_path.write_bytes(plistlib.dumps(production_plist))
 for configuration,flags,plist in [('development-owner-field',['-D','SOULGOLF_OWNER_FIELD_TEST'],owner_plist_path),('commercial-release',[],production_plist_path)]:
  binary=p/('test-'+configuration)
  subprocess.run(['xcrun','swiftc',*flags,str(root/'native/SoulGolfSourceID.swift'),str(root/'native/SoulGolfStonyYardReview.swift'),str(root/'native/SoulGolfDeviceCourseCache.swift'),str(root/'native/SoulGolfDirectCacheWatchV3.swift'),str(root/'native/SoulGolfLocalCourseSnapshotValidator.swift'),str(root/'tests/native-cache/main.swift'),'-o',str(binary)],check=True,timeout=120)
  subprocess.run([str(binary),directory,str(plist)],check=True,timeout=30)
