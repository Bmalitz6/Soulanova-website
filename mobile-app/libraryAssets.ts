/** Published Soulanova media. Keep these as remote URLs; never bundle production masters. */
export const SOULANOVA_MEDIA_BASE = 'https://www.soulanova.com';

export type MeditationSession = {
  id: string;
  title: string;
  subtitle: string;
  minutes: 10 | 20;
  voiceFile: string;
  oceanFile: string;
};

const shortOcean = 'Soulanova_Ocean_10min.mp3';
const longOcean = 'Soulanova_Ocean_20min.mp3';
const voice = (file: string) => `Soulanova_${file}_Voice.mp3`;
const audioUrl = (file: string) => `${SOULANOVA_MEDIA_BASE}/app/meditation-audio/production/${file}`;

// Mirrors the 17-session production catalog and independent voice/ocean source map.
export const MEDITATION_SESSIONS: MeditationSession[] = [
  { id: 'short1', title: 'Calm Breathing', subtitle: 'Follow the Breath', minutes: 10, voiceFile: voice('Calm_Breathing'), oceanFile: shortOcean },
  { id: 'short2', title: 'Morning Grounding', subtitle: 'Start with Stillness', minutes: 10, voiceFile: voice('Morning_Grounding'), oceanFile: shortOcean },
  { id: 'short3', title: 'Stress Release', subtitle: 'Unclench and Unwind', minutes: 10, voiceFile: voice('Stress_Release'), oceanFile: shortOcean },
  { id: 'short4', title: 'Gratitude Pause', subtitle: 'Notice What Is Good', minutes: 10, voiceFile: voice('Gratitude_Pause'), oceanFile: shortOcean },
  { id: 'short5', title: 'Body Scan', subtitle: 'Relax from Head to Toe', minutes: 10, voiceFile: voice('Body_Scan'), oceanFile: shortOcean },
  { id: 'short6', title: 'Mindful Focus', subtitle: 'One Thing at a Time', minutes: 10, voiceFile: voice('Mindful_Focus'), oceanFile: 'Soulanova_Mindful_Focus_Ocean.mp3' },
  { id: 'short7', title: 'Evening Unwind', subtitle: 'Let the Day Settle', minutes: 10, voiceFile: voice('Evening_Unwind'), oceanFile: shortOcean },
  { id: 'long1', title: 'Deep Relaxation', subtitle: 'Spacious Body Scan', minutes: 20, voiceFile: voice('Deep_Relaxation'), oceanFile: longOcean },
  { id: 'long2', title: 'Restful Sleep', subtitle: 'A Gentle Path to Rest', minutes: 20, voiceFile: voice('Restful_Sleep'), oceanFile: longOcean },
  { id: 'long3', title: 'Inner Confidence', subtitle: 'Steady and Capable', minutes: 20, voiceFile: voice('Inner_Confidence'), oceanFile: longOcean },
  { id: 'long4', title: 'Mindful Nature', subtitle: 'A Peaceful Walk', minutes: 20, voiceFile: voice('Mindful_Nature'), oceanFile: longOcean },
  { id: 'long5', title: 'Letting Go', subtitle: 'Release What You Can', minutes: 20, voiceFile: voice('Letting_Go'), oceanFile: longOcean },
  { id: 'long6', title: 'Emotional Balance', subtitle: 'Room for Every Feeling', minutes: 20, voiceFile: voice('Emotional_Balance'), oceanFile: longOcean },
  { id: 'long7', title: 'Compassion Practice', subtitle: 'Kindness Toward Yourself', minutes: 20, voiceFile: voice('Compassion_Practice'), oceanFile: longOcean },
  { id: 'long8', title: 'Resilience', subtitle: 'Returning to Center', minutes: 20, voiceFile: voice('Resilience'), oceanFile: longOcean },
  { id: 'long9', title: 'Breath and Awareness', subtitle: 'The Quiet Observer', minutes: 20, voiceFile: voice('Breath_and_Awareness'), oceanFile: longOcean },
  { id: 'long10', title: 'Gratitude and Reflection', subtitle: 'Closing with Appreciation', minutes: 20, voiceFile: voice('Gratitude_and_Reflection'), oceanFile: longOcean },
];

export const meditationAudioUrl = (file: string) => audioUrl(file);

export type TaiChiLesson = { id: string; title: string; subtitle: string; duration: string; file: string };
export const TAI_CHI_LESSONS: TaiChiLesson[] = [
  { id: '001', title: 'Marching Step', subtitle: 'Coordinated stepping and arm movements', duration: '2 min', file: 'Soulanova_TaiChi_001_Marching_Step.mp4' },
  { id: '005', title: 'Brush Knee', subtitle: 'Smooth stepping and balanced weight shifts', duration: '2 min', file: 'Soulanova_TaiChi_005_Brush_Knee.mp4' },
  { id: '009', title: "Grasping Bird's Tail", subtitle: 'Flowing arms and controlled weight shifts', duration: '2 min', file: 'Soulanova_TaiChi_009_Grasping_Birds_Tail.mp4' },
  { id: '010', title: 'Single Whip', subtitle: 'Waist rotation and controlled balance', duration: '2 min', file: 'Soulanova_TaiChi_010_Single_Whip.mp4' },
  { id: '011', title: 'Creeping Low Like a Snake', subtitle: 'Approved instructor-led lesson', duration: '2 min', file: 'Soulanova_TaiChi_011_Creeping_Low_Like_a_Snake.mp4' },
  { id: '012', title: 'Strike the Tiger', subtitle: 'Approved instructor-led lesson', duration: '2 min', file: 'Soulanova_TaiChi_012_Strike_the_Tiger.mp4' },
  { id: '014', title: 'Playing the Lute', subtitle: 'Corrected opening bow · Benjamin narration', duration: '2 min', file: 'Soulanova_TaiChi_014_Playing_the_Lute.mp4' },
];

export const taiChiVideoUrl = (file: string) => `${SOULANOVA_MEDIA_BASE}/app/videos/${file}`;
export const FOUNDATIONS_VIDEO_URL = taiChiVideoUrl('Soulanova_Beginner_Tai_Chi_Foundations_10min_v1.mp4');
export const FOUNDATIONS_MOVEMENTS = [
  { id: '019', name: 'Shoulder Rotations', start: 7, end: 112 },
  { id: '020', name: 'Chest Opening Swings', start: 127, end: 232 },
  { id: '023', name: 'Frontal Circles', start: 247, end: 352 },
  { id: '027', name: 'Playing with Waves', start: 367, end: 472 },
  { id: '030', name: 'Separating Heaven and Earth', start: 487, end: 592 },
] as const;
