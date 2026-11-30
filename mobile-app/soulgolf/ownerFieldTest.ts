import type {CourseGeometryGateway} from './memberCourses/flow';

/** Explicitly enabled only for the locally signed owner field-test Release bundle. */
export function isOwnerFieldTestBuild(isDevelopment: boolean, configured: string | undefined): boolean {
  return isDevelopment === false && configured === 'true';
}

export const ownerFieldTestEnabled = isOwnerFieldTestBuild(
  typeof __DEV__ !== 'undefined' && __DEV__,
  process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST,
);

/** Member-facing course acquisition is opt-in only in signed owner Development Release builds. */
export const ownerFieldCacheReplacementEnabled = ownerFieldTestEnabled &&
  process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT === 'true';

/** A field-test cache miss never falls through to an acquisition or provider gateway. */
export const ownerFieldCacheOnlyGeometry: CourseGeometryGateway = {
  async readiness() { return {ready:false,reason:'No verified saved course is available on this iPhone.'}; },
  async receive() { throw Error('Only an existing authenticated device cache is available in the owner field build.'); },
  clear() {},
  dispose() {},
};
