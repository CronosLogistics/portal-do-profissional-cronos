-- O próprio colaborador pode cancelar um pedido de férias enquanto o gestor ainda não respondeu.
-- Segue o padrão de 0101: o navegador não atualiza a tabela diretamente, só por RPC.
CREATE OR REPLACE FUNCTION public.cancelar_solicitacao_ferias(_id uuid) RETURNS public.solicitacoes_ferias
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.solicitacoes_ferias;
BEGIN
  IF NOT coalesce(public.is_active_user(auth.uid()), false) THEN RAISE EXCEPTION 'Profissional não disponível'; END IF;
  SELECT * INTO s FROM public.solicitacoes_ferias WHERE id = _id FOR UPDATE;
  IF s.id IS NULL OR s.usuario_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF s.status = 'cancelada' THEN RAISE EXCEPTION 'Esta solicitação já foi cancelada'; END IF;
  IF s.status <> 'pendente_gestor' THEN RAISE EXCEPTION 'O gestor já respondeu esta solicitação e ela não pode mais ser cancelada'; END IF;
  UPDATE public.solicitacoes_ferias SET status = 'cancelada' WHERE id = _id RETURNING * INTO s;
  RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.cancelar_solicitacao_ferias(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_solicitacao_ferias(uuid) TO authenticated, service_role;
