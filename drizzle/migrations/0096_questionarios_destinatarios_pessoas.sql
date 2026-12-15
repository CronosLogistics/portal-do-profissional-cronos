-- Audience can target people and/or departments (mention-style). Empty both arrays = all active professionals.
ALTER TABLE public.questionarios_internos ADD COLUMN usuarios_ids uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.questionarios_internos.usuarios_ids IS 'Optional explicit recipient user IDs; combined with departamentos_ids as a union. Empty with empty departamentos_ids targets everyone. Immutable after publication.';
ALTER TABLE public.questionarios_rascunhos ADD COLUMN usuarios_ids uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.questionarios_rascunhos.usuarios_ids IS 'Draft person audience; combined with departamentos_ids.';

CREATE OR REPLACE FUNCTION public.questionario_para_usuario(_questionario_id uuid, _usuario_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user(_usuario_id) AND EXISTS (
    SELECT 1 FROM public.questionarios_internos q
    WHERE q.id = _questionario_id
      AND (
        (cardinality(q.departamentos_ids) = 0 AND cardinality(q.usuarios_ids) = 0)
        OR _usuario_id = ANY (q.usuarios_ids)
        OR EXISTS (
          SELECT 1 FROM public.profissional_departamento pd
          WHERE pd.usuario_id = _usuario_id AND pd.departamento_id = ANY (q.departamentos_ids)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.resolver_destinatarios_questionario(
  _departamentos_ids text[] DEFAULT '{}',
  _usuarios_ids uuid[] DEFAULT '{}'
) RETURNS TABLE(tipo text, id text, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM (
    SELECT 'departamento'::text AS tipo, d.id, d.nome
    FROM public.departamentos_portal d
    WHERE d.id = ANY (coalesce(_departamentos_ids, '{}'))
    UNION ALL
    SELECT 'pessoa'::text, p.id::text, coalesce(nullif(p.full_name, ''), p.email)
    FROM public.profiles p
    WHERE p.id = ANY (coalesce(_usuarios_ids, '{}'))
  ) x
  ORDER BY tipo DESC, nome;
$$;
REVOKE ALL ON FUNCTION public.resolver_destinatarios_questionario(text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_destinatarios_questionario(text[], uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.questionarios_validar_destinatarios() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.departamentos_ids IS DISTINCT FROM OLD.departamentos_ids
    OR NEW.usuarios_ids IS DISTINCT FROM OLD.usuarios_ids
  ) THEN
    RAISE EXCEPTION 'Os destinatários não podem mudar após a publicação';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.departamentos_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.departamentos_portal d WHERE d.id = x.id)
  ) THEN
    RAISE EXCEPTION 'Selecione departamentos válidos';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.usuarios_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = x.id AND p.is_active)
  ) THEN
    RAISE EXCEPTION 'Selecione profissionais ativos válidos';
  END IF;
  NEW.departamentos_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.departamentos_ids) x(id) ORDER BY id);
  NEW.usuarios_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.usuarios_ids) x(id) ORDER BY id);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.questionarios_rascunhos_validar_destinatarios() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.departamentos_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.departamentos_portal d WHERE d.id = x.id)
  ) THEN
    RAISE EXCEPTION 'Selecione departamentos válidos';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.usuarios_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = x.id AND p.is_active)
  ) THEN
    RAISE EXCEPTION 'Selecione profissionais ativos válidos';
  END IF;
  NEW.departamentos_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.departamentos_ids) x(id) ORDER BY id);
  NEW.usuarios_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.usuarios_ids) x(id) ORDER BY id);
  RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS public.criar_questionario(text, text, boolean, jsonb, text[]);
