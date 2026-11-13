// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Saved local review/preview artifacts, not application or test source.
    ignores: ['dist/*', 'tools/video-production-engine/local/**', 'tools/video-production-engine/runs/**'],
  },
]);
