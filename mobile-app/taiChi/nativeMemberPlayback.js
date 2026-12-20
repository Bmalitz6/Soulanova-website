'use strict';

// Soulanova’s native player uses the reviewed Tai Chi sequencing with a project-bound media session.
const {
  createSession
} = require('./memberMediaSession.js');
function createPlayback({
  catalog,
  resolve,
  getMember,
  video,
  audio,
  onState = () => {},
  onComplete = () => {},
  now = Date.now,
  autoPlayOnOpen = false,
  mediaOrigin,
  narratedAssets
}) {
  let workout = null,
    generation = 0,
    role = 'idle',
    index = -1,
    paused = true,
    preparing = false,
    position = 0,
    audioPosition = 0,
    audioStep = 0,
    videoDone = false,
    audioDone = false,
    audioTransitioning = false,
    lastError = null,
    memberId = null;
  let audioAsset = null,
    videoLease = null,
    audioLease = null;
  const completed = new Set();
  const singleTrack = !!narratedAssets;
  const pauseNarration = () => { if (!singleTrack) audio.pause(); };
  const clearNarration = () => { if (!singleTrack) audio.clear(); };
  const session = createSession({
    resolve,
    now,
    mediaOrigin,
    airplay: singleTrack,
    onDenied: () => {
      video.pause();
      pauseNarration();
      paused = true;
      lastError = 'ACCESS_UNAVAILABLE';
    }
  });
  function asset(id, kind) {
    const a = catalog.assetRegistry[id];
    if (!a || a.kind !== kind || !/^[a-f0-9]{64}$/.test(a.sha256)) throw Error('INVALID_APPROVED_ASSET');
    return a;
  }
  function snapshot() {
    return {
      workoutId: workout?.workoutId || null,
      role,
      index,
      paused,
      preparing,
      position,
      audioPosition,
      completedMovements: completed.size,
      movementCount: workout?.segments.length || 0,
      error: lastError
    };
  }
  function emit() {
    onState(snapshot());
  }
  function stop() {
    generation++;
    video.pause();
    pauseNarration();
    video.clear();
    clearNarration();
    session.clear();
    role = 'idle';
    paused = true;
    preparing = false;
    workout = null;
    memberId = null;
    audioAsset = videoLease = audioLease = null;
    completed.clear();
    emit();
  }
  async function identity(ticket) {
    const m = await getMember();
    if (ticket !== generation) throw Error('STALE_PLAYBACK');
    if (!m?.userId || !m?.accessToken) throw Error('AUTH_REQUIRED');
    if (memberId && memberId !== m.userId) {
      stop();
      throw Error('ACCOUNT_CHANGED');
    }
    memberId = m.userId;
    session.setMember(m);
  }
  function bounds() {
    if (singleTrack) return {start:0,end:currentAssets().v.durationSeconds};
    if (role === 'movement') {
      const s = workout.segments[index];
      const start = s.videoWindow?.startSeconds ?? 6.333333;
      return {
        start,
        end: s.videoWindow?.endSeconds ?? start + s.durationSeconds
      };
    }
    return {
      start: 0,
      end: asset(role === 'closing' ? workout.closingBowAssetId : workout.openingBowAssetId, 'video').durationSeconds
    };
  }
  function currentAssets() {
    if (singleTrack) {
      const key = role === 'movement' ? workout.segments[index].videoAssetId : role;
      const v = narratedAssets[key];
      const duration = role === 'movement' ? workout.segments[index].durationSeconds : asset(role === 'closing' ? workout.closingBowAssetId : workout.openingBowAssetId, 'video').durationSeconds;
      if (!v || v.kind !== 'video' || !/^[a-f0-9]{64}$/.test(v.sha256) || Math.abs(v.durationSeconds - duration) > .04) throw Error('INVALID_APPROVED_ASSET');
      return {v,a:null};
    }
    if (role === 'movement') {
      const s = workout.segments[index];
      return {
        v: asset(s.videoAssetId, 'video'),
        a: asset(audioStep === 0 ? s.narration.openingCueAssetId : s.narration.movementGuidanceAssetId, 'audio')
      };
    }
    return {
      v: asset(role === 'closing' ? workout.closingBowAssetId : workout.openingBowAssetId, 'video'),
      a: role === 'closing' ? asset(workout.closingNarrationAssetId, 'audio') : null
    };
  }
  function fail(e, ticket) {
    if (ticket !== generation) return;
    paused = true;
    preparing = false;
    video.pause();
    pauseNarration();
    lastError = ['AUTH_REQUIRED', 'ACCOUNT_CHANGED', 'STALE_SESSION', 'MEMBERSHIP_REQUIRED', 'MEDIA_NOT_FOUND', 'MEDIA_NOT_READY'].includes(e.message) ? e.message : 'PLAYBACK_UNAVAILABLE';
    emit();
  }
  async function enter(nextRole, nextIndex = -1, {
    play = false,
    resume = false,
    reuseVideo = false,
    seekVideo = false
  } = {}) {
    const ticket = ++generation;
    video.pause();
    pauseNarration();
    role = nextRole;
    index = nextIndex;
    paused = !play;
    preparing = true;
    audioTransitioning = false;
    lastError = null;
    if (!resume) {
      position = !singleTrack && role === 'movement' ? workout.segments[index].videoWindow?.startSeconds ?? 6.333333 : 0;
      audioPosition = 0;
      audioStep = 0;
      videoDone = false;
      audioDone = singleTrack || role === 'opening';
    }
    emit();
    try {
      await identity(ticket);
      const chosen = currentAssets();
      const leases = await Promise.all([session.source(chosen.v), chosen.a ? session.source(chosen.a) : null]);
      if (ticket !== generation) return;
      audioAsset = chosen.a;
      videoLease = leases[0];
      audioLease = leases[1];
      if(singleTrack&&reuseVideo&&video.canResume?.(videoLease.url)&&(!seekVideo||typeof video.seek==='function')){
        if(seekVideo)video.seek(position);
      }else{
        await video.replace({
          url: videoLease.url,
          position,
          muted: singleTrack ? undefined : true,
          allowInstalledPlayback: singleTrack,
          isCurrent: () => ticket === generation
        });
      }
      if (ticket !== generation) return;
      if (audioAsset && !audioDone) {
        await audio.replace({
          url: audioLease.url,
          position: audioPosition,
          isCurrent: () => ticket === generation
        });
        if (ticket !== generation) return;
      } else clearNarration();
      preparing = false;
      emit();
      if (!paused) {
        if (!videoDone) await video.play();
        if (ticket !== generation || paused) return;
        if (audioAsset && !audioDone) await audio.play();
      }
    } catch (e) {
      fail(e, ticket);
    }
  }
  async function open(id) {
    stop();
    const w = catalog.workouts.find(x => x.workoutId === id);
    if (!w || !w.segments?.length) throw Error('WORKOUT_UNAVAILABLE');
    workout = w;
    await enter('opening', -1, {
      play: autoPlayOnOpen
    });
  }
  async function openLesson(lesson) {
    stop();
    const m = catalog.movementRegistry[lesson.recordingId];
    if (!m || m.movementId !== lesson.lessonId || m.videoAssetId !== lesson.videoAssetId) throw Error('LESSON_UNAVAILABLE');
    workout = {
      workoutId: lesson.lessonId,
      title: lesson.movementName,
      openingBowAssetId: 'tai-chi-opening-closing-bow',
      closingBowAssetId: 'tai-chi-opening-closing-bow',
      closingNarrationAssetId: 'tai-chi-branded-closing-benjamin',
      segments: [{
        videoAssetId: m.videoAssetId,
        durationSeconds: 120,
        narration: {
          openingCueAssetId: m.narration.cue,
          movementGuidanceAssetId: m.narration.guidance
        }
      }]
    };
    await enter('opening', -1, {
      play: autoPlayOnOpen
    });
  }
  function capture() {
    const v = video.getPosition?.(),
      a = singleTrack ? undefined : audio.getPosition?.();
    if (Number.isFinite(v) && v >= 0 && (!singleTrack || v >= position - 1)) position = v;
    if (Number.isFinite(a) && a >= 0) audioPosition = a;
  }
  function pause() {
    if (!preparing) capture();
    paused = true;
    video.pause();
    pauseNarration();
    emit();
  }
  async function resume() {
    if (!workout || role === 'complete') return;
    await enter(role, index, {
      play: true,
      resume: true,
      reuseVideo: singleTrack
    });
  }
  function finish() {
    if (role !== 'closing' || !videoDone || !audioDone || paused) return;
    generation++;
    video.pause();
    pauseNarration();
    role = 'complete';
    paused = true;
    emit();
    onComplete({
      memberId,
      workoutId: workout.workoutId,
      complete: completed.size === workout.segments.length,
      completedMovements: completed.size
    });
  }
  async function videoTime(value) {
    if (preparing || paused || !Number.isFinite(value) || value < 0 || !workout) return;
    const b = bounds();
    if(singleTrack&&(value> b.end + .5 || value<position-1))return;
    position = singleTrack?Math.min(value,b.end):value;
    emit();
    // The single-track file ends exactly at the approved movement boundary.
    // The native end event is independent of AirPlay's reported playhead.
    if (singleTrack) return;
    if (value < b.end - .1) return;
    return advanceAfterVideo();
  }
  async function videoEnded() {
    if (!singleTrack) return videoTime(video.getPosition?.());
    if (preparing || paused || !workout || videoDone || role === 'complete') return;
    position = bounds().end;
    return advanceAfterVideo();
  }
  async function advanceAfterVideo() {
    if (role === 'opening') return enter('movement', 0, {
      play: true
    });
    if (role === 'movement') {
      completed.add(index);
      return index + 1 < workout.segments.length ? enter('movement', index + 1, {
        play: true
      }) : enter('closing', -1, {
        play: true
      });
    }
    if (role === 'closing') {
      videoDone = true;
      video.pause();
      finish();
    }
  }
  function audioTime(value) {
    if (singleTrack) return;
    if (!paused && !preparing && Number.isFinite(value) && value >= 0) audioPosition = value;
  }
  async function audioEnded() {
    if (singleTrack || paused || preparing || audioTransitioning || !workout) return;
    if (role === 'closing') {
      audioDone = true;
      finish();
      return;
    }
    if (role !== 'movement') return;
    if (audioStep === 1) {
      audioDone = true;
      return;
    }
    const ticket = generation;
    audioStep = 1;
    audioPosition = 0;
    audioTransitioning = true;
    try {
      await identity(ticket);
      const a = currentAssets().a,
        lease = await session.source(a);
      if (ticket !== generation || paused) return;
      audioAsset = a;
      audioLease = lease;
      await audio.replace({
        url: lease.url,
        position: 0,
        isCurrent: () => ticket === generation
      });
      if (ticket === generation) {
        audioTransitioning = false;
        if (!paused) await audio.play();
      }
    } catch (e) {
      if (ticket === generation) audioTransitioning = false;
      fail(e, ticket);
    }
  }
  async function renew() {
    if (!workout || paused || preparing || role === 'complete') return;
    const expiries = [videoLease, audioDone ? null : audioLease].filter(Boolean).map(x => Date.parse(x.expiresAt));
    if (expiries.some(x => x <= now() + 30000)) {
      capture();
      await enter(role, index, {
        play: true,
        resume: true
      });
    }
  }
  async function seek(seconds) {
    if (!workout || role !== 'movement' || !Number.isFinite(seconds) || seconds < 0 || seconds >= 120) throw Error('SEEK_UNAVAILABLE');
    const play = !paused;
    position = (singleTrack ? 0 : workout.segments[index].videoWindow?.startSeconds ?? 6.333333) + seconds;
    audioPosition = 0;
    audioDone = true;
    await enter(role, index, {
      play,
      resume: true,
      reuseVideo: singleTrack,
      seekVideo: singleTrack
    });
  }
  async function next() {
    if (!workout || role === 'complete') return;
    if (role === 'opening') return enter('movement', 0, {
      play: !paused
    });
    if (role === 'movement') return index + 1 < workout.segments.length ? enter('movement', index + 1, {
      play: !paused
    }) : enter('closing', -1, {
      play: !paused
    });
  }
  async function previous() {
    if (workout && role === 'movement') await enter('movement', Math.max(0, index - 1), {
      play: !paused
    });
  }
  return {
    open,
    openLesson,
    pause,
    resume,
    seek,
    next,
    previous,
    videoTime,
    videoEnded,
    audioTime,
    audioEnded,
    renew,
    stop,
    getSnapshot: snapshot
  };
}
module.exports = {
  createPlayback
};
