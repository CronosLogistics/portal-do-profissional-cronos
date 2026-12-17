-- Fluxo de aprovação de férias pela liderança direta antes da Gestão de Pessoas.
-- Escritas só pelo servidor (service_role) ou pelas RPCs abaixo; o navegador apenas lê o que a RLS permite.
CREATE TABLE public.solicitacoes_ferias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  gestor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  gestor_nome text,
  gestor_email text,
  periodo_id text NOT NULL,
  ano_direito integer NOT NULL,
  inicio date NOT NULL,
  dias integer NOT NULL CHECK (dias BETWEEN 1 AND 60),
  termino date NOT NULL,
  abono boolean NOT NULL DEFAULT false,
  observacoes text,
  status text NOT NULL DEFAULT 'pendente_gestor' CHECK (status IN ('pendente_gestor', 'aprovada_gestor', 'recusada_gestor', 'cancelada')),
  motivo_recusa text,
  respondido_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_solicitacoes_ferias_usuario ON public.solicitacoes_ferias (usuario_id);
CREATE INDEX idx_solicitacoes_ferias_gestor ON public.solicitacoes_ferias (gestor_id);
CREATE INDEX idx_solicitacoes_ferias_status ON public.solicitacoes_ferias (status);

COMMENT ON TABLE public.solicitacoes_ferias IS 'Pedidos de férias: o gestor direto aprova ou recusa antes de a Gestão de Pessoas receber o e-mail. Inserção só pelo servidor; resposta só pelas RPCs aprovar/recusar.';

ALTER TABLE public.solicitacoes_ferias ENABLE ROW LEVEL SECURITY;

-- O navegador só lê. Inserir ou alterar diretamente permitiria forjar gestor, status ou datas.
REVOKE ALL ON public.solicitacoes_ferias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.solicitacoes_ferias TO authenticated;
GRANT ALL ON public.solicitacoes_ferias TO service_role;

-- Administradores do sistema ou Gestão de Pessoas (mesma regra do Insider, vinda do escopo sincronizado).
CREATE OR REPLACE FUNCTION public.pode_acompanhar_ferias() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.is_active_user(auth.uid()), false) AND (
    public.has_role(auth.uid(), 'admin')
    OR coalesce((public.meu_escopo_departamento()->>'gestaoPessoas')::boolean, false)
  );
$$;
REVOKE ALL ON FUNCTION public.pode_acompanhar_ferias() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acompanhar_ferias() TO authenticated, service_role;

CREATE POLICY "Colaborador vê suas solicitações de férias"
  ON public.solicitacoes_ferias FOR SELECT TO authenticated
  USING (auth.uid() = usuario_id);

CREATE POLICY "Gestor vê solicitações sob sua responsabilidade"
  ON public.solicitacoes_ferias FOR SELECT TO authenticated
  USING (auth.uid() = gestor_id);

CREATE POLICY "Admins e Gestão de Pessoas veem todas as solicitações de férias"
  ON public.solicitacoes_ferias FOR SELECT TO authenticated
  USING (public.pode_acompanhar_ferias());

