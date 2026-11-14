import test from 'node:test';
import assert from 'node:assert/strict';
import {internalGolfTestFlightAllowed} from '../soulgolf/internalTestFlightPolicy.ts';
const A='11111111-1111-4111-8111-111111111111';
const good={channel:'internal-beta',enabled:'true',projectUrl:'https://rhkaerduobytsmezllpe.supabase.co',projectRef:'rhkaerduobytsmezllpe',ownerId:A,verifiedMemberId:A,anonymous:false};
test('prepared internal policy accepts exact verified owner and approved nonProduction project without __DEV__',()=>assert.equal(internalGolfTestFlightAllowed(good),true));
test('internal policy fails closed for missing config, public release, Production, wrong identity and anonymous',()=>{for(const patch of [{channel:undefined},{channel:'production'},{enabled:'false'},{projectRef:''},{projectUrl:'https://dscbavbnlubfmfhudqwy.supabase.co'},{projectUrl:'http://rhkaerduobytsmezllpe.supabase.co'},{projectUrl:'https://rhkaerduobytsmezllpe.supabase.co/?x=1'},{ownerId:''},{verifiedMemberId:'22222222-2222-4222-8222-222222222222'},{anonymous:true},{anonymous:undefined}])assert.equal(internalGolfTestFlightAllowed({...good,...patch}),false);});
