import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { shouldPauseWorkoutForAppState } from './workoutAppLifecycleState';

/** Pause on leaving the foreground; returning to active deliberately does nothing. */
export function usePauseWorkoutOnAppExit(onPause: () => void) {
  const onPauseRef = useRef(onPause);

  useEffect(() => {
    onPauseRef.current = onPause;
  }, [onPause]);

  useEffect(() => {
    let previousState: string | null | undefined = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      if (shouldPauseWorkoutForAppState(previousState ?? 'unknown', nextState)) onPauseRef.current();
      previousState = nextState;
    });
    return () => subscription.remove();
  }, []);
}

