import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FAVORITE_COURSE_LIMIT, readFavoriteCourses, toggleFavoriteCourse, type FavoriteCourse } from './favoriteCourses';

let pendingWrite: Promise<unknown> = Promise.resolve();

export function useFavoriteCourses(memberId?: string, isCurrent?: () => boolean) {
  const key = memberId ? 'soulgolf:favorites:v1:' + memberId : undefined;
  const [snapshot, setSnapshot] = useState<{key: string; courses: FavoriteCourse[]}>();
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const ready = !!key && snapshot?.key === key && isCurrent?.() === true;

  useEffect(() => {
    if (!key) return;
    let active = true;
    void pendingWrite.then(() => AsyncStorage.getItem(key)).then(raw => {
      if (!active || !isCurrent?.()) return;
      setSnapshot({key, courses:readFavoriteCourses(raw)});
      setMessage('');
    }).catch(() => {
      if (active && isCurrent?.()) setMessage('Favorites could not load. Try again.');
    });
    return () => { active = false; };
  }, [key, isCurrent, attempt]);

  const toggle = (course: FavoriteCourse) => {
    if (!ready || !key || saving) return;
    setSaving(true);
    const write = pendingWrite.then(async () => {
      if (!isCurrent?.()) return;
      const courses = readFavoriteCourses(await AsyncStorage.getItem(key));
      if (!isCurrent?.()) return;
      const next = toggleFavoriteCourse(courses, course);
      if (!next) {
        setMessage(`You can save up to ${FAVORITE_COURSE_LIMIT} favorites. Remove one to add another.`);
        return;
      }
      await AsyncStorage.setItem(key, JSON.stringify(next));
      if (isCurrent?.()) {
        setSnapshot({key, courses:next});
        setMessage('');
      }
    }).catch(() => {
      if (isCurrent?.()) setMessage('Couldn’t update Favorites. Try again.');
    }).finally(() => setSaving(false));
    pendingWrite = write;
  };

  return { courses:ready ? snapshot.courses : [], ready, saving, message, toggle,
    retry: () => setAttempt(value => value + 1) };
}
