import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { CallAnnouncement, SystemSnapshot } from '../shared/types';

export function useRealtimeQueue(
  onTicketCalled?: (announcement: CallAnnouncement) => void,
  presence?: { deskId: string; attendantName: string } | null
) {
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const callbackRef = useRef(onTicketCalled);
  callbackRef.current = onTicketCalled;
  const socketRef = useRef<Socket | null>(null);
  const presenceRef = useRef(presence);
  presenceRef.current = presence;

  const emitPresence = useCallback(() => {
    const s = socketRef.current;
    if (!s || !s.connected) return;
    const p = presenceRef.current;
    if (p && p.deskId && p.attendantName.trim()) {
      s.emit('desk:join', { deskId: p.deskId, attendantName: p.attendantName.trim() });
    } else {
      s.emit('desk:leave');
    }
  }, []);

  useEffect(() => {
    emitPresence();
  }, [presence?.deskId, presence?.attendantName, emitPresence]);

  useEffect(() => {
    fetch('/api/snapshot')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSnapshot((prev) => prev ?? data);
      })
      .catch(() => {});

    const socket: Socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
    });

    socketRef.current = socket;
    socket.on('connect', () => {
      setConnected(true);
      emitPresence();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('state:sync', (data: SystemSnapshot) => {
      setSnapshot(data);
    });
    socket.on('ticket:called', (announcement: CallAnnouncement) => {
      callbackRef.current?.(announcement);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return { snapshot, connected };
}

export function useWakeLock(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return;
    }

    let sentinel: WakeLockSentinel | null = null;

    const requestLock = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen');
      } catch {
        // Ignorado caso navegador exija foco ativo
      }
    };

    requestLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      sentinel?.release().catch(() => {});
    };
  }, [enabled]);
}

export function useFullscreen() {
  const getIsFs = () => {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  };

  const [isFullscreen, setIsFullscreen] = useState<boolean>(getIsFs);

  useEffect(() => {
    const onChange = () => setIsFullscreen(getIsFs());
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const enterFullscreen = useCallback(async () => {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
    } catch {
      // Ignorado se bloqueado pelo navegador
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        await enterFullscreen();
      }
    } catch {
      // Ignorado
    }
  }, [enterFullscreen]);

  return { isFullscreen, toggleFullscreen, enterFullscreen };
}
