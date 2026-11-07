export type StrengthNarrationCue = {
  id: string;
  fileName: string;
  source: number;
  startSeconds: number;
  durationSeconds: number;
  sha256: string;
};

export const STRENGTH_WARMUP_VIDEO = require('./assets/strength/strength-warmup-v4.mp4') as number;
export const STRENGTH_COOLDOWN_VIDEO = require('./assets/strength/strength-cooldown-v1.mp4') as number;

// Tracks are original MP3 recordings copied byte-for-byte from Archive 32.zip.
// Each numbered file occupies its matching 32-second movement slot from the cue sheet.
export const STRENGTH_WARMUP_CUES: StrengthNarrationCue[] = [
  { id: 'warmup-01', fileName: 'Soulanova_Warmup_Bernard_01_Marching%20in%20Place.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_01.mp3'), startSeconds: 0, durationSeconds: 13.606893, sha256: '36b6c668a7f0aa1059a9ac31bc855c9f21f629a25fbc775899d754bcd362c4f1' },
  { id: 'warmup-02', fileName: 'Soulanova_Warmup_Bernard_02_Shoulder%20Rolls.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_02.mp3'), startSeconds: 32, durationSeconds: 10.913379, sha256: '93f46c7dafc06d3df7e71cc4d33a215cfd32d3478ef2d26fb2ef4151b26d55d1' },
  { id: 'warmup-03', fileName: 'Soulanova_Warmup_Bernard_03_Arm%20Circles.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_03.mp3'), startSeconds: 64, durationSeconds: 10.820499, sha256: '8d2b98f9844a1da726ac745bc7f8f98b5e2acca77bec126c8e4fd2702ded2f23' },
  { id: 'warmup-04', fileName: 'Soulanova_Warmup_Bernard_04_Side%20Steps.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_04.mp3'), startSeconds: 96, durationSeconds: 11.935057, sha256: 'cff6eaad7bae5bec114040676a5b5f12a4d4434ee45574dddb458da4662ab06d' },
  { id: 'warmup-05', fileName: 'Soulanova_Warmup_Bernard_05_Torso%20Twists.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_05.mp3'), startSeconds: 128, durationSeconds: 11.145578, sha256: '8952188b82a2d2f0f5157e6dd8f4f063708ae902b6d1d0d747fb200fae49b05e' },
  { id: 'warmup-06', fileName: 'Soulanova_Warmup_Bernard_06_Marching%20in%20Place.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_06.mp3'), startSeconds: 160, durationSeconds: 9.195102, sha256: 'd570f7284d58aade2adddb259b0dfcdf4ce547730249d11b6ff9faf5ce91aa96' },
  { id: 'warmup-07', fileName: 'Soulanova_Warmup_Bernard_07_Side%20Steps.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_07.mp3'), startSeconds: 192, durationSeconds: 12.167256, sha256: '049c0b7c62f76bee52c0ddea5a139ab16fc2687dd2a9a7dc079460ecfa95a49f' },
  { id: 'warmup-08', fileName: 'Soulanova_Warmup_Bernard_08_Arm%20Circles.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_08.mp3'), startSeconds: 224, durationSeconds: 6.640907, sha256: 'e7990fb707fd103e8b8b8aeea2fd91af2fb78825fc2f7025775682e001f82a08' },
  { id: 'warmup-09', fileName: 'Soulanova_Warmup_Bernard_09_Torso%20Twists.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_09.mp3'), startSeconds: 256, durationSeconds: 10.588299, sha256: '9047180d724e0956b0f4817519684115a2e3d9aadff943bb599d80000c1a6981' },
  { id: 'warmup-10', fileName: 'Soulanova_Warmup_Bernard_10_Marching%20in%20Place.mp3', source: require('./assets/audio/strength/warmup/tracks/warmup_10.mp3'), startSeconds: 288, durationSeconds: 10.495420, sha256: 'f9c5a8d250d194f604681f160022b35f0c18c40302b5b99164064cedfa7ed2cd' },
];

// These start offsets were measured from the previously synchronized Bernard voice-review
// export whose H.264 picture stream matches the approved V1 cooldown master exactly.
export const STRENGTH_COOLDOWN_CUES: StrengthNarrationCue[] = [
  { id: 'cooldown-01', fileName: 'Soulanova_Cooldown_Bernard_01_Standing%20Calf%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_01.mp3'), startSeconds: 3, durationSeconds: 13.096, sha256: 'ae27626006cdf81bb2f92f00104be6d34bf55f6b666adf05220115f3d0666c6e' },
  { id: 'cooldown-02', fileName: 'Soulanova_Cooldown_Bernard_02_Cross-Shoulder%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_02.mp3'), startSeconds: 35, durationSeconds: 19.412, sha256: '23193de009379ea654c80c8888791288678e0f43fb611cb6c4bd91c79fbcd775' },
  { id: 'cooldown-03', fileName: 'Soulanova_Cooldown_Bernard_03_Right%20Side%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_03.mp3'), startSeconds: 67, durationSeconds: 11.981, sha256: '20a9045df6e717240d6459f93045423a2298a0f845f7dc679034368016b0251f' },
  { id: 'cooldown-04', fileName: 'Soulanova_Cooldown_Bernard_04_Left%20Side%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_04.mp3'), startSeconds: 99, durationSeconds: 9.799, sha256: 'a4ab0c543babbad514a34f9be14a7681e6b632ee346fa83809b3775d49401f76' },
  { id: 'cooldown-05', fileName: 'Soulanova_Cooldown_Bernard_05_Side%20Leans.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_05.mp3'), startSeconds: 131, durationSeconds: 12.678, sha256: '4b50408decfe04a95cd424b9466924b49d6aa240f4b203c28e401d3b2a9cb29f' },
  { id: 'cooldown-06', fileName: 'Soulanova_Cooldown_Bernard_06_Neck%20Rolls.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_06.mp3'), startSeconds: 163, durationSeconds: 13.653, sha256: '8888c736b9ee2c229ad866c4ec79e690a3daa5b4c169a5ea7257c3f5dc4b6273' },
  { id: 'cooldown-07', fileName: 'Soulanova_Cooldown_Bernard_07_Standing%20Calf%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_07.mp3'), startSeconds: 195, durationSeconds: 13.978, sha256: '5ab1af31bfaea88877e0baeeeb6f4f0351759a9465e9495402341b7373a2ffcd' },
  { id: 'cooldown-08', fileName: 'Soulanova_Cooldown_Bernard_08_Cross-Shoulder%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_08.mp3'), startSeconds: 227, durationSeconds: 15, sha256: 'de5bcf16506cfe0fd05fe946bc5cda6bdfc40076aeb28b5ced6054ed32a9b5da' },
  { id: 'cooldown-09', fileName: 'Soulanova_Cooldown_Bernard_09_Right%20Side%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_09.mp3'), startSeconds: 259, durationSeconds: 10.356, sha256: 'a6137f79108b69d5e85c7aff4a70b2633eead2e695d0f02db4ed9483e61415db' },
  { id: 'cooldown-10', fileName: 'Soulanova_Cooldown_Bernard_10_Left%20Side%20Stretch.mp3', source: require('./assets/audio/strength/cooldown/tracks/cooldown_10.mp3'), startSeconds: 291, durationSeconds: 13.05, sha256: 'c17da0d306935ef3ed0e652b50986f3c5d17ddedf9de7c5c2c2d89207b262f03' },
];
