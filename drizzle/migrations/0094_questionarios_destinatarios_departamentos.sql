-- Destinatários por departamento sincronizado, no mesmo modelo dos avisos:
-- array vazio = todos os profissionais ativos; IDs = departamentos atuais; imutável após a publicação.
ALTER TABLE public.questionarios_internos ADD COLUMN departamentos_ids text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.questionarios_internos.departamentos_ids IS 'Empty array targets all active professionals; otherwise targets synchronized current departments. Immutable after publication.';
ALTER TABLE public.questionarios_rascunhos ADD COLUMN departamentos_ids text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.questionarios_rascunhos.departamentos_ids IS 'Draft audience for the published questionnaire; empty means all active professionals.';

CREATE OR REPLACE FUNCTION public.questionario_para_usuario(_questionario_id uuid, _usuario_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user(_usuario_id) AND EXISTS (
    SELECT 1 FROM public.questionarios_internos q
    WHERE q.id = _questionario_id
      AND (cardinality(q.departamentos_ids) = 0
        OR EXISTS (
          SELECT 1 FROM public.profissional_departamento pd
          WHERE pd.usuario_id = _usuario_id AND pd.departamento_id = ANY (q.departamentos_ids)
        ))
  );
$$;
REVOKE ALL ON FUNCTION public.questionario_para_usuario(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.questionario_para_usuario(uuid, uuid) TO authenticated;

CREATE FUNCTION public.questionarios_validar_destinatarios() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.departamentos_ids IS DISTINCT FROM OLD.departamentos_ids THEN
    RAISE EXCEPTION 'Os destinatários não podem mudar após a publicação';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.departamentos_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.departamentos_portal d WHERE d.id = x.id)
  ) THEN
    RAISE EXCEPTION 'Selecione departamentos válidos';
  END IF;
  NEW.departamentos_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.departamentos_ids) x(id) ORDER BY id);
  RETURN NEW;
END $$;
CREATE TRIGGER questionarios_validar_destinatarios
  BEFORE INSERT OR UPDATE ON public.questionarios_internos
  FOR EACH ROW EXECUTE FUNCTION public.questionarios_validar_destinatarios();

CREATE FUNCTION public.questionarios_rascunhos_validar_destinatarios() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.departamentos_ids) x(id)
    WHERE x.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.departamentos_portal d WHERE d.id = x.id)
  ) THEN
    RAISE EXCEPTION 'Selecione departamentos válidos';
  END IF;
  NEW.departamentos_ids := ARRAY(SELECT DISTINCT id FROM unnest(NEW.departamentos_ids) x(id) ORDER BY id);
  RETURN NEW;
END $$;
CREATE TRIGGER questionarios_rascunhos_validar_destinatarios
  BEFORE INSERT OR UPDATE ON public.questionarios_rascunhos
  FOR EACH ROW EXECUTE FUNCTION public.questionarios_rascunhos_validar_destinatarios();

