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
  r := regexp_replace(r, '<a\s[^>]*?href\s*=\s*["'']\s*((https?:|mailto:)[^"''<>\s]*)\s*["''][^>]*>', '<a href="\1">', 'gi');
  r := regexp_replace(r, '<a(?!\s+href="(https?:|mailto:)[^"]*">)(\s[^>]*)?>', '<a>', 'gi');
  r := regexp_replace(r, '</a\s[^>]*>', '</a>', 'gi');
  -- Images: Giphy https GIFs or images served by the portal itself (content-hash names), rebuilt with a fixed attribute set; anything else is removed.
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+)\s*["''][^>]*>', '<img src="\1" alt="GIF">', 'gi');
  r := regexp_replace(r, '<img\s[^>]*?src\s*=\s*["'']\s*(/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp))\s*["''][^>]*>', '<img src="\1" alt="Imagem">', 'gi');
  r := regexp_replace(r, '<img(?!\s+src="https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9_./-]+" alt="GIF">|\s+src="/api/public/aviso-imagem/[0-9a-f]{64}\.(png|jpg|gif|webp)" alt="Imagem">)[^>]*>', '', 'gi');
  r := regexp_replace(r, '</img\s*>', '', 'gi');
  RETURN r;
END $function$;