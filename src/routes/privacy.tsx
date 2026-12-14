import { createFileRoute, Link } from '@tanstack/react-router';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/privacy')({
  head: () => pageMeta('Privacy & safety', 'How VISIONAID-AI handles photos, voice requests, and safety limits.'),
  component: Privacy,
});

function Privacy() {
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">PRIVACY & SAFETY</span>
        <h1 className="page-heading">Your privacy comes first.</h1>
        <p className="page-description">Saved photos and assistant instructions stay private to your account. Camera images are only sent for AI analysis when you ask for it. AI can make mistakes—never rely on it alone for safe navigation.</p>
        <div className="section-heading"><h2>Camera & microphone</h2></div><p className="page-description">Live object detection runs on your device after downloading its model. Scene descriptions and text reading send the selected frame or photo to AI when requested. The global voice assistant starts only when you activate its microphone control; voice recognition may send audio to your browser’s speech service. Say VISION AI ACTIVATE before commands. Stop the camera or listening to end access.</p>
        <div className="section-heading"><h2>Known people & objects</h2></div><p className="page-description">Your photo library is private to your account. Add people’s photos only with their consent. Familiar-face matching runs only when you request it in Live guidance. The camera frame and saved photos are processed on your device; face descriptors are kept in memory only and are not sent to the AI service or saved to your account. Matching may be wrong or unavailable, so confirm a name directly.</p>
        <div className="section-heading"><h2>Location & emergency limits</h2></div><p className="page-description">For signed-in users, movement protection tries to start when the app opens, subject to your movement and location permission. Stopping monitoring remembers your choice not to auto-start. A sudden jerk or manual SOS saves a one-time location to your account while the app is visible; it cannot detect falls or confirm receipt. Sharing opens your device’s share or messaging app. Caregiver push notifications and power-button triggers are not connected. Camera images cannot establish distance, speed, toxicity or a safe path.</p>
        <div className="mt-8">
          <Button variant="outline" asChild><Link to="/"><ShieldCheck />Back to home</Link></Button>
        </div>
      </div>
    </VisionShell>
  );
}
