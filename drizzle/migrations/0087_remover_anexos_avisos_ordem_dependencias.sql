DROP POLICY IF EXISTS "Avisos anexos leitura" ON storage.objects;
DROP POLICY IF EXISTS "Avisos anexos envio" ON storage.objects;
DROP POLICY IF EXISTS "Avisos anexos apagar" ON storage.objects;
DROP TRIGGER IF EXISTS avisos_anexos_limite ON public.avisos_anexos;
DROP TABLE IF EXISTS public.avisos_anexos;
DROP FUNCTION IF EXISTS public.avisos_anexos_limite();
DROP FUNCTION IF EXISTS public.pode_anexar_aviso_caminho(text);
DROP FUNCTION IF EXISTS public.pode_anexar_aviso(uuid);