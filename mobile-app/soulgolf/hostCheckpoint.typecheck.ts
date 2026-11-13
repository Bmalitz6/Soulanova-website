import type { supabase } from '../supabase';
import type { CheckpointAuthClient } from './hostCheckpoint';
// Compile-time compatibility only: no runtime client, session or secret imported.
export function checkpointClientContract(client: NonNullable<typeof supabase>): CheckpointAuthClient { return client; }
