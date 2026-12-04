-- ============================================================================
-- Presença da equipe no chat: guarda quando cada membro foi visto ativo pela última vez
-- (o "online agora" vem do Realtime do Supabase e não precisa de tabela).
-- Rodar no SQL Editor do Supabase (pode rodar mais de uma vez sem problema).
-- ============================================================================

ALTER TABLE public.perfis_equipe
  ADD COLUMN IF NOT EXISTS visto_em timestamptz;

-- Faz a API do Supabase enxergar a coluna nova na hora
NOTIFY pgrst, 'reload schema';
