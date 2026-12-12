export type YogaProgramOption = {
  id: 'traditional' | 'chair';
  title: string;
  subtitle: string;
};

const TRADITIONAL_YOGA: YogaProgramOption = {
  id: 'traditional',
  title: 'Traditional Yoga',
  subtitle: 'Continue your existing Yoga practice.',
};

const CHAIR_YOGA: YogaProgramOption = {
  id: 'chair',
  title: 'Chair Yoga with Miriam',
  subtitle: 'Beginner, Intermediate, and Advanced guided workouts.',
};

export function yogaProgramOptions(chairYogaOwnerPreviewEnabled: boolean): YogaProgramOption[] {
  return chairYogaOwnerPreviewEnabled ? [TRADITIONAL_YOGA, CHAIR_YOGA] : [TRADITIONAL_YOGA];
}

export function visibleYogaProgramCards<T extends { title: string }>(programs: readonly T[]): T[] {
  return programs.filter(program => program.title !== 'Chair Yoga with Miriam');
}
