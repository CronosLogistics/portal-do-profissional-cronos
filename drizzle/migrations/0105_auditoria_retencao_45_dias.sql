-- Logs de auditoria permanecem 45 dias; depois disso a purga pode apagá-los.
-- Edição continua bloqueada. Exclusão antecipada também.

CREATE OR REPLACE FUNCTION public.auditoria_logs_proteger() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Logs de auditoria não podem ser alterados';
  END IF;
  IF TG_OP = 'DELETE' AND OLD.criado_em >= (now() - interval '45 days') THEN
    RAISE EXCEPTION 'Logs de auditoria ficam disponíveis por 45 dias';
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.auditoria_logs_proteger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS auditoria_logs_proteger ON public.auditoria_logs;
CREATE TRIGGER auditoria_logs_proteger
  BEFORE UPDATE OR DELETE ON public.auditoria_logs
  FOR EACH ROW EXECUTE FUNCTION public.auditoria_logs_proteger();

REVOKE UPDATE, DELETE ON public.auditoria_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.purgar_auditoria_logs() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE apagados integer;
BEGIN
  DELETE FROM public.auditoria_logs WHERE criado_em < (now() - interval '45 days');
  GET DIAGNOSTICS apagados = ROW_COUNT;
  RETURN apagados;
END $$;
REVOKE ALL ON FUNCTION public.purgar_auditoria_logs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purgar_auditoria_logs() TO service_role;
COMMENT ON FUNCTION public.purgar_auditoria_logs() IS 'Deletes audit logs older than 45 days; newer rows stay protected.';

DROP FUNCTION IF EXISTS public.listar_auditoria(uuid,text,date,date,integer,integer);
CREATE FUNCTION public.listar_auditoria(_autor uuid, _modulo text, _de date, _ate date, _limite integer, _deslocamento integer)
RETURNS TABLE(id uuid, criado_em timestamptz, autor_id uuid, autor_nome text, modulo text, operacao text, acao text, alvo text, antes jsonb, depois jsonb, total bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (usuario_tem_permissao(auth.uid(),'admin.usuarios') OR usuario_tem_permissao(auth.uid(),'admin.perfis')) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  PERFORM public.purgar_auditoria_logs();
  RETURN QUERY
  SELECT l.id, l.criado_em, l.autor_id, l.autor_nome, l.modulo, l.operacao, l.acao, l.alvo, l.antes, l.depois, count(*) OVER()
  FROM auditoria_logs l
  WHERE (_autor IS NULL OR l.autor_id = _autor)
    AND (_modulo IS NULL OR l.modulo = _modulo)
    AND (_de IS NULL OR l.criado_em >= (_de::timestamp AT TIME ZONE 'America/Sao_Paulo'))
    AND (_ate IS NULL OR l.criado_em < ((_ate + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
  ORDER BY l.criado_em DESC
  LIMIT least(greatest(coalesce(_limite,50),1),200) OFFSET greatest(coalesce(_deslocamento,0),0);
END $$;
REVOKE ALL ON FUNCTION public.listar_auditoria(uuid,text,date,date,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_auditoria(uuid,text,date,date,integer,integer) TO authenticated;

DROP FUNCTION IF EXISTS public.autores_auditoria();
CREATE FUNCTION public.autores_auditoria()
RETURNS TABLE(id uuid, nome text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (usuario_tem_permissao(auth.uid(),'admin.usuarios') OR usuario_tem_permissao(auth.uid(),'admin.perfis')) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  PERFORM public.purgar_auditoria_logs();
  RETURN QUERY SELECT DISTINCT ON (l.autor_id) l.autor_id, l.autor_nome FROM auditoria_logs l WHERE l.autor_id IS NOT NULL ORDER BY l.autor_id, l.criado_em DESC;
END $$;
REVOKE ALL ON FUNCTION public.autores_auditoria() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.autores_auditoria() TO authenticated;
