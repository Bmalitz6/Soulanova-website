import type {HostReview} from './adapter';
import {reviewValid} from './adapter';
import {fail,record} from './decode';
export const CONTRACT_COMMIT='19ffb90f05d983eac16194dc87e494bcfdfe38ce';
export const PARSER_COMMIT='cbe43755dbffd68a60da860b4db34f17d78e4e88';
// Native must first authenticate the pinned TLS peer and independently approve HostReview.
// This only compares already bounded metadata. It never turns header values into authority.
export function verifyEnvelope(raw:unknown,h:HostReview,now:number):void{
 if(!reviewValid(h,now))return fail('HOST_REVIEW_REQUIRED');
 const e=record(raw),selection=record(e.selection),binding=record(e.binding);
 if(e.schemaVersion!=='soulgolf.gps-delivery.v1'||e.sourceClass!==h.sourceClass||e.publicId!==h.publicId||e.endpoint!=='/courses/getCourseGroupGPS'||e.contractCommit!==CONTRACT_COMMIT||e.parserCommit!==PARSER_COMMIT||e.devicePersistence!==false||e.serverPersistence!==false)return fail('ENVELOPE_PROVENANCE_MISMATCH');
 for(const key of ['sourceLayoutIndex','sourceLayoutId','holeId','holeNumber'] as const)if(selection[key]!==h.selection[key])return fail('ENVELOPE_SELECTION_MISMATCH');
 for(const key of ['memberScope','installationScope','grantScope'] as const)if(binding[key]!==h.binding[key])return fail('ENVELOPE_BINDING_MISMATCH');
 if(e.fetchedAt!==h.fetchedAt||e.displayUntil!==h.displayUntil)return fail('ENVELOPE_DEADLINE_MISMATCH');
}
