-- 0092: catalogo independente ponto.liderados.
-- Nao altera departamento_relacoes, ponto_mapeamento nem concessoes em massa.

DO $ponto_liderados$
DECLARE
  def text;
  esqueleto text;
  codigo text;
  existentes text[] := ARRAY[]::text[];
  novo text[] := ARRAY[]::text[];
BEGIN
  SELECT pg_get_constraintdef(c.oid)
    INTO def
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'perfil_permissoes'
    AND c.conname = 'perfil_permissoes_permissao_check';

  IF def IS NULL OR btrim(def) = '' THEN
    RAISE EXCEPTION 'Constraint perfil_permissoes_permissao_check nao encontrada';
  END IF;

  -- A constraint so pode ser uma lista de codigos. Qualquer condicao extra aborta.
  esqueleto := regexp_replace(def, '''(?:[^'']|'''')*''', '', 'g');
  esqueleto := regexp_replace(esqueleto, '::text', '', 'gi');
  esqueleto := regexp_replace(esqueleto, '[[:space:],]', '', 'g');
  IF esqueleto NOT IN (
    'CHECK(permissaoIN())',
    'CHECK((permissaoIN()))',
    'CHECK(permissao=ANY(ARRAY[]))',
    'CHECK((permissao=ANY(ARRAY[])))',
    'CHECK(permissao=ANY(ARRAY[][]))',
    'CHECK((permissao=ANY(ARRAY[][])))'
  ) THEN
    RAISE EXCEPTION 'Constraint perfil_permissoes_permissao_check nao e uma lista exclusiva de codigos: %', def;
  END IF;

  SELECT coalesce(array_agg(m[1] ORDER BY ord), ARRAY[]::text[])
    INTO existentes
  FROM regexp_matches(def, '''((?:[^'']|'''')+)''', 'g') WITH ORDINALITY AS x(m, ord);

  IF coalesce(array_length(existentes, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Nao foi possivel ler os codigos atuais de perfil_permissoes_permissao_check: %', def;
  END IF;

  FOREACH codigo IN ARRAY existentes LOOP
    IF codigo !~ '^[a-z]+(\.[a-z0-9_]+)+$' THEN
      RAISE EXCEPTION 'Codigo invalido na constraint perfil_permissoes_permissao_check: %', codigo;
    END IF;
    IF NOT codigo = ANY (novo) THEN
      novo := array_append(novo, codigo);
    END IF;
  END LOOP;

  -- avisos.interacao e atribuivel por perfil (tela Perfis e sync SharePoint).
  -- A 0048 passou a concede-la via perfil_permissoes, mas a constraint da 0031
  -- nao foi atualizada nas migrations numeradas. Sem este codigo, o sync
  -- departamental nao consegue gravar a permissao.
  IF NOT 'avisos.interacao' = ANY (novo) THEN
    novo := array_append(novo, 'avisos.interacao');
  END IF;

  IF NOT 'ponto.liderados' = ANY (novo) THEN
    novo := array_append(novo, 'ponto.liderados');
  END IF;

  ALTER TABLE public.perfil_permissoes DROP CONSTRAINT perfil_permissoes_permissao_check;
  EXECUTE (
    SELECT 'ALTER TABLE public.perfil_permissoes ADD CONSTRAINT perfil_permissoes_permissao_check CHECK (permissao IN ('
      || string_agg(quote_literal(c), ',')
      || '))'
    FROM unnest(novo) AS c
  );
END
$ponto_liderados$;

-- CREATE OR REPLACE preserva owner, SECURITY DEFINER e GRANT EXECUTE existentes.
-- Mantem o acrescimo derivado de acessos.relatorios da 0052.
CREATE OR REPLACE FUNCTION public.minhas_permissoes() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(array_agg(c),'{}'::text[])
    || CASE WHEN public.pode_ver_relatorios_acesso() THEN ARRAY['acessos.relatorios'] ELSE '{}'::text[] END
  FROM unnest(ARRAY[
    'admin.usuarios','admin.perfis',
    'avisos.publicar','avisos.gerenciar','avisos.insider','avisos.confirmacao','avisos.interacao',
    'conteudo.editar','documentos.gerenciar','formularios.gerenciar',
    'pendencias.liderados','ponto.liderados'
  ]) c
  WHERE public.usuario_tem_permissao(auth.uid(), c);
$$;
