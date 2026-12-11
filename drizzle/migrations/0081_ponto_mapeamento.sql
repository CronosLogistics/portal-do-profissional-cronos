-- Hierarquia (departamento_relacoes etc.) não é alterada.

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
  IF TG_OP = 'UPDATE' THEN
    _antes := '{}'; _depois := '{}';
    FOR _k IN SELECT jsonb_object_keys(_n) LOOP
      IF _k IN ('updated_at','atualizado_em','editado_em','revisao','sincronizacao_ate','sharepoint_registrado') THEN CONTINUE; END IF;
      IF (_o -> _k) IS DISTINCT FROM (_n -> _k) THEN
        _antes := _antes || jsonb_build_object(_k, _o -> _k);
        _depois := _depois || jsonb_build_object(_k, _n -> _k);
      END IF;
    END LOOP;
    IF _depois = '{}' THEN RETURN NULL; END IF;
  ELSIF TG_OP = 'INSERT' THEN _depois := _n;
  ELSE _antes := _o;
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
REVOKE ALL ON FUNCTION public.auditoria_registrar() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.ponto_mapeamento_cargas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES public.profiles(id),
  arquivo_nome text NOT NULL,
  arquivo_hash text NOT NULL,
  modo text NOT NULL CHECK (modo IN ('incremental', 'substituicao_total')),
  status text NOT NULL CHECK (status IN ('dry_run', 'pronta', 'aplicada', 'revertida', 'cancelada')),
  relatorio jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot_antes jsonb,
  snapshot_depois jsonb,
  aplicada_em timestamptz,
  revertida_em timestamptz
);

CREATE TABLE public.ponto_mapeamento (
  email_corporativo text PRIMARY KEY,
  sharepoint_item_id text NOT NULL,
  participa_controle boolean NOT NULL,
  tangerino_id text,
  situacao text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  origem_carga_id uuid REFERENCES public.ponto_mapeamento_cargas(id),
  CONSTRAINT ponto_mapeamento_email_normalizado
    CHECK (email_corporativo = lower(trim(email_corporativo)) AND email_corporativo <> ''),
  CONSTRAINT ponto_mapeamento_item_nao_vazio
    CHECK (length(trim(sharepoint_item_id)) > 0),
  CONSTRAINT ponto_mapeamento_participa_id
    CHECK (
      (participa_controle AND tangerino_id IS NOT NULL AND length(trim(tangerino_id)) > 0)
      OR (NOT participa_controle AND tangerino_id IS NULL)
    )
);
CREATE UNIQUE INDEX ponto_mapeamento_item_uidx ON public.ponto_mapeamento (sharepoint_item_id);
CREATE UNIQUE INDEX ponto_mapeamento_tangerino_uidx ON public.ponto_mapeamento (tangerino_id) WHERE tangerino_id IS NOT NULL;

CREATE TABLE public.ponto_mapeamento_carga_linhas (
  carga_id uuid NOT NULL REFERENCES public.ponto_mapeamento_cargas(id) ON DELETE CASCADE,
  linha_numero integer NOT NULL,
  email_corporativo text NOT NULL,
  sharepoint_item_id text,
  nome text,
  departamento text,
  regime text,
  nivel_hierarquico text,
  gestor_direto_email text,
  participa_controle boolean NOT NULL,
  tangerino_id text,
  situacao_cadastro text,
  resultado text NOT NULL CHECK (resultado IN ('ok', 'aviso', 'erro')),
  mensagens text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (carga_id, linha_numero)
);

-- Linhas do staging só mudam em dry_run; UPDATE não pode trocar carga_id nem linha_numero.
CREATE OR REPLACE FUNCTION public.proteger_linhas_carga_ponto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _carga_id uuid;
  _status text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.carga_id IS DISTINCT FROM OLD.carga_id THEN
      RAISE EXCEPTION 'Não é permitido transferir linha entre cargas';
    END IF;
    IF NEW.linha_numero IS DISTINCT FROM OLD.linha_numero THEN
      RAISE EXCEPTION 'Não é permitido alterar linha_numero do staging';
    END IF;
    _carga_id := OLD.carga_id;
  ELSIF TG_OP = 'INSERT' THEN
    _carga_id := NEW.carga_id;
  ELSE
    _carga_id := OLD.carga_id;
  END IF;

  SELECT status INTO _status
  FROM public.ponto_mapeamento_cargas
  WHERE id = _carga_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Carga % não encontrada', _carga_id;
  END IF;
  IF _status IS DISTINCT FROM 'dry_run' THEN
    RAISE EXCEPTION 'Linhas imutáveis após dry_run (status=%)', _status;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.proteger_linhas_carga_ponto() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER ponto_mapeamento_carga_linhas_imutaveis
  BEFORE INSERT OR UPDATE OR DELETE ON public.ponto_mapeamento_carga_linhas
  FOR EACH ROW EXECUTE FUNCTION public.proteger_linhas_carga_ponto();

-- Não apagar carga aplicada/pronta/revertida (histórico).
CREATE OR REPLACE FUNCTION public.proteger_carga_ponto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('pronta', 'aplicada', 'revertida') THEN
    RAISE EXCEPTION 'Não é permitido excluir carga com status %', OLD.status;
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.proteger_carga_ponto() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER ponto_mapeamento_cargas_proteger_delete
  BEFORE DELETE ON public.ponto_mapeamento_cargas
  FOR EACH ROW EXECUTE FUNCTION public.proteger_carga_ponto();

