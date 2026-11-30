CREATE TABLE IF NOT EXISTS public.platform_state (
  id TEXT PRIMARY KEY CHECK (id = 'primary'),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_state FROM anon, authenticated;
GRANT ALL ON public.platform_state TO service_role;
