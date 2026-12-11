ALTER POLICY "Avisos anexos leitura" ON storage.objects
USING (
  bucket_id = 'avisos-anexos'
  AND (SELECT public.is_active_user((SELECT auth.uid())))
  AND EXISTS (
    SELECT 1
    FROM public.avisos_anexos anexo
    JOIN public.avisos aviso ON aviso.id = anexo.aviso_id
    WHERE anexo.caminho = storage.objects.name
      AND aviso.id::text = split_part(storage.objects.name, '/', 1)
      AND (
        (
          public.aviso_para_usuario(aviso.id, (SELECT auth.uid()))
          AND public.aviso_disponivel(aviso.id)
        )
        OR public.gere_aviso(aviso.autor_id, aviso.perfil_id)
      )
  )
);
COMMENT ON POLICY "Avisos anexos leitura" ON storage.objects IS
  'Leitura vinculada ao usuário autenticado, ao destinatário ou gestor autorizado do aviso e ao caminho exato do anexo registrado; a propriedade do upload não substitui a autorização do aviso.';