-- Anexos em PDF dos avisos comuns: exibidos no rodapé do aviso, como em um e-mail.
CREATE TABLE public.avisos_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aviso_id uuid NOT NULL REFERENCES public.avisos(id) ON DELETE CASCADE,
  caminho text NOT NULL UNIQUE,
  nome text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 200),
  tamanho_bytes bigint NOT NULL CHECK (tamanho_bytes > 0 AND tamanho_bytes <= 15728640),
  criado_por uuid NOT NULL DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (caminho ~ ('^' || aviso_id::text || '/[0-9a-f-]{36}\.pdf$'))
);
CREATE INDEX avisos_anexos_aviso_idx ON public.avisos_anexos (aviso_id, criado_em);

GRANT SELECT, INSERT, DELETE ON public.avisos_anexos TO authenticated;
GRANT ALL ON public.avisos_anexos TO service_role;
ALTER TABLE public.avisos_anexos ENABLE ROW LEVEL SECURITY;

-- Só quem criou o aviso comum, ou um administrador, anexa e remove (mesma regra de edição do aviso).
CREATE FUNCTION public.pode_anexar_aviso(_aviso uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(public.is_active_user(auth.uid()), false) AND EXISTS (
    SELECT 1 FROM public.avisos a
    WHERE a.id = _aviso AND a.tipo = 'comum'
      AND (a.autor_id = auth.uid() OR public.administra_avisos())
  );
$$;
REVOKE EXECUTE ON FUNCTION public.pode_anexar_aviso(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pode_anexar_aviso(uuid) TO authenticated, service_role;

-- A leitura segue a visibilidade do próprio aviso (a consulta respeita as regras de avisos).
CREATE POLICY "Anexos seguem a leitura do aviso" ON public.avisos_anexos FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.avisos a WHERE a.id = aviso_id));
CREATE POLICY "Autor ou administrador anexa" ON public.avisos_anexos FOR INSERT TO authenticated
  WITH CHECK (criado_por = (SELECT auth.uid()) AND public.pode_anexar_aviso(aviso_id));
CREATE POLICY "Autor ou administrador remove anexo" ON public.avisos_anexos FOR DELETE TO authenticated
  USING (public.pode_anexar_aviso(aviso_id));

CREATE FUNCTION public.avisos_anexos_limite() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT count(*) FROM public.avisos_anexos WHERE aviso_id = NEW.aviso_id) >= 5 THEN
    RAISE EXCEPTION 'Cada aviso aceita no máximo 5 anexos.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER avisos_anexos_limite BEFORE INSERT ON public.avisos_anexos
  FOR EACH ROW EXECUTE FUNCTION public.avisos_anexos_limite();

-- Arquivos: pasta com o id do aviso; leitura para quem lê o aviso, envio e remoção para autor ou administrador.
CREATE POLICY "Avisos anexos leitura" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avisos-anexos' AND EXISTS (SELECT 1 FROM public.avisos a WHERE a.id::text = split_part(name, '/', 1)));
CREATE POLICY "Avisos anexos envio" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avisos-anexos' AND lower(storage.extension(name)) = 'pdf'
    AND split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$' AND public.pode_anexar_aviso(split_part(name, '/', 1)::uuid));
CREATE POLICY "Avisos anexos apagar" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avisos-anexos' AND split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
    AND public.pode_anexar_aviso(split_part(name, '/', 1)::uuid));