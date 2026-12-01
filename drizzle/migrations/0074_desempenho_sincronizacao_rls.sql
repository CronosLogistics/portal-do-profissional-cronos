CREATE INDEX IF NOT EXISTS profiles_email_normalizado_idx ON public.profiles (lower(trim(email)));

CREATE OR REPLACE FUNCTION public.aplicar_departamentos(_snapshot jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
<<aplicar_departamentos>>
DECLARE d jsonb; n jsonb; pessoa jsonb; vinculo jsonb; rel jsonb; perfil_id uuid; usuario uuid; lider uuid; liderado uuid; nome_perfil text; total integer:=0;
BEGIN
IF jsonb_typeof(_snapshot->'departamentos')<>'array' OR jsonb_array_length(_snapshot->'departamentos')=0 THEN RAISE EXCEPTION 'Consulta de departamentos vazia ou incompleta'; END IF;
IF jsonb_typeof(_snapshot->'pessoas')<>'array' OR jsonb_typeof(_snapshot->'hierarquia')<>'array' THEN RAISE EXCEPTION 'Consulta incompleta'; END IF;
PERFORM pg_advisory_xact_lock(730042);

CREATE TEMP TABLE IF NOT EXISTS _sync_vinculos(usuario_id uuid NOT NULL,perfil_id uuid NOT NULL,PRIMARY KEY(usuario_id,perfil_id)) ON COMMIT DROP;
CREATE TEMP TABLE IF NOT EXISTS _sync_setor(usuario_id uuid PRIMARY KEY,departamento_id text) ON COMMIT DROP;
CREATE TEMP TABLE IF NOT EXISTS _sync_liderados(departamento_id text NOT NULL,lider_id uuid NOT NULL,liderado_id uuid NOT NULL,PRIMARY KEY(departamento_id,lider_id,liderado_id)) ON COMMIT DROP;
CREATE TEMP TABLE IF NOT EXISTS _sync_relacoes(departamento_id text NOT NULL,lider_email text NOT NULL,liderado_email text NOT NULL,PRIMARY KEY(departamento_id,lider_email,liderado_email)) ON COMMIT DROP;
TRUNCATE _sync_vinculos,_sync_setor,_sync_liderados,_sync_relacoes;

FOR d IN SELECT value FROM jsonb_array_elements(_snapshot->'departamentos') LOOP
INSERT INTO public.departamentos_portal(id,nome) VALUES(d->>'id',d->>'nome') ON CONFLICT(id) DO UPDATE SET nome=excluded.nome,atualizado_em=now();
FOR n IN SELECT value FROM jsonb_array_elements(d->'perfis') LOOP
IF n->>'nivel' NOT IN ('lider','coordenador','supervisor','liderado') THEN RAISE EXCEPTION 'Nivel invalido'; END IF;
nome_perfil:=(d->>'nome')||' — '||CASE n->>'nivel' WHEN 'lider' THEN 'Líder Direto' WHEN 'coordenador' THEN 'Coordenador/Gerente' WHEN 'supervisor' THEN 'Supervisor' ELSE 'Liderados' END;
SELECT id INTO perfil_id FROM public.perfis WHERE departamento_sp_id=d->>'id' AND nivel_departamento=n->>'nivel';
IF perfil_id IS NULL THEN
INSERT INTO public.perfis(nome,descricao,sistema,ativo,departamento_sp_id,nivel_departamento) VALUES(nome_perfil,'Permissões sincronizadas da lista Departamentos do SharePoint',false,true,d->>'id',n->>'nivel') RETURNING id INTO perfil_id;
ELSE
UPDATE public.perfis SET nome=nome_perfil,ativo=true WHERE id=perfil_id AND NOT sistema AND (nome IS DISTINCT FROM nome_perfil OR NOT ativo);
END IF;
DELETE FROM public.perfil_permissoes pp WHERE pp.perfil_id=aplicar_departamentos.perfil_id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(n->'permissoes') c WHERE c=pp.permissao);
INSERT INTO public.perfil_permissoes(perfil_id,permissao) SELECT aplicar_departamentos.perfil_id,c FROM jsonb_array_elements_text(n->'permissoes') c ON CONFLICT DO NOTHING;
END LOOP;
END LOOP;
UPDATE public.perfis SET ativo=false WHERE departamento_sp_id IS NOT NULL AND ativo AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_snapshot->'departamentos') x WHERE x->>'id'=departamento_sp_id);

FOR pessoa IN SELECT value FROM jsonb_array_elements(_snapshot->'pessoas') LOOP
SELECT CASE WHEN count(*)=1 THEN (array_agg(id))[1] ELSE null END INTO usuario FROM public.profiles WHERE lower(trim(email))=pessoa->>'email' AND is_active;
IF usuario IS NULL THEN CONTINUE; END IF;
INSERT INTO _sync_setor(usuario_id,departamento_id) VALUES(usuario,nullif(pessoa->>'departamento',''));
FOR vinculo IN SELECT value FROM jsonb_array_elements(pessoa->'vinculos') LOOP
INSERT INTO _sync_vinculos(usuario_id,perfil_id) SELECT usuario,id FROM public.perfis WHERE departamento_sp_id=vinculo->>'departamento' AND nivel_departamento=vinculo->>'nivel' AND ativo AND NOT sistema ON CONFLICT DO NOTHING;
END LOOP;
total:=total+1;
END LOOP;
FOR rel IN SELECT value FROM jsonb_array_elements(_snapshot->'hierarquia') LOOP
SELECT CASE WHEN count(*)=1 THEN (array_agg(id))[1] ELSE null END INTO lider FROM public.profiles WHERE lower(trim(email))=rel->>'lider' AND is_active;
SELECT CASE WHEN count(*)=1 THEN (array_agg(id))[1] ELSE null END INTO liderado FROM public.profiles WHERE lower(trim(email))=rel->>'liderado' AND is_active;
IF lider IS NOT NULL AND liderado IS NOT NULL AND lider<>liderado THEN INSERT INTO _sync_liderados VALUES(rel->>'departamento',lider,liderado) ON CONFLICT DO NOTHING; END IF;
INSERT INTO _sync_relacoes VALUES(rel->>'departamento',rel->>'lider',rel->>'liderado') ON CONFLICT DO NOTHING;
END LOOP;

DELETE FROM public.usuario_perfis up USING public.perfis pf WHERE up.perfil_id=pf.id AND pf.departamento_sp_id IS NOT NULL AND NOT pf.sistema
  AND NOT EXISTS(SELECT 1 FROM _sync_vinculos v WHERE v.usuario_id=up.usuario_id AND v.perfil_id=up.perfil_id);
INSERT INTO public.usuario_perfis(usuario_id,perfil_id) SELECT v.usuario_id,v.perfil_id FROM _sync_vinculos v ON CONFLICT DO NOTHING;

DELETE FROM public.profissional_departamento pd WHERE pd.usuario_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM _sync_setor s WHERE s.usuario_id=pd.usuario_id);
INSERT INTO public.profissional_departamento(usuario_id,departamento_id) SELECT s.usuario_id,s.departamento_id FROM _sync_setor s
  ON CONFLICT(usuario_id) DO UPDATE SET departamento_id=excluded.departamento_id,atualizado_em=now() WHERE profissional_departamento.departamento_id IS DISTINCT FROM excluded.departamento_id;

DELETE FROM public.departamento_liderados dl WHERE dl.lider_id IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM _sync_liderados x WHERE x.departamento_id=dl.departamento_id AND x.lider_id=dl.lider_id AND x.liderado_id=dl.liderado_id);
INSERT INTO public.departamento_liderados(departamento_id,lider_id,liderado_id) SELECT departamento_id,lider_id,liderado_id FROM _sync_liderados ON CONFLICT DO NOTHING;

DELETE FROM public.departamento_relacoes dr WHERE dr.lider_email IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM _sync_relacoes x WHERE x.departamento_id=dr.departamento_id AND x.lider_email=dr.lider_email AND x.liderado_email=dr.liderado_email);
INSERT INTO public.departamento_relacoes(departamento_id,lider_email,liderado_email) SELECT departamento_id,lider_email,liderado_email FROM _sync_relacoes ON CONFLICT DO NOTHING;

UPDATE public.departamentos_sincronizacao SET ativada=true,atualizado_em=now(),em_execucao_desde=null,erro=null WHERE id;
RETURN total;
END; $$;
REVOKE ALL ON FUNCTION public.aplicar_departamentos(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_departamentos(jsonb) TO service_role;

DO $$
DECLARE pol record; novo_using text; novo_check text; cmd text;
  uid constant text := '(?<!SELECT )\mauth\.uid\(\)';
  fn constant text := '(?<!SELECT )(?<!\.)\m((public\.)?(is_active_user|is_editor|is_admin|tem_permissao|usuario_tem_permissao)\((\( SELECT auth\.uid\(\) AS uid\)|''[^'']*''(::text)?|, )*\))';
BEGIN
FOR pol IN SELECT schemaname,tablename,policyname,qual,with_check FROM pg_policies WHERE schemaname='public' LOOP
  novo_using := pol.qual; novo_check := pol.with_check;
  IF novo_using IS NOT NULL THEN
    novo_using := regexp_replace(regexp_replace(novo_using, uid, '( SELECT auth.uid() AS uid)', 'g'), fn, '( SELECT \1)', 'g');
  END IF;
  IF novo_check IS NOT NULL THEN
    novo_check := regexp_replace(regexp_replace(novo_check, uid, '( SELECT auth.uid() AS uid)', 'g'), fn, '( SELECT \1)', 'g');
  END IF;
  IF novo_using IS NOT DISTINCT FROM pol.qual AND novo_check IS NOT DISTINCT FROM pol.with_check THEN CONTINUE; END IF;
  cmd := format('ALTER POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  IF novo_using IS NOT NULL THEN cmd := cmd || format(' USING (%s)', novo_using); END IF;
  IF novo_check IS NOT NULL THEN cmd := cmd || format(' WITH CHECK (%s)', novo_check); END IF;
  BEGIN
    EXECUTE cmd;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Politica %.% mantida sem alteracao: %', pol.tablename, pol.policyname, SQLERRM;
  END;
END LOOP;
END $$;
