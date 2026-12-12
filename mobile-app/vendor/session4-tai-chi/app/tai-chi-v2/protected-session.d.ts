export interface TaiChiAsset {assetId:string;kind:'video'|'audio';sha256:string}
export interface TaiChiMember {userId:string;accessToken:string}
export interface TaiChiLease {url:string;expiresAt:string;sha256:string}
export interface RenewableMediaElement {
 src:string;currentTime:number;playbackRate:number;readonly paused:boolean;
 pause():void;play():Promise<void>;load():void;removeAttribute(name:string):void;
 addEventListener(type:string,listener:()=>void):void;
 removeEventListener(type:string,listener:()=>void):void;
}
export interface TaiChiSession {
 setMember(member:TaiChiMember|null):void;
 source(asset:TaiChiAsset):Promise<TaiChiLease>;
 attach(element:RenewableMediaElement,asset:TaiChiAsset):Promise<TaiChiLease>;
 clear():void;
}
/** Native adapters use source(); the host owns Auth, foreground lifecycle and native media controls. */
export function createSession(options:{resolve:(request:TaiChiAsset&{expectedSha256:string;accessToken:string})=>Promise<TaiChiLease>;now?:()=>number;onDenied?:()=>void}):TaiChiSession;
