-- Announcement audience: people and/or departments (same model as questionnaires). Empty both = all active professionals.
ALTER TABLE public.avisos ADD COLUMN usuarios_ids uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.avisos.usuarios_ids IS 'Optional explicit recipient user IDs; combined with departamentos_ids as a union. Empty with empty departamentos_ids targets everyone. Immutable after publication.';
COMMENT ON COLUMN public.avisos.departamentos_ids IS 'Empty with empty usuarios_ids targets all active professionals; otherwise synchronized current departments. Immutable after publication.';

CREATE OR REPLACE FUNCTION public.aviso_para_usuario(_aviso_id uuid, _usuario_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user(_usuario_id) AND EXISTS (
    SELECT 1 FROM public.avisos a
    WHERE a.id = _aviso_id
      AND (
        (cardinality(a.departamentos_ids) = 0 AND cardinality(a.usuarios_ids) = 0)
        OR _usuario_id = ANY (a.usuarios_ids)
        OR EXISTS (
          SELECT 1 FROM public.profissional_departamento pd
          WHERE pd.usuario_id = _usuario_id AND pd.departamento_id = ANY (a.departamentos_ids)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.avisos_validar_destinatarios() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.publicar_em <= now() AND (
    NEW.departamentos_ids IS DISTINCT FROM OLD.departamentos_ids
    OR NEW.usuarios_ids IS DISTINCT FROM OLD.usuarios_ids
  ) THEN
    RAISE EXCEPTION 'Os destinatários não podem mudar após a publicação';
  END IF;
  IF NEW.tipo <> 'comum' AND (cardinality(NEW.departamentos_ids) > 0 OR cardinality(NEW.usuarios_ids) > 0) THEN
    RAISE EXCEPTION 'Insider e compilado são destinados a todos os profissionais';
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

CREATE OR REPLACE FUNCTION public.destinatarios_selecao_avisos(_busca text DEFAULT '')
RETURNS TABLE(tipo text, id text, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.tipo, x.id, x.nome FROM (
    SELECT 'departamento'::text AS tipo, d.id, d.nome
    FROM public.departamentos_portal d
    WHERE (
      public.tem_permissao('avisos.publicar')
      OR public.tem_permissao('avisos.confirmacao')
      OR public.tem_permissao('avisos.gerenciar')
    )
      AND (coalesce(nullif(trim(_busca), ''), '') = '' OR d.nome ILIKE '%' || trim(_busca) || '%')
    UNION ALL
    SELECT 'pessoa'::text, p.id::text, coalesce(nullif(p.full_name, ''), p.email)
    FROM public.profiles p
    WHERE (
      public.tem_permissao('avisos.publicar')
      OR public.tem_permissao('avisos.confirmacao')
      OR public.tem_permissao('avisos.gerenciar')
    )
      AND p.is_active
      AND coalesce(p.full_name, '') <> ''
      AND (
        coalesce(nullif(trim(_busca), ''), '') = ''
        OR p.full_name ILIKE '%' || trim(_busca) || '%'
        OR p.email ILIKE '%' || trim(_busca) || '%'
      )
  ) x
  ORDER BY x.tipo, x.nome
  LIMIT 400;
$$;
REVOKE ALL ON FUNCTION public.destinatarios_selecao_avisos(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.destinatarios_selecao_avisos(text) TO authenticated;
COMMENT ON FUNCTION public.destinatarios_selecao_avisos(text) IS 'Searchable people+department catalog for announcement audience selection.';

CREATE OR REPLACE FUNCTION public.resolver_destinatarios_aviso(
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
REVOKE ALL ON FUNCTION public.resolver_destinatarios_aviso(text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_destinatarios_aviso(text[], uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.avisos_enviados_destinatarios() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(
    to_jsonb(e)
    || jsonb_build_object(
      'departamentos_ids', a.departamentos_ids,
      'usuarios_ids', a.usuarios_ids,
      'destinatarios', coalesce((
        SELECT jsonb_agg(jsonb_build_object('tipo', r.tipo, 'id', r.id, 'nome', r.nome))
        FROM public.resolver_destinatarios_aviso(a.departamentos_ids, a.usuarios_ids) r
      ), '[]'::jsonb)
    )
    ORDER BY e.publicar_em DESC
  ), '[]'::jsonb)
  FROM public.avisos_enviados_confirmacao() e
  JOIN public.avisos a ON a.id = e.id;
$$;

CREATE OR REPLACE FUNCTION public.avisos_enviados_importantes() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(
    to_jsonb(e)
    || jsonb_build_object(
      'departamentos_ids', a.departamentos_ids,
      'usuarios_ids', a.usuarios_ids,
      'importante', a.importante,
      'destinatarios', coalesce((
        SELECT jsonb_agg(jsonb_build_object('tipo', r.tipo, 'id', r.id, 'nome', r.nome))
        FROM public.resolver_destinatarios_aviso(a.departamentos_ids, a.usuarios_ids) r
      ), '[]'::jsonb)
    )
    ORDER BY e.publicar_em DESC
  ), '[]'::jsonb)
  FROM public.avisos_enviados_confirmacao() e
  JOIN public.avisos a ON a.id = e.id;
$$;
