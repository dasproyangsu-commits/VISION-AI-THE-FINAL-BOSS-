import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { HeartHandshake, MapPin, Share2, Copy, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { pageMeta } from '@/lib/visionaid';
import { locationMessage } from '@/lib/location';

export const Route = createFileRoute('/sos')({
  head: () => pageMeta('SOS', 'Emergency alert setup and caregiver location sharing information.'),
  component: Sos,
});

function Sos() {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('');
  function locate() {
    setMessage('');setStatus('');
    if (!navigator.geolocation) {setStatus('Location is not supported on this device.');return;}
    setBusy(true);
    navigator.geolocation.getCurrentPosition(position => {
      setMessage(locationMessage(position.coords.latitude, position.coords.longitude, position.coords.accuracy));setStatus('Location ready. Nothing has been sent.');setBusy(false);
    }, error => {setStatus(error.code === 1 ? 'Location access was denied. Allow access in browser settings.' : 'Your location could not be found. Try again outdoors or contact someone directly.');setBusy(false);}, {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  }
  async function share() {
    if (!message) return;
    try {
      if (navigator.share) {await navigator.share({title: 'VISIONAID-AI — I need help', text: message});setStatus('Share window closed. Delivery is not confirmed.');}
      else {await navigator.clipboard.writeText(message);setStatus('Location copied. Nothing has been sent.');}
    } catch (e) {setStatus(e instanceof DOMException && e.name === 'AbortError' ? 'Sharing cancelled. Nothing has been sent.' : 'Could not share. You can copy the message below.');}
  }
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">EMERGENCY SUPPORT</span>
        <h1 className="page-heading">SOS.</h1>
        <p className="page-description">If you need immediate help, call local emergency services directly. This app does not automatically send emergency alerts.</p>
        <div className="section-heading"><h2>Share where you are</h2></div>
        <div className="flex flex-wrap gap-3"><Button variant="glow" className="h-12" disabled={busy} onClick={locate}><MapPin/>{busy ? 'Finding location…' : message ? 'Refresh my location' : 'Get my location'}</Button><Button variant="outline" className="h-12" disabled={!message} onClick={() => void share()}><Share2/>Share location</Button></div>
        <p role="status" className="safety-note">{status}</p>
        {message && <div className="form-stack max-w-2xl mt-6"><label className="field">Help message<textarea value={message} readOnly/></label><Button variant="outline" className="w-fit h-12" onClick={async () => {try {await navigator.clipboard.writeText(message);setStatus('Message copied. Nothing has been sent.');}catch {setStatus('Copy is unavailable. Select and copy the help message.');}}}><Copy/>Copy message</Button><label className="field">Caregiver phone number<input type="tel" autoComplete="tel" value={phone} maxLength={30} onChange={e => setPhone(e.target.value)} placeholder="Phone number"/></label>{/^[+\d ()-]{3,30}$/.test(phone) && <Button variant="outline" className="h-12 w-fit" asChild><a href={`sms:${phone.replace(/[^+\d]/g, '')}?body=${encodeURIComponent(message)}`}><MessageCircle/>Open text message</a></Button>}</div>}
        <div className="utility-band"><HeartHandshake className="text-gold shrink-0"/><p><strong>No automatic alerts are active</strong>This shares a one-time location, not live tracking. Caregiver push notifications, long power-button presses and background fall detection require a native phone app and separate notification setup.</p></div>
        <Button variant="ghost" className="mt-6" asChild><Link to="/">Back to home</Link></Button>
      </div>
    </VisionShell>
  );
}