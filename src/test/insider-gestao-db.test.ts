// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const admin = "00000000-0000-0000-0000-000000000001", gp = "00000000-0000-0000-0000-000000000002";
const coordenadora = "00000000-0000-0000-0000-000000000003", inativo = "00000000-0000-0000-0000-000000000004";
const rascunho = "20000000-0000-0000-0000-000000000001", perfil = "30000000-0000-0000-0000-000000000001";
const conteudo = '{"eventos":[],"aniversariantes":[],"tempoCasa":[]}';
let db: PGlite;
const entrar = async (id: string) => { await db.exec(`RESET ROLE; SET test.uid='${id}'; SET ROLE authenticated;`); };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid',true)::uuid $$;
    GRANT USAGE ON SCHEMA auth, storage TO authenticated;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY,is_active boolean,administrador boolean,gp boolean,insider boolean);
    INSERT INTO profiles VALUES ('${admin}',true,true,false,false),('${gp}',true,false,true,false),('${coordenadora}',true,false,false,true),('${inativo}',false,true,true,true);
    CREATE FUNCTION public.is_active_user(u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT is_active FROM profiles WHERE id=u $$;
    CREATE FUNCTION public.usuario_tem_permissao(u uuid,p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT CASE WHEN p LIKE 'admin.%' THEN administrador ELSE insider END FROM profiles WHERE id=u $$;
    CREATE FUNCTION public.tem_permissao(p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT public.usuario_tem_permissao(auth.uid(),p) $$;
    CREATE FUNCTION public.meu_escopo_departamento() RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT jsonb_build_object('gestaoPessoas',gp) FROM profiles WHERE id=auth.uid() $$;
    CREATE FUNCTION public.pode_enviar_como(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.gere_aviso(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.aviso_vigente(timestamptz,timestamptz,timestamptz) RETURNS boolean LANGUAGE sql AS $$ SELECT $1<=now() AND $3 IS NULL $$;
    CREATE FUNCTION public.limpar_html_aviso(t text) RETURNS text LANGUAGE sql AS $$ SELECT t $$;
    CREATE FUNCTION public.limpar_html_aviso_rico(t text) RETURNS text LANGUAGE sql AS $$ SELECT t $$;
    CREATE TABLE public.avisos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),titulo text,mensagem text,perfil_id uuid,autor_id uuid,publicar_em timestamptz,tipo text,expira_em timestamptz,arquivado_em timestamptz,editado_em timestamptz,criado_em timestamptz,html_rico boolean DEFAULT false);
    GRANT ALL ON public.avisos TO authenticated;
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),name text,bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT ALL ON storage.objects TO authenticated;
    CREATE FUNCTION storage.extension(text) RETURNS text LANGUAGE sql AS $$ SELECT split_part($1,'.',2) $$;
  `);
  for (const m of ["0017_insider_edicoes_mensais", "0018_insider_validacao_editorial", "0078_insider_gestao_admins_gp"]) await db.exec(readFileSync(`drizzle/migrations/${m}.sql`, "utf8"));
  await db.exec("CREATE TRIGGER avisos_antes BEFORE INSERT OR UPDATE ON public.avisos FOR EACH ROW EXECUTE FUNCTION public.avisos_antes_gravar();");
}, 30000);
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE insider_edicoes,avisos; DELETE FROM storage.objects; INSERT INTO insider_edicoes(id,mes_ano,titulo,conteudo) VALUES('${rascunho}','2026-12','Insider','${conteudo}');`);
});
afterAll(async () => { await db?.close(); });

describe("montagem do Cronos Insider", () => {
  it("libera só administradores e Gestão de Pessoas ativos", async () => {
    for (const [id, permitido] of [[admin, true], [gp, true], [coordenadora, false], [inativo, false]] as const) {
      await entrar(id);
      expect((await db.query<{ ok: boolean }>("SELECT pode_gerir_insider() AS ok")).rows[0]?.ok).toBe(permitido);
    }
  });
  it("impede quem tem apenas a permissão do Insider de ver rascunhos, salvar, publicar e enviar fotos", async () => {
    await entrar(coordenadora);
    expect((await db.query("SELECT id FROM insider_edicoes")).rows).toEqual([]);
    await expect(db.query("SELECT salvar_edicao_insider($1,1,'Novo',$2)", [rascunho, conteudo])).rejects.toThrow(/administradores e Gestão de Pessoas/);
    await expect(db.query("SELECT publicar_edicao_insider($1,1,$2)", [rascunho, perfil])).rejects.toThrow(/administradores e Gestão de Pessoas/);
    await expect(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('insider',$1)", [`${rascunho}/a.png`])).rejects.toThrow();
    await expect(db.query("INSERT INTO avisos(titulo,mensagem,perfil_id,publicar_em,tipo) VALUES ('x','y',$1,now(),'insider')", [perfil])).rejects.toThrow(/Cronos Insider/);
    await db.exec("RESET ROLE");
    expect((await db.query<{ titulo: string; aviso_id: string | null }>("SELECT titulo,aviso_id FROM insider_edicoes")).rows).toEqual([{ titulo: "Insider", aviso_id: null }]);
  });
  it("permite à Gestão de Pessoas ver o rascunho, salvar, enviar foto e publicar", async () => {
    await entrar(gp);
    expect((await db.query("SELECT id FROM insider_edicoes")).rows).toHaveLength(1);
    await db.query("SELECT salvar_edicao_insider($1,1,'Dezembro',$2)", [rascunho, conteudo]);
    expect((await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('insider',$1)", [`${rascunho}/a.png`])).affectedRows).toBe(1);
    await db.query("SELECT publicar_edicao_insider($1,2,$2)", [rascunho, perfil]);
    await db.exec("RESET ROLE");
    expect((await db.query<{ titulo: string; tipo: string; autor_id: string }>("SELECT titulo,tipo,autor_id FROM avisos")).rows).toEqual([{ titulo: "Dezembro", tipo: "insider", autor_id: gp }]);
  });
  it("permite a um administrador corrigir a edição publicada por outra pessoa", async () => {
    await entrar(gp);
    await db.query("SELECT publicar_edicao_insider($1,1,$2)", [rascunho, perfil]);
    await entrar(admin);
    await db.query("SELECT salvar_edicao_insider($1,2,'Corrigido',$2)", [rascunho, conteudo]);
    await db.exec("RESET ROLE");
    expect((await db.query<{ titulo: string }>("SELECT titulo FROM avisos")).rows).toEqual([{ titulo: "Corrigido" }]);
  });
  it("mantém a edição publicada legível para os demais profissionais ativos", async () => {
    await entrar(gp);
    await db.query("SELECT publicar_edicao_insider($1,1,$2)", [rascunho, perfil]);
    await entrar(coordenadora);
    expect((await db.query("SELECT id FROM insider_edicoes")).rows).toHaveLength(1);
  });
});
