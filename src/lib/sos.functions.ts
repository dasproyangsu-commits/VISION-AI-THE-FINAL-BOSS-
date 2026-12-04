import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sosAlertSchema } from './sos';

export const getSosAlerts = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('sos_alerts').select('id, trigger_type, latitude, longitude, accuracy, created_at').eq('user_id', context.userId).order('created_at', { ascending: false }).limit(30);
  if (error) throw new Error('Your SOS alert history could not be loaded.');
  return data ?? [];
});
export const createSosAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(sosAlertSchema).handler(async ({ data, context }) => {
  const { data: alert, error } = await context.supabase.from('sos_alerts').upsert({ ...data, user_id: context.userId }, { onConflict: 'id', ignoreDuplicates: true }).select('id').maybeSingle();
  if (error) throw new Error('The SOS alert could not be saved. Check your connection and try again.');
  return { id: alert?.id ?? data.id };
});