-- Atualiza updated_at e impede mudar qualquer campo além da resposta do gestor.
CREATE OR REPLACE FUNCTION public.solicitacoes_ferias_antes_atualizar() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (
    NEW.usuario_id IS DISTINCT FROM OLD.usuario_id OR NEW.gestor_id IS DISTINCT FROM OLD.gestor_id
    OR NEW.periodo_id IS DISTINCT FROM OLD.periodo_id OR NEW.inicio IS DISTINCT FROM OLD.inicio
    OR NEW.dias IS DISTINCT FROM OLD.dias OR NEW.termino IS DISTINCT FROM OLD.termino
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Somente o status e a resposta da solicitação podem ser alterados';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER solicitacoes_ferias_antes_atualizar BEFORE UPDATE ON public.solicitacoes_ferias
  FOR EACH ROW EXECUTE FUNCTION public.solicitacoes_ferias_antes_atualizar();

-- Aprovação pelo gestor responsável (ou administrador). Devolve a linha atualizada.
CREATE OR REPLACE FUNCTION public.aprovar_solicitacao_ferias(_id uuid) RETURNS public.solicitacoes_ferias
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.solicitacoes_ferias;
BEGIN
  IF NOT coalesce(public.is_active_user(auth.uid()), false) THEN RAISE EXCEPTION 'Profissional não disponível'; END IF;
  SELECT * INTO s FROM public.solicitacoes_ferias WHERE id = _id FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF s.gestor_id IS DISTINCT FROM auth.uid() AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente o gestor responsável pode responder esta solicitação';
  END IF;
  IF s.status <> 'pendente_gestor' THEN RAISE EXCEPTION 'Esta solicitação já foi respondida'; END IF;
  UPDATE public.solicitacoes_ferias SET status = 'aprovada_gestor', respondido_em = now() WHERE id = _id RETURNING * INTO s;
  RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.aprovar_solicitacao_ferias(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aprovar_solicitacao_ferias(uuid) TO authenticated, service_role;

-- Recusa com justificativa obrigatória; cria no mesmo passo o aviso individual ao colaborador.
CREATE OR REPLACE FUNCTION public.recusar_solicitacao_ferias(_id uuid, _motivo text) RETURNS public.solicitacoes_ferias
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.solicitacoes_ferias; _perfil uuid; _motivo_limpo text := btrim(coalesce(_motivo, '')); _gestor text; _html text;
BEGIN
  IF NOT coalesce(public.is_active_user(auth.uid()), false) THEN RAISE EXCEPTION 'Profissional não disponível'; END IF;
  IF char_length(_motivo_limpo) < 3 OR char_length(_motivo_limpo) > 1000 THEN
    RAISE EXCEPTION 'Informe a justificativa da recusa (até 1000 caracteres)';
  END IF;
  SELECT * INTO s FROM public.solicitacoes_ferias WHERE id = _id FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF s.gestor_id IS DISTINCT FROM auth.uid() AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente o gestor responsável pode responder esta solicitação';
  END IF;
  IF s.status <> 'pendente_gestor' THEN RAISE EXCEPTION 'Esta solicitação já foi respondida'; END IF;

  UPDATE public.solicitacoes_ferias SET status = 'recusada_gestor', motivo_recusa = _motivo_limpo, respondido_em = now()
  WHERE id = _id RETURNING * INTO s;

  SELECT id INTO _perfil FROM public.perfis WHERE nome = 'Gestão de Pessoas' LIMIT 1;
  IF _perfil IS NULL THEN SELECT id INTO _perfil FROM public.perfis WHERE sistema LIMIT 1; END IF;
  _gestor := coalesce(nullif(btrim(s.gestor_nome), ''), 'seu gestor');
  -- O texto do gestor entra escapado; o trigger de avisos ainda sanitiza o HTML.
  _html := '<p>Sua solicitação de férias de ' || to_char(s.inicio, 'DD/MM/YYYY') || ' a ' || to_char(s.termino, 'DD/MM/YYYY')
    || ' (' || s.dias || ' dias) não foi aprovada por ' || replace(replace(replace(_gestor, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '.</p>'
    || '<p><strong>Justificativa:</strong> ' || replace(replace(replace(_motivo_limpo, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</p>'
    || '<p>Converse com sua liderança e, se necessário, faça uma nova solicitação com outras datas.</p>';
  INSERT INTO public.avisos (titulo, mensagem, perfil_id, publicar_em, tipo, departamentos_ids, usuarios_ids)
  VALUES ('Atualização sobre sua solicitação de férias', _html, _perfil, now(), 'comum', '{}', ARRAY[s.usuario_id]);
  RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.recusar_solicitacao_ferias(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recusar_solicitacao_ferias(uuid, text) TO authenticated, service_role;
