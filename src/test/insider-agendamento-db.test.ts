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
  for (const m of ["0017_insider_edicoes_mensais", "0018_insider_validacao_editorial", "0078_insider_gestao_admins_gp", "0104_insider_agendamento_publicacao"]) await db.exec(readFileSync(`drizzle/migrations/${m}.sql`, "utf8"));
  await db.exec("CREATE TRIGGER avisos_antes BEFORE INSERT OR UPDATE ON public.avisos FOR EACH ROW EXECUTE FUNCTION public.avisos_antes_gravar();");
}, 30000);
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE insider_edicoes,avisos; DELETE FROM storage.objects; INSERT INTO insider_edicoes(id,mes_ano,titulo,conteudo) VALUES('${rascunho}','2026-12','Insider','${conteudo}');`);
});
afterAll(async () => { await db?.close(); });

const futuro = "now() + interval '2 days'";
const estado = async () => { await db.exec("RESET ROLE"); return (await db.query<{ aviso_id: string | null; revisao: number; futuro: boolean | null }>("SELECT e.aviso_id, e.revisao, a.publicar_em > now() AS futuro FROM insider_edicoes e LEFT JOIN avisos a ON a.id=e.aviso_id")).rows[0]; };

describe("agendamento do Cronos Insider", () => {
  it("agenda para uma data futura e mantém a edição oculta dos demais profissionais até lá", async () => {
    await entrar(gp);
    await db.query(`SELECT agendar_edicao_insider($1,1,$2,${futuro})`, [rascunho, perfil]);
    expect((await db.query("SELECT edicao_id FROM insider_agendamentos()")).rows).toEqual([{ edicao_id: rascunho }]);
    await entrar(coordenadora);
    expect((await db.query("SELECT id FROM insider_edicoes")).rows).toEqual([]);
    expect((await db.query("SELECT edicao_id FROM insider_agendamentos()")).rows).toEqual([]);
    expect(await estado()).toMatchObject({ revisao: 2, futuro: true });
  });
  it("recusa data passada e quem não é administrador nem Gestão de Pessoas", async () => {
    await entrar(gp);
    await expect(db.query("SELECT agendar_edicao_insider($1,1,$2,now() - interval '1 minute')", [rascunho, perfil])).rejects.toThrow(/data e hora futuras/);
    await entrar(coordenadora);
    await expect(db.query(`SELECT agendar_edicao_insider($1,1,$2,${futuro})`, [rascunho, perfil])).rejects.toThrow(/administradores e Gestão de Pessoas/);
    await expect(db.query("SELECT cancelar_agendamento_insider($1,1)", [rascunho])).rejects.toThrow(/administradores e Gestão de Pessoas/);
    expect(await estado()).toMatchObject({ aviso_id: null, revisao: 1 });
  });
  it("reagenda sem criar um segundo aviso", async () => {
    await entrar(gp);
    await db.query(`SELECT agendar_edicao_insider($1,1,$2,${futuro})`, [rascunho, perfil]);
    await db.query("SELECT agendar_edicao_insider($1,2,$2,now() + interval '5 days')", [rascunho, perfil]);
    await db.exec("RESET ROLE");
    expect((await db.query<{ dias: boolean }>("SELECT publicar_em > now() + interval '4 days' AS dias FROM avisos")).rows).toEqual([{ dias: true }]);
  });
  it("cancela o agendamento devolvendo a edição a rascunho", async () => {
    await entrar(gp);
    await db.query(`SELECT agendar_edicao_insider($1,1,$2,${futuro})`, [rascunho, perfil]);
    await entrar(admin);
    await db.query("SELECT cancelar_agendamento_insider($1,2)", [rascunho]);
    expect(await estado()).toMatchObject({ aviso_id: null, revisao: 3 });
    expect((await db.query("SELECT id FROM avisos")).rows).toEqual([]);
  });
  it("publica na hora uma edição que estava agendada", async () => {
    await entrar(gp);
    await db.query(`SELECT agendar_edicao_insider($1,1,$2,${futuro})`, [rascunho, perfil]);
    await db.query("SELECT publicar_edicao_insider($1,2,$2)", [rascunho, perfil]);
    expect(await estado()).toMatchObject({ futuro: false });
    expect((await db.query("SELECT id FROM avisos")).rows).toHaveLength(1);
  });
  it("não reagenda nem cancela depois de publicada", async () => {
    await entrar(gp);
    await db.query("SELECT publicar_edicao_insider($1,1,$2)", [rascunho, perfil]);
    await expect(db.query(`SELECT agendar_edicao_insider($1,2,$2,${futuro})`, [rascunho, perfil])).rejects.toThrow(/já foi publicada/);
    await expect(db.query("SELECT cancelar_agendamento_insider($1,2)", [rascunho])).rejects.toThrow(/já foi publicada/);
    expect((await estado())?.aviso_id).not.toBeNull();
  });
});
