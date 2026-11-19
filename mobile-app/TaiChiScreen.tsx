import React from 'react';
import {supabase,supabaseProjectUrl} from './supabase';
import TaiChiMemberScreen from './TaiChiMemberExperience';
export default function TaiChiScreen({onBack,memberId}:{onBack:()=>void;memberId:string|null}){
 const verified=__DEV__&&supabaseProjectUrl==='https://rhkaerduobytsmezllpe.supabase.co'&&process.env.EXPO_PUBLIC_TAI_CHI_PROTECTED_MEDIA_VERIFIED==='true';
 if(!supabase)return null;
 return <TaiChiMemberScreen key={memberId??'signed-out'} onBack={onBack} memberId={memberId} auth={supabase.auth} backendVerified={verified}/>;
}
