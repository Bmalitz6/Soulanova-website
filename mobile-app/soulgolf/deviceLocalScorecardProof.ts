import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

export type SignedIssuerChallenge=Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type SignedDeviceLocalScorecardProof=Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
type Bridge={deviceCacheCreateScorecardProof?:(config:{developmentProjectRef:'rhkaerduobytsmezllpe';memberId:string;publicId:'2XS4FGGP';signedChallenge:SignedIssuerChallenge})=>Promise<SignedDeviceLocalScorecardProof>};
const bridge=()=>NativeModules.SoulGolfTransientModule as Bridge|undefined;

/**
 * Creates proof only from the native member-bound encrypted cache and enrolled
 * Secure Enclave identity. UI data is never accepted as a scorecard fact.
 * The issuer challenge must come from Session 5's authenticated Development route.
 */
export async function createDeviceLocalScorecardProof(input:{memberId:string;publicId:'2XS4FGGP';signedChallenge:SignedIssuerChallenge;isCurrent:()=>boolean}):Promise<SignedDeviceLocalScorecardProof|null>{
 if(!ownerFieldTestEnabled||Platform.OS!=='ios'||AppState.currentState!=='active'||input.publicId!=='2XS4FGGP'||!input.memberId||!input.isCurrent())return null;
 const native=bridge();if(typeof native?.deviceCacheCreateScorecardProof!=='function')return null;
 const proof=await native.deviceCacheCreateScorecardProof({developmentProjectRef:'rhkaerduobytsmezllpe',memberId:input.memberId,publicId:input.publicId,signedChallenge:input.signedChallenge});
 if(AppState.currentState!=='active'||!input.isCurrent())return null;
 return proof;
}
