import {useEffect, useState} from 'react';
import type {GpsState} from '../types';

const DEFAULT_CENTER = {lat: -6.2088, lng: 106.8456}; // Jakarta default

export function useGeolocation(enabled = true): GpsState {
  const [state, setState] = useState<GpsState>({
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
    speedKmh: 0,
    heading: null,
    accuracy: null,
    hasFix: false,
    error: null,
    tracking: false,
  });

  useEffect(() => {
    if (!enabled) {
      setState((prev) => ({
        ...prev,
        speedKmh: 0,
        tracking: false,
      }));
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setState((prev) => ({
        ...prev,
        error: 'GPS tidak tersedia di perangkat ini.',
        tracking: false,
      }));
      return;
    }

    setState((prev) => ({...prev, tracking: true}));

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const rawSpeedMs = pos.coords.speed;
        const speedKmh =
          typeof rawSpeedMs === 'number' && Number.isFinite(rawSpeedMs) && rawSpeedMs > 0
            ? Math.round(rawSpeedMs * 3.6)
            : 0;
        setState({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speedKmh,
          heading:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : null,
          accuracy:
            typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy)
              : null,
          hasFix: true,
          error: null,
          tracking: true,
        });
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Izin lokasi belum diaktifkan. Peta menampilkan area default.'
            : 'Mencari sinyal GPS...';
        setState((prev) => ({
          ...prev,
          error: msg,
          tracking: false,
        }));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 10000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled]);

  return state;
}
