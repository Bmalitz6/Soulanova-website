// Default is fail-closed. The owner-field archive wrapper temporarily replaces
// this module with the exact configuration used to bundle the signed app.
type MealScanBuildConfig = { enabled: boolean; projectRef: string; marker: string };
export const SOULFUEL_MEAL_SCAN_BUILD_CONFIG: Readonly<MealScanBuildConfig> = Object.freeze({
  enabled: false,
  projectRef: 'rhkaerduobytsmezllpe',
  marker: 'soulfuel.meal-recognition.owner-field.v1.disabled.rhkaerduobytsmezllpe',
});
