import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Users, Plus, Trash2, Search, ImagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { usePersonal } from '@/hooks/use-personal';
import { supabase } from '@/integrations/supabase/client';
import { itemSchema, normalizeKnownItemKind, pageMeta } from '@/lib/visionaid';
export const Route = createFileRoute('/known')({head: () => pageMeta('Known objects & people', 'Keep familiar people and objects in your private, named photo library.'), component: Known});
function Known() {
 const {user} = useAuth(); const personal = usePersonal(); const client = useQueryClient();
 const [open, setOpen] = useState(false); const [name, setName] = useState(''); const [kind, setKind] = useState<'object'|'person'>('object'); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [search, setSearch] = useState(''); const [filter, setFilter] = useState<'all'|'object'|'person'>('all');
 async function save(e: React.FormEvent) {
  e.preventDefault(); if (!user || !file) return;
  const parsed = itemSchema.safeParse({name, kind}); if (!parsed.success) {toast.error('Enter a name of up to 100 characters.');return;}
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {toast.error('Choose a JPG, PNG, or WebP photo smaller than 5 MB.');return;}
  setBusy(true); const path = `${user.id}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
  try {const upload = await supabase.storage.from('known-photos').upload(path, file); if (upload.error) throw upload.error; const {error} = await supabase.from('known_items').insert({user_id: user.id, ...parsed.data, image_path: path});if (error) {await supabase.storage.from('known-photos').remove([path]);throw error;} await client.invalidateQueries({queryKey: ['personal']});setOpen(false);setName('');setFile(null);toast.success('Added to your private library.');} catch {toast.error('The photo could not be saved. Please try again.');} finally {setBusy(false);}
 }
 async function remove(id: string, path: string) {if (!window.confirm('Remove this photo and its name?')) return; const {error} = await supabase.from('known_items').delete().eq('id',id);if (error) {toast.error('Could not remove this item.');return;} await supabase.storage.from('known-photos').remove([path]);await client.invalidateQueries({queryKey: ['personal']});toast.success('Removed from your library.');}
 const items = (personal.data?.items ?? []).filter(i => {
  const itemKind = normalizeKnownItemKind(i.kind);
  return (filter === 'all' || itemKind === filter) && i.name.toLowerCase().includes(search.toLowerCase());
 });
 return <VisionShell><div className="dashboard"><span className="eyebrow">YOUR PERSONAL LIBRARY</span><div className="flex flex-wrap items-center justify-between gap-4"><h1 className="page-heading">The familiar things.</h1>{user && <Button variant="glow" className="h-12" onClick={() => setOpen(true)}><Plus/>Add to library</Button>}</div><p className="page-description">Familiar faces. Everyday objects. A name for the things that matter.</p><p className="safety-note">Photos are stored privately. Object photos are compared with the live camera during Live guidance. People in the camera are detected and described, but are not identified by name.</p>
  {user ? <><div className="mt-8 flex flex-wrap items-center justify-between gap-4"><div className="flex gap-2" aria-label="Filter library">{(['all','object','person'] as const).map(f => <Button key={f} data-voice-control={`library-${f === 'object' ? 'objects' : f === 'person' ? 'people' : 'all'}`} variant={filter === f ? 'secondary' : 'ghost'} onClick={() => setFilter(f)} aria-pressed={filter === f}>{f === 'all' ? 'All' : f === 'object' ? 'Objects' : 'People'}</Button>)}</div><label className="field"><span className="sr-only">Search library</span><div className="flex items-center gap-2"><Search size={18}/><input aria-label="Search library" placeholder="Search your library" value={search} onChange={e => setSearch(e.target.value)}/></div></label></div>
  {personal.isPending ? <p className="mt-10" role="status">Loading your library…</p> : personal.isError ? <div className="empty-state"><p>Your library could not be loaded.</p><Button variant="outline" onClick={() => void personal.refetch()}>Try again</Button></div> : items.length ? <div className="known-grid">{items.map(i => <article className="known-card" key={i.id}><img src={i.imageUrl} alt={i.name}/><div className="known-card-info"><div><h2>{i.name}</h2><span className="text-xs text-muted-foreground">{normalizeKnownItemKind(i.kind) === 'person' ? 'Person' : 'Object'}</span></div><Button variant="ghost" size="icon" aria-label={`Remove ${i.name}`} onClick={() => void remove(i.id,i.image_path)}><Trash2/></Button></div></article>)}</div> : <div className="empty-state"><ImagePlus/><h2>{search ? 'No matching memories.' : filter !== 'all' ? `No saved ${filter === 'object' ? 'objects' : 'people'} yet.` : 'A familiar world starts here.'}</h2><p>{search ? 'Try another name or filter.' : 'Add a photo and a name to keep your everyday things close.'}</p><Button variant="outline" onClick={() => setOpen(true)}><Plus/>Add your first photo</Button></div>}</> : <div className="empty-state"><Users/><h2>Your memories, kept private.</h2><p>Sign in to add and manage your personal library.</p><Button variant="glow" asChild><Link to="/auth">Sign in to continue</Link></Button></div>}
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="modal-panel"><DialogTitle>Add a familiar thing</DialogTitle><DialogDescription>A private photo with a name you’ll remember.</DialogDescription><form className="form-stack" onSubmit={save}><label className="field">Name<input value={name} onChange={e => setName(e.target.value)} maxLength={100} required placeholder="e.g. My blue water bottle"/></label><label className="field">Category<select value={kind} onChange={e => setKind(e.target.value === 'person' ? 'person' : 'object')}><option value="object">Object</option><option value="person">Person</option></select></label><label className="field">Photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} required/></label><p className="safety-note">Only add photos of people with their consent.</p><Button variant="glow" className="h-12" disabled={busy}>{busy ? 'Saving photo…' : 'Save to library'}</Button></form></DialogContent></Dialog>
 </div></VisionShell>;
}

