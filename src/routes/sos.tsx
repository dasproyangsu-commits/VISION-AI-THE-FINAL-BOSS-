import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowLeft, MapPin, Siren, Users, Zap, RefreshCw, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { useSos } from '@/components/sos-provider';
import { pageMeta } from '@/lib/visionaid';
import { locationMessage } from '@/lib/location';
import { SOS_HOLD_MS } from '@/lib/sos';

export const Route = createFileRoute('/sos')({
  head: () => pageMeta('SOS emergency', 'Share a one-time emergency location with devices signed into your account, with optional foreground movement monitoring.'),
  component: Sos,
});

function Sos() {
  const { user } = useAuth();
  const sos = useSos();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function release() { if (timer.current) clearTimeout(timer.current); timer.current = undefined; setHolding(false); }
  function hold() {
    if (!user || sos.busy || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => { timer.current = undefined; setHolding(false); void sos.trigger('manual'); }, SOS_HOLD_MS);
  }
  async function share(latitude: number, longitude: number, accuracy: number) {
    try {
      const text = locationMessage(latitude, longitude, accuracy);
      if (navigator.share) { await navigator.share({ title: 'VISIONAID-AI SOS', text }); setShareStatus('Share window closed. Delivery is not confirmed.'); }
      else { await navigator.clipboard.writeText(text); setShareStatus('Location copied. Nothing has been sent outside your account.'); }
    } catch { setShareStatus('Share cancelled or unavailable. Use the location link or call directly.'); }
  }
  return <VisionShell><div className="dashboard sos-page">
    <div className="sos-heading"><Button variant="ghost" asChild><Link to="/"><ArrowLeft />Back</Link></Button><h1>SOS EMERGENCY</h1></div>
    <p className="sos-intro">A helping hand, when it matters. Share your location with a parent or trusted person signed into the same account.</p>
    <div className="sos-activation">
      <Button variant="ghost" className="sos-hold" data-holding={holding} data-voice-exclude="true" disabled={!user || sos.busy} aria-label="Activate SOS" onPointerDown={event => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); hold(); }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onClick={event => { if (event.detail === 0) void sos.trigger('manual'); }}>
        <Siren aria-hidden="true" /><strong>SOS</strong><span>{sos.busy ? 'FINDING LOCATION…' : holding ? 'KEEP HOLDING…' : 'HOLD TO ACTIVATE'}</span>
      </Button>
      <p>Hold for 1 second to share an SOS location.</p>
      <p className="safety-note">For immediate danger, call local emergency services.</p>
      {!user && <Button variant="glow" className="h-12" asChild><Link to="/auth">Sign in to activate SOS</Link></Button>}
    </div>
    <div className="sos-methods">
      <div><Zap /><h2>Power press</h2><p>Native app only</p></div>
      <div data-active={sos.monitoring}><Activity /><h2>Sudden jerk</h2><p>{sos.monitoring ? 'Monitoring enabled' : 'Not enabled'}</p></div>
      <div><Siren /><h2>Manual</h2><p>Hold SOS button</p></div>
    </div>
    <section className="sos-monitor"><div><h2><Activity />Movement protection</h2><p role="status">{sos.sensorStatus}</p></div><Button data-voice-control="movement-monitoring" aria-pressed={sos.monitoring} variant={sos.monitoring ? 'outline' : 'glow'} className="h-12" disabled={!user || sos.busy} onClick={() => { if (sos.monitoring) sos.stopMonitoring(); else void sos.enableMonitoring(); }}>{sos.monitoring ? 'Stop monitoring' : 'Enable monitoring'}</Button></section>
    <p className="safety-note">Movement protection tries to start automatically when a signed-in user opens the app, subject to movement and location permission. Sudden movement can then save your current location while this app is visible. Movement can cause false alarms; it cannot confirm a fall or crash. Monitoring pauses when hidden or closed. {sos.autoStart ? 'Automatic startup is on.' : 'Your stop choice is remembered; automatic startup is off.'}</p>
    <p role="status" className="sos-status">{sos.status || shareStatus}</p>
    <section className="sos-account"><h2><Users />TRUSTED ACCOUNT</h2><p>{user ? user.email : 'No account signed in'}</p><p className="safety-note">A parent or trusted person must sign into this exact account and keep the app open to receive an in-app alert. This does not send email, SMS, emergency services, or closed-app notifications. Each alert contains a one-time location, not live tracking.</p></section>
    <section className="sos-history"><div className="sos-section-heading"><h2><MapPin />RECENT ALERTS</h2><Button variant="ghost" size="icon" title="Refresh alerts" aria-label="Refresh alerts" disabled={!user || sos.alerts.isFetching} onClick={() => void sos.alerts.refetch()}><RefreshCw /></Button></div>
      {!user ? <p className="safety-note">Sign in to see your account’s alerts.</p> : sos.alerts.isPending ? <p role="status">Loading alerts…</p> : sos.alerts.isError ? <p role="alert">Could not load alerts. Try refreshing.</p> : sos.alerts.data?.length === 0 ? <p className="safety-note">No alerts yet.</p> : <ul className="sos-alert-list">{sos.alerts.data?.map(alert => <li key={alert.id}><div><h3>{alert.trigger_type === 'jerk' ? 'Sudden jerk' : 'Manual SOS'}</h3><time dateTime={alert.created_at}>{new Date(alert.created_at).toLocaleString()}</time></div><a className="sos-map-link" href={`https://maps.google.com/?q=${alert.latitude},${alert.longitude}`} target="_blank" rel="noopener noreferrer"><MapPin />{alert.latitude.toFixed(4)}, {alert.longitude.toFixed(4)}</a><div className="sos-alert-bottom"><span>Accuracy ±{Math.round(alert.accuracy)} m · Receipt unconfirmed</span><Button variant="ghost" size="icon" title="Share this location" aria-label="Share this location" onClick={() => void share(alert.latitude, alert.longitude, alert.accuracy)}><Share2 /></Button></div></li>)}</ul>}
    </section>
  </div></VisionShell>;
}