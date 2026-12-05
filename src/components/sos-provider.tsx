import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Siren, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from './auth-provider';
import { supabase } from '@/integrations/supabase/client';
import { getSosAlerts, createSosAlert } from '@/lib/sos.functions';
import { canTriggerSos, isSuddenJerk, shouldAutoStartMonitoring, SOS_AUTO_MONITOR_KEY } from '@/lib/sos';

function deviceLocation(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is unavailable on this device.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Location could not be found. Allow location access and try again, or call someone directly.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

function useSosState() {
  const { user } = useAuth();
  const client = useQueryClient();
  const load = useServerFn(getSosAlerts);
  const save = useServerFn(createSosAlert);
  const alerts = useQuery({ queryKey: ['sos-alerts', user?.id], queryFn: () => load(), enabled: Boolean(user), staleTime: 10000 });
  const mutation = useMutation({ mutationFn: save, onSuccess: () => client.invalidateQueries({ queryKey: ['sos-alerts', user?.id] }) });
  const saveAlert = mutation.mutateAsync;
  const [monitoring, setMonitoring] = useState(false);
  const [autoStart, setAutoStart] = useState(true);
  const [sensorStatus, setSensorStatus] = useState('Movement monitoring is off');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [incoming, setIncoming] = useState(false);
  const inFlight = useRef(false);
  const lastTrigger = useRef(-Infinity);
  const mounted = useRef(true);
  const generation = useRef(0);
  const activeUser = useRef(user?.id);
  const autoAttempted = useRef<string | null>(null);
  activeUser.current = user?.id;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current += 1; }; }, []);
  useEffect(() => { setMonitoring(false); generation.current += 1; setStatus(''); setIncoming(false); lastTrigger.current = -Infinity; autoAttempted.current = null; }, [user?.id]);

  const trigger = useCallback(async (type: 'manual' | 'jerk') => {
    if (!user || inFlight.current) return;
    const now = performance.now();
    if (type === 'jerk' && !canTriggerSos(now, lastTrigger.current)) return;
    const owner = user.id;
    inFlight.current = true; setBusy(true); setStatus('Finding your location…');
    lastTrigger.current = now;
    try {
      const location = await deviceLocation();
      if (!mounted.current || activeUser.current !== owner) return;
      await saveAlert({ data: { id: crypto.randomUUID(), trigger_type: type, latitude: location.coords.latitude, longitude: location.coords.longitude, accuracy: location.coords.accuracy } });
      if (mounted.current && activeUser.current === owner) setStatus('SOS saved to your account. Open devices signed into this account can see it. Receipt is not confirmed.');
    } catch (error) {
      if (mounted.current && activeUser.current === owner) setStatus(error instanceof Error ? error.message : 'The alert was not saved. Contact someone directly.');
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }, [user, saveAlert]);

  const enableMonitoring = useCallback(async (automatic = false) => {
    if (!user || monitoring) return;
    if (!automatic) {
      setAutoStart(true);
      try { localStorage.setItem(SOS_AUTO_MONITOR_KEY, 'on'); } catch { /* Monitoring still works when storage is unavailable. */ }
    }
    const currentGeneration = ++generation.current;
    setSensorStatus(automatic ? 'Starting automatic movement protection…' : 'Requesting movement and location access…');
    try {
      if (!('DeviceMotionEvent' in window)) throw new Error('Movement sensors are unavailable. Use the manual SOS button.');
      const motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
      if (automatic && motion.requestPermission) throw new Error('Automatic SOS needs your permission. Select Enable monitoring to allow movement and location access.');
      if (motion.requestPermission && await motion.requestPermission() !== 'granted') throw new Error('Movement access was denied. Use the manual SOS button.');
      await deviceLocation();
      if (mounted.current && generation.current === currentGeneration) { setMonitoring(true); setSensorStatus('Waiting for movement sensor'); setStatus('Automatic movement protection is on while this app is visible.'); }
    } catch (error) { if (mounted.current && generation.current === currentGeneration) { setSensorStatus('Automatic movement protection is not active'); setStatus(error instanceof Error ? error.message : 'Could not enable movement monitoring.'); } }
  }, [monitoring, user]);

  useEffect(() => {
    if (!user || monitoring || autoAttempted.current === user.id) return;
    let preference: string | null = null;
    try { preference = localStorage.getItem(SOS_AUTO_MONITOR_KEY); } catch { /* Use the automatic default when storage is unavailable. */ }
    const allowed = shouldAutoStartMonitoring(preference);
    setAutoStart(allowed);
    if (!allowed) return;
    autoAttempted.current = user.id;
    void enableMonitoring(true);
  }, [enableMonitoring, monitoring, user]);

  function stopMonitoring() {
    generation.current += 1;
    setMonitoring(false);
    setAutoStart(false);
    setSensorStatus('Movement monitoring is off. Automatic startup is disabled.');
    try { localStorage.setItem(SOS_AUTO_MONITOR_KEY, 'off'); } catch { /* The current session still stops monitoring. */ }
  }

  useEffect(() => {
    if (!monitoring) return;
    let lastGravity: { x: number; y: number; z: number } | undefined;
    let lastSample = 0;
    const startedAt = performance.now();
    const health = window.setInterval(() => {
      if (document.visibilityState === 'visible' && performance.now() - lastSample > 5000) setSensorStatus('No sensor readings — use manual SOS');
    }, 5000);
    function motion(event: DeviceMotionEvent) {
      if (document.visibilityState !== 'visible') return;
      const now = performance.now();
      lastSample = now; setSensorStatus('Movement monitoring active');
      let acceleration = event.acceleration;
      if (!acceleration || acceleration.x === null || acceleration.y === null || acceleration.z === null) {
        const gravity = event.accelerationIncludingGravity;
        if (!gravity || gravity.x === null || gravity.y === null || gravity.z === null) return;
        acceleration = lastGravity ? { x: gravity.x - lastGravity.x, y: gravity.y - lastGravity.y, z: gravity.z - lastGravity.z } : null;
        lastGravity = { x: gravity.x, y: gravity.y, z: gravity.z };
      }
      if (now - startedAt > 2000 && isSuddenJerk(acceleration)) void trigger('jerk');
    }
    function visibility() { lastGravity = undefined; setSensorStatus(document.visibilityState === 'hidden' ? 'Paused while app is hidden' : 'Waiting for movement sensor'); }
    window.addEventListener('devicemotion', motion);
    document.addEventListener('visibilitychange', visibility);
    return () => { window.clearInterval(health); window.removeEventListener('devicemotion', motion); document.removeEventListener('visibilitychange', visibility); };
  }, [monitoring, trigger]);

  useEffect(() => {
    if (!user) return;
    const key = ['sos-alerts', user.id];
    let subscribed = false;
    const channel = supabase.channel(`sos-${user.id}-${crypto.randomUUID()}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sos_alerts', filter: `user_id=eq.${user.id}` }, () => {
      void client.invalidateQueries({ queryKey: key }); setIncoming(true);
    }).subscribe(state => {
      if (state === 'SUBSCRIBED') {
        const cached = client.getQueryState(key);
        if (subscribed || (cached && cached.fetchStatus !== 'fetching' && Date.now() - cached.dataUpdatedAt > 10000)) void client.invalidateQueries({ queryKey: key });
        subscribed = true;
      }
    });
    return () => { void supabase.removeChannel(channel); };
  }, [user, client]);

  return { alerts, monitoring, autoStart, sensorStatus, status, busy, trigger, enableMonitoring, stopMonitoring, incoming, dismissIncoming: () => setIncoming(false) };
}

type SosState = ReturnType<typeof useSosState>;
const SosContext = createContext<SosState | null>(null);
export function SosProvider({ children }: { children: ReactNode }) {
  const state = useSosState();
  return <SosContext.Provider value={state}>{children}{state.incoming && <aside className="sos-notification" role="alert"><Siren aria-hidden="true" /><Link to="/sos" onClick={state.dismissIncoming}>New SOS alert — view location</Link><Button variant="ghost" size="icon" aria-label="Dismiss SOS notification" onClick={state.dismissIncoming}><X /></Button></aside>}</SosContext.Provider>;
}
export function useSos() {
  const context = useContext(SosContext);
  if (!context) throw new Error('SOS controls need the SOS provider.');
  return context;
}