CREATE OR REPLACE FUNCTION public.ponto_mapeamento_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(row_to_json(p)::jsonb ORDER BY p.email_corporativo), '[]'::jsonb)
  FROM public.ponto_mapeamento p;
$$;

-- Revalidação de integridade do staging (apply / marcar pronta).
CREATE OR REPLACE FUNCTION public.validar_integridade_carga_ponto(_carga_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _qtd integer;
  _erros_resultado integer;
  _msg text;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE resultado = 'erro')
    INTO _qtd, _erros_resultado
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id;

  IF _qtd = 0 THEN
    RAISE EXCEPTION 'Carga sem linhas no staging';
  END IF;
  IF _erros_resultado > 0 THEN
    RAISE EXCEPTION 'Carga possui % linha(s) com resultado=erro', _erros_resultado;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND (email_corporativo IS NULL OR btrim(email_corporativo) = ''
         OR email_corporativo !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
         OR email_corporativo <> lower(btrim(email_corporativo)));
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'E-mail vazio, inválido ou não normalizado nas linhas: %', _msg;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND (sharepoint_item_id IS NULL OR btrim(sharepoint_item_id) = '');
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'sharepoint_item_id vazio nas linhas: %', _msg;
  END IF;

  SELECT string_agg(email_corporativo, ', ' ORDER BY email_corporativo) INTO _msg
  FROM (
    SELECT lower(btrim(email_corporativo)) AS email_corporativo
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id
    GROUP BY lower(btrim(email_corporativo))
    HAVING count(*) > 1
  ) d;
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'E-mail duplicado na carga: %', _msg;
  END IF;

  SELECT string_agg(sharepoint_item_id, ', ' ORDER BY sharepoint_item_id) INTO _msg
  FROM (
    SELECT btrim(sharepoint_item_id) AS sharepoint_item_id
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id
    GROUP BY btrim(sharepoint_item_id)
    HAVING count(*) > 1
  ) d;
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'sharepoint_item_id duplicado na carga: %', _msg;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND participa_controle
    AND (tangerino_id IS NULL OR btrim(tangerino_id) = '');
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'Participante sem tangerino_id nas linhas: %', _msg;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND NOT participa_controle
    AND tangerino_id IS NOT NULL
    AND btrim(tangerino_id) <> '';
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'Não participante com tangerino_id preenchido nas linhas: %', _msg;
  END IF;

  SELECT string_agg(tangerino_id, ', ' ORDER BY tangerino_id) INTO _msg
  FROM (
    SELECT btrim(tangerino_id) AS tangerino_id
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id AND participa_controle
    GROUP BY btrim(tangerino_id)
    HAVING count(*) > 1
  ) d;
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'tangerino_id duplicado entre participantes: %', _msg;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.validar_integridade_carga_ponto(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_integridade_carga_ponto(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.aplicar_carga_ponto_mapeamento(_carga_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _modo text;
  _status text;
  _antes jsonb;
  _linha record;
  _qtd integer;
BEGIN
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
  END LOOP;

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'aplicada',
    aplicada_em = now(),
    snapshot_depois = public.ponto_mapeamento_snapshot()
  WHERE id = _carga_id AND status = 'pronta';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como aplicada'; END IF;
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

  UPDATE public.ponto_mapeamento_cargas SET
    status = 'revertida',
    revertida_em = now()
  WHERE id = _carga_id AND status = 'aplicada';
  IF NOT FOUND THEN RAISE EXCEPTION 'Falha ao marcar carga como revertida'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.marcar_carga_ponto_pronta(_carga_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _status text;
BEGIN
  PERFORM pg_advisory_xact_lock(730043);

  SELECT status INTO _status
  FROM public.ponto_mapeamento_cargas WHERE id = _carga_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga não encontrada'; END IF;
  IF _status <> 'dry_run' THEN RAISE EXCEPTION 'Transição dry_run→pronta inválida (status=%)', _status; END IF;

  PERFORM public.validar_integridade_carga_ponto(_carga_id);

  UPDATE public.ponto_mapeamento_cargas SET status = 'pronta'
  WHERE id = _carga_id AND status = 'dry_run';
  IF NOT FOUND THEN RAISE EXCEPTION 'Transição dry_run→pronta inválida'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.cancelar_carga_ponto(_carga_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(730043);
  UPDATE public.ponto_mapeamento_cargas SET status = 'cancelada'
  WHERE id = _carga_id AND status IN ('dry_run', 'pronta');
  IF NOT FOUND THEN RAISE EXCEPTION 'Transição para cancelada inválida'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.ponto_mapeamento_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marcar_carga_ponto_pronta(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancelar_carga_ponto(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ponto_mapeamento_snapshot() TO service_role;
GRANT EXECUTE ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.marcar_carga_ponto_pronta(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancelar_carga_ponto(uuid) TO service_role;

REVOKE ALL ON TABLE public.ponto_mapeamento FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ponto_mapeamento_cargas FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ponto_mapeamento_carga_linhas FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ponto_mapeamento TO service_role;
GRANT ALL ON TABLE public.ponto_mapeamento_cargas TO service_role;
GRANT ALL ON TABLE public.ponto_mapeamento_carga_linhas TO service_role;

ALTER TABLE public.ponto_mapeamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ponto_mapeamento_cargas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ponto_mapeamento_carga_linhas ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER auditoria_ponto_mapeamento
  AFTER INSERT OR UPDATE OR DELETE ON public.ponto_mapeamento
  FOR EACH ROW EXECUTE FUNCTION public.auditoria_registrar();
