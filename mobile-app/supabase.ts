import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createClient, processLock } from '@supabase/supabase-js';
import { shouldCreateSupabaseClient } from './supabaseEnvironment';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabaseProjectUrl = shouldCreateSupabaseClient({ isDevelopment: __DEV__, url, publishableKey: key }) ? url! : null;
export const supabase = supabaseProjectUrl && key ? createClient(supabaseProjectUrl, key, {
  auth: { lock: processLock, storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
}) : null;

if (supabase) {
  if (AppState.currentState === 'active') supabase.auth.startAutoRefresh();
  AppState.addEventListener('change', state => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
