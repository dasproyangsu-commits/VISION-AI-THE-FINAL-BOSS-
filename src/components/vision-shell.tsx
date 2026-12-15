import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Home, ScanLine, Users, AudioLines, Settings, Volume2, VolumeX, HeartHandshake, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from './auth-provider';
import { supabase } from '@/integrations/supabase/client';
import { WelcomeScreen } from './welcome-screen';
import { GalaxyBackground } from './galaxy-background';
import { useTouchSound } from '@/hooks/use-touch-sound';

const nav = [{path: '/', name: 'Home', icon: Home}, {path: '/guidance', name: 'Live guidance', icon: ScanLine}, {path: '/known', name: 'Known objects', icon: Users}, {path: '/assistant', name: 'Voice assistant', icon: AudioLines}] as const;
export function VisionShell({children}: {children: ReactNode}) {
  const {user} = useAuth();
  const location = useLocation();
  const { soundEnabled, toggleSound } = useTouchSound();
  const [welcome, setWelcome] = useState(location.pathname === '/');
  useEffect(() => {
    try { setWelcome(location.pathname === '/' && localStorage.getItem('visionaid-fullscreen-intro') !== 'accepted'); }
    catch { setWelcome(location.pathname === '/'); }
  }, [location.pathname]);
  function dismiss() {
    try { localStorage.setItem('visionaid-fullscreen-intro', 'accepted'); } catch { /* Continue even if storage is unavailable. */ }
    setWelcome(false);
  }
  if (welcome) return <WelcomeScreen signedIn={Boolean(user)} soundEnabled={soundEnabled} toggleSound={toggleSound} onContinue={dismiss} />;
  return <div className="app-scene">
    <GalaxyBackground />
    <a href="#main-content" className="sr-only focus:not-sr-only">Skip to main content</a>
    <header className="app-header">
      <Link to="/" className="brand" aria-label="VISIONAID-AI home"><span className="brand-mark"><img src="/visionaid-eye.svg" alt="" width="33" height="33"/></span><span>VISIONAID<span className="text-gold">-AI</span><small>YOUR WORLD, WITHIN REACH</small></span></Link>
      <nav aria-label="Main navigation" className="desktop-nav">{nav.map(n => <Button key={n.path} variant="nav" data-active={location.pathname === n.path} asChild><Link to={n.path}>{n.name}</Link></Button>)}</nav>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" data-touch-sound-toggle data-voice-control="touch-sounds" aria-label={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} title={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} aria-pressed={soundEnabled} onClick={toggleSound}>{soundEnabled ? <Volume2 size={19}/> : <VolumeX size={19}/>}</Button>
        <Button variant="ghost" size="icon" asChild title="Settings"><Link to="/settings" aria-label="Settings"><Settings size={19}/></Link></Button>
        {user ? <Button variant="ghost" size="icon" title="Sign out" aria-label="Sign out" onClick={() => void supabase.auth.signOut()}><LogOut/></Button> : <Button variant="outline" size="sm" asChild><Link to="/auth">Sign in</Link></Button>}
      </div>
    </header>
    <main id="main-content">{children}</main>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(n => <Button key={n.path} variant="nav" data-active={location.pathname === n.path} asChild><Link to={n.path}><n.icon/><span>{n.name}</span></Link></Button>)}<Button variant="nav" data-active={location.pathname === '/sos'} asChild><Link to="/sos"><HeartHandshake/><span>SOS</span></Link></Button></nav>
  </div>;
}