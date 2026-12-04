CREATE TABLE public.sos_alerts (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 trigger_type text NOT NULL CHECK (trigger_type IN ('manual', 'jerk')),
 latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
 longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
 accuracy double precision NOT NULL CHECK (accuracy >= 0 AND accuracy <= 100000),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.sos_alerts TO authenticated;
GRANT ALL ON public.sos_alerts TO service_role;
ALTER TABLE public.sos_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own SOS alerts" ON public.sos_alerts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Create own SOS alerts" ON public.sos_alerts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE INDEX sos_alerts_user_created ON public.sos_alerts(user_id, created_at DESC);
ALTER PUBLICATION supabase_realtime ADD TABLE public.sos_alerts;