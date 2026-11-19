/** Shared catalog types for the web, iOS and Android adapters. */
export type TaiChiLevel = 'beginner' | 'intermediate' | 'advanced';
export type TaiChiMediaKind = 'video' | 'audio';

export interface TaiChiResolveMediaRequest {
  assetId: string;
  kind: TaiChiMediaKind;
}

export interface TaiChiResolveMediaResponse {
  url: string;
  expiresAt: string;
  sha256: string;
}

export type TaiChiMediaResolver = (
  request: TaiChiResolveMediaRequest,
  accessToken: string,
) => Promise<TaiChiResolveMediaResponse>;

export interface TaiChiSegment {
  order: number;
  movementId: string;
  recordingId: string;
  movementName: string;
  durationSeconds: 120;
  videoAssetId: string;
  narration: {
    openingCueAssetId: string;
    movementGuidanceAssetId: string;
  };
}

export interface TaiChiWorkout {
  workoutId: string;
  level: TaiChiLevel;
  number: number;
  title: string;
  movementCount: number;
  estimatedDurationSeconds: number;
  openingBowAssetId: string;
  closingBowAssetId: string;
  closingNarrationAssetId: string;
  segments: TaiChiSegment[];
}

export interface TaiChiCatalogV2 {
  schemaVersion: '5';
  catalogId: string;
  assetRegistry: Record<string, {
    assetId: string;
    kind: TaiChiMediaKind;
    sha256: string;
    durationSeconds: number;
    approvalStatus: string;
  }>;
  movementRegistry: Record<string, {
    movementId: string;
    recordingId: string;
    movementName: string;
    videoAssetId: string;
    narration: { cue: string; guidance: string };
  }>;
  workouts: TaiChiWorkout[];
}
