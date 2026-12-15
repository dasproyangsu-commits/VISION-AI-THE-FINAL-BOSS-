import { Link } from '@tanstack/react-router';
import { ArrowRight, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GalaxyBackground } from './galaxy-background';
import { speak } from '@/lib/visionaid';

type WelcomeScreenProps = {
  signedIn: boolean;
  soundEnabled: boolean;
  toggleSound: () => void;
  onContinue: () => void;
};

export function WelcomeScreen({ signedIn, soundEnabled, toggleSound, onContinue }: WelcomeScreenProps) {
  return <div className="app-scene welcome-scene">
    <GalaxyBackground />
    <header className="welcome-top">
      <span className="eyebrow">A world within reach</span>
      <Button variant="ghost" size="icon" className="welcome-sound" data-touch-sound-toggle data-voice-control="touch-sounds" aria-label={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} title={soundEnabled ? 'Mute touch sounds' : 'Enable touch sounds'} aria-pressed={soundEnabled} onClick={toggleSound}>
        {soundEnabled ? <Volume2 /> : <VolumeX />}
      </Button>
    </header>
    <main id="main-content" className="welcome-content" aria-labelledby="welcome-title">
      <p className="welcome-kicker">Welcome to</p>
      <img id="welcome-title" src="/visionaid-logo.svg" alt="Vision Aid AI" style={{ width: "min(100%, 340px)", height: "auto", display: "block", margin: "0 auto" }} />
      <h2>Your world,<br /><span className="text-gold">within reach.</span></h2>
      <p className="welcome-tagline">A little support. A little more independence.</p>
    </main>
    <footer className="welcome-bottom">
      <div className="welcome-privacy"><ShieldCheck aria-hidden="true" /><div><strong>Your privacy comes first.</strong><p>Camera analysis only when guidance is active or requested. AI can make mistakes; never rely on it for safe navigation.</p></div></div>
      <Button variant="glow" className="welcome-continue" data-voice-control="continue" asChild><Link to={signedIn ? '/' : '/auth'} onClick={onContinue}>Continue<ArrowRight aria-hidden="true" /></Link></Button>
      <div className="welcome-secondary">
        <Button variant="ghost" data-voice-control="read-aloud" onClick={() => speak('Welcome to VISIONAID AI. Your world, within reach. A little support. A little more independence. Your privacy comes first. Camera analysis only when guidance is active or requested. AI can make mistakes. Never rely on it for safe navigation. Continue to get started, or explore first.')}><Volume2 />Read aloud</Button>
        <Button variant="ghost" data-voice-control="explore-first" onClick={onContinue}>Explore first<ArrowRight /></Button>
      </div>
      <p className="welcome-voice-hint">Start Voice assistant, then say “VISION AI ACTIVATE” to continue, explore, or change settings.</p>
      <Link to="/privacy" onClick={onContinue} className="welcome-privacy-link">Privacy & safety</Link>
    </footer>
  </div>;
}