import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/components/auth-provider';
import { getPersonalData } from '@/lib/personal.functions';

const SIGNED_PHOTO_REFRESH_MS = 50 * 60 * 1000;

export function usePersonal() {
 const {user} = useAuth();
 const load = useServerFn(getPersonalData);
 return useQuery({
  queryKey: ['personal', user?.id],
  queryFn: () => load(),
  enabled: !!user,
  staleTime: 30000,
  // Saved-object image URLs are signed and expire after one hour. Refresh before expiry.
  refetchInterval: SIGNED_PHOTO_REFRESH_MS,
  refetchIntervalInBackground: false,
 });
}
