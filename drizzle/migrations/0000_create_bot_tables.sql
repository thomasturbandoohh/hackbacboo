CREATE TABLE public.bot_configs (
  user_id uuid PRIMARY KEY,
  telegram_token text NOT NULL DEFAULT '',
  chat_id text NOT NULL DEFAULT '',
  lynx_endpoint text NOT NULL DEFAULT '',
  lynx_api_key text NOT NULL DEFAULT '',
  elephabet_link text NOT NULL DEFAULT '',
  sticker_mode text NOT NULL DEFAULT 'trophy',
  sticker_file_id text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  phase text NOT NULL DEFAULT 'idle',
  side text,
  round_cursor text,
  last_status text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bot_configs TO authenticated;
GRANT ALL ON public.bot_configs TO service_role;
ALTER TABLE public.bot_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read config" ON public.bot_configs FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Owners insert config" ON public.bot_configs FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners update config" ON public.bot_configs FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners delete config" ON public.bot_configs FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE TABLE public.bot_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  level text NOT NULL DEFAULT 'info',
  kind text,
  message text NOT NULL
);
CREATE INDEX bot_logs_user_id_idx ON public.bot_logs (user_id, id DESC);
GRANT SELECT, INSERT, DELETE ON public.bot_logs TO authenticated;
GRANT ALL ON public.bot_logs TO service_role;
ALTER TABLE public.bot_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read logs" ON public.bot_logs FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Owners insert logs" ON public.bot_logs FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners delete logs" ON public.bot_logs FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);