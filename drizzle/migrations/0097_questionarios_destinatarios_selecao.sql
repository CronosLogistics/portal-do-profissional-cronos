-- Catalog for questionnaire audience selection: people and departments in one list (not mention tokens).
CREATE OR REPLACE FUNCTION public.destinatarios_selecao_questionarios(_busca text DEFAULT '')
RETURNS TABLE(tipo text, id text, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.tipo, x.id, x.nome FROM (
    SELECT 'departamento'::text AS tipo, d.id, d.nome
    FROM public.departamentos_portal d
    WHERE public.tem_permissao('formularios.gerenciar')
      AND (coalesce(nullif(trim(_busca), ''), '') = '' OR d.nome ILIKE '%' || trim(_busca) || '%')
    UNION ALL
    SELECT 'pessoa'::text, p.id::text, coalesce(nullif(p.full_name, ''), p.email)
    FROM public.profiles p
    WHERE public.tem_permissao('formularios.gerenciar')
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
REVOKE ALL ON FUNCTION public.destinatarios_selecao_questionarios(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.destinatarios_selecao_questionarios(text) TO authenticated;
COMMENT ON FUNCTION public.destinatarios_selecao_questionarios(text) IS 'Searchable people+department catalog for questionnaire audience selection; requires formularios.gerenciar.';
