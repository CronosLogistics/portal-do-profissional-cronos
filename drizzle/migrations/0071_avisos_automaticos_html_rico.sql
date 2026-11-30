ALTER TABLE public.avisos ADD COLUMN IF NOT EXISTS html_rico boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.avisos.html_rico IS 'Aviso recebido pelos fluxos automáticos: a limpeza mantém estilos seguros e títulos h1-h3. Definido só pelo servidor.';

-- Keeps only allowlisted CSS declarations without url(), expressions, escapes or entities.
CREATE OR REPLACE FUNCTION public.limpar_estilo_aviso(_css text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  css text := replace(replace(replace(coalesce(_css, ''), '&quot;', ''''), '&#39;', ''''), '&amp;', '&');
  d text; prop text; val text; saida text[] := '{}';
BEGIN
  IF css ~ '[\\&<>]' OR css ~ '/\*' OR css ~* '(url|expression|image-set|var|attr|env|element)\s*\(|javascript|vbscript|behavior|binding|@import' THEN
    RETURN '';
  END IF;
  FOREACH d IN ARRAY string_to_array(css, ';') LOOP
    IF position(':' IN d) = 0 THEN CONTINUE; END IF;
    prop := lower(btrim(split_part(d, ':', 1)));
    val := btrim(replace(substr(d, position(':' IN d) + 1), '"', ''''));
    CONTINUE WHEN val = '' OR length(val) > 200 OR val !~ '^[A-Za-z0-9 \t#%.,''()+!-]*$';
    CONTINUE WHEN prop !~ '^(color|background|background-color|font|font-(family|size|weight|style|variant)|text-(align|decoration|transform|indent|shadow)|line-height|letter-spacing|word-spacing|white-space|word-break|overflow-wrap|vertical-align|margin(-(top|right|bottom|left))?|padding(-(top|right|bottom|left))?|border(-(top|right|bottom|left))?(-(width|style|color))?|border-radius|border-collapse|width|max-width|min-width|height|max-height|min-height|list-style(-type|-position)?|box-sizing|display)$';
    CONTINUE WHEN prop = 'display' AND lower(val) !~ '^(none|block|inline|inline-block|flex|inline-flex|list-item)$';
    saida := saida || (prop || ':' || val);
  END LOOP;
  RETURN array_to_string(saida, ';');
END $function$;

-- Same rules as limpar_html_aviso, plus h1-h3/span and safe inline styles on formatting tags.
CREATE OR REPLACE FUNCTION public.limpar_html_aviso_rico(_html text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  r text := coalesce(_html, '');
  anterior text;
  padrao constant text := '<(/?)(b|strong|i|em|u|ul|ol|li|p|br|div|span|h1|h2|h3)(\s[^>]*)?/?>';
  partes text[]; m text[]; saida text; n int := 1; estilo text;
BEGIN
  LOOP
    anterior := r;
    r := regexp_replace(r, '<(script|style|iframe|object|embed|svg|math|title)\y[^>]*>.*?</\1\s*>', '', 'gi');
    r := regexp_replace(r, '<!--.*?-->', '', 'g');
    r := regexp_replace(r, '<(?!/?(b|strong|i|em|u|ul|ol|li|p|br|div|span|h1|h2|h3|a|img)(\s|/|>))[^>]*>?', '', 'gi');
    EXIT WHEN r = anterior;
  END LOOP;
  partes := regexp_split_to_array(r, padrao, 'i');
  saida := partes[1];
  FOR m IN SELECT t.x FROM regexp_matches(r, padrao, 'gi') WITH ORDINALITY AS t(x, o) ORDER BY t.o LOOP
    IF m[1] = '/' THEN
      saida := saida || '</' || lower(m[2]) || '>';
    ELSIF lower(m[2]) = 'br' THEN
      saida := saida || '<br>';
    ELSE
      estilo := public.limpar_estilo_aviso(coalesce(
        substring(coalesce(m[3], '') FROM '(?i)(?:^|\s)style\s*=\s*"([^"]*)"'),
        substring(coalesce(m[3], '') FROM '(?i)(?:^|\s)style\s*=\s*''([^'']*)''')));
      saida := saida || '<' || lower(m[2]) || CASE WHEN estilo <> '' THEN ' style="' || estilo || '"' ELSE '' END || '>';
    END IF;
    n := n + 1;
    saida := saida || coalesce(partes[n], '');
  END LOOP;
  r := saida;
  r := regexp_replace(r, '<a\s[^>]*?href\s*=\s*["'']\s*((https?:|mailto:)[^"''<>\s]*)\s*["''][^>]*>', '<a href="\1">', 'gi');
  r := regexp_replace(r, '<a(?!\s+href="(https?:|mailto:)[^"]*">)(\s[^>]*)?>', '<a>', 'gi');
  r := regexp_replace(r, '</a\s[^>]*>', '</a>', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+)\s*["''][^>]*>', '<img src="\1" alt="GIF">', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp))\s*["''][^>]*>', '<img src="\1" alt="Imagem">', 'gi');
  r := regexp_replace(r, '<img(?!\s+src="https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+" alt="GIF">|\s+src="/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp)" alt="Imagem">)[^>]*>', '', 'gi');
  r := regexp_replace(r, '</img\s*>', '', 'gi');
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.avisos_antes_gravar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Rich HTML is only for server-side automatic notices; signed-in users can never enable or change it.
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.html_rico := false; END IF;
  ELSE
    NEW.html_rico := OLD.html_rico;
  END IF;
  NEW.mensagem := CASE WHEN NEW.html_rico THEN public.limpar_html_aviso_rico(NEW.mensagem) ELSE public.limpar_html_aviso(NEW.mensagem) END;
  NEW.titulo := btrim(NEW.titulo);
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.autor_id := auth.uid();
      IF NEW.tipo = 'insider' AND NOT public.tem_permissao('avisos.insider') THEN
        RAISE EXCEPTION 'Você não pode publicar o Cronos Insider';
      END IF;
      IF NEW.tipo = 'compilado' THEN RAISE EXCEPTION 'O compilado de elogios é publicado só pelo fluxo automático'; END IF;
    END IF;
    NEW.editado_em := NULL; NEW.arquivado_em := NULL; NEW.criado_em := now();
    IF NEW.publicar_em < now() THEN NEW.publicar_em := now(); END IF;
  ELSE
    NEW.autor_id := OLD.autor_id; NEW.criado_em := OLD.criado_em; NEW.tipo := OLD.tipo;
    IF OLD.publicar_em <= now() THEN
      NEW.publicar_em := OLD.publicar_em; NEW.perfil_id := OLD.perfil_id;
      IF NEW.titulo IS DISTINCT FROM OLD.titulo OR NEW.mensagem IS DISTINCT FROM OLD.mensagem THEN
        NEW.editado_em := now();
      ELSE NEW.editado_em := OLD.editado_em; END IF;
    ELSE
      NEW.editado_em := NULL;
      IF NEW.publicar_em < now() THEN NEW.publicar_em := now(); END IF;
      IF NEW.perfil_id IS DISTINCT FROM OLD.perfil_id AND NOT public.pode_enviar_como(NEW.perfil_id) THEN
        RAISE EXCEPTION 'Você não pode enviar avisos como este perfil';
      END IF;
    END IF;
  END IF;
  IF NEW.expira_em IS NOT NULL AND NEW.expira_em <= NEW.publicar_em THEN
    RAISE EXCEPTION 'A data de expiração precisa ser depois da publicação';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.receber_aviso_automatico(_titulo text, _html text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _perfil uuid; _aviso uuid;
BEGIN
  SELECT id INTO _perfil FROM public.perfis WHERE nome = 'Gestão de Pessoas' LIMIT 1;
  IF _perfil IS NULL THEN SELECT id INTO _perfil FROM public.perfis WHERE sistema LIMIT 1; END IF;
  INSERT INTO public.avisos (titulo, mensagem, perfil_id, autor_id, publicar_em, tipo, exige_confirmacao, importante, html_rico)
  VALUES (_titulo, _html, _perfil, '00000000-0000-0000-0000-000000000000', now(), 'comum', false, false, true)
  RETURNING id INTO _aviso;
  RETURN _aviso;
END $function$;