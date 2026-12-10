import type { MeditationAudioResolver } from './MeditationScreen';
import { supabase, supabaseProjectUrl } from './supabase';

const developmentOrigin = 'https://rhkaerduobytsmezllpe.supabase.co';

export const resolveMemberMeditationAudio: MeditationAudioResolver | undefined =
  supabase && supabaseProjectUrl === developmentOrigin ? async (lesson, memberId) => {
    const client = supabase;
    if (!client) throw Error('Audio unavailable');
    const { data: { session } } = await client.auth.getSession();
    if (!session || session.user.id !== memberId || session.user.is_anonymous) throw Error('Sign in required');
    const { data, error } = await client.functions.invoke('membership-program-media', {
      body: { program:'meditation', voice: lesson.voiceFile, ocean: lesson.oceanFile },
      headers: { Authorization: 'Bearer ' + session.access_token },
    });
    const { data: { session: current } } = await client.auth.getSession();
    if (error || current?.user.id !== memberId || !data) throw Error('Audio unavailable');
    for (const [url, filename] of [[data.voiceURL, lesson.voiceFile], [data.oceanURL, lesson.oceanFile]]) {
      const parsed = new URL(url);
      const path = '/storage/v1/object/sign/soulanova-paid-media-dev/soulanova-member-media-stage/meditation/' + encodeURIComponent(filename);
      if (parsed.origin !== developmentOrigin || parsed.pathname !== path || !parsed.searchParams.has('token')) throw Error('Audio unavailable');
    }
    return data;
  } : undefined;
