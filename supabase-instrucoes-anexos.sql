-- Anexos das instruções internas (fotos, arquivos e áudios que o admin manda ao delegar/pedir ajuste).
-- Os links ficam gravados dentro de materiais.feedback_admin como marcas [ANEXO:tipo|nome|url]
-- (ver src/lib/anexos-instrucao.ts), então não precisa de coluna nova.
--
-- Bucket público (mesmo modelo do roteiros-midia): cada arquivo tem um nome aleatório (UUID),
-- só quem tem o link abre. Só a equipe logada envia ou apaga.
-- Rode uma vez no SQL Editor do Supabase.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('instrucoes-anexos', 'instrucoes-anexos', true, 104857600, NULL) -- 100 MB por arquivo, qualquer tipo
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = NULL;

DROP POLICY IF EXISTS "Instrucoes anexos: leitura"     ON storage.objects;
DROP POLICY IF EXISTS "Instrucoes anexos: equipe envia" ON storage.objects;
DROP POLICY IF EXISTS "Instrucoes anexos: equipe apaga" ON storage.objects;

CREATE POLICY "Instrucoes anexos: leitura"      ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'instrucoes-anexos');
CREATE POLICY "Instrucoes anexos: equipe envia" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'instrucoes-anexos' AND public.is_equipe());
CREATE POLICY "Instrucoes anexos: equipe apaga" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'instrucoes-anexos' AND public.is_equipe());
