CREATE OR REPLACE FUNCTION public.insider_vigente()
RETURNS TABLE(id uuid, titulo text, mensagem text, perfil_nome text, publicar_em timestamptz, editado_em timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT a.id, a.titulo, a.mensagem, public.rotulo_remetente_aviso(a.perfil_id, a.autor_id), a.publicar_em, a.editado_em
  FROM public.avisos a
  WHERE public.is_active_user(auth.uid()) AND a.tipo = 'insider'
    AND public.aviso_vigente(a.publicar_em, a.expira_em, a.arquivado_em)
    AND public.aviso_para_usuario(a.id, auth.uid())
    AND (a.publicar_em AT TIME ZONE 'America/Sao_Paulo')::date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date - 2
  ORDER BY a.publicar_em DESC, a.id
  LIMIT 1
$$;
COMMENT ON FUNCTION public.insider_vigente() IS 'Most recent accessible, active Insider published within three Brazil-local calendar days; no fixed presentation exception.';
REVOKE ALL ON FUNCTION public.insider_vigente() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insider_vigente() TO authenticated;