CREATE FUNCTION public.departamentos_destinatarios_questionarios() RETURNS TABLE(id text, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, d.nome FROM public.departamentos_portal d
  WHERE public.tem_permissao('formularios.gerenciar')
  ORDER BY d.nome;
$$;
REVOKE ALL ON FUNCTION public.departamentos_destinatarios_questionarios() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.departamentos_destinatarios_questionarios() TO authenticated;

DROP POLICY IF EXISTS "Ativos consultam questionarios" ON public.questionarios_internos;
CREATE POLICY "Destinatarios ou gestores consultam questionarios" ON public.questionarios_internos
  FOR SELECT TO authenticated
  USING (
    public.tem_permissao('formularios.gerenciar')
    OR public.questionario_para_usuario(id, auth.uid())
  );

DROP FUNCTION IF EXISTS public.criar_questionario(text, text, boolean, jsonb);
CREATE FUNCTION public.criar_questionario(
  _titulo text,
  _descricao text,
  _anonimo boolean,
  _perguntas jsonb,
  _departamentos_ids text[] DEFAULT '{}'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE novo uuid;
BEGIN
  IF NOT public.is_active_user(auth.uid()) OR NOT public.tem_permissao('formularios.gerenciar') THEN RAISE EXCEPTION 'Sem permissão para gerenciar formulários'; END IF;
  IF _titulo IS NULL OR length(trim(_titulo)) NOT BETWEEN 1 AND 200 OR _descricao IS NULL OR length(_descricao) > 10000 OR _anonimo IS NULL THEN RAISE EXCEPTION 'Questionário inválido'; END IF;
  PERFORM public.validar_perguntas_questionario(_perguntas);
  INSERT INTO public.questionarios_internos(titulo, descricao, anonimo, perguntas, criador_id, departamentos_ids)
  VALUES (trim(_titulo), _descricao, _anonimo, _perguntas, auth.uid(), coalesce(_departamentos_ids, '{}'))
  RETURNING id INTO novo;
  RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.criar_questionario(text, text, boolean, jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_questionario(text, text, boolean, jsonb, text[]) TO authenticated;

DROP FUNCTION IF EXISTS public.criar_questionario_com_prazo(text, text, boolean, jsonb, date);
CREATE FUNCTION public.criar_questionario_com_prazo(
  _titulo text,
  _descricao text,
  _anonimo boolean,
  _perguntas jsonb,
  _expira_em date DEFAULT NULL,
  _departamentos_ids text[] DEFAULT '{}'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE novo uuid;
BEGIN
  novo := public.criar_questionario(_titulo, _descricao, _anonimo, _perguntas, _departamentos_ids);
  UPDATE public.questionarios_internos SET expira_em = _expira_em WHERE id = novo;
  RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.criar_questionario_com_prazo(text, text, boolean, jsonb, date, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_questionario_com_prazo(text, text, boolean, jsonb, date, text[]) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.notificacoes_questionarios()
RETURNS TABLE(
  id uuid,
  titulo text,
  mensagem text,
  perfil_nome text,
  publicar_em timestamptz,
  expira_em timestamptz,
  editado_em timestamptz,
  lido boolean,
  tipo text,
  exige_confirmacao boolean,
  confirmado_em timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    q.id,
    q.titulo,
    CASE
      WHEN length(trim(q.descricao)) > 0 THEN q.descricao
      ELSE '<p>Há uma nova pesquisa para você responder.</p>'
    END,
    'Pesquisa'::text,
    q.criado_em,
    NULL::timestamptz,
    NULL::timestamptz,
    false,
    'questionario'::text,
    false,
    NULL::timestamptz
  FROM public.questionarios_internos q
  WHERE public.is_active_user(auth.uid())
    AND NOT q.excluindo
    AND public.questionario_prazo_vigente(q.expira_em)
    AND public.questionario_para_usuario(q.id, auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM public.questionarios_participacoes p
      WHERE p.questionario_id = q.id AND p.usuario_id = auth.uid()
    )
$$;

CREATE OR REPLACE FUNCTION public.contar_questionarios_pendentes() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT public.is_active_user(auth.uid()) THEN 0
    ELSE (
      SELECT count(*)::integer FROM public.questionarios_internos q
      WHERE NOT q.excluindo
        AND public.questionario_prazo_vigente(q.expira_em)
        AND public.questionario_para_usuario(q.id, auth.uid())
        AND NOT EXISTS (
          SELECT 1 FROM public.questionarios_participacoes p
          WHERE p.questionario_id = q.id AND p.usuario_id = auth.uid()
        )
    )
  END
$$;

CREATE OR REPLACE FUNCTION public.responder_questionario(_id uuid, _respostas jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE formulario public.questionarios_internos; pergunta jsonb; resposta jsonb; novo uuid; i int; tipo text; opcoes jsonb; escolhida text;
BEGIN
  IF NOT public.is_active_user(auth.uid()) THEN RAISE EXCEPTION 'Profissional inativo'; END IF;
  SELECT * INTO formulario FROM public.questionarios_internos WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questionário não encontrado'; END IF;
  IF formulario.excluindo THEN RAISE EXCEPTION 'Formulário em exclusão'; END IF;
  IF NOT public.questionario_para_usuario(_id, auth.uid()) THEN RAISE EXCEPTION 'Formulário indisponível para o seu departamento'; END IF;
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
    'sharepointPendente', NOT formulario.sharepoint_registrado OR EXISTS (
      SELECT 1 FROM public.questionarios_respostas r WHERE r.questionario_id = _id AND NOT r.sharepoint_registrado
    )
  );
END $$;
