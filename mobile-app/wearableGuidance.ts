export const GARMIN_HEALTH_SETUP_GUIDANCE =
  'Garmin Connect can share compatible steps, walking/running distance, active energy, heart rate, resting energy, sleep and workouts with Apple Health. In Garmin Connect, enable Apple Health sharing; then open iPhone Health → profile → Apps & Services → Connect and allow the categories you want. Open Garmin Connect in the foreground and sync your watch. Updates may be delayed. Soulanova reads Apple Health only; it does not connect to Garmin directly. Garmin activity heart rate may contain only high/low values, and Garmin GPS tracks are not imported.';

export const HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE =
  'Daily totals come from Apple Health once per metric. Soulanova does not add a separate Garmin total or saved workout history to those totals. Apple Health is the displayed source, even when Garmin Connect contributed a reading.';

export const SOULWALK_NO_WATCH_GUIDANCE =
  'An Apple Watch is optional. Choose iPhone-only tracking to use SoulWalk without a watch.';

export const HEALTH_CONNECT_SETUP_GUIDANCE =
  'Soulanova reads compatible data from Health Connect only; it does not connect to Garmin, Samsung or Fitbit/Google Health devices directly. Garmin Connect can share supported activity and wellness data to Health Connect on Android 14 and later after you enable sharing in Garmin Connect and sync your device. Samsung Health can share supported steps, exercise, heart-rate and sleep data when Health Connect is connected and permissions are enabled. Fitbit/Google Health data appears only when the provider app actually writes that data type to Health Connect. Provider sync may be delayed. GPS routes and live watch biometrics are not imported.';

export const HEALTH_CONNECT_SOURCE_GUIDANCE =
  'Health Connect is the source shown in Soulanova. Steps and distance use Health Connect aggregate queries, which apply its source-priority duplicate handling for these activity totals. The Workout time ring counts overlapping recorded sessions once. Imported workouts stay on this device and appear separately from Soulanova program history. Other metrics can reflect multiple contributing apps; check Health Connect source priorities if a total looks duplicated.';
