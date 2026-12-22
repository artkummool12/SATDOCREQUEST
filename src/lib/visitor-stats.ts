import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  increment,
  onSnapshot,
  collection,
  deleteDoc,
} from 'firebase/firestore';
import { db } from './firebase';

export interface VisitorStats {
  totalVisits: number;
  onlineNow: number;
}

const STATS_DOC_REF = doc(db, 'systemCounters', 'visitorStats');
const PRESENCE_COLL_REF = collection(db, 'systemCounters', 'visitorStats', 'activeSessions');

// Generate unique session ID for this browser tab/session
function getSessionId(): string {
  if (typeof window === 'undefined') return 'SSR';
  let sId = window.sessionStorage.getItem('sumino_session_id');
  if (!sId) {
    sId = `sess_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`;
    window.sessionStorage.setItem('sumino_session_id', sId);
  }
  return sId;
}

export async function recordVisitorSessionOnce(): Promise<void> {
  if (typeof window === 'undefined') return;
  const countedKey = 'sumino_visitor_counted';
  const isAlreadyCountedInSession = window.sessionStorage.getItem(countedKey);

  try {
    const snap = await getDoc(STATS_DOC_REF);
    if (!snap.exists()) {
      await setDoc(STATS_DOC_REF, { totalVisits: 12580 }, { merge: true });
    }

    if (!isAlreadyCountedInSession) {
      window.sessionStorage.setItem(countedKey, 'true');
      await updateDoc(STATS_DOC_REF, {
        totalVisits: increment(1),
      }).catch(async () => {
        const current = snap.exists() ? Number(snap.data()?.totalVisits || 12580) : 12580;
        await setDoc(STATS_DOC_REF, { totalVisits: current + 1 }, { merge: true });
      });
    }
  } catch (err) {
    console.warn('Visitor counter initialization warning:', err);
  }
}

export function startPresenceHeartbeat(): () => void {
  if (typeof window === 'undefined') return () => {};
  const sessionId = getSessionId();
  const presenceDocRef = doc(PRESENCE_COLL_REF, sessionId);

  const ping = async () => {
    try {
      await setDoc(
        presenceDocRef,
        {
          sessionId,
          lastSeen: new Date().toISOString(),
          timestamp: Date.now(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Presence ping warning:', err);
    }
  };

  ping();
  const timer = window.setInterval(ping, 45000);

  const handleUnload = () => {
    try {
      deleteDoc(presenceDocRef).catch(() => {});
    } catch {}
  };
  window.addEventListener('beforeunload', handleUnload);

  return () => {
    window.clearInterval(timer);
    window.removeEventListener('beforeunload', handleUnload);
    try {
      deleteDoc(presenceDocRef).catch(() => {});
    } catch {}
  };
}

export function subscribeVisitorStats(callback: (stats: VisitorStats) => void): () => void {
  if (typeof window === 'undefined') {
    callback({ totalVisits: 12580, onlineNow: 1 });
    return () => {};
  }

  let totalVisits = 12580;
  let onlineNow = 1;

  const update = () => {
    callback({ totalVisits, onlineNow });
  };

  const unsubStats = onSnapshot(
    STATS_DOC_REF,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data.totalVisits === 'number') {
          totalVisits = data.totalVisits;
          update();
        }
      }
    },
    () => {}
  );

  const unsubPresence = onSnapshot(
    PRESENCE_COLL_REF,
    (snap) => {
      const now = Date.now();
      let activeCount = 0;
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const ts = Number(data.timestamp || 0);
        if (ts && now - ts < 120000) {
          activeCount++;
        }
      });
      onlineNow = Math.max(1, activeCount);
      update();
    },
    () => {}
  );

  return () => {
    unsubStats();
    unsubPresence();
  };
}
