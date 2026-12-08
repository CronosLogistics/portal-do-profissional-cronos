CREATE OR REPLACE FUNCTION public.pode_gerir_mural() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public.is_active_user(auth.uid()),false)
 AND (
  coalesce(public.usuario_tem_permissao(auth.uid(),'admin.usuarios'),false)
  OR coalesce(public.usuario_tem_permissao(auth.uid(),'admin.perfis'),false)
  OR coalesce((public.meu_escopo_departamento()->>'gestaoPessoas')::boolean,false)
 );
$$;
REVOKE ALL ON FUNCTION public.pode_gerir_mural() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_gerir_mural() TO authenticated, service_role;
COMMENT ON FUNCTION public.pode_gerir_mural() IS 'Mural management (create, edit, delete, see scheduled posts, moderate comments, images) for active system administrators or the Gestão de Pessoas department. conteudo.editar alone never grants it.';

DROP POLICY "mural criar" ON public.mural_posts;
CREATE POLICY "mural criar" ON public.mural_posts FOR INSERT TO authenticated WITH CHECK ((SELECT public.pode_gerir_mural()) AND autor_id = (SELECT auth.uid()));
DROP POLICY "mural editar" ON public.mural_posts;
CREATE POLICY "mural editar" ON public.mural_posts FOR UPDATE TO authenticated USING ((SELECT public.pode_gerir_mural())) WITH CHECK ((SELECT public.pode_gerir_mural()));
DROP POLICY "mural apagar" ON public.mural_posts;
CREATE POLICY "mural apagar" ON public.mural_posts FOR DELETE TO authenticated USING ((SELECT public.pode_gerir_mural()));
DROP POLICY "coment apagar" ON public.mural_comentarios;
CREATE POLICY "coment apagar" ON public.mural_comentarios FOR DELETE TO authenticated USING (usuario_id = (SELECT auth.uid()) OR (SELECT public.pode_gerir_mural()));

DROP POLICY "mural upload" ON storage.objects;
CREATE POLICY "mural upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'mural' AND public.pode_gerir_mural());
DROP POLICY "mural remover" ON storage.objects;
CREATE POLICY "mural remover" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'mural' AND public.pode_gerir_mural());

CREATE OR REPLACE FUNCTION public.listar_mural()
 RETURNS TABLE(id uuid, titulo text, texto text, imagem_path text, data_post date, visivel_ate date, criado_em timestamp with time zone, comentarios jsonb, tipo text, anos_casa integer, publicar_em timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT p.id,p.titulo,p.texto,p.imagem_path,p.data_post,p.visivel_ate,p.criado_em,coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'texto',c.texto,'gif_url',c.gif_url,'criado_em',c.criado_em,'editado_em',c.editado_em,'usuario_id',c.usuario_id,'nome',coalesce(pr.full_name,pr.email,'Profissional')) ORDER BY c.criado_em) FROM public.mural_comentarios c LEFT JOIN public.profiles pr ON pr.id=c.usuario_id WHERE c.post_id=p.id),'[]'::jsonb),p.tipo,p.anos_casa,p.publicar_em FROM public.mural_posts p WHERE public.is_active_user(auth.uid()) AND (public.mural_publicado(p.data_post,p.publicar_em) OR ((p.data_post>(now() AT TIME ZONE 'America/Sao_Paulo')::date OR p.publicar_em>now()) AND (SELECT public.pode_gerir_mural()))) ORDER BY p.data_post DESC,p.criado_em DESC; $function$;