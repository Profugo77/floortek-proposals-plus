CREATE TABLE public.presupuesto_referencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  presupuesto_id uuid NOT NULL REFERENCES public.presupuestos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('imagen', 'link')),
  titulo text NOT NULL DEFAULT '',
  url text,
  storage_path text,
  orden integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT presupuesto_referencias_contenido CHECK (
    (tipo = 'link' AND url IS NOT NULL AND storage_path IS NULL)
    OR (tipo = 'imagen' AND storage_path IS NOT NULL AND url IS NULL)
  )
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.presupuesto_referencias TO authenticated;
GRANT ALL ON public.presupuesto_referencias TO service_role;

ALTER TABLE public.presupuesto_referencias ENABLE ROW LEVEL SECURITY;

CREATE INDEX presupuesto_referencias_presupuesto_id_idx ON public.presupuesto_referencias(presupuesto_id);
CREATE INDEX presupuesto_referencias_orden_idx ON public.presupuesto_referencias(presupuesto_id, orden, id);

CREATE POLICY "Approved accounts can read quote references"
ON public.presupuesto_referencias FOR SELECT TO authenticated
USING ((select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can insert quote references"
ON public.presupuesto_referencias FOR INSERT TO authenticated
WITH CHECK ((select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can update quote references"
ON public.presupuesto_referencias FOR UPDATE TO authenticated
USING ((select public.is_approved((select auth.uid()))))
WITH CHECK ((select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can delete quote references"
ON public.presupuesto_referencias FOR DELETE TO authenticated
USING ((select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can read quote reference files"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'presupuesto-referencias' AND (select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can upload quote reference files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'presupuesto-referencias' AND (select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can update quote reference files"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'presupuesto-referencias' AND (select public.is_approved((select auth.uid()))))
WITH CHECK (bucket_id = 'presupuesto-referencias' AND (select public.is_approved((select auth.uid()))));

CREATE POLICY "Approved accounts can delete quote reference files"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'presupuesto-referencias' AND (select public.is_approved((select auth.uid()))));