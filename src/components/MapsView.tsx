import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  ExternalLink,
  Flag,
  Fuel,
  ListOrdered,
  Navigation,
  RotateCcw,
  Search,
  Share2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type {GpsState, RoomMember, RouteStep, RouteSummary} from '../types';
import {useAutocompleteSuggestions} from '../hooks/useAutocompleteSuggestions';
import {speakIndonesian} from '../utils/audio';

import type {SpeedUnit} from '../types';
import {computeDisplaySpeed, speedUnitLabel} from '../utils/speed';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

interface MapsViewProps {
  gps: GpsState;
  activeRoute: RouteSummary | null;
  onRouteChange: (route: RouteSummary | null) => void;
  roomMembers: RoomMember[];
  currentMemberId: string;
  onShareRoute: (route: RouteSummary) => void;
  externalDestination?: {lat: number; lng: number; name: string} | null;
  onConsumeExternalDestination?: () => void;
  speedUnit?: SpeedUnit;
  speedOffsetPercent?: number;
  defaultVoiceGuidance?: boolean;
}

interface NearbyPlaceItem {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

function serializeEndpoint(v: {lat: number; lng: number} | null): string {
  if (!v) return '';
  return `${v.lat.toFixed(5)},${v.lng.toFixed(5)}`;
}

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function formatStepDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function extractLatLng(pt: unknown): {lat: number; lng: number} | null {
  if (!pt || typeof pt !== 'object') return null;
  const obj = pt as {lat?: unknown; lng?: unknown};
  const lat = typeof obj.lat === 'function' ? Number(obj.lat()) : Number(obj.lat);
  const lng = typeof obj.lng === 'function' ? Number(obj.lng()) : Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {lat, lng};
}

function ManeuverIcon({
  maneuver,
  instruction,
  isLast,
  className = 'w-7 h-7',
}: {
  maneuver?: string;
  instruction?: string;
  isLast?: boolean;
  className?: string;
}) {
  if (isLast) return <Flag className={className} />;
  const m = (maneuver || '').toUpperCase();
  const txt = (instruction || '').toLowerCase();
  if (m.includes('UTURN') || txt.includes('putar balik')) return <RotateCcw className={className} />;
  if (m.includes('LEFT') || txt.includes('belok kiri') || txt.includes('ke kiri')) {
    return <CornerUpLeft className={className} />;
  }
  if (m.includes('RIGHT') || txt.includes('belok kanan') || txt.includes('ke kanan')) {
    return <CornerUpRight className={className} />;
  }
  return <ArrowUp className={className} />;
}

interface RouteControllerProps {
  origin: {lat: number; lng: number};
  destination: {lat: number; lng: number; name: string} | null;
  travelMode: 'TWO_WHEELER' | 'DRIVING';
  onRouteComputed: (summary: RouteSummary | null) => void;
  onError: (msg: string | null) => void;
  onLoading: (loading: boolean) => void;
}

const RouteController: React.FC<RouteControllerProps> = ({
  origin,
  destination,
  travelMode,
  onRouteComputed,
  onError,
  onLoading,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);

  const originRef = useRef(origin);
  const destRef = useRef(destination);
  const onRouteRef = useRef(onRouteComputed);
  const onErrRef = useRef(onError);
  const onLoadRef = useRef(onLoading);

  useEffect(() => {
    originRef.current = origin;
    destRef.current = destination;
    onRouteRef.current = onRouteComputed;
    onErrRef.current = onError;
    onLoadRef.current = onLoading;
  });

  const originKey = serializeEndpoint(origin);
  const destKey = destination ? serializeEndpoint(destination) : '';

  useEffect(() => {
    if (!destKey || !destination) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      inFlightRef.current = null;
      onRouteRef.current(null);
      onErrRef.current(null);
      onLoadRef.current(false);
      return;
    }

    if (!routesLib || !map) return;

    const reqKey = `${originKey}->${destKey}:${travelMode}`;
    if (lastKeyRef.current === reqKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;

    const runCompute = async (modeToUse: 'TWO_WHEELER' | 'DRIVING') => {
      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current,
        destination: {lat: destRef.current!.lat, lng: destRef.current!.lng},
        travelMode: modeToUse as google.maps.TravelModeString,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };
      return routesLib.Route.computeRoutes(request);
    };

    const reusesInFlight = inFlightRef.current?.key === reqKey;
    const activePromise = reusesInFlight
      ? inFlightRef.current!.promise
      : (() => {
          polylinesRef.current.forEach((p) => p.setMap(null));
          polylinesRef.current = [];
          const p = runCompute(travelMode).catch((err) => {
            if (travelMode === 'TWO_WHEELER') {
              return runCompute('DRIVING');
            }
            throw err;
          });
          inFlightRef.current = {key: reqKey, promise: p};
          return p;
        })();

    onErrRef.current(null);
    onLoadRef.current(true);

    activePromise
      .then(({routes}) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) inFlightRef.current = null;
        lastKeyRef.current = reqKey;
        onLoadRef.current(false);

        if (!routes || routes.length === 0) {
          onRouteRef.current(null);
          onErrRef.current('Rute tidak ditemukan untuk tujuan tersebut.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#F59E0B',
            strokeWeight: 6,
            strokeOpacity: 0.92,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, {top: 90, right: 32, bottom: 160, left: 32});
        }

        const steps: RouteStep[] = [];
        const firstLeg = primaryRoute.legs?.[0];
        if (firstLeg?.steps) {
          for (const st of firstLeg.steps) {
            const rawStep = st as unknown as {
              instructions?: string;
              navigationInstruction?: {instructions?: string; maneuver?: string};
              endLocation?: unknown;
              end_location?: unknown;
            };
            const rawInstruction =
              rawStep.instructions ||
              rawStep.navigationInstruction?.instructions ||
              'Lanjutkan mengikuti jalur';
            const cleanText = rawInstruction.replace(/<[^>]*>/g, '').trim();
            const endCoord =
              extractLatLng(rawStep.endLocation) || extractLatLng(rawStep.end_location);
            steps.push({
              instruction: cleanText || 'Lanjutkan mengikuti jalur',
              distanceMeters: st.distanceMeters ?? 0,
              maneuver: rawStep.navigationInstruction?.maneuver,
              endLat: endCoord?.lat,
              endLng: endCoord?.lng,
            });
          }
        }

        const summary: RouteSummary = {
          destinationName: destRef.current?.name || 'Tujuan',
          destinationCoords: {lat: destRef.current!.lat, lng: destRef.current!.lng},
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          travelMode,
          steps,
        };
        onRouteRef.current(summary);

        const mins = Math.max(1, Math.round(summary.durationMillis / 60000));
        const km = (summary.distanceMeters / 1000).toFixed(1);
        speakIndonesian(
          `Rute ke ${summary.destinationName} ditemukan. Jarak ${km} kilometer, estimasi ${mins} menit.`
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) inFlightRef.current = null;
        lastKeyRef.current = reqKey;
        onLoadRef.current(false);
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Route calculation failed:', err);
        onErrRef.current('Gagal menghitung rute. Periksa koneksi atau coba tujuan lain.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const MapsInner: React.FC<MapsViewProps> = ({
  gps,
  activeRoute,
  onRouteChange,
  roomMembers,
  currentMemberId,
  onShareRoute,
  externalDestination,
  onConsumeExternalDestination,
  speedUnit = 'kmh',
  speedOffsetPercent = 0,
  defaultVoiceGuidance = true,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [searchInput, setSearchInput] = useState('');
  const [selectedDest, setSelectedDest] = useState<{lat: number; lng: number; name: string} | null>(
    activeRoute
      ? {
          lat: activeRoute.destinationCoords.lat,
          lng: activeRoute.destinationCoords.lng,
          name: activeRoute.destinationName,
        }
      : null
  );
  const [travelMode, setTravelMode] = useState<'TWO_WHEELER' | 'DRIVING'>('TWO_WHEELER');
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [nearbyResults, setNearbyResults] = useState<NearbyPlaceItem[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  // Live Turn-by-Turn Navigation Mode
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [voiceGuidance, setVoiceGuidance] = useState(defaultVoiceGuidance);
  useEffect(() => {
    setVoiceGuidance(defaultVoiceGuidance);
  }, [defaultVoiceGuidance]);
  const [showStepList, setShowStepList] = useState(false);
  const lastSpokenStepRef = useRef<number>(-1);
  const arrivedRef = useRef(false);

  const originMemo = useMemo(() => ({lat: gps.lat, lng: gps.lng}), [gps.lat, gps.lng]);

  const {suggestions, isLoading: acLoading, error: acError, retry, resetSession} =
    useAutocompleteSuggestions(searchInput, {
      language: 'id',
      region: 'ID',
      origin: originMemo,
    });

  useEffect(() => {
    if (externalDestination) {
      setSelectedDest(externalDestination);
      setNearbyResults([]);
      setActiveCategory(null);
      onConsumeExternalDestination?.();
    }
  }, [externalDestination, onConsumeExternalDestination]);

  const handleRecenter = useCallback(() => {
    if (!map) return;
    map.panTo({lat: gps.lat, lng: gps.lng});
    map.setZoom(15);
  }, [map, gps.lat, gps.lng]);

  const handleSuggestionSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        if (place.location) {
          setSelectedDest({
            lat: place.location.lat(),
            lng: place.location.lng(),
            name: place.displayName || suggestion.placePrediction.text.text,
          });
          setNearbyResults([]);
          setActiveCategory(null);
        }
        setSearchInput('');
        resetSession();
      } catch (err) {
        console.error('Place detail fetch error:', err);
        setRouteError('Gagal memuat detail lokasi.');
      }
    },
    [placesLib, resetSession]
  );

  const handleFreeSearch = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const q = searchInput.trim();
      if (!q || !placesLib) return;
      setActiveCategory(`Pencarian: ${q}`);
      setNearbyLoading(true);
      setRouteError(null);
      resetSession();
      try {
        const {places} = await placesLib.Place.searchByText({
          textQuery: q,
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          locationBias: {
            center: {lat: gps.lat, lng: gps.lng},
            radius: 15000,
          },
          maxResultCount: 8,
          language: 'id',
          region: 'id',
        });

        const mapped: NearbyPlaceItem[] = (places ?? [])
          .filter((p) => p.location)
          .map((p) => ({
            id: p.id || `${p.location!.lat()}_${p.location!.lng()}`,
            name: p.displayName || q,
            address: p.formattedAddress || '',
            lat: p.location!.lat(),
            lng: p.location!.lng(),
          }));

        if (mapped.length === 1) {
          setSelectedDest({
            lat: mapped[0].lat,
            lng: mapped[0].lng,
            name: mapped[0].name,
          });
          setNearbyResults([]);
          setActiveCategory(null);
          setSearchInput('');
        } else if (mapped.length > 1) {
          setNearbyResults(mapped);
        } else {
          setNearbyResults([]);
          setRouteError(`Lokasi "${q}" tidak ditemukan. Coba kata kunci lebih spesifik.`);
        }
      } catch (err) {
        console.error('Free text search failed:', err);
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setRouteError('Gagal mencari lokasi. Periksa koneksi atau coba lagi.');
      } finally {
        setNearbyLoading(false);
      }
    },
    [placesLib, searchInput, gps.lat, gps.lng, resetSession]
  );

  const handleQuickSearch = useCallback(
    async (label: string, queryText: string) => {
      if (!placesLib) return;
      setActiveCategory(label);
      setNearbyLoading(true);
      setRouteError(null);
      try {
        const {places} = await placesLib.Place.searchByText({
          textQuery: queryText,
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          locationBias: {
            center: {lat: gps.lat, lng: gps.lng},
            radius: 5000,
          },
          maxResultCount: 6,
          language: 'id',
          region: 'id',
        });

        const mapped: NearbyPlaceItem[] = (places ?? [])
          .filter((p) => p.location)
          .map((p) => ({
            id: p.id || `${p.location!.lat()}_${p.location!.lng()}`,
            name: p.displayName || label,
            address: p.formattedAddress || '',
            lat: p.location!.lat(),
            lng: p.location!.lng(),
          }));

        setNearbyResults(mapped);
        if (mapped.length === 0) {
          setRouteError(`Tidak ditemukan ${label.toLowerCase()} di sekitar lokasi.`);
        }
      } catch (err) {
        console.error('Nearby search failed:', err);
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setRouteError(`Gagal mencari ${label.toLowerCase()}.`);
      } finally {
        setNearbyLoading(false);
      }
    },
    [placesLib, gps.lat, gps.lng]
  );

  const handleClearRoute = () => {
    setSelectedDest(null);
    onRouteChange(null);
    setRouteError(null);
    setIsNavigating(false);
    setCurrentStepIndex(0);
    setShowStepList(false);
    lastSpokenStepRef.current = -1;
    arrivedRef.current = false;
  };

  // Reset turn index whenever a brand-new route destination is loaded
  useEffect(() => {
    setCurrentStepIndex(0);
    lastSpokenStepRef.current = -1;
    arrivedRef.current = false;
  }, [activeRoute?.destinationName, activeRoute?.distanceMeters]);

  const handleStartNavigation = () => {
    if (!activeRoute) return;
    setIsNavigating(true);
    setCurrentStepIndex(0);
    setShowStepList(false);
    arrivedRef.current = false;
    lastSpokenStepRef.current = 0;
    if (map) {
      map.panTo({lat: gps.lat, lng: gps.lng});
      map.setZoom(17);
    }
    const first = activeRoute.steps?.[0];
    if (voiceGuidance) {
      speakIndonesian(
        first
          ? `Memulai navigasi ke ${activeRoute.destinationName}. ${first.instruction}.`
          : `Memulai navigasi ke ${activeRoute.destinationName}.`
      );
    }
  };

  const handleStopNavigation = () => {
    setIsNavigating(false);
    setShowStepList(false);
    if (map) {
      map.setZoom(14);
    }
  };

  // Follow rider live GPS during active navigation
  useEffect(() => {
    if (!isNavigating || !map || !gps.hasFix) return;
    map.panTo({lat: gps.lat, lng: gps.lng});
  }, [isNavigating, map, gps.hasFix, gps.lat, gps.lng]);

  // Automatic arrival detection & turn step advancement
  useEffect(() => {
    if (!isNavigating || !activeRoute || !gps.hasFix) return;

    const destDist = haversineMeters(
      gps.lat,
      gps.lng,
      activeRoute.destinationCoords.lat,
      activeRoute.destinationCoords.lng
    );
    if (destDist < 50 && !arrivedRef.current) {
      arrivedRef.current = true;
      if (voiceGuidance) {
        speakIndonesian(`Anda telah tiba di ${activeRoute.destinationName}.`);
      }
      return;
    }

    const stepsList = activeRoute.steps;
    const step = stepsList[currentStepIndex];
    if (!step) return;

    if (step.endLat != null && step.endLng != null) {
      const distToTurn = haversineMeters(gps.lat, gps.lng, step.endLat, step.endLng);
      if (distToTurn < 45 && currentStepIndex < stepsList.length - 1) {
        setCurrentStepIndex((idx) => Math.min(stepsList.length - 1, idx + 1));
      }
    }
  }, [isNavigating, activeRoute, gps.hasFix, gps.lat, gps.lng, currentStepIndex, voiceGuidance]);

  // Speak new step aloud automatically when turn index advances
  useEffect(() => {
    if (!isNavigating || !activeRoute || !voiceGuidance) return;
    if (lastSpokenStepRef.current === currentStepIndex) return;
    const step = activeRoute.steps[currentStepIndex];
    if (!step) return;
    lastSpokenStepRef.current = currentStepIndex;
    const distLabel = formatStepDistance(step.distanceMeters);
    speakIndonesian(`Dalam ${distLabel}, ${step.instruction}.`, false);
  }, [isNavigating, activeRoute, currentStepIndex, voiceGuidance]);

  const otherRiders = useMemo(
    () =>
      roomMembers.filter(
        (m) => m.id !== currentMemberId && m.location && Number.isFinite(m.location.lat) && Number.isFinite(m.location.lng)
      ),
    [roomMembers, currentMemberId]
  );

  const steps = activeRoute?.steps ?? [];
  const activeStep = steps[currentStepIndex] ?? steps[0];
  const upcomingStep = steps[currentStepIndex + 1];
  const liveDistToTurn =
    gps.hasFix && activeStep && activeStep.endLat != null && activeStep.endLng != null
      ? haversineMeters(gps.lat, gps.lng, activeStep.endLat, activeStep.endLng)
      : activeStep?.distanceMeters ?? 0;

  const remainingMeters = activeRoute
    ? isNavigating && steps.length > 0
      ? Math.max(
          0,
          Math.round(
            steps.slice(currentStepIndex).reduce((acc, s) => acc + (s.distanceMeters || 0), 0)
          )
        )
      : activeRoute.distanceMeters
    : 0;

  const externalMapsUrl = selectedDest
    ? `https://www.google.com/maps/dir/?api=1&destination=${selectedDest.lat},${selectedDest.lng}&travelmode=two-wheeler`
    : null;

  return (
    <div className="w-full h-[calc(100vh-148px)] lg:h-[calc(100vh-48px)] min-h-[520px] flex flex-col gap-3">
      {/* Always-Visible Free Search Bar Above Map (hidden during active full turn-by-turn navigation) */}
      {!isNavigating && (
      <div className="relative z-30 flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <form
            onSubmit={(e) => void handleFreeSearch(e)}
            className="flex-1 flex items-center gap-2 bg-[#14171D] border border-white/15 focus-within:border-amber-500 rounded-2xl px-3 min-h-[54px] shadow-lg transition-colors"
          >
            <Search className="w-5 h-5 text-amber-400 shrink-0" />
            <input
              type="search"
              enterKeyHint="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Ketik bebas nama tempat, jalan, kota, atau kafe..."
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none min-h-[44px]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setNearbyResults([]);
                  setActiveCategory(null);
                  resetSession();
                }}
                aria-label="Hapus pencarian"
                className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!searchInput.trim() || nearbyLoading}
              className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0A0B0E] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {nearbyLoading ? 'Cari...' : 'Cari'}
            </button>
          </form>

          {/* Quick Nearby Shortcuts */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
            {[
              {label: 'SPBU', query: 'SPBU Pertamina terdekat', icon: Fuel},
              {label: 'Bengkel', query: 'Bengkel motor terdekat', icon: Wrench},
              {label: 'Kopi', query: 'Warkop atau kedai kopi terdekat', icon: Coffee},
              {label: 'Masjid', query: 'Masjid terdekat', icon: Compass},
            ].map(({label, query, icon: Icon}) => (
              <button
                key={label}
                type="button"
                onClick={() => void handleQuickSearch(label, query)}
                className={`min-h-[46px] px-3.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                  activeCategory === label
                    ? 'bg-amber-500 text-[#0A0B0E] border-amber-400'
                    : 'bg-[#14171D] text-slate-200 border-white/10 hover:bg-[#1C2029]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Autocomplete Suggestions Dropdown */}
        {(suggestions.length > 0 || acLoading || acError) && searchInput.trim() !== '' && (
          <div className="bg-[#14171D] border border-white/15 rounded-2xl overflow-hidden shadow-2xl max-h-60 overflow-y-auto">
            {acLoading && (
              <div className="px-4 py-3 text-xs text-slate-400">Mencari saran lokasi...</div>
            )}
            {acError && (
              <div className="px-4 py-3 text-xs text-slate-300 flex items-center justify-between gap-3">
                <span>Saran otomatis gagal dimuat. Tekan tombol <strong className="text-amber-400">Cari</strong> untuk mencari langsung.</span>
                <button
                  type="button"
                  onClick={retry}
                  className="text-amber-400 font-semibold underline whitespace-nowrap"
                >
                  Coba lagi
                </button>
              </div>
            )}
            {suggestions.map((sug) => {
              const pred = sug.placePrediction;
              if (!pred) return null;
              return (
                <button
                  key={pred.placeId || pred.text.text}
                  type="button"
                  onClick={() => void handleSuggestionSelect(sug)}
                  className="w-full text-left px-4 py-3 min-h-[52px] hover:bg-white/[0.06] border-b border-white/[0.06] last:border-b-0 transition-colors"
                >
                  <div className="text-sm font-medium text-white truncate">
                    {pred.mainText?.text || pred.text.text}
                  </div>
                  {pred.secondaryText?.text && (
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {pred.secondaryText.text}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Free-Text & Nearby Search Results */}
        {(nearbyLoading || nearbyResults.length > 0) && (
          <div className="bg-[#14171D] border border-white/15 rounded-2xl overflow-hidden shadow-2xl max-h-56 overflow-y-auto">
            <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
              <span className="truncate">{nearbyLoading ? 'Mencari lokasi...' : `Hasil ${activeCategory}`}</span>
              <button
                type="button"
                onClick={() => {
                  setNearbyResults([]);
                  setActiveCategory(null);
                }}
                className="text-slate-300 hover:text-white font-medium shrink-0 ml-2"
              >
                Tutup
              </button>
            </div>
            {nearbyResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedDest({lat: item.lat, lng: item.lng, name: item.name});
                  setNearbyResults([]);
                  setActiveCategory(null);
                  setSearchInput('');
                }}
                className="w-full text-left px-4 py-3 min-h-[52px] hover:bg-white/[0.06] border-b border-white/[0.06] last:border-b-0"
              >
                <div className="text-sm font-medium text-white truncate">{item.name}</div>
                <div className="text-xs text-slate-400 truncate">{item.address}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Live Interactive Google Map Container */}
      <div className="relative flex-1 min-h-[340px] w-full rounded-3xl overflow-hidden border border-white/[0.08] bg-[#14171D]">
        {/* Google Maps–style Top Turn-by-Turn Guidance Banner */}
        {isNavigating && activeRoute && (
          <div className="absolute top-3 left-3 right-3 z-30 rounded-2xl bg-emerald-600 text-white shadow-2xl border border-emerald-400/40 overflow-hidden max-w-2xl">
            <div className="p-3.5 sm:p-4 flex items-center gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-black/20 flex items-center justify-center shrink-0">
                <ManeuverIcon
                  maneuver={activeStep?.maneuver}
                  instruction={activeStep?.instruction}
                  isLast={currentStepIndex >= steps.length - 1 && steps.length > 0}
                  className="w-7 h-7 sm:w-8 sm:h-8 text-white"
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="font-telemetry text-xl sm:text-2xl font-bold leading-none">
                  {formatStepDistance(liveDistToTurn)}
                </div>
                <p className="font-display text-sm sm:text-base font-semibold leading-snug line-clamp-2 mt-1">
                  {activeStep ? activeStep.instruction : `Menuju ${activeRoute.destinationName}`}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setCurrentStepIndex((i) => Math.max(0, i - 1))}
                  disabled={currentStepIndex <= 0}
                  aria-label="Langkah sebelumnya"
                  className="w-9 h-9 rounded-xl bg-black/20 hover:bg-black/30 disabled:opacity-35 flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentStepIndex((i) => Math.min(Math.max(0, steps.length - 1), i + 1))}
                  disabled={currentStepIndex >= steps.length - 1}
                  aria-label="Langkah berikutnya"
                  className="w-9 h-9 rounded-xl bg-black/20 hover:bg-black/30 disabled:opacity-35 flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>

            {upcomingStep && (
              <div className="px-4 py-2 bg-emerald-700/90 text-emerald-50 text-xs flex items-center justify-between gap-2">
                <span className="truncate">Berikutnya: {upcomingStep.instruction}</span>
                <span className="font-telemetry opacity-85 shrink-0">
                  {currentStepIndex + 1}/{steps.length}
                </span>
              </div>
            )}
          </div>
        )}
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{lat: gps.lat, lng: gps.lng}}
          defaultZoom={14}
          gestureHandling="greedy"
          disableDefaultUI={true}
          colorScheme="DARK"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          className="w-full h-full"
        >
          {/* Rider Live GPS Marker with Heading Rotation */}
          <AdvancedMarker position={{lat: gps.lat, lng: gps.lng}} title="Posisi Anda">
            <div
              className="w-10 h-10 rounded-full bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center text-[#0A0B0E] transition-transform duration-200"
              style={{transform: `rotate(${gps.heading ?? 0}deg)`}}
            >
              <Navigation className="w-4 h-4 fill-current" />
            </div>
          </AdvancedMarker>

          {/* Other Room Riders Live Positions */}
          {otherRiders.map((rider) => (
            <AdvancedMarker
              key={rider.id}
              position={{lat: rider.location!.lat, lng: rider.location!.lng}}
              title={`${rider.name} (${rider.bike})`}
            >
              <div className="flex flex-col items-center">
                <div className="px-2.5 py-1 rounded-xl bg-[#0A0B0E]/92 border border-emerald-400 text-emerald-300 text-[11px] font-semibold shadow-lg whitespace-nowrap">
                  {rider.name}
                  {typeof rider.location?.speedKmh === 'number' && rider.location.speedKmh > 0
                    ? ` · ${computeDisplaySpeed(rider.location.speedKmh, speedUnit, 0)} ${speedUnitLabel(speedUnit)}`
                    : ''}
                </div>
                <div className="w-3.5 h-3.5 -mt-1 rounded-full bg-emerald-400 border-2 border-[#0A0B0E] shadow" />
              </div>
            </AdvancedMarker>
          ))}

          {/* Destination Marker */}
          {selectedDest && (
            <AdvancedMarker
              position={{lat: selectedDest.lat, lng: selectedDest.lng}}
              title={selectedDest.name}
            >
              <div className="px-3 py-1.5 rounded-xl bg-[#0A0B0E] border border-amber-400 text-amber-300 text-xs font-semibold shadow-xl whitespace-nowrap max-w-[180px] truncate">
                {selectedDest.name}
              </div>
            </AdvancedMarker>
          )}

          {/* Nearby Search Result Pins */}
          {nearbyResults.map((place) => (
            <AdvancedMarker
              key={place.id}
              position={{lat: place.lat, lng: place.lng}}
              title={place.name}
              onClick={() => {
                setSelectedDest({lat: place.lat, lng: place.lng, name: place.name});
                setNearbyResults([]);
                setActiveCategory(null);
                setSearchInput('');
              }}
            >
              <div className="w-7 h-7 rounded-full bg-sky-500 border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold cursor-pointer">
                +
              </div>
            </AdvancedMarker>
          ))}

          <RouteController
            origin={originMemo}
            destination={selectedDest}
            travelMode={travelMode}
            onRouteComputed={onRouteChange}
            onError={setRouteError}
            onLoading={setRouteLoading}
          />
        </GoogleMap>

        {/* Floating Right Side Controls (Riders Online, Speed & Recenter) */}
        <div className="absolute right-3 bottom-32 sm:bottom-28 z-20 flex flex-col items-end gap-2">
        {otherRiders.length > 0 && (
          <div className="bg-[#0A0B0E]/92 backdrop-blur-md border border-emerald-500/35 rounded-2xl px-3 py-1.5 text-emerald-300 text-[11px] font-semibold flex items-center gap-1.5 shadow-lg whitespace-nowrap">
            <Users className="w-3.5 h-3.5" />
            {otherRiders.length} teman di peta
          </div>
        )}
        <div className="bg-[#0A0B0E]/92 backdrop-blur-md border border-white/10 rounded-2xl px-4 py-2 text-center shadow-lg">
          <div className="font-telemetry text-2xl font-bold text-accent leading-none">
            {computeDisplaySpeed(gps.speedKmh, speedUnit, speedOffsetPercent)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">{speedUnitLabel(speedUnit)}</div>
        </div>
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Pusatkan ke lokasi saya"
          className="w-12 h-12 rounded-2xl bg-[#0A0B0E]/92 backdrop-blur-md border border-white/10 text-white hover:text-amber-400 flex items-center justify-center shadow-lg transition-colors"
        >
          <Crosshair className="w-5 h-5" />
        </button>
      </div>

      {/* Step-by-Step Full Directions Drawer */}
      {showStepList && activeRoute && (
        <div
          className={`absolute inset-x-3 z-30 bg-[#0D1016]/96 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-w-2xl ${
            isNavigating ? 'top-36 bottom-24' : 'top-3 bottom-36'
          }`}
        >
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <span className="font-display text-sm font-semibold text-white">
              Semua Petunjuk Arah ({steps.length})
            </span>
            <button
              type="button"
              onClick={() => setShowStepList(false)}
              className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center"
              aria-label="Tutup daftar belokan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
            {steps.map((st, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setCurrentStepIndex(idx);
                  setShowStepList(false);
                }}
                className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                  idx === currentStepIndex ? 'bg-emerald-500/15' : 'hover:bg-white/[0.05]'
                }`}
              >
                <ManeuverIcon
                  maneuver={st.maneuver}
                  instruction={st.instruction}
                  isLast={idx === steps.length - 1}
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    idx === currentStepIndex ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm text-white font-medium leading-snug">
                    {st.instruction}
                  </p>
                  <p className="text-[11px] font-telemetry text-slate-400 mt-0.5">
                    {formatStepDistance(st.distanceMeters)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Active Route Guidance Banner */}
      {(routeLoading || routeError || activeRoute) && (
        <div className="absolute bottom-3 left-3 right-3 z-20 bg-[#0A0B0E]/95 backdrop-blur-md border border-white/10 rounded-2xl p-3.5 sm:p-4 shadow-2xl max-w-2xl">
          {routeLoading && (
            <p className="text-sm text-amber-300">Menghitung rute terbaik untuk motor...</p>
          )}
          {routeError && !routeLoading && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-rose-300">{routeError}</p>
              <button
                type="button"
                onClick={() => setRouteError(null)}
                className="text-xs text-slate-300 underline whitespace-nowrap"
              >
                Tutup
              </button>
            </div>
          )}
          {activeRoute && !routeLoading && (
            <div className="flex flex-col gap-3">
              {!isNavigating && (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-amber-400 font-medium truncate">
                      {activeRoute.destinationName}
                    </p>
                    <p className="font-display text-base sm:text-lg font-semibold text-white leading-snug line-clamp-2 mt-0.5">
                      {activeStep ? activeStep.instruction : 'Ikuti jalur berwarna kuning menuju tujuan'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    aria-label="Hapus rute"
                    className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-xs font-telemetry text-slate-200">
                  <span>{formatStepDistance(remainingMeters)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{Math.max(1, Math.round(activeRoute.durationMillis / 60000))} mnt</span>
                  {!isNavigating && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          setTravelMode((m) => (m === 'TWO_WHEELER' ? 'DRIVING' : 'TWO_WHEELER'))
                        }
                        className="font-sans text-amber-400 underline"
                      >
                        {travelMode === 'TWO_WHEELER' ? 'Motor' : 'Mobil'}
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isNavigating ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setVoiceGuidance((v) => !v)}
                        aria-label={voiceGuidance ? 'Matikan suara panduan' : 'Nyalakan suara panduan'}
                        className="min-h-[42px] px-3 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {voiceGuidance ? (
                          <Volume2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <VolumeX className="w-4 h-4 text-slate-400" />
                        )}
                        Suara
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowStepList((v) => !v)}
                        className="min-h-[42px] px-3 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ListOrdered className="w-4 h-4 text-amber-400" />
                        Belokan
                      </button>
                      <button
                        type="button"
                        onClick={handleStopNavigation}
                        className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Selesai
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleStartNavigation}
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052E16] text-xs font-display font-bold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Navigation className="w-4 h-4 fill-current" />
                        Mulai Navigasi
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowStepList((v) => !v)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ListOrdered className="w-4 h-4 text-amber-400" />
                        Belokan
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareRoute(activeRoute)}
                        className="min-h-[44px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Share2 className="w-4 h-4" />
                        Bagikan
                      </button>
                      {externalMapsUrl && (
                        <a
                          href={externalMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          G.Maps
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
};

export const MapsView: React.FC<MapsViewProps> = (props) => {
  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="w-full max-w-3xl mx-auto bg-[#14171D] border border-white/[0.08] rounded-3xl p-8 text-center">
        <h2 className="font-display text-xl font-semibold text-white">Peta Belum Aktif</h2>
        <p className="text-sm text-slate-400 mt-2">
          Kunci Google Maps belum tersedia pada konfigurasi aplikasi.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} language="id" region="ID">
      <MapsInner {...props} />
    </APIProvider>
  );
};
