import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Usb, UserRound, Save, Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { usePersonal } from '@/hooks/use-personal';
import { useDistanceSensors } from '@/components/distance-sensor-provider';
import { formatDistance, summarizeSensorReadings } from '@/lib/distance-sensors';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/settings')({
  head: () => pageMeta('Settings', 'Manage profile preferences and connected distance sensor setup.'),
  component: Settings,
});

interface InstallEvent extends Event {prompt: () => Promise<void>; userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;}

function ProfileForm({profile}: {profile: Tables<'profiles'>}) {
  const [name, setName] = useState(profile.display_name);
  const [spoken, setSpoken] = useState(profile.spoken_feedback);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const {error} = await supabase.from('profiles').update({display_name: name.trim(), spoken_feedback: spoken}).eq('id', profile.id).select('id').single();
      if (error) throw error;
      await client.invalidateQueries({queryKey: ['personal']});
      toast.success('Profile saved.');
    } catch {toast.error('Your profile could not be saved. Please try again.');}
    finally {setBusy(false);}
  }
  return <form className="form-stack max-w-xl" onSubmit={save}><label className="field">Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={100} required autoComplete="name"/></label><label className="flex items-center justify-between gap-4 text-sm">Automatic spoken feedback<Switch data-voice-control="spoken-feedback" aria-label="Automatic spoken feedback" checked={spoken} onCheckedChange={setSpoken}/></label><Button variant="glow" className="h-12 w-fit" disabled={busy}><Save/>{busy ? 'Saving…' : 'Save profile'}</Button></form>;
}

function Settings() {
  const {user} = useAuth();
  const personal = usePersonal();
  const sensors = useDistanceSensors();
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState('');
  const [diagnosticsNow, setDiagnosticsNow] = useState(Date.now());
  const sensorDiagnostics = summarizeSensorReadings(sensors.recentReadings, diagnosticsNow);
  useEffect(() => {
    setInstalled(window.matchMedia('(display-mode: standalone)').matches);
    const available = (e: Event) => {e.preventDefault();setInstall(e as InstallEvent);};
    const complete = () => {setInstalled(true);setInstall(null);};
    window.addEventListener('beforeinstallprompt', available); window.addEventListener('appinstalled', complete);
    return () => {window.removeEventListener('beforeinstallprompt', available);window.removeEventListener('appinstalled', complete);};
  }, []);
  useEffect(() => {
    if (!sensors.connected) return;
    const timer = window.setInterval(() => setDiagnosticsNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [sensors.connected]);
  async function installApp() {
    if (!install) {setInstallMessage('Use your browser’s Add to Home Screen option if available.');return;}
    try {await install.prompt();const result = await install.userChoice;setInstallMessage(result.outcome === 'accepted' ? 'Installation requested.' : 'Installation cancelled.');setInstall(null);}catch {setInstallMessage('Installation is unavailable in this browser.');}
  }
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">DEVICE & PROFILE</span>
        <h1 className="page-heading">Settings.</h1>
        <div className="section-heading"><h2>Personal profile</h2></div>
        {user ? personal.isPending ? <p role="status">Loading your profile…</p> : personal.data ? <ProfileForm key={user.id} profile={personal.data.profile}/> : <div className="empty-state"><p>Your profile could not be loaded.</p><Button variant="outline" onClick={() => void personal.refetch()}>Try again</Button></div> : <div className="empty-state"><UserRound/><h2>Your own space.</h2><Button variant="glow" asChild><Link to="/auth">Sign in to manage your profile</Link></Button></div>}
        <div className="section-heading"><h2>On your home screen</h2></div><Button variant="outline" className="h-12" disabled={installed} onClick={() => void installApp()}><Download/>{installed ? 'App installed' : 'Add to home screen'}</Button><p role="status" className="safety-note">{installMessage}</p>
        <div className="section-heading"><h2 id="distance-sensors-heading">Distance sensors</h2></div>
        <section className="sensor-panel" data-connected={sensors.connected} aria-labelledby="distance-sensors-heading">
          <div className="sensor-panel-heading">
            <div><Usb aria-hidden="true" /><div><h3>Arduino three-sensor system</h3><p>USB serial · 9600 baud · Left, centre and right</p></div></div>
            <Button variant={sensors.connected ? 'outline' : 'glow'} className="h-12" data-voice-control="distance-sensors" aria-pressed={sensors.connected} disabled={sensors.support !== 'supported' || sensors.connecting} onClick={() => void (sensors.connected ? sensors.disconnect() : sensors.connect())}>
              <Usb />{sensors.connecting ? 'Opening USB chooser…' : sensors.connected ? 'Disconnect sensors' : 'Connect distance sensors'}
            </Button>
          </div>
          <div className="sensor-readings" aria-label="Latest distance readings">
            {(['left', 'center', 'right'] as const).map(side => <div className="sensor-reading" key={side}><span>{side === 'center' ? 'Centre' : side}</span><strong>{formatDistance(sensors.reading?.[side])}</strong></div>)}
          </div>
          <p role="status" aria-live="polite">{sensors.status}</p>
          {sensors.reading && <p>Last reading {new Date(sensors.reading.receivedAt).toLocaleTimeString()}. Distances are in centimetres; “No object” means that sensor did not return a valid reading.</p>}
          {sensors.connected && <div>
            <p>{sensorDiagnostics.isStale ? 'Readings are delayed or stopped. Check the USB connection and Arduino sketch.' : `Live stream: ${sensorDiagnostics.readingsPerSecond} readings/second · ${sensorDiagnostics.sampleCount} recent samples`}</p>
            {(['left', 'center', 'right'] as const).map(side => {
              const stats = sensorDiagnostics.sensors[side];
              return <p key={side}>{side === 'center' ? 'Centre' : side}: object detected in {stats.detectionPercent}% of readings ({stats.detectedCount}/{sensorDiagnostics.sampleCount}); range {stats.minimumCm === null ? '—' : `${stats.minimumCm}–${stats.maximumCm} cm`}, average {stats.averageCm === null ? '—' : `${stats.averageCm} cm`}.</p>;
            })}
            <p>Recent response rate is a connectivity indicator only; it does not calibrate sensor accuracy.</p>
          </div>}
          <p>Upload the supplied three-sensor sketch, connect the Arduino by USB, then select its serial device. Keep other serial monitor apps closed. These readings are informational only: they do not confirm a safe route, identify obstacles, measure approach speed, or trigger SOS.</p>
        </section>
        <div className="section-heading"><h2>Privacy & safety</h2></div><Button variant="ghost" asChild><Link to="/privacy"><ShieldCheck/>Privacy & safety</Link></Button>
      </div>
    </VisionShell>
  );
}
