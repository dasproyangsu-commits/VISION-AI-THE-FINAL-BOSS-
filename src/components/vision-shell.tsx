import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Eye, Home, ScanLine, Users, AudioLines, Settings, ArrowRight, ShieldCheck, Volume2, VolumeX, HeartHandshake, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useAuth } from './auth-provider';
import { supabase } from '@/integrations/supabase/client';
import { speak } from '@/lib/visionaid';
import { VisionEye } from './vision-eye';
import { GalaxyBackground } from './galaxy-background';
import { useTouchSound } from '@/hooks/use-touch-sound';

const nav = [{path: '/', name: 'Home', icon: Home}, {path: '/guidance', name: 'Live guidance', icon: ScanLine}, {path: '/known', name: 'Known objects', icon: Users}, {path: '/assistant', name: 'Voice assistant', icon: AudioLines}] as const;
export function VisionShell({children}: {children: ReactNode}) {
  const {user, loading} = useAuth();
  const location = useLocation();
  const { soundEnabled, toggleSound } = useTouchSound();
  const [welcome, setWelcome] = useState(false);
  useEffect(() => { if (!loading && !user && !localStorage.getItem('visionaid-intro')) setWelcome(true); }, [user, loading]);
  function dismiss() { localStorage.setItem('visionaid-intro', 'accepted'); setWelcome(false); }
  return <div className="app-scene">
    <GalaxyBackground />
    <a href="#main-content" className="sr-only focus:not-sr-only">Skip to main content</a>
    <header className="app-header">
      <Link to="/" className="brand" aria-label="VISIONAID-AI home"><span className="brand-mark"><Eye size={33} strokeWidth={1.4}/></span><span>VISIONAID<span className="text-gold">-AI</span><small>YOUR WORLD, WITHIN REACH</small></span></Link>
      <nav aria-label="Main navigation" className="desktop-nav">{nav.map(n => <Button key={n.path} variant="nav" data-active={location.pathname === n.path} asChild><Link to={n.path}>{n.name}</Link></Button>)}</nav>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" data-touch-sound-toggle aria-label={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} title={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} aria-pressed={soundEnabled} onClick={toggleSound}>{soundEnabled ? <Volume2 size={19}/> : <VolumeX size={19}/>}</Button>
        <Button variant="ghost" size="icon" asChild title="Settings"><Link to="/settings" aria-label="Settings"><Settings size={19}/></Link></Button>
        {user ? <Button variant="ghost" size="icon" title="Sign out" aria-label="Sign out" onClick={() => void supabase.auth.signOut()}><LogOut/></Button> : <Button variant="outline" size="sm" asChild><Link to="/auth">Sign in</Link></Button>}
      </div>
    </header>
    <main id="main-content">{children}</main>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(n => <Button key={n.path} variant="nav" data-active={location.pathname === n.path} asChild><Link to={n.path}><n.icon/><span>{n.name}</span></Link></Button>)}<Button variant="nav" data-active={location.pathname === '/sos'} asChild><Link to="/sos"><HeartHandshake/><span>SOS</span></Link></Button></nav>
    <Dialog open={welcome} onOpenChange={(open) => { if (!open) dismiss(); }}><DialogContent className="modal-panel text-center"><DialogTitle className="font-display text-2xl">Welcome to VISIONAID-AI</DialogTitle><DialogDescription>Your world, within reach.</DialogDescription><VisionEye/>
      <ul className="grid gap-4 text-left text-sm text-muted-foreground"><li className="flex gap-3"><ScanLine className="shrink-0 text-gold"/>Explore surroundings and read text aloud.</li><li className="flex gap-3"><Users className="shrink-0 text-gold"/>Keep a private library of familiar objects and people.</li><li className="flex gap-3"><ShieldCheck className="shrink-0 text-gold"/>Camera frames are sent to AI only when you request analysis. Saved photos stay private. AI can make mistakes; never rely on it for safe navigation.</li></ul>
      <Button variant="ghost" onClick={() => speak('Welcome to VISIONAID AI. Explore surroundings, read text aloud, and save familiar objects. Camera images are sent to AI when requested. Your saved photos stay private. AI can make mistakes. Never rely on it for safe navigation.')}><Volume2/>Read aloud</Button>
      <Button variant="glow" className="h-12 continue-glow" onClick={() => {navigator.vibrate?.(40); dismiss();}} asChild><Link to="/auth">Continue<ArrowRight/></Link></Button><Button variant="link" className="text-muted-foreground" onClick={dismiss}>Explore first</Button><Link to="/privacy" onClick={dismiss} className="text-xs text-muted-foreground underline">Privacy & safety</Link>
    </DialogContent></Dialog>
  </div>;
}