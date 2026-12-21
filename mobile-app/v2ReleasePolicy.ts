export function productionV2Enabled(
  channel = process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL,
  release = process.env.EXPO_PUBLIC_SOULANOVA_V2_RELEASE,
) {
  return channel === 'production' && release === 'true';
}

export function v2ExperienceEnabled(
  channel = process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL,
  release = process.env.EXPO_PUBLIC_SOULANOVA_V2_RELEASE,
) {
  return channel === 'v2-internal-testflight' || channel === 'v2-external-testflight' ||
    productionV2Enabled(channel, release);
}
