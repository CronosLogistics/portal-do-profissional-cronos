-- Endurece apply/revert de ponto_mapeamento:
-- - desliga row_security na transação (RLS sem policy não bloqueia o DEFINER)
-- - pausa auditoria por linha no bulk (1 registro resumido, sem tangerino_id)
-- - devolve jsonb de confirmação para a server function

CREATE OR REPLACE FUNCTION public.auditoria_registrar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _nome text;
  _o jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  _n jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  _r jsonb := coalesce(_n, _o);
  _antes jsonb; _depois jsonb;
  _k text;
  _modulo text; _artigo text; _alvo text; _acao text; _verbo text;
BEGIN
  PERFORM set_config('row_security', 'off', true);

  IF TG_OP = 'UPDATE' THEN
    _antes := '{}'; _depois := '{}';
    FOR _k IN SELECT jsonb_object_keys(_n) LOOP
      IF _k IN ('updated_at','atualizado_em','editado_em','revisao','sincronizacao_ate','sharepoint_registrado','tangerino_id') THEN CONTINUE; END IF;
      IF (_o -> _k) IS DISTINCT FROM (_n -> _k) THEN
        _antes := _antes || jsonb_build_object(_k, _o -> _k);
        _depois := _depois || jsonb_build_object(_k, _n -> _k);
      END IF;
    END LOOP;
    IF _depois = '{}' THEN RETURN NULL; END IF;
  ELSIF TG_OP = 'INSERT' THEN
    _depois := _n - 'tangerino_id';
  ELSE
    _antes := _o - 'tangerino_id';
  END IF;

  IF _uid IS NOT NULL THEN
    SELECT nullif(full_name,'') INTO _nome FROM profiles WHERE id = _uid;
  END IF;

  _verbo := CASE TG_OP WHEN 'INSERT' THEN 'Adicionou' WHEN 'UPDATE' THEN 'Editou' ELSE 'Excluiu' END;

  CASE TG_TABLE_NAME
    WHEN 'perfis' THEN _modulo := 'Perfis'; _artigo := 'o perfil'; _alvo := _r->>'nome';
    WHEN 'perfil_permissoes' THEN
      _modulo := 'Permissões';
      SELECT nome INTO _alvo FROM perfis WHERE id = (_r->>'perfil_id')::uuid;
      _alvo := 'Perfil: ' || coalesce(_alvo, '-');
      _acao := CASE TG_OP WHEN 'INSERT' THEN 'Concedeu a permissão ' ELSE 'Removeu a permissão ' END || (_r->>'permissao');
    WHEN 'usuario_perfis' THEN
      _modulo := 'Perfis';
      SELECT 'Usuário: ' || full_name INTO _alvo FROM profiles WHERE id = (_r->>'usuario_id')::uuid;
      SELECT nome INTO _k FROM perfis WHERE id = (_r->>'perfil_id')::uuid;
      _acao := CASE TG_OP WHEN 'INSERT' THEN 'Adicionou o perfil ' ELSE 'Removeu o perfil ' END || coalesce(_k, '-');
    WHEN 'benefits' THEN _modulo := 'Benefícios'; _artigo := 'o benefício'; _alvo := _r->>'title';
    WHEN 'partners' THEN _modulo := 'Parceiros'; _artigo := 'o parceiro'; _alvo := _r->>'name';
    WHEN 'reward_programs' THEN _modulo := 'Recompensas'; _artigo := 'o programa de recompensas'; _alvo := _r->>'title';
    WHEN 'avisos' THEN
      _modulo := 'Avisos'; _artigo := 'o aviso'; _alvo := _r->>'titulo';
      IF TG_OP = 'UPDATE' AND (_o->>'arquivado_em') IS NULL AND (_n->>'arquivado_em') IS NOT NULL THEN _acao := 'Arquivou o aviso'; END IF;
      IF TG_OP = 'INSERT' THEN _acao := 'Publicou o aviso'; END IF;
    WHEN 'formularios' THEN _modulo := 'Formulários'; _artigo := 'o formulário'; _alvo := _r->>'titulo';
    WHEN 'questionarios_internos' THEN _modulo := 'Formulários'; _artigo := 'o formulário interno'; _alvo := _r->>'titulo';
    WHEN 'documentos' THEN _modulo := 'Formulários'; _artigo := 'o documento'; _alvo := _r->>'titulo';
    WHEN 'site_content' THEN _modulo := 'Textos do portal'; _artigo := 'o texto'; _alvo := _r->>'key';
    WHEN 'ponto_mapeamento' THEN
      _modulo := 'Ponto'; _artigo := 'o mapeamento de ponto'; _alvo := coalesce(_r->>'email_corporativo', '');
    ELSE _modulo := TG_TABLE_NAME; _artigo := 'o registro'; _alvo := '';
  END CASE;

  INSERT INTO auditoria_logs (autor_id, autor_nome, modulo, operacao, acao, alvo, antes, depois)
  VALUES (_uid, coalesce(_nome, CASE WHEN _uid IS NULL THEN 'Sistema' ELSE 'Usuário' END), _modulo, TG_OP,
          coalesce(_acao, _verbo || ' ' || _artigo), coalesce(_alvo, ''), _antes, _depois);
  RETURN NULL;
