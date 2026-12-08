CREATE OR REPLACE FUNCTION public.administra_avisos() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public.is_active_user(auth.uid()),false)
 AND (
  coalesce(public.usuario_tem_permissao(auth.uid(),'admin.usuarios'),false)
  OR coalesce(public.usuario_tem_permissao(auth.uid(),'admin.perfis'),false)
 );
$$;
REVOKE ALL ON FUNCTION public.administra_avisos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.administra_avisos() TO authenticated, service_role;
COMMENT ON FUNCTION public.administra_avisos() IS 'Only active system administrators see and manage notices written by other people. avisos.gerenciar and shared sender profiles never grant it.';

CREATE OR REPLACE FUNCTION public.gere_aviso(_autor uuid,_perfil uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public.is_active_user(auth.uid()),false)
 AND (
  (_autor=auth.uid() AND (public.tem_permissao('avisos.publicar') OR public.tem_permissao('avisos.confirmacao')))
  OR public.administra_avisos()
 );
$$;
COMMENT ON FUNCTION public.gere_aviso(uuid,uuid) IS 'Sent-notice scope: the author''s own notices, or every notice for system administrators. The sender profile argument is kept for compatibility and no longer widens access.';

ALTER POLICY "Autor ou gestor altera avisos" ON public.avisos
 USING ((SELECT public.is_active_user((SELECT auth.uid()))) AND (autor_id=(SELECT auth.uid()) OR (SELECT public.administra_avisos())))
 WITH CHECK ((SELECT public.is_active_user((SELECT auth.uid()))) AND (autor_id=(SELECT auth.uid()) OR (SELECT public.administra_avisos())));
ALTER POLICY "Autor ou gestor cancela agendados" ON public.avisos
 USING (publicar_em > now() AND (SELECT public.is_active_user((SELECT auth.uid()))) AND (autor_id=(SELECT auth.uid()) OR (SELECT public.administra_avisos())));