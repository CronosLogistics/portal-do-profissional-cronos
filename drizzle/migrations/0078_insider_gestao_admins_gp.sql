CREATE OR REPLACE FUNCTION public.pode_gerir_insider() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public.is_active_user(auth.uid()),false)
 AND (
  coalesce(public.usuario_tem_permissao(auth.uid(),'admin.usuarios'),false)
  OR coalesce(public.usuario_tem_permissao(auth.uid(),'admin.perfis'),false)
  OR coalesce((public.meu_escopo_departamento()->>'gestaoPessoas')::boolean,false)
 );
$$;
REVOKE ALL ON FUNCTION public.pode_gerir_insider() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_gerir_insider() TO authenticated, service_role;
COMMENT ON FUNCTION public.pode_gerir_insider() IS 'Cronos Insider editing (prepare, see drafts, save, correct, publish, images) for active system administrators or the Gestão de Pessoas department. avisos.insider alone never grants it.';

CREATE OR REPLACE FUNCTION public.pode_ler_insider(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT public.is_active_user(auth.uid()) AND EXISTS (SELECT 1 FROM public.insider_edicoes e WHERE e.id = _id AND (public.pode_gerir_insider() OR EXISTS (SELECT 1 FROM public.avisos a WHERE a.id=e.aviso_id AND (public.aviso_vigente(a.publicar_em,a.expira_em,a.arquivado_em) OR public.gere_aviso(a.autor_id,a.perfil_id)))));
$$;

CREATE OR REPLACE FUNCTION public.salvar_edicao_insider(_id uuid,_revisao integer,_titulo text,_conteudo jsonb) RETURNS public.insider_edicoes LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.insider_edicoes;
BEGIN
 IF NOT public.pode_gerir_insider() THEN RAISE EXCEPTION 'Somente administradores e Gestão de Pessoas editam o Insider'; END IF;
 SELECT * INTO e FROM public.insider_edicoes WHERE id=_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Edição não encontrada'; END IF;
 IF e.revisao <> _revisao THEN RAISE EXCEPTION 'A edição foi alterada por outra pessoa. Reabra antes de salvar.'; END IF;
 UPDATE public.insider_edicoes SET titulo=btrim(_titulo),conteudo=_conteudo,revisao=revisao+1,atualizado_em=now() WHERE id=_id RETURNING * INTO e;
 IF e.aviso_id IS NOT NULL THEN UPDATE public.avisos SET titulo=e.titulo,editado_em=now() WHERE id=e.aviso_id; UPDATE public.avisos SET editado_em=now() WHERE id=e.aviso_id; END IF;
 RETURN e;
END $$;

CREATE OR REPLACE FUNCTION public.publicar_edicao_insider(_id uuid,_revisao integer,_perfil uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.insider_edicoes; a uuid;
BEGIN
 IF NOT public.pode_gerir_insider() THEN RAISE EXCEPTION 'Somente administradores e Gestão de Pessoas publicam o Insider'; END IF;
 IF NOT public.pode_enviar_como(_perfil) THEN RAISE EXCEPTION 'Você não tem permissão para publicar como este perfil'; END IF;
 SELECT * INTO e FROM public.insider_edicoes WHERE id=_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Edição não encontrada'; END IF;
 IF e.revisao <> _revisao THEN RAISE EXCEPTION 'A edição foi alterada. Reabra antes de publicar.'; END IF;
 IF e.aviso_id IS NOT NULL THEN RETURN e.aviso_id; END IF;
 INSERT INTO public.avisos(titulo,mensagem,perfil_id,autor_id,publicar_em,tipo) VALUES(e.titulo,'<p>A edição mensal do Cronos Insider está disponível. Abra para ler o jornal completo.</p>',_perfil,auth.uid(),now(),'insider') RETURNING id INTO a;
 UPDATE public.insider_edicoes SET aviso_id=a,revisao=revisao+1,atualizado_em=now() WHERE id=e.id;
 RETURN a;
END $$;

DROP POLICY "Insider fotos envio editorial" ON storage.objects;
CREATE POLICY "Insider fotos envio editorial" ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='insider' AND public.pode_gerir_insider() AND EXISTS(SELECT 1 FROM public.insider_edicoes e WHERE e.id::text=split_part(name,'/',1)) AND lower(storage.extension(name)) IN ('jpg','jpeg','png','webp'));
DROP POLICY "Insider fotos apagar editorial" ON storage.objects;
CREATE POLICY "Insider fotos apagar editorial" ON storage.objects FOR DELETE TO authenticated USING(bucket_id='insider' AND public.pode_gerir_insider());

CREATE OR REPLACE FUNCTION public.avisos_antes_gravar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Rich HTML is only for server-side automatic notices; signed-in users can never enable or change it.
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.html_rico := false; END IF;
  ELSE
    NEW.html_rico := OLD.html_rico;
  END IF;
  NEW.mensagem := CASE WHEN NEW.html_rico THEN public.limpar_html_aviso_rico(NEW.mensagem) ELSE public.limpar_html_aviso(NEW.mensagem) END;
  NEW.titulo := btrim(NEW.titulo);
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.autor_id := auth.uid();
      IF NEW.tipo = 'insider' AND NOT public.pode_gerir_insider() THEN
        RAISE EXCEPTION 'Você não pode publicar o Cronos Insider';
      END IF;
      IF NEW.tipo = 'compilado' THEN RAISE EXCEPTION 'O compilado de elogios é publicado só pelo fluxo automático'; END IF;
    END IF;
    NEW.editado_em := NULL; NEW.arquivado_em := NULL; NEW.criado_em := now();
    IF NEW.publicar_em < now() THEN NEW.publicar_em := now(); END IF;
  ELSE
    NEW.autor_id := OLD.autor_id; NEW.criado_em := OLD.criado_em; NEW.tipo := OLD.tipo;
    IF OLD.publicar_em <= now() THEN
      NEW.publicar_em := OLD.publicar_em; NEW.perfil_id := OLD.perfil_id;
      IF NEW.titulo IS DISTINCT FROM OLD.titulo OR NEW.mensagem IS DISTINCT FROM OLD.mensagem THEN
        NEW.editado_em := now();
      ELSE NEW.editado_em := OLD.editado_em; END IF;
    ELSE
      NEW.editado_em := NULL;
      IF NEW.publicar_em < now() THEN NEW.publicar_em := now(); END IF;
      IF NEW.perfil_id IS DISTINCT FROM OLD.perfil_id AND NOT public.pode_enviar_como(NEW.perfil_id) THEN
        RAISE EXCEPTION 'Você não pode enviar avisos como este perfil';
      END IF;
    END IF;
  END IF;
  IF NEW.expira_em IS NOT NULL AND NEW.expira_em <= NEW.publicar_em THEN
    RAISE EXCEPTION 'A data de expiração precisa ser depois da publicação';
  END IF;
  RETURN NEW;
END $function$;