END $$;

DROP FUNCTION IF EXISTS public.aplicar_carga_ponto_mapeamento(uuid);
CREATE OR REPLACE FUNCTION public.aplicar_carga_ponto_mapeamento(_carga_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _modo text;
  _status text;
  _antes jsonb;
  _linha record;
  _qtd integer;
  _linhas integer := 0;
BEGIN
  PERFORM set_config('row_security', 'off', true);
  PERFORM pg_advisory_xact_lock(730043);

  SELECT modo, status INTO _modo, _status
  FROM public.ponto_mapeamento_cargas WHERE id = _carga_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga não encontrada'; END IF;
  IF _status <> 'pronta' THEN RAISE EXCEPTION 'Carga não está pronta para apply (status=%)', _status; END IF;

  PERFORM public.validar_integridade_carga_ponto(_carga_id);

  SELECT count(*) INTO _qtd FROM public.ponto_mapeamento;
  IF _modo = 'substituicao_total' AND _qtd > 0 THEN
    RAISE EXCEPTION 'substituicao_total exige ponto_mapeamento vazia no apply';
  END IF;

  _antes := public.ponto_mapeamento_snapshot();
  UPDATE public.ponto_mapeamento_cargas
     SET snapshot_antes = _antes
   WHERE id = _carga_id;

  -- Bulk sem auditoria por linha (evita falha/timeout em massa); 1 log resumido ao final.
  ALTER TABLE public.ponto_mapeamento DISABLE TRIGGER auditoria_ponto_mapeamento;

  IF _modo = 'substituicao_total' THEN
    DELETE FROM public.ponto_mapeamento;
  END IF;

  FOR _linha IN
    SELECT *
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id
    ORDER BY linha_numero
  LOOP
    INSERT INTO public.ponto_mapeamento AS m (
      email_corporativo, sharepoint_item_id, participa_controle, tangerino_id, situacao, origem_carga_id, atualizado_em
    ) VALUES (
      lower(btrim(_linha.email_corporativo)),
      btrim(_linha.sharepoint_item_id),
      _linha.participa_controle,
      CASE
        WHEN _linha.participa_controle THEN btrim(_linha.tangerino_id)
        ELSE NULL
      END,
      NULLIF(btrim(_linha.situacao_cadastro), ''),
      _carga_id,
      now()
    )
    ON CONFLICT (email_corporativo) DO UPDATE SET
      sharepoint_item_id = excluded.sharepoint_item_id,
      participa_controle = excluded.participa_controle,
      tangerino_id = excluded.tangerino_id,
      situacao = excluded.situacao,
      origem_carga_id = excluded.origem_carga_id,
      atualizado_em = now();
    _linhas := _linhas + 1;
  END LOOP;

  ALTER TABLE public.ponto_mapeamento ENABLE TRIGGER auditoria_ponto_mapeamento;

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'aplicada',
    aplicada_em = now(),
    snapshot_depois = public.ponto_mapeamento_snapshot()
  WHERE id = _carga_id AND status = 'pronta';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como aplicada'; END IF;

  INSERT INTO public.auditoria_logs (autor_id, autor_nome, modulo, operacao, acao, alvo, antes, depois)
  VALUES (
    auth.uid(),
    coalesce((SELECT nullif(full_name,'') FROM public.profiles WHERE id = auth.uid()), 'Sistema'),
    'Ponto',
    'INSERT',
    'Aplicou carga de mapeamento de ponto',
    _carga_id::text,
    jsonb_build_object('total', jsonb_array_length(coalesce(_antes, '[]'::jsonb))),
    jsonb_build_object('total', _linhas, 'modo', _modo, 'carga_id', _carga_id)
  );

  RETURN jsonb_build_object(
    'status', 'aplicada',
    'modo', _modo,
    'carga_id', _carga_id,
    'total_linhas', _linhas
  );
END $$;

CREATE OR REPLACE FUNCTION public.reverter_carga_ponto_mapeamento(_carga_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _status text;
  _antes jsonb;
  _depois jsonb;
  _atual jsonb;
  _ultima uuid;
  _reg jsonb;
BEGIN
  PERFORM set_config('row_security', 'off', true);
  PERFORM pg_advisory_xact_lock(730043);

  SELECT status, snapshot_antes, snapshot_depois
    INTO _status, _antes, _depois
  FROM public.ponto_mapeamento_cargas WHERE id = _carga_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga não encontrada'; END IF;
  IF _status <> 'aplicada' THEN RAISE EXCEPTION 'Só é possível reverter carga aplicada'; END IF;
  IF _antes IS NULL OR _depois IS NULL THEN RAISE EXCEPTION 'Carga sem snapshots; reversão indisponível'; END IF;

  SELECT id INTO _ultima
  FROM public.ponto_mapeamento_cargas
  WHERE status = 'aplicada'
  ORDER BY aplicada_em DESC NULLS LAST, criado_em DESC, id DESC
  LIMIT 1;
  IF _ultima IS DISTINCT FROM _carga_id THEN
    RAISE EXCEPTION 'Só a última carga aplicada pode ser revertida';
  END IF;

  _atual := public.ponto_mapeamento_snapshot();
  IF _atual IS DISTINCT FROM _depois THEN
    RAISE EXCEPTION 'Estado atual difere do snapshot pós-apply; reversão bloqueada';
  END IF;

  ALTER TABLE public.ponto_mapeamento DISABLE TRIGGER auditoria_ponto_mapeamento;
  DELETE FROM public.ponto_mapeamento;
  FOR _reg IN SELECT value FROM jsonb_array_elements(_antes) LOOP
    INSERT INTO public.ponto_mapeamento (
      email_corporativo, sharepoint_item_id, participa_controle, tangerino_id, situacao, origem_carga_id, atualizado_em
    ) VALUES (
      _reg->>'email_corporativo',
      _reg->>'sharepoint_item_id',
      (_reg->>'participa_controle')::boolean,
      NULLIF(_reg->>'tangerino_id', ''),
      NULLIF(_reg->>'situacao', ''),
      NULLIF(_reg->>'origem_carga_id', '')::uuid,
      coalesce((_reg->>'atualizado_em')::timestamptz, now())
    );
  END LOOP;
  ALTER TABLE public.ponto_mapeamento ENABLE TRIGGER auditoria_ponto_mapeamento;

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'revertida',
    revertida_em = now()
  WHERE id = _carga_id AND status = 'aplicada';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como revertida'; END IF;

  INSERT INTO public.auditoria_logs (autor_id, autor_nome, modulo, operacao, acao, alvo, antes, depois)
  VALUES (
    auth.uid(),
    coalesce((SELECT nullif(full_name,'') FROM public.profiles WHERE id = auth.uid()), 'Sistema'),
    'Ponto',
    'UPDATE',
    'Reverteu carga de mapeamento de ponto',
    _carga_id::text,
    jsonb_build_object('total', jsonb_array_length(coalesce(_depois, '[]'::jsonb))),
    jsonb_build_object('total', jsonb_array_length(coalesce(_antes, '[]'::jsonb)))
  );
END $$;

REVOKE ALL ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) TO service_role;

-- Policies para leituras/contagens via service_role (DEFINER já desliga RLS; isto cobre o admin client).
DROP POLICY IF EXISTS ponto_mapeamento_service_all ON public.ponto_mapeamento;
CREATE POLICY ponto_mapeamento_service_all ON public.ponto_mapeamento
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ponto_mapeamento_cargas_service_all ON public.ponto_mapeamento_cargas;
CREATE POLICY ponto_mapeamento_cargas_service_all ON public.ponto_mapeamento_cargas
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ponto_mapeamento_carga_linhas_service_all ON public.ponto_mapeamento_carga_linhas;
CREATE POLICY ponto_mapeamento_carga_linhas_service_all ON public.ponto_mapeamento_carga_linhas
  FOR ALL TO service_role USING (true) WITH CHECK (true);
