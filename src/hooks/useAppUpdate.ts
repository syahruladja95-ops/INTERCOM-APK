import {useCallback, useEffect, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';

export type UpdateCheckResult = 'idle' | 'up-to-date' | 'update-found' | 'offline';

const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastCheckResult, setLastCheckResult] = useState<UpdateCheckResult>('idle');

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const pendingSwRefreshRef = useRef(false);

  const checkVersionJson = useCallback(async (): Promise<'same' | 'new' | 'skip'> => {
    if (CURRENT_BUILD_ID === 'dev') return 'skip';
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {'Cache-Control': 'no-cache'},
      });
      if (!res.ok) return 'skip';
      const data = (await res.json()) as {buildId?: string};
      if (data.buildId && data.buildId !== CURRENT_BUILD_ID) {
        return 'new';
      }
      return 'same';
    } catch {
      return 'skip';
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLastCheckResult('offline');
      return;
    }
    setChecking(true);
    try {
      let foundNew = false;

      if (swRegRef.current) {
        try {
          await swRegRef.current.update();
          if (swRegRef.current.waiting || pendingSwRefreshRef.current) {
            foundNew = true;
          }
        } catch {
          // ignore transient SW update error
        }
      }

      const versionStatus = await checkVersionJson();
      if (versionStatus === 'new') {
        foundNew = true;
      }

      if (foundNew) {
        setUpdateAvailable(true);
        setBannerDismissed(false);
        setLastCheckResult('update-found');
      } else {
        setLastCheckResult('up-to-date');
      }
    } finally {
      setChecking(false);
    }
  }, [checkVersionJson]);

  const applyUpdate = useCallback(async () => {
    if (updating) return;
    setUpdating(true);
    try {
      // Clear stale Cache Storage entries so iOS Safari and Android PWA fetch the latest bundle
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
      }
      if (swRegRef.current) {
        await swRegRef.current.update().catch(() => {});
      }
      if (updateSwFnRef.current && pendingSwRefreshRef.current) {
        await updateSwFnRef.current(true);
        // Safety fallback reload in case controllerchange doesn't fire quickly
        window.setTimeout(() => {
          window.location.reload();
        }, 1200);
        return;
      }
      if (swRegRef.current?.waiting) {
        swRegRef.current.waiting.postMessage({type: 'SKIP_WAITING'});
        window.setTimeout(() => {
          window.location.reload();
        }, 800);
        return;
      }
    } catch {
      // fall through to reload
    }
    window.location.reload();
  }, [updating]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        pendingSwRefreshRef.current = true;
        setUpdateAvailable(true);
        setBannerDismissed(false);
        setLastCheckResult('update-found');
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        swRegRef.current = registration;
        if (registration.waiting) {
          pendingSwRefreshRef.current = true;
          setUpdateAvailable(true);
          setLastCheckResult('update-found');
        }
      },
    });
    updateSwFnRef.current = updateSW;

    // Periodic check every 60s + whenever app comes back to foreground or reconnects
    const runSilentCheck = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void (async () => {
        if (swRegRef.current) {
          await swRegRef.current.update().catch(() => {});
          if (swRegRef.current.waiting) {
            pendingSwRefreshRef.current = true;
            setUpdateAvailable(true);
            setLastCheckResult('update-found');
            return;
          }
        }
        const status = await checkVersionJson();
        if (status === 'new') {
          setUpdateAvailable(true);
          setLastCheckResult('update-found');
        }
      })();
    };

    const initialTimer = window.setTimeout(runSilentCheck, 4000);
    const intervalId = window.setInterval(runSilentCheck, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runSilentCheck();
    };
    const onOnline = () => runSilentCheck();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [checkVersionJson]);

  return {
    currentBuildId: CURRENT_BUILD_ID,
    updateAvailable,
    showBanner: updateAvailable && !bannerDismissed,
    updating,
    checking,
    lastCheckResult,
    checkForUpdate,
    applyUpdate,
    dismissBanner,
  };
}
