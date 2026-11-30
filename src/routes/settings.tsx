import { createFileRoute, Link } from '@tanstack/react-router';
import { Usb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { pageMeta } from '@/lib/visionaid';

export const Route = createFileRoute('/settings')({
  head: () => pageMeta('Settings', 'Manage profile preferences and connected distance sensor setup.'),
  component: Settings,
});

function Settings() {
  return (
    <VisionShell>
      <div className="dashboard">
        <span className="eyebrow">DEVICE & PROFILE</span>
        <h1 className="page-heading">Settings.</h1>
        <p className="page-description">Profile preferences and USB distance sensor setup are not finished yet.</p>
        <div className="empty-state">
          <Usb />
          <h2>Distance sensors not connected</h2>
          <p>External Arduino ultrasonic sensors over USB require browser serial support and hardware pairing.</p>
          <Button variant="outline" asChild><Link to="/">Back to home</Link></Button>
        </div>
      </div>
    </VisionShell>
  );
}