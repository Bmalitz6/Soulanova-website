import contractJson from './assets/yoga/yoga-mobile-catalog-contract-v1.json';

export type YogaLevelId = 'beginner' | 'intermediate' | 'advanced';

export type YogaMovement = {
  id: string;
  position: number;
  displayName: string;
  durationSeconds: number;
  approvalStatus: string;
  mediaKind: 'video';
  mediaAccess: string;
};

export type YogaWorkout = {
  id: string;
  title: string;
  emphasis: string;
  movementIds: string[];
  approvalStatus: string;
};

export type YogaLevel = {
  id: YogaLevelId;
  name: string;
  loopCount: number;
  workouts: YogaWorkout[];
};

type YogaContract = {
  chairYoga: {
    matrix: { levels: YogaLevel[] };
    movementCatalog: YogaMovement[];
    access: { mobileIntegrationAllowed: boolean };
  };
};

const contract = contractJson as unknown as YogaContract;

export const CHAIR_YOGA_LEVELS = contract.chairYoga.matrix.levels;
export const CHAIR_YOGA_MOVEMENTS = contract.chairYoga.movementCatalog;
export const CHAIR_YOGA_PLAYBACK_AVAILABLE = contract.chairYoga.access.mobileIntegrationAllowed;

const movementById = new Map(CHAIR_YOGA_MOVEMENTS.map(movement => [movement.id, movement]));

export function movementName(id: string): string {
  return movementById.get(id)?.displayName ?? 'Movement details unavailable';
}

export function levelProgressionCopy(level: YogaLevelId): string {
  switch (level) {
    case 'beginner': return 'A gentle introduction · 2 video loops per movement';
    case 'intermediate': return 'A longer, balanced practice · 3 video loops per movement';
    case 'advanced': return 'A longer supported practice · 4 video loops per movement';
  }
}
