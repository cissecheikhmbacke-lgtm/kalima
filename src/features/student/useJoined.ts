/*
  useJoined.ts: loads a joined class from IndexedDB first (instant, works offline), then
  quietly refreshes it from Firestore when online.
*/
import { useEffect, useState } from 'react';
import { db, type JoinedClass } from '../../data/db';
import { refreshJoinedClass } from '../../data/sync';

export function useJoinedClass(classId: string | undefined) {
  const [state, setState] = useState<{ loading: boolean; joined: JoinedClass | null }>({ loading: true, joined: null });
  useEffect(() => {
    if (!classId) return;
    let alive = true;
    void (async () => {
      const local = await db.classes.get(classId);
      if (!alive) return;
      if (local) setState({ loading: false, joined: local });
      const fresh = await refreshJoinedClass(classId);
      if (alive) setState({ loading: false, joined: fresh ?? local ?? null });
    })();
    return () => {
      alive = false;
    };
  }, [classId]);
  return state;
}
