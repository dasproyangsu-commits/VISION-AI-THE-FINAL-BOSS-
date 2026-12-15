import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { AudioLines, Mic, MicOff, Send, Volume2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { usePersonal } from '@/hooks/use-personal';
import { useVoiceAssistant } from '@/components/voice-assistant-provider';
import { askVisionAid } from '@/lib/personal.functions';
import { supabase } from '@/integrations/supabase/client';
import { instructionSchema, pageMeta, speak } from '@/lib/visionaid';
export const Route = createFileRoute('/assistant')({head: () => pageMeta('Voice assistant', 'Ask questions aloud and personalize your assistant with saved instructions.'), component: Assistant});
function Assistant() {
 const {user} = useAuth(); const personal = usePersonal(); const client = useQueryClient(); const ask = useServerFn(askVisionAid); const voice = useVoiceAssistant();
 const [question, setQuestion] = useState(''); const [answer, setAnswer] = useState(''); const [busy, setBusy] = useState(false); const [instruction, setInstruction] = useState(''); const [saving, setSaving] = useState(false);
 async function send(text = question) {if (!text.trim() || busy || !user) return;setBusy(true);try {const result = await ask({data: {question: text.trim(), readText: false}});setAnswer(result.answer);speak(result.answer);}catch (error) {setAnswer(error instanceof Error ? error.message : 'The assistant could not answer right now. Please try again.');}finally{setBusy(false);}}
 useEffect(() => {if (voice.answer) setAnswer(voice.answer);}, [voice.answer]);
 useEffect(() => {const remember = (event: Event) => {const text = (event as CustomEvent<string>).detail?.trim();if (text) {setInstruction(text);speak('Your instruction is ready. Save it below.');}};window.addEventListener('visionaid:remember', remember);return () => window.removeEventListener('visionaid:remember', remember);}, []);
 async function save(e: React.FormEvent) {e.preventDefault();if (!user) return;const parsed = instructionSchema.safeParse(instruction);if (!parsed.success) {toast.error('Enter an instruction of up to 1,000 characters.');return;}setSaving(true);const {error} = await supabase.from('assistant_instructions').insert({user_id: user.id, instruction: parsed.data});if (error) toast.error('Could not save your instruction.');else {setInstruction('');await client.invalidateQueries({queryKey: ['personal']});toast.success('Instruction saved.');speak('Instruction saved.');}setSaving(false);}
 async function toggle(id: string, enabled: boolean) {const {error} = await supabase.from('assistant_instructions').update({enabled}).eq('id',id);if (error) toast.error('Could not update this instruction.');else await client.invalidateQueries({queryKey: ['personal']});}
 async function remove(id: string) {const {error} = await supabase.from('assistant_instructions').delete().eq('id',id);if (error) toast.error('Could not remove this instruction.');else await client.invalidateQueries({queryKey: ['personal']});}
 return <VisionShell><div className="dashboard"><span className="eyebrow">HERE TO LISTEN</span><h1 className="page-heading">An assistant that gets you.</h1><p className="page-description">A question, a little curiosity, or a preference to remember.</p>
  {!user ? <div className="empty-state"><AudioLines/><h2>Let’s make a connection.</h2><p>Sign in to ask your assistant and save your preferences.</p><Button variant="glow" asChild><Link to="/auth">Sign in to continue</Link></Button></div> : <>
   <div className="section-heading"><h2>Your assistant</h2></div><form className="form-stack max-w-2xl" onSubmit={e => {e.preventDefault();void send();}}><label className="field">What’s on your mind?<textarea value={question} maxLength={2000} required onChange={e => setQuestion(e.target.value)} placeholder="Ask a question…"/></label><div className="flex flex-wrap gap-3"><Button variant="glow" className="h-12" disabled={busy}><Send/>{busy ? 'Finding your answer…' : 'Ask VISIONAID-AI'}</Button><Button type="button" variant="outline" className="h-12" onClick={voice.toggle}>{voice.listening ? <MicOff/> : <Mic/>}{voice.listening ? 'Stop listening' : 'Start listening'}</Button></div></form>
   <p className="safety-note">While listening, say “VISION AI ACTIVATE”. Voice recognition requires a supported browser and may send audio to its speech service.</p><p role="status" className="safety-note">{voice.status}</p>
   {answer && <div className="result-band" aria-live="polite"><p>{answer}</p><Button variant="ghost" className="mt-3" onClick={() => speak(answer)}><Volume2/>Read answer aloud</Button></div>}
   <div className="section-heading"><h2>Saved instructions</h2></div><form className="form-stack max-w-2xl" onSubmit={save}><label className="field">Make it a little more you<textarea maxLength={1000} value={instruction} onChange={e => setInstruction(e.target.value)} placeholder="e.g. Keep your answers short and use simple language." required/></label><Button variant="outline" className="w-fit h-12" disabled={saving}><Plus/>{saving ? 'Saving…' : 'Save instruction'}</Button></form>
   {personal.isError && <p role="alert" className="safety-note">Your saved instructions could not be loaded.</p>}<div className="instruction-list">{personal.data?.instructions.map(i => <div className="instruction-row" key={i.id}><AudioLines className="shrink-0 text-gold"/><p>{i.instruction}</p><Switch checked={i.enabled} onCheckedChange={enabled => void toggle(i.id,enabled)} aria-label={`Enable instruction: ${i.instruction}`}/><Button variant="ghost" size="icon" aria-label={`Delete instruction: ${i.instruction}`} onClick={() => void remove(i.id)}><Trash2/></Button></div>)}</div>
  </>}
 </div></VisionShell>;
}