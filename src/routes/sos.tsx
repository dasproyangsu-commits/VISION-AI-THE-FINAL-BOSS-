import { createFileRoute, Link } from '@tanstack/react-router';
import { HeartHandshake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/sos')({
  head: () => pageMeta('SOS', 'Emergency alert setup and caregiver location sharing information.'),
  component: Sos,
});

function Sos() {
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">EMERGENCY SUPPORT</span>
        <h1 className="page-heading">SOS.</h1>
        <p className="page-description">Emergency alerts and caregiver notifications are not configured yet. Call local emergency services directly if you need immediate help.</p>
        <div className="empty-state">
          <HeartHandshake />
          <h2>Caregiver alerts not connected</h2>
          <p>Power-button triggers and background fall detection require a native phone app rather than a web browser.</p>
          <Button variant="outline" asChild><Link to="/">Back to home</Link></Button>
        </div>
      </div>
    </VisionShell>
  );
}