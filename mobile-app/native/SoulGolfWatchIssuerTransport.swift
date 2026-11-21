import Foundation
import Security

// Existing Development mTLS only. No course endpoint, provider token, redirects,
// shared HTTP cache or retry. The only result is a zero-credit metadata permission.
final class SoulGolfWatchIssuerTransport:NSObject,URLSessionDataDelegate,@unchecked Sendable{
 enum Failure:Error{case closed}
 private let lock=NSRecursiveLock()
 private var session:URLSession?,task:URLSessionDataTask?,bytes=Data(),peer=false,client=false
 private let origin:URL,anchor:SecCertificate,identity:SecIdentity,serverHash:String
 private var done:((Result<[String:Any],Error>)->Void)?
 init(origin:URL,anchor:SecCertificate,identity:SecIdentity,serverHash:String)throws{
  guard origin.scheme=="https",origin.host != nil,origin.user==nil,origin.password==nil,origin.query==nil,origin.fragment==nil,origin.path.isEmpty||origin.path=="/",serverHash.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw Failure.closed}
  self.origin=origin;self.anchor=anchor;self.identity=identity;self.serverHash=serverHash;super.init()
 }
 func issue(token:String,publicId:String,proofs:[String:Any],completion:@escaping(Result<[String:Any],Error>)->Void){
  lock.lock();defer{lock.unlock()};guard done==nil,!token.isEmpty,token.utf8.count<=16384,!token.contains("\r"),!token.contains("\n"),["2XS4FGGP","2FYFPX7Z"].contains(publicId),let acquisition=proofs["signedAcquisition"],let access=proofs["signedAccess"],let binding=proofs["phoneSignedBinding"],let url=URL(string:origin.absoluteString.trimmingCharacters(in:CharacterSet(charactersIn:"/"))+"/session5/derived-watch-permission")else{completion(.failure(Failure.closed));return}
  do{let body=try JSONSerialization.data(withJSONObject:["schemaVersion":"soulgolf.derived-watch-issuance-request.v1","publicId":publicId,"signedAcquisition":acquisition,"signedAccess":access,"phoneSignedBinding":binding]);guard body.count<=131072 else{throw Failure.closed}
   var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalAndRemoteCacheData,timeoutInterval:30);request.httpMethod="POST";request.httpBody=body;request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
   let config=URLSessionConfiguration.ephemeral;config.urlCache=nil;config.httpCookieStorage=nil;config.urlCredentialStorage=nil;config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
   done=completion;bytes=Data();peer=false;client=false;let s=URLSession(configuration:config,delegate:self,delegateQueue:nil);session=s;task=s.dataTask(with:request);task?.resume()
  }catch{completion(.failure(error))}
 }
 func cancel(){lock.lock();defer{lock.unlock()};let callback=done;done=nil;task?.cancel();task=nil;session?.invalidateAndCancel();session=nil;bytes.removeAll(keepingCapacity:false);callback?(.failure(Failure.closed))}
 private func finish(_ result:Result<[String:Any],Error>){let callback=done;done=nil;task=nil;session?.finishTasksAndInvalidate();session=nil;bytes.removeAll(keepingCapacity:false);callback?(result)}
 func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
 func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
  lock.lock();defer{lock.unlock()};guard session===self.session,challenge.protectionSpace.host==origin.host else{completionHandler(.cancelAuthenticationChallenge,nil);return}
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust,let trust=challenge.protectionSpace.serverTrust{SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,origin.host! as CFString));SecTrustSetAnchorCertificates(trust,[anchor] as CFArray);SecTrustSetAnchorCertificatesOnly(trust,true);SecTrustSetNetworkFetchAllowed(trust,false)
   guard SecTrustEvaluateWithError(trust,nil),let leaf=(SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first,SoulGolfDerivedWatchPermission.digest(SecCertificateCopyData(leaf) as Data)==serverHash else{completionHandler(.cancelAuthenticationChallenge,nil);return};peer=true;completionHandler(.useCredential,URLCredential(trust:trust));return}
  if challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodClientCertificate{client=true;completionHandler(.useCredential,URLCredential(identity:identity,certificates:nil,persistence:.none));return};completionHandler(.cancelAuthenticationChallenge,nil)
 }
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive response:URLResponse,completionHandler:@escaping(URLSession.ResponseDisposition)->Void){lock.lock();defer{lock.unlock()};guard session===self.session,let r=response as? HTTPURLResponse,r.statusCode==200,r.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store")==true else{completionHandler(.cancel);return};completionHandler(.allow)}
 func urlSession(_ session:URLSession,dataTask:URLSessionDataTask,didReceive data:Data){lock.lock();defer{lock.unlock()};guard session===self.session,bytes.count+data.count<=65536 else{dataTask.cancel();return};bytes.append(data)}
 func urlSession(_ session:URLSession,task:URLSessionTask,didCompleteWithError error:Error?){lock.lock();defer{lock.unlock()};guard session===self.session,done != nil else{return};do{guard error==nil,peer,client,let o=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],Set(o.keys)==["schemaVersion","signedDerivedPermission","providerRequests","paidRequestsAuthorized"],o["schemaVersion"] as? String=="soulgolf.derived-watch-issuance-response.v1",o["providerRequests"] as? Int==0,o["paidRequestsAuthorized"] as? Int==0,let permission=o["signedDerivedPermission"] as? [String:Any],Set(permission.keys)==["algorithm","payloadBase64","signatureBase64"] else{throw Failure.closed};finish(.success(permission))}catch{finish(.failure(error))}}
}
