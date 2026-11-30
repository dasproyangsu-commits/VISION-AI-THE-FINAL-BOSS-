import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/components/auth-provider';
import { getPersonalData } from '@/lib/personal.functions';
export function usePersonal() {
 const {user} = useAuth(); const load = useServerFn(getPersonalData);
 return useQuery({queryKey: ['personal', user?.id], queryFn: () => load(), enabled: !!user, staleTime: 30000});
}