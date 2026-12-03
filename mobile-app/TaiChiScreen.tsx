import React from 'react';
import {supabase,supabaseProjectUrl} from './supabase';
import TaiChiMemberScreen from './TaiChiMemberExperience';
import {getTaiChiMediaEndpoint} from './taiChi/mediaEndpoint';
export default function TaiChiScreen({onBack,memberId}:{onBack:()=>void;memberId:string|null}){
 if(!supabase)return null;
 const mediaEndpoint=getTaiChiMediaEndpoint(supabaseProjectUrl);
 return <TaiChiMemberScreen key={memberId??'signed-out'} onBack={onBack} memberId={memberId} auth={supabase.auth} mediaEndpoint={mediaEndpoint}/>;
}
