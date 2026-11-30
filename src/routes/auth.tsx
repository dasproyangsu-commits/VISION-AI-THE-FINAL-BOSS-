import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ArrowRight, Eye, Volume2 } from 'lucide-react';
import { LovableMark } from '@lovable.dev/cloud-auth-js/react';
import { lovable } from '@/integrations/lovable';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';
import { pageMeta, speak } from '@/lib/visionaid';

export const Route = createFileRoute('/auth')({head: () => pageMeta('Sign in', 'Sign in to securely save your familiar objects and assistant preferences.'), component: Auth});
function Auth() {
 const {user} = useAuth();
 const [mode, setMode] = useState<'login'|'signup'|'forgot'>('login');
 const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
 const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
 async function submit(e: React.FormEvent) {
  e.preventDefault(); setBusy(true); setMessage('');
  try {
   if (mode === 'forgot') { const {error} = await supabase.auth.resetPasswordForEmail(email, {redirectTo: `${window.location.origin}/reset-password`}); if (error) throw error; setMessage('Check your email for a password reset link.'); }
   else if (mode === 'signup') { const {error} = await supabase.auth.signUp({email, password, options: {emailRedirectTo: window.location.origin, data: {display_name: name.trim()}}}); if (error) throw error; setMessage('Check your email to confirm your account. Then return to sign in.'); speak('Check your email to confirm your account.'); }
   else { const {error} = await supabase.auth.signInWithPassword({email, password}); if (error) throw error; speak('Signed in. Welcome to VISIONAID AI.'); }
  } catch(e) { setMessage(e instanceof Error ? e.message : 'Unable to sign in. Please try again.'); } finally {setBusy(false);}
 }
 async function social(provider: 'google'|'lovable') {setBusy(true); const result = await lovable.auth.signInWithOAuth(provider, {redirect_uri: window.location.origin}); if (result.error) setMessage(result.error.message); setBusy(false);}
 return <div className="app-scene"><div className="auth-wrap"><Link to="/" className="brand mb-12"><Eye className="text-gold"/><span>VISIONAID<span className="text-gold">-AI</span></span></Link>
  {user ? <><span className="eyebrow">YOU’RE CONNECTED</span><h1>Welcome aboard.</h1><p>Your personal library and assistant are ready.</p><Button variant="glow" className="mt-8 h-12 w-full" asChild><Link to="/">Continue to home<ArrowRight/></Link></Button></> : <>
   <span className="eyebrow">A WORLD WITHIN REACH</span><h1 className="mt-4">{mode === 'signup' ? 'Make yourself at home.' : mode === 'forgot' ? 'Reset your password.' : 'Welcome back.'}</h1><p>{mode === 'signup' ? 'Create your private space for a more familiar world.' : mode === 'forgot' ? 'We’ll email you a secure link.' : 'Your everyday companion is ready when you are.'}</p>
   <form className="form-stack mt-8" onSubmit={submit}>{mode === 'signup' && <label className="field">Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={100} autoComplete="name" required/></label>}<label className="field">Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={255} autoComplete="email" required/></label>{mode !== 'forgot' && <label className="field">Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} maxLength={128} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required/></label>}<Button variant="glow" className="h-12" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}<ArrowRight/></Button></form>
   <p role="status" className="my-4">{message}</p>
   {mode !== 'forgot' && <><div className="section-heading"><h2>Or continue with</h2></div><div className="grid gap-3"><Button variant="google" className="h-12" disabled={busy} onClick={() => void social('google')}><svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>Continue with Google</Button><Button variant="outline" className="h-12" disabled={busy} onClick={() => void social('lovable')}><LovableMark/>Continue with Lovable</Button></div></>}
   <div className="mt-6 flex flex-col gap-2"><Button variant="link" onClick={() => {setMode(mode === 'signup' ? 'login' : 'signup'); setMessage('');}}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}</Button><Button variant="ghost" onClick={() => {setMode(mode === 'forgot' ? 'login' : 'forgot');setMessage('');}}>{mode === 'forgot' ? 'Back to sign in' : 'Forgot password?'}</Button><Button variant="ghost" onClick={() => speak('Welcome to VISIONAID AI. Sign in with your email and password, or continue with Google or Lovable. New users can create an account.')}><Volume2/>Read aloud</Button><Link to="/" className="text-center text-xs text-muted-foreground">Explore without an account</Link></div>
  </>}
 </div></div>;
}