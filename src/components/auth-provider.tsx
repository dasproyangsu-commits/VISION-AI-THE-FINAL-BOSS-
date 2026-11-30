import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const AuthContext = createContext<{user: User | null; loading: boolean}>({user: null, loading: true});
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const client = useQueryClient();
  useEffect(() => {
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (active) { setUser(session?.user ?? null); setLoading(false); }
      if (event === 'SIGNED_OUT') client.clear();
      else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') void client.invalidateQueries();
    });
    void supabase.auth.getUser().then(({data: result}) => { if (active) { setUser(result.user); setLoading(false); } });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [client]);
  return <AuthContext.Provider value={{user, loading}}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);