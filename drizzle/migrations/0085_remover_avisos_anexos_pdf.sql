-- The content of this migration cannot be applied: pode_anexar_aviso(uuid) is still referenced by avisos_anexos policies; removal is reordered in the corrective migration.
-- -- Remove a feature de anexos PDF dos avisos (tabela, funções, policies e objetos do bucket).

-- DROP POLICY IF EXISTS "Avisos anexos leitura" ON storage.objects;
-- DROP POLICY IF EXISTS "Avisos anexos envio" ON storage.objects;
-- DROP POLICY IF EXISTS "Avisos anexos apagar" ON storage.objects;

-- DROP TRIGGER IF EXISTS avisos_anexos_limite ON public.avisos_anexos;
-- DROP FUNCTION IF EXISTS public.avisos_anexos_limite();
-- DROP FUNCTION IF EXISTS public.pode_anexar_aviso_caminho(text);
-- DROP FUNCTION IF EXISTS public.pode_anexar_aviso(uuid);

-- DROP TABLE IF EXISTS public.avisos_anexos;

-- DELETE FROM storage.objects WHERE bucket_id = 'avisos-anexos';
-- DELETE FROM storage.buckets WHERE id = 'avisos-anexos';
