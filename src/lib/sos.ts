import { z } from 'zod';

export const SOS_HOLD_MS = 1000;
export const SOS_COOLDOWN_MS = 30000;
export const SOS_ACCELERATION_THRESHOLD = 22;
export const SOS_AUTO_MONITOR_KEY = 'visionaid-sos-auto-monitor';
export function shouldAutoStartMonitoring(preference: string | null) { return preference !== 'off'; }
export const sosAlertSchema = z.object({
  id: z.uuid(),
  trigger_type: z.enum(['manual', 'jerk']),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).max(100000),
});
export function isSuddenJerk(acceleration: { x: number | null; y: number | null; z: number | null } | null) {
  if (!acceleration || acceleration.x === null || acceleration.y === null || acceleration.z === null) return false;
  const { x, y, z } = acceleration;
  return [x, y, z].every(Number.isFinite) && Math.hypot(x, y, z) >= SOS_ACCELERATION_THRESHOLD;
}
export function canTriggerSos(now: number, lastTrigger: number) { return now - lastTrigger >= SOS_COOLDOWN_MS; }