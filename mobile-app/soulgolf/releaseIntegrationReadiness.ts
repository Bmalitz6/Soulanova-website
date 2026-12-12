import {geometryCoverage} from './geometryCoverage';
import type {DeliveredGroup} from './realCourseOutline';
// Inspect an already authenticated/validated, member-owned RAM receipt only.
// No network, storage, target inference, release approval or Watch transport.
export function inspectGolfReleaseIntegration(group:DeliveredGroup|null,now=Date.now()){
 const receiptState=!group?'missing':!Number.isFinite(now)||!Number.isFinite(group.expiresAt)||group.expiresAt<=now?'expired':group.expiresAt>now+600000?'outside-retention-bound':'current';
 const coverage=receiptState==='current'&&group?geometryCoverage(group):null;
 const fixture=receiptState==='current'&&group?.sourceClass==='SCHEMA_FIXTURE';
 const outlinePreviewReady=!!coverage&&coverage.renderableHoles>0;
 return Object.freeze({receiptState,source:receiptState!=='current'?'unavailable':fixture?'fixture':'provider-contract',coverage,
  outlinePreviewReady,providerOutlineCandidate:outlinePreviewReady&&!fixture,
  schemaClarificationRequired:!!coverage&&!!coverage.source?.unsupportedRecords,
  // The DTO supports paths and published scorecard yardages, not verified live green targets.
  liveDistancesReady:false,watchGeometryReady:false,watchAcknowledged:false,releaseReady:false,
  watchScalarMetadataCandidate:receiptState==='current'&&!fixture&&!!coverage&&coverage.uniqueHoles>0,
 });
}
