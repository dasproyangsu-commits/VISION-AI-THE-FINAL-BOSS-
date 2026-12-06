import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, ArrowUpRight, ScanLine, Users, AudioLines, Usb, ShieldCheck, HeartHandshake, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { VisionEye } from '@/components/vision-eye';
import { useAuth } from '@/components/auth-provider';
import { usePersonal } from '@/hooks/use-personal';
import { useDistanceSensors } from '@/components/distance-sensor-provider';
import { formatDistance } from '@/lib/distance-sensors';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/')({head: () => pageMeta('Home', 'Your everyday companion for visual assistance, familiar objects, and spoken answers.'), component: Index});
function Index() {
 const {user} = useAuth();
 const personal = usePersonal();
 const sensors = useDistanceSensors();
 const sensorSummary = sensors.reading
  ? `Left ${formatDistance(sensors.reading.left)} · Centre ${formatDistance(sensors.reading.center)} · Right ${formatDistance(sensors.reading.right)}`
  : sensors.connected ? 'Arduino connected · waiting for readings' : sensors.support === 'unsupported' ? 'USB sensors unsupported on this device' : 'Distance sensors not connected';
 const fullName = personal.data?.profile.display_name ?? (typeof user?.user_metadata['display_name'] === 'string' ? user.user_metadata['display_name'] : '');
 const name = fullName.split(' ')[0];
 return <VisionShell><div className="dashboard">
  <section className="welcome"><div><span className="eyebrow">YOUR EVERYDAY COMPANION</span><h1>Hello{name ? `, ${name}` : ', explorer'}<span className="text-gold">.</span></h1><p>A little support. A little more independence.</p></div><div className="status-pill"><span className="status-dot"/><span className="status-label">Ready when you are</span></div></section>
  <section className="guidance-band"><div className="guidance-copy"><span className="eyebrow flex items-center gap-2"><Sparkles size={13}/>A NEW PERSPECTIVE</span><h2>Your world.<br/>A clearer connection.</h2><p>Explore what’s around you, hear the words in front of you, and make the everyday feel more familiar.</p><Button variant="glow" className="start-guidance" asChild><Link to="/guidance"><ScanLine size={19}/>Start live guidance<ArrowRight className="ml-6"/></Link></Button></div><VisionEye/></section>
  <div className="section-heading"><h2>Made for your everyday</h2></div>
  <section className="feature-grid" aria-label="Assistance options">
   <Button variant="feature" asChild><Link to="/guidance"><span className="feature-icon"><ScanLine/></span><ArrowUpRight className="corner-arrow"/><h3>Live guidance</h3><p>A spoken perspective on your surroundings, objects, and printed text.</p><span className="feature-bottom"><span>SEE BEYOND THE SCREEN</span><ArrowRight/></span></Link></Button>
   <Button variant="feature" asChild><Link to="/known"><span className="feature-icon"><Users/></span><ArrowUpRight className="corner-arrow"/><h3>Known objects & people</h3><p>Your familiar faces and everyday things, saved with a name that matters.</p><span className="feature-bottom"><span>YOUR PERSONAL LIBRARY</span><ArrowRight/></span></Link></Button>
   <Button variant="feature" asChild><Link to="/assistant"><span className="feature-icon"><AudioLines/></span><ArrowUpRight className="corner-arrow"/><h3>Your voice assistant</h3><p>Ask a question. Save a preference. Make your assistant a little more you.</p><span className="feature-bottom"><span>HERE TO LISTEN</span><ArrowRight/></span></Link></Button>
  </section>
  <section className="utility-band"><div className="flex items-center gap-3"><Usb className="text-gold" size={22}/><p><strong>A little extra awareness</strong>{sensorSummary}</p></div><Button variant="ghost" asChild><Link to="/settings">Device settings<ArrowRight/></Link></Button></section>
  <section className="utility-band !border-0 !mt-0"><div className="flex items-center gap-3"><HeartHandshake className="text-destructive" size={23}/><p><strong>A helping hand, when it matters</strong>Keep your emergency options close.</p></div><Button variant="outline" asChild><Link to="/sos">SOS<ArrowUpRight/></Link></Button></section>
  <footer className="app-footer"><span className="flex items-center gap-2"><ShieldCheck size={13}/>Your privacy comes first. Always.</span><Link to="/privacy" className="underline underline-offset-4">Privacy & safety</Link><span>VISIONAID-AI · A world within reach</span></footer>
 </div></VisionShell>;
}
