export type Coordinate = { latitude: number; longitude: number };
export type Fix = Coordinate & { accuracy: number | null; timestamp: number; mocked?: boolean };
export type Unit = 'yd' | 'm';
export type Target = Coordinate & { source: string; license: string; accuracyM: number; verified: boolean };
export type Geometry = { type: 'Point'; coordinates: number[] } | { type: 'LineString'; coordinates: number[][] } | { type: 'Polygon'; coordinates: number[][][] };
export type Feature = { type: 'Feature'; geometry: Geometry; properties: { kind: string; hole?: number; sourceId?: string; source: string; license: string } };
export type Hole = { number: number; par?: number; strokeIndex?: number; teeYardages?: Record<string, number>; targets?: { front?: Target; center?: Target; back?: Target }; features: Feature[] };
export type Tee = { name: string; yardage?: number; rating?: number; slope?: number };
export type Course = { providerSelection?: {groupPublicId:string;courseId:string|number;teeId:string|number}; id: string; name: string; city: string; state: string; countryCode?: string; location?: Coordinate; locationSource?: string; address?: string; postalCode?: string; website?: string; phone?: string; osmRef?: { type: 'node' | 'way' | 'relation'; id: number }; discoveryOrigin?: Coordinate; holeCount?: number; factsNote?: string; ambiguousTeeNames?: string[]; holes: Hole[]; tees: Tee[]; source: string; demo: boolean };
export type Club = { id: string; name: string; carryYards: number | null };
export type Score = { hole: number; strokes: number | null; putts: number | null; fairway: 'yes' | 'no' | null; gir?: 'yes' | 'no' | null; par?: number };
export type Round = { id: string; courseId: string; courseName: string; demo: boolean; tee: string; startedAt: string; savedAt?: string; completedAt?: string; scores: Score[] };
export type SearchInput = { name?: string; city?: string; state?: string; near?: Coordinate; offset?: number };
export type SearchResult = { courses: Course[]; total: number; nextOffset?: number; note?: string };
export interface CourseProvider {
  search(input: SearchInput, signal?: AbortSignal): Promise<SearchResult>;
  detail(id: string, signal?: AbortSignal): Promise<Course>;
  holeFeatures(courseId: string, hole: number, signal?: AbortSignal): Promise<Feature[]>;
}
