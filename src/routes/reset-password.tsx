import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { pageMeta } from '@/lib/visionaid';
export const Route = createFileRoute('/reset-password')({head: () => pageMeta('Reset password', 'Set a new password using your secure recovery link.'), component: ResetPassword});
function ResetPassword() {
 const [recovery, setRecovery] = useState(false); const [password, setPassword] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
 useEffect(() => {setRecovery(new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'); const {data} = supabase.auth.onAuthStateChange((event) => {if (event === 'PASSWORD_RECOVERY') setRecovery(true);}); return () => data.subscription.unsubscribe();}, []);
 async function submit(e: React.FormEvent) {e.preventDefault(); setBusy(true); const {error} = await supabase.auth.updateUser({password});setMessage(error ? error.message : 'Password updated. You can now sign in.');setBusy(false);}
 return <div className="app-scene"><div className="auth-wrap"><h1>Choose a new password.</h1>{recovery ? <form className="form-stack mt-8" onSubmit={submit}><label className="field">New password<input type="password" minLength={8} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"/></label><Button variant="glow" disabled={busy}>Update password</Button><p role="status">{message}</p></form> : <p>This link is missing or expired. Request a new password reset email.</p>}<Button variant="link" className="mt-6" asChild><Link to="/auth">Back to sign in</Link></Button></div></div>;
}