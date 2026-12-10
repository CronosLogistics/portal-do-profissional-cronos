-- PDF attachments in notice bodies: portal-served /api/public/aviso-anexo/<sha256>.pdf links
-- (same content-hash pattern as aviso images) plus a private storage bucket for publishers.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avisos-anexos', 'avisos-anexos', false, 10485760, ARRAY['application/pdf']::text[])
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avisos anexos upload" ON storage.objects;
CREATE POLICY "avisos anexos upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'avisos-anexos'
  AND public.is_active_user(auth.uid())
  AND (public.tem_permissao('avisos.publicar') OR public.tem_permissao('avisos.confirmacao'))
  AND name ~ '^[0-9a-f]{64}\.pdf$'
);

DROP POLICY IF EXISTS "avisos anexos remover" ON storage.objects;
CREATE POLICY "avisos anexos remover" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'avisos-anexos'
  AND public.is_active_user(auth.uid())
  AND (public.tem_permissao('avisos.publicar') OR public.tem_permissao('avisos.confirmacao') OR public.administra_avisos())
);

CREATE OR REPLACE FUNCTION public.limpar_html_aviso(_html text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  r text := coalesce(_html, '');
  anterior text;
BEGIN
  LOOP
    anterior := r;
    r := regexp_replace(r, '<(script|style|iframe|object|embed|svg|math)\y[^>]*>.*?</\1\s*>', '', 'gi');
    r := regexp_replace(r, '<!--.*?-->', '', 'g');
    r := regexp_replace(r, '<(?!/?(b|strong|i|em|u|ul|ol|li|p|br|div|a|img)(\s|/|>))[^>]*>?', '', 'gi');
    EXIT WHEN r = anterior;
  END LOOP;
  r := regexp_replace(r, '<(/?)(b|strong|i|em|u|ul|ol|li|p|br|div)(\s[^>]*)?/?>', '<\1\2>', 'gi');
  -- Links: http(s)/mailto or portal-served PDF attachments (content-hash names).
  r := regexp_replace(r, '<a\s[^>]*?href\s*=\s*["'']\s*((https?:|mailto:)[^"''<>\s]*|/api/public/aviso-anexo/[0-9a-f]{64}\.pdf)\s*["''][^>]*>', '<a href="\1">', 'gi');
  r := regexp_replace(r, '<a(?!\s+href="((https?:|mailto:)[^"]*|/api/public/aviso-anexo/[0-9a-f]{64}\.pdf)">)(\s[^>]*)?>', '<a>', 'gi');
  r := regexp_replace(r, '</a\s[^>]*>', '</a>', 'gi');
  -- Images: Giphy https GIFs or images served by the portal itself (content-hash names), rebuilt with a fixed attribute set; anything else is removed.
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+)\s*["''][^>]*>', '<img src="\1" alt="GIF">', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp))\s*["''][^>]*>', '<img src="\1" alt="Imagem">', 'gi');
  r := regexp_replace(r, '<img(?!\s+src="https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+" alt="GIF">|\s+src="/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp)" alt="Imagem">)[^>]*>', '', 'gi');
  r := regexp_replace(r, '</img\s*>', '', 'gi');
  RETURN r;
END $function$;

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
  r := regexp_replace(r, '<a\s[^>]*?href\s*=\s*["'']\s*((https?:|mailto:)[^"''<>\s]*|/api/public/aviso-anexo/[0-9a-f]{64}\.pdf)\s*["''][^>]*>', '<a href="\1">', 'gi');
  r := regexp_replace(r, '<a(?!\s+href="((https?:|mailto:)[^"]*|/api/public/aviso-anexo/[0-9a-f]{64}\.pdf)">)(\s[^>]*)?>', '<a>', 'gi');
  r := regexp_replace(r, '</a\s[^>]*>', '</a>', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+)\s*["''][^>]*>', '<img src="\1" alt="GIF">', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp))\s*["''][^>]*>', '<img src="\1" alt="Imagem">', 'gi');
  r := regexp_replace(r, '<img(?!\s+src="https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+" alt="GIF">|\s+src="/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp)" alt="Imagem">)[^>]*>', '', 'gi');
  r := regexp_replace(r, '</img\s*>', '', 'gi');
  RETURN r;
END $function$;