CREATE FUNCTION public.criar_questionario(
  _titulo text,
  _descricao text,
  _anonimo boolean,
  _perguntas jsonb,
  _departamentos_ids text[] DEFAULT '{}',
  _usuarios_ids uuid[] DEFAULT '{}'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE novo uuid;
BEGIN
  IF NOT public.is_active_user(auth.uid()) OR NOT public.tem_permissao('formularios.gerenciar') THEN RAISE EXCEPTION 'Sem permissão para gerenciar formulários'; END IF;
  IF _titulo IS NULL OR length(trim(_titulo)) NOT BETWEEN 1 AND 200 OR _descricao IS NULL OR length(_descricao) > 10000 OR _anonimo IS NULL THEN RAISE EXCEPTION 'Questionário inválido'; END IF;
  PERFORM public.validar_perguntas_questionario(_perguntas);
  INSERT INTO public.questionarios_internos(titulo, descricao, anonimo, perguntas, criador_id, departamentos_ids, usuarios_ids)
  VALUES (trim(_titulo), _descricao, _anonimo, _perguntas, auth.uid(), coalesce(_departamentos_ids, '{}'), coalesce(_usuarios_ids, '{}'))
  RETURNING id INTO novo;
  RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.criar_questionario(text, text, boolean, jsonb, text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_questionario(text, text, boolean, jsonb, text[], uuid[]) TO authenticated;

DROP FUNCTION IF EXISTS public.criar_questionario_com_prazo(text, text, boolean, jsonb, date, text[]);
CREATE FUNCTION public.criar_questionario_com_prazo(
  _titulo text,
  _descricao text,
  _anonimo boolean,
  _perguntas jsonb,
  _expira_em date DEFAULT NULL,
  _departamentos_ids text[] DEFAULT '{}',
  _usuarios_ids uuid[] DEFAULT '{}'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE novo uuid;
BEGIN
  novo := public.criar_questionario(_titulo, _descricao, _anonimo, _perguntas, _departamentos_ids, _usuarios_ids);
  UPDATE public.questionarios_internos SET expira_em = _expira_em WHERE id = novo;
  RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.criar_questionario_com_prazo(text, text, boolean, jsonb, date, text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_questionario_com_prazo(text, text, boolean, jsonb, date, text[], uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.listar_questionarios() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_active_user(auth.uid()) THEN RAISE EXCEPTION 'Profissional inativo'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', q.id,
      'titulo', q.titulo,
      'descricao', q.descricao,
      'anonimo', q.anonimo,
      'perguntas', q.perguntas,
      'excluindo', q.excluindo,
      'expira_em', q.expira_em,
      'expirado', NOT public.questionario_prazo_vigente(q.expira_em),
      'departamentos_ids', q.departamentos_ids,
      'usuarios_ids', q.usuarios_ids,
      'destinatarios', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('tipo', r.tipo, 'id', r.id, 'nome', r.nome))
        FROM public.resolver_destinatarios_questionario(q.departamentos_ids, q.usuarios_ids) r
      ), '[]'::jsonb),
      'destinado', public.questionario_para_usuario(q.id, auth.uid()),
      'respondido', EXISTS (
        SELECT 1 FROM public.questionarios_participacoes p
        WHERE p.questionario_id = q.id AND p.usuario_id = auth.uid()
      )
    ) ORDER BY q.criado_em DESC)
    FROM public.questionarios_internos q
    WHERE (public.questionario_para_usuario(q.id, auth.uid()) OR public.tem_permissao('formularios.gerenciar'))
      AND (NOT q.excluindo OR public.tem_permissao('formularios.gerenciar'))
      AND (
        public.questionario_prazo_vigente(q.expira_em)
        OR public.tem_permissao('formularios.gerenciar')
        OR EXISTS (
          SELECT 1 FROM public.questionarios_participacoes p
          WHERE p.questionario_id = q.id AND p.usuario_id = auth.uid()
        )
      )
  ), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.gestao_questionario(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE formulario public.questionarios_internos; total bigint; respondidos bigint; pendentes jsonb; respostas jsonb;
BEGIN
  IF NOT public.is_active_user(auth.uid()) OR NOT public.tem_permissao('formularios.gerenciar') THEN RAISE EXCEPTION 'Sem permissão para gerenciar formulários'; END IF;
  SELECT * INTO formulario FROM public.questionarios_internos WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questionário não encontrado'; END IF;
  SELECT count(*) INTO total FROM public.profiles u WHERE public.questionario_para_usuario(_id, u.id);
  SELECT count(*) INTO respondidos
  FROM public.profiles u
  JOIN public.questionarios_participacoes p ON p.usuario_id = u.id
  WHERE public.questionario_para_usuario(_id, u.id) AND p.questionario_id = _id;
  IF NOT formulario.anonimo THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('nome', u.full_name, 'email', u.email) ORDER BY u.full_name), '[]'::jsonb)
    INTO pendentes
    FROM public.profiles u
    WHERE public.questionario_para_usuario(_id, u.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.questionarios_participacoes p
        WHERE p.usuario_id = u.id AND p.questionario_id = _id
      );
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'perguntas', COALESCE(r.perguntas, formulario.perguntas),
    'respostas', r.respostas,
    'nome', CASE WHEN formulario.anonimo THEN NULL ELSE u.full_name END,
    'email', CASE WHEN formulario.anonimo THEN NULL ELSE u.email END
  ) ORDER BY r.id), '[]'::jsonb)
  INTO respostas
  FROM public.questionarios_respostas r
  LEFT JOIN public.profiles u ON u.id = r.respondente_id
  WHERE r.questionario_id = _id;
  RETURN jsonb_build_object(
    'total', total,
    'respondidos', respondidos,
    'pendentes', total - respondidos,
    'pessoasPendentes', pendentes,
    'respostas', respostas,
    'departamentos_ids', formulario.departamentos_ids,
    'usuarios_ids', formulario.usuarios_ids,
    'sharepointPendente', NOT formulario.sharepoint_registrado OR EXISTS (
      SELECT 1 FROM public.questionarios_respostas r WHERE r.questionario_id = _id AND NOT r.sharepoint_registrado
    )
  );
END $$;

CREATE OR REPLACE FUNCTION public.responder_questionario(_id uuid, _respostas jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE formulario public.questionarios_internos; pergunta jsonb; resposta jsonb; novo uuid; i int; tipo text; opcoes jsonb; escolhida text;
BEGIN
  IF NOT public.is_active_user(auth.uid()) THEN RAISE EXCEPTION 'Profissional inativo'; END IF;
  SELECT * INTO formulario FROM public.questionarios_internos WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questionário não encontrado'; END IF;
  IF formulario.excluindo THEN RAISE EXCEPTION 'Formulário em exclusão'; END IF;
  IF NOT public.questionario_para_usuario(_id, auth.uid()) THEN RAISE EXCEPTION 'Formulário indisponível para você'; END IF;
  IF _respostas IS NULL OR jsonb_typeof(_respostas) <> 'array' OR jsonb_array_length(_respostas) <> jsonb_array_length(formulario.perguntas) THEN RAISE EXCEPTION 'Responda todas as perguntas'; END IF;
  FOR i IN 0 .. jsonb_array_length(formulario.perguntas) - 1 LOOP
    pergunta := formulario.perguntas->i;
    resposta := _respostas->i;
    tipo := pergunta->>'tipo';
    IF tipo <> 'bloco' AND coalesce((pergunta->>'obrigatoria')::boolean, true) = false AND (resposta IS NULL OR resposta = 'null'::jsonb OR (jsonb_typeof(resposta) = 'string' AND trim(resposta#>>'{}') = '') OR (jsonb_typeof(resposta) = 'array' AND jsonb_array_length(resposta) = 0)) THEN CONTINUE; END IF;
    IF tipo = 'bloco' THEN
      IF resposta IS DISTINCT FROM 'null'::jsonb AND resposta IS NOT NULL THEN RAISE EXCEPTION 'Resposta inválida'; END IF;
    ELSIF tipo = 'texto' THEN
      IF jsonb_typeof(resposta) <> 'string' OR length(trim(resposta#>>'{}')) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Resposta inválida'; END IF;
    ELSIF tipo = 'radio' THEN
      IF jsonb_typeof(resposta) <> 'string' THEN RAISE EXCEPTION 'Resposta inválida'; END IF;
      escolhida := trim(resposta#>>'{}');
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(pergunta->'opcoes') o WHERE o = escolhida) THEN RAISE EXCEPTION 'Resposta inválida'; END IF;
    ELSIF tipo = 'checkbox' THEN
      IF jsonb_typeof(resposta) <> 'array' OR jsonb_array_length(resposta) < 1 OR jsonb_array_length(resposta) > 25 THEN RAISE EXCEPTION 'Resposta inválida'; END IF;
      opcoes := pergunta->'opcoes';
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(resposta) escolhida(val)
        WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(opcoes) o(val) WHERE o.val = escolhida.val)
      ) OR jsonb_array_length(resposta) <> (SELECT count(DISTINCT val) FROM jsonb_array_elements_text(resposta) t(val)) THEN
        RAISE EXCEPTION 'Resposta inválida';
      END IF;
    ELSE RAISE EXCEPTION 'Resposta inválida';
    END IF;
  END LOOP;
  INSERT INTO public.questionarios_participacoes(questionario_id, usuario_id) VALUES (_id, auth.uid());
  INSERT INTO public.questionarios_respostas(questionario_id, perguntas, respostas, respondente_id)
  VALUES (_id, formulario.perguntas, _respostas, CASE WHEN formulario.anonimo THEN NULL ELSE auth.uid() END) RETURNING id INTO novo;
  RETURN novo;
END $$;
