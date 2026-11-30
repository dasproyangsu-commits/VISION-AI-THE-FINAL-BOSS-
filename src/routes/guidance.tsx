import { createFileRoute, Link } from '@tanstack/react-router';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/guidance')({
  head: () => pageMeta('Live guidance', 'Camera guidance, text reading, and on-demand scene descriptions.'),
  component: Guidance,
});

function Guidance() {
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">SEE BEYOND THE SCREEN</span>
        <h1 className="page-heading">Live guidance.</h1>
        <p className="page-description">Camera guidance, text reading, and scene descriptions are not finished yet.</p>
        <div className="empty-state">
          <ScanLine />
          <h2>Setup paused</h2>
          <p>This screen is ready to be connected to your camera, microphone, and on-demand vision assistance.</p>
          <Button variant="outline" asChild><Link to="/">Back to home</Link></Button>
        </div>
      </div>
    </VisionShell>
  );
}