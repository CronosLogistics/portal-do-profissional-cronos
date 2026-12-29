CREATE FUNCTION public.agendar_edicao_insider(_id uuid,_revisao integer,_perfil uuid,_publicar_em timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.insider_edicoes; a uuid; atual timestamptz;
BEGIN
 IF NOT public.pode_gerir_insider() THEN RAISE EXCEPTION 'Somente administradores e Gestão de Pessoas agendam o Insider'; END IF;
 IF NOT public.pode_enviar_como(_perfil) THEN RAISE EXCEPTION 'Você não tem permissão para publicar como este perfil'; END IF;
 IF _publicar_em IS NULL OR _publicar_em <= now() THEN RAISE EXCEPTION 'Escolha uma data e hora futuras para o agendamento'; END IF;
 IF _publicar_em > now() + interval '1 year' THEN RAISE EXCEPTION 'O agendamento pode ser feito para até um ano à frente'; END IF;
 SELECT * INTO e FROM public.insider_edicoes WHERE id=_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Edição não encontrada'; END IF;
 IF e.revisao <> _revisao THEN RAISE EXCEPTION 'A edição foi alterada. Reabra antes de agendar.'; END IF;
 IF e.aviso_id IS NOT NULL THEN
  SELECT publicar_em INTO atual FROM public.avisos WHERE id=e.aviso_id FOR UPDATE;
  IF atual <= now() THEN RAISE EXCEPTION 'Esta edição já foi publicada e não pode ser agendada'; END IF;
  UPDATE public.avisos SET publicar_em=_publicar_em,perfil_id=_perfil,titulo=e.titulo WHERE id=e.aviso_id;
  a := e.aviso_id;
 ELSE
  INSERT INTO public.avisos(titulo,mensagem,perfil_id,autor_id,publicar_em,tipo) VALUES(e.titulo,'<p>A edição mensal do Cronos Insider está disponível. Abra para ler o jornal completo.</p>',_perfil,auth.uid(),_publicar_em,'insider') RETURNING id INTO a;
 END IF;
 UPDATE public.insider_edicoes SET aviso_id=a,revisao=revisao+1,atualizado_em=now() WHERE id=e.id;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.agendar_edicao_insider(uuid,integer,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.agendar_edicao_insider(uuid,integer,uuid,timestamptz) TO authenticated;
COMMENT ON FUNCTION public.agendar_edicao_insider(uuid,integer,uuid,timestamptz) IS 'Schedules (or reschedules) the Insider edition for a future instant; managers only, never after it went live.';

CREATE FUNCTION public.cancelar_agendamento_insider(_id uuid,_revisao integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.insider_edicoes; atual timestamptz; r integer;
BEGIN
 IF NOT public.pode_gerir_insider() THEN RAISE EXCEPTION 'Somente administradores e Gestão de Pessoas cancelam o agendamento do Insider'; END IF;
 SELECT * INTO e FROM public.insider_edicoes WHERE id=_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Edição não encontrada'; END IF;
 IF e.revisao <> _revisao THEN RAISE EXCEPTION 'A edição foi alterada. Reabra antes de cancelar o agendamento.'; END IF;
 IF e.aviso_id IS NULL THEN RAISE EXCEPTION 'Esta edição não está agendada'; END IF;
 SELECT publicar_em INTO atual FROM public.avisos WHERE id=e.aviso_id FOR UPDATE;
 IF atual <= now() THEN RAISE EXCEPTION 'Esta edição já foi publicada; o agendamento não pode mais ser cancelado'; END IF;
 UPDATE public.insider_edicoes SET aviso_id=NULL,revisao=revisao+1,atualizado_em=now() WHERE id=e.id RETURNING revisao INTO r;
 DELETE FROM public.avisos WHERE id=e.aviso_id AND tipo='insider' AND publicar_em > now();
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.cancelar_agendamento_insider(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cancelar_agendamento_insider(uuid,integer) TO authenticated;
COMMENT ON FUNCTION public.cancelar_agendamento_insider(uuid,integer) IS 'Returns a still-scheduled Insider edition to draft by removing its unpublished notice; managers only.';

CREATE FUNCTION public.insider_agendamentos() RETURNS TABLE(edicao_id uuid, publicar_em timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT e.id, a.publicar_em FROM public.insider_edicoes e JOIN public.avisos a ON a.id=e.aviso_id
 WHERE public.pode_gerir_insider() AND a.publicar_em > now();
$$;
REVOKE ALL ON FUNCTION public.insider_agendamentos() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.insider_agendamentos() TO authenticated;
COMMENT ON FUNCTION public.insider_agendamentos() IS 'Insider editions whose notice is still scheduled for the future; visible to Insider managers only.';

CREATE OR REPLACE FUNCTION public.publicar_edicao_insider(_id uuid,_revisao integer,_perfil uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.insider_edicoes; a uuid;
BEGIN
 IF NOT public.pode_gerir_insider() THEN RAISE EXCEPTION 'Somente administradores e Gestão de Pessoas publicam o Insider'; END IF;
 IF NOT public.pode_enviar_como(_perfil) THEN RAISE EXCEPTION 'Você não tem permissão para publicar como este perfil'; END IF;
 SELECT * INTO e FROM public.insider_edicoes WHERE id=_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Edição não encontrada'; END IF;
 IF e.revisao <> _revisao THEN RAISE EXCEPTION 'A edição foi alterada. Reabra antes de publicar.'; END IF;
 IF e.aviso_id IS NOT NULL THEN
  -- A still-scheduled edition is brought forward to now; an already published one is left untouched.
  UPDATE public.avisos SET publicar_em=now(),perfil_id=_perfil,titulo=e.titulo WHERE id=e.aviso_id AND publicar_em > now();
  IF FOUND THEN UPDATE public.insider_edicoes SET revisao=revisao+1,atualizado_em=now() WHERE id=e.id; END IF;
  RETURN e.aviso_id;
 END IF;
 INSERT INTO public.avisos(titulo,mensagem,perfil_id,autor_id,publicar_em,tipo) VALUES(e.titulo,'<p>A edição mensal do Cronos Insider está disponível. Abra para ler o jornal completo.</p>',_perfil,auth.uid(),now(),'insider') RETURNING id INTO a;
 UPDATE public.insider_edicoes SET aviso_id=a,revisao=revisao+1,atualizado_em=now() WHERE id=e.id;
 RETURN a;
END $$;