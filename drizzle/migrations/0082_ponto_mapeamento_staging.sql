-- Complementos de staging seguro sobre 0081_ponto_mapeamento.
-- Não altera departamento_relacoes nem aplica em ponto_mapeamento.

-- Deduplicação: mesmo hash só em uma carga aberta (dry_run/pronta).
-- Após cancelada/aplicada/revertida, o mesmo arquivo pode ser reenviado.
CREATE UNIQUE INDEX IF NOT EXISTS ponto_mapeamento_cargas_hash_aberta_uidx
  ON public.ponto_mapeamento_cargas (arquivo_hash)
  WHERE status IN ('dry_run', 'pronta');

-- Histórico: nenhuma exclusão física de cargas (inclui dry_run).
-- Limpeza / reenvio: cancelar_carga_ponto (dry_run|pronta → cancelada) libera o hash
-- do índice parcial; linhas continuam imutáveis fora de dry_run (trigger 0081).
-- Motivo: DELETE da carga com ON DELETE CASCADE + proteger_linhas_carga_ponto exige
-- status dry_run nas linhas, mas a política de produto é preservar o histórico e
-- não depender de exclusão física. Bloquear todos os status evita CASCADE frágil.
CREATE OR REPLACE FUNCTION public.proteger_carga_ponto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Não é permitido excluir carga com status %', OLD.status;
END $$;
REVOKE ALL ON FUNCTION public.proteger_carga_ponto() FROM PUBLIC, anon, authenticated;

-- Integridade: nunca inclui valores de tangerino_id nas mensagens.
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
    RAISE EXCEPTION 'Identificador SharePoint vazio nas linhas: %', _msg;
  END IF;

  SELECT string_agg(min_linha::text, ', ' ORDER BY min_linha) INTO _msg
  FROM (
    SELECT min(linha_numero) AS min_linha
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id
    GROUP BY lower(btrim(email_corporativo))
    HAVING count(*) > 1
  ) d;
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'E-mail duplicado na carga (linhas representativas): %', _msg;
  END IF;

  SELECT string_agg(min_linha::text, ', ' ORDER BY min_linha) INTO _msg
  FROM (
    SELECT min(linha_numero) AS min_linha
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id
    GROUP BY btrim(sharepoint_item_id)
    HAVING count(*) > 1
  ) d;
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'Identificador SharePoint duplicado na carga (linhas representativas): %', _msg;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND participa_controle
    AND (tangerino_id IS NULL OR btrim(tangerino_id) = '');
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'Participante sem ID Tangerino nas linhas: %', _msg;
  END IF;

  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND NOT participa_controle
    AND tangerino_id IS NOT NULL
    AND btrim(tangerino_id) <> '';
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'Não participante com ID Tangerino preenchido nas linhas: %', _msg;
  END IF;

  -- Somente números das linhas envolvidas; nunca os valores do ID.
  SELECT string_agg(linha_numero::text, ', ' ORDER BY linha_numero) INTO _msg
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id
    AND participa_controle
    AND tangerino_id IS NOT NULL
    AND btrim(tangerino_id) <> ''
    AND btrim(tangerino_id) IN (
      SELECT btrim(t2.tangerino_id)
      FROM public.ponto_mapeamento_carga_linhas t2
      WHERE t2.carga_id = _carga_id
        AND t2.participa_controle
        AND t2.tangerino_id IS NOT NULL
        AND btrim(t2.tangerino_id) <> ''
      GROUP BY btrim(t2.tangerino_id)
      HAVING count(*) > 1
    );
  IF _msg IS NOT NULL THEN
    RAISE EXCEPTION 'ID Tangerino duplicado entre participantes nas linhas: %', _msg;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.validar_integridade_carga_ponto(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_integridade_carga_ponto(uuid) TO service_role;

/**
 * Grava carga + linhas + relatório em uma única transação.
 * Permanece em dry_run (nunca aplica em ponto_mapeamento).
 * _linhas: jsonb array com os campos do staging.
 */
CREATE OR REPLACE FUNCTION public.gravar_carga_ponto_staging(
  _arquivo_nome text,
  _arquivo_hash text,
  _modo text,
  _criado_por uuid,
  _relatorio jsonb,
  _linhas jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _carga_id uuid;
  _hash text;
  _nome text;
  _qtd_payload integer;
  _qtd_inseridas integer;
  _tem_erros boolean;
  _item jsonb;
  _linha_numero integer;
BEGIN
  PERFORM pg_advisory_xact_lock(730043);

  _nome := nullif(btrim(coalesce(_arquivo_nome, '')), '');
  -- SHA-256 em hex (64 chars); o cálculo dos bytes fica na server function.
  _hash := lower(btrim(coalesce(_arquivo_hash, '')));
  IF _nome IS NULL THEN
    RAISE EXCEPTION 'Nome do arquivo obrigatório';
  END IF;
  IF _hash = '' OR _hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Hash do arquivo inválido';
  END IF;
  IF _modo IS NULL OR _modo NOT IN ('incremental', 'substituicao_total') THEN
    RAISE EXCEPTION 'Modo de carga inválido';
  END IF;
  IF _linhas IS NULL OR jsonb_typeof(_linhas) <> 'array' THEN
    RAISE EXCEPTION 'Linhas do staging inválidas';
  END IF;

  _qtd_payload := jsonb_array_length(_linhas);
  IF _qtd_payload < 1 THEN
    RAISE EXCEPTION 'Informe ao menos uma linha para o staging';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ponto_mapeamento_cargas
    WHERE arquivo_hash = _hash
      AND status IN ('dry_run', 'pronta')
  ) THEN
    RAISE EXCEPTION 'Já existe carga aberta para este arquivo';
  END IF;

  BEGIN
    INSERT INTO public.ponto_mapeamento_cargas (
      criado_por, arquivo_nome, arquivo_hash, modo, status, relatorio
    ) VALUES (
      _criado_por, _nome, _hash, _modo, 'dry_run', coalesce(_relatorio, '{}'::jsonb)
    )
    RETURNING id INTO _carga_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Já existe carga aberta para este arquivo';
  END;

  FOR _item IN SELECT value FROM jsonb_array_elements(_linhas)
  LOOP
    IF jsonb_typeof(_item) <> 'object' THEN
      RAISE EXCEPTION 'Linha de staging inválida';
    END IF;

    _linha_numero := NULLIF(_item->>'linha_numero', '')::integer;
    IF _linha_numero IS NULL OR _linha_numero < 1 THEN
      RAISE EXCEPTION 'Número de linha inválido no staging';
    END IF;

    INSERT INTO public.ponto_mapeamento_carga_linhas (
      carga_id,
      linha_numero,
      email_corporativo,
      sharepoint_item_id,
      nome,
      departamento,
      regime,
      nivel_hierarquico,
      gestor_direto_email,
      participa_controle,
      tangerino_id,
      situacao_cadastro,
      resultado,
      mensagens
    ) VALUES (
      _carga_id,
      _linha_numero,
      lower(btrim(coalesce(_item->>'email_corporativo', ''))),
      NULLIF(btrim(coalesce(_item->>'sharepoint_item_id', '')), ''),
      NULLIF(btrim(coalesce(_item->>'nome', '')), ''),
      NULLIF(btrim(coalesce(_item->>'departamento', '')), ''),
      NULLIF(btrim(coalesce(_item->>'regime', '')), ''),
      NULLIF(btrim(coalesce(_item->>'nivel_hierarquico', '')), ''),
      NULLIF(lower(btrim(coalesce(_item->>'gestor_direto_email', ''))), ''),
      coalesce((_item->>'participa_controle')::boolean, false),
      NULLIF(btrim(coalesce(_item->>'tangerino_id', '')), ''),
      NULLIF(btrim(coalesce(_item->>'situacao_cadastro', '')), ''),
      coalesce(nullif(btrim(coalesce(_item->>'resultado', '')), ''), 'erro'),
      coalesce(
        (
          SELECT coalesce(array_agg(x), '{}'::text[])
          FROM jsonb_array_elements_text(coalesce(_item->'mensagens', '[]'::jsonb)) AS t(x)
        ),
        '{}'::text[]
      )
    );
  END LOOP;

  SELECT count(*) INTO _qtd_inseridas
  FROM public.ponto_mapeamento_carga_linhas
  WHERE carga_id = _carga_id;

  IF _qtd_inseridas IS DISTINCT FROM _qtd_payload THEN
    RAISE EXCEPTION 'Quantidade de linhas inconsistente no staging';
  END IF;

  SELECT exists(
    SELECT 1
    FROM public.ponto_mapeamento_carga_linhas
    WHERE carga_id = _carga_id AND resultado = 'erro'
  ) INTO _tem_erros;

  -- Sempre dry_run aqui; marcar pronta é etapa explícita posterior.
  UPDATE public.ponto_mapeamento_cargas
     SET relatorio = coalesce(_relatorio, '{}'::jsonb),
         status = 'dry_run'
   WHERE id = _carga_id;

  RETURN jsonb_build_object(
    'carga_id', _carga_id,
    'status', 'dry_run',
    'total_linhas', _qtd_inseridas,
    'tem_erros', _tem_erros
  );
END $$;

REVOKE ALL ON FUNCTION public.gravar_carga_ponto_staging(text, text, text, uuid, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_carga_ponto_staging(text, text, text, uuid, jsonb, jsonb)
  TO service_role;
