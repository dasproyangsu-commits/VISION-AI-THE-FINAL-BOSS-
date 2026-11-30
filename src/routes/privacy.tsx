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
        <div className="mt-8">
          <Button variant="outline" asChild><Link to="/"><ShieldCheck />Back to home</Link></Button>
        </div>
      </div>
    </VisionShell>
  );
}