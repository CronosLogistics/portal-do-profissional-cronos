-- A pasta do arquivo é convertida com segurança: um nome fora do padrão nunca gera erro de conversão.
CREATE FUNCTION public.pode_anexar_aviso_caminho(_nome text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN split_part(_nome, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.pode_anexar_aviso(split_part(_nome, '/', 1)::uuid) ELSE false END;
$$;
REVOKE EXECUTE ON FUNCTION public.pode_anexar_aviso_caminho(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pode_anexar_aviso_caminho(text) TO authenticated, service_role;

DROP POLICY "Avisos anexos envio" ON storage.objects;
CREATE POLICY "Avisos anexos envio" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avisos-anexos' AND lower(storage.extension(name)) = 'pdf' AND public.pode_anexar_aviso_caminho(name));
DROP POLICY "Avisos anexos apagar" ON storage.objects;
CREATE POLICY "Avisos anexos apagar" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avisos-anexos' AND public.pode_anexar_aviso_caminho(name));