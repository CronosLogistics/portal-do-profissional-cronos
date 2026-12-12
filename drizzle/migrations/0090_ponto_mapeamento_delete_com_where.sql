-- O Postgres hospedado recusa DELETE sem WHERE (SQLSTATE 21000).
-- Apply/revert da 0088 passam a apagar com predicado em todas as linhas.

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
  PERFORM pg_advisory_xact_lock(730043);
  PERFORM set_config('app.ponto_carga_bulk', '1', true);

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

  IF _modo = 'substituicao_total' THEN
    DELETE FROM public.ponto_mapeamento WHERE email_corporativo IS NOT NULL;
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

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'aplicada',
    aplicada_em = now(),
    snapshot_depois = public.ponto_mapeamento_snapshot()
  WHERE id = _carga_id AND status = 'pronta';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como aplicada'; END IF;

  BEGIN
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
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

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
  PERFORM pg_advisory_xact_lock(730043);
  PERFORM set_config('app.ponto_carga_bulk', '1', true);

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

  DELETE FROM public.ponto_mapeamento WHERE email_corporativo IS NOT NULL;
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

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'revertida',
    revertida_em = now()
  WHERE id = _carga_id AND status = 'aplicada';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como revertida'; END IF;

  BEGIN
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
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END $$;

REVOKE ALL ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
