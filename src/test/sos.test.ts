import { describe, expect, it } from 'vitest';
import { canTriggerSos, isSuddenJerk, shouldAutoStartMonitoring, sosAlertSchema, SOS_HOLD_MS } from '@/lib/sos';

describe('SOS protection rules', () => {
  it('detects a sudden jerk, not ordinary walking or missing sensor readings', () => {
    expect(isSuddenJerk({ x: 23, y: 0, z: 0 })).toBe(true);
    expect(isSuddenJerk({ x: 1, y: 2, z: 1 })).toBe(false);
    expect(isSuddenJerk({ x: null, y: 23, z: 0 })).toBe(false);
    expect(isSuddenJerk({ x: NaN, y: 23, z: 0 })).toBe(false);
  });
  it('requires the reference screen’s one-second manual hold', () => { expect(SOS_HOLD_MS).toBe(1000); });
  it('spaces automatic alerts by at least 30 seconds', () => {
    expect(canTriggerSos(29999, 0)).toBe(false);
    expect(canTriggerSos(30000, 0)).toBe(true);
  });
  it('starts movement protection automatically by default and remembers an explicit stop', () => {
    expect(shouldAutoStartMonitoring(null)).toBe(true);
    expect(shouldAutoStartMonitoring('on')).toBe(true);
    expect(shouldAutoStartMonitoring('off')).toBe(false);
  });
  it('accepts the actual location and strips caller-supplied account ownership', () => {
    const alert = sosAlertSchema.parse({ id: 'd6d900f6-0f30-47e9-8943-91f4425d95ed', trigger_type: 'jerk', latitude: 22.693, longitude: 88.4605, accuracy: 15, user_id: 'other-account' });
    expect(alert.latitude).toBe(22.693);
    expect(alert.longitude).toBe(88.4605);
    expect('user_id' in alert).toBe(false);
    expect(sosAlertSchema.safeParse({ ...alert, latitude: 91 }).success).toBe(false);
  });
});