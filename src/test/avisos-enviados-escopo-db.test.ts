// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const admin = "00000000-0000-0000-0000-000000000001", autora = "00000000-0000-0000-0000-000000000002";
const gestora = "00000000-0000-0000-0000-000000000003", inativo = "00000000-0000-0000-0000-000000000004";
const perfil = "20000000-0000-0000-0000-000000000001";
const publicado = "10000000-0000-0000-0000-000000000001", agendado = "10000000-0000-0000-0000-000000000002";
let db: PGlite;
const entrar = async (id: string) => { await db.exec(`RESET ROLE; SET test.uid='${id}'; SET ROLE authenticated;`); };
const visiveis = async () => (await db.query<{ titulo: string }>("SELECT titulo FROM avisos WHERE gere_aviso(autor_id,perfil_id) ORDER BY titulo")).rows.map((r) => r.titulo);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid',true)::uuid $$;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY,is_active boolean,administrador boolean);
    INSERT INTO profiles VALUES ('${admin}',true,true),('${autora}',true,false),('${gestora}',true,false),('${inativo}',false,true);
    CREATE FUNCTION public.is_active_user(u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT is_active FROM profiles WHERE id=u $$;
    -- Quem não é administradora tem todas as permissões de avisos, inclusive "Gerenciar avisos".
    CREATE FUNCTION public.usuario_tem_permissao(u uuid,p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT CASE WHEN p LIKE 'admin.%' THEN administrador ELSE true END FROM profiles WHERE id=u $$;
    CREATE FUNCTION public.tem_permissao(p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT public.usuario_tem_permissao(auth.uid(),p) $$;
    CREATE FUNCTION public.gere_aviso(_autor uuid,_perfil uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
    CREATE TABLE public.avisos(id uuid PRIMARY KEY,titulo text,perfil_id uuid,autor_id uuid,publicar_em timestamptz,arquivado_em timestamptz);
    ALTER TABLE public.avisos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "ler" ON public.avisos FOR SELECT TO authenticated USING (true);
    CREATE POLICY "Autor ou gestor altera avisos" ON public.avisos FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY "Autor ou gestor cancela agendados" ON public.avisos FOR DELETE TO authenticated USING (true);
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT ALL ON public.avisos TO authenticated;
    INSERT INTO avisos VALUES ('${publicado}','Publicado','${perfil}','${autora}',now()-interval '1 day',NULL),('${agendado}','Agendado','${perfil}','${autora}',now()+interval '1 day',NULL);
  `);
  await db.exec(readFileSync("drizzle/migrations/0077_avisos_enviados_autor_ou_admin.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

describe("escopo dos avisos enviados", () => {
  it("quem não é administrador vê só as próprias postagens, mesmo com Gerenciar avisos e o mesmo perfil remetente", async () => {
    await entrar(gestora);
    expect(await visiveis()).toEqual([]);
    await entrar(autora);
    expect(await visiveis()).toEqual(["Agendado", "Publicado"]);
  });
  it("administradores veem tudo; administrador inativo não vê nada", async () => {
    await entrar(admin);
    expect(await visiveis()).toEqual(["Agendado", "Publicado"]);
    await entrar(inativo);
    expect(await visiveis()).toEqual([]);
  });
  it("quem não é administrador não edita, arquiva nem cancela avisos de outra pessoa", async () => {
    await entrar(gestora);
    expect((await db.query("UPDATE avisos SET titulo='x' WHERE id=$1", [publicado])).affectedRows).toBe(0);
    expect((await db.query("UPDATE avisos SET arquivado_em=now() WHERE id=$1", [publicado])).affectedRows).toBe(0);
    expect((await db.query("DELETE FROM avisos WHERE id=$1", [agendado])).affectedRows).toBe(0);
  });
  it("a autora edita o próprio aviso e os administradores editam e cancelam os de todos", async () => {
    await entrar(autora);
    expect((await db.query("UPDATE avisos SET titulo='Publicado' WHERE id=$1", [publicado])).affectedRows).toBe(1);
    await entrar(admin);
    expect((await db.query("UPDATE avisos SET arquivado_em=now() WHERE id=$1", [publicado])).affectedRows).toBe(1);
    expect((await db.query("DELETE FROM avisos WHERE id=$1", [agendado])).affectedRows).toBe(1);
  });
});
