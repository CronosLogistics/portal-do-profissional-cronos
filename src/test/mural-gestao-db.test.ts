// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const admin = "00000000-0000-0000-0000-000000000001", gp = "00000000-0000-0000-0000-000000000002";
const coordenadora = "00000000-0000-0000-0000-000000000003", inativo = "00000000-0000-0000-0000-000000000004";
const publicado = "10000000-0000-0000-0000-000000000001", agendado = "10000000-0000-0000-0000-000000000002";
let db: PGlite;
const entrar = async (id: string) => { await db.exec(`RESET ROLE; SET test.uid='${id}'; SET ROLE authenticated;`); };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid',true)::uuid $$;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY,full_name text,email text,is_active boolean,administrador boolean,gp boolean,editor boolean);
    INSERT INTO profiles VALUES ('${admin}','A','a',true,true,false,true),('${gp}','G','g',true,false,true,false),('${coordenadora}','C','c',true,false,false,true),('${inativo}','I','i',false,true,true,true);
    CREATE FUNCTION public.is_active_user(u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT is_active FROM profiles WHERE id=u $$;
    CREATE FUNCTION public.usuario_tem_permissao(u uuid,p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT CASE WHEN p LIKE 'admin.%' THEN administrador ELSE editor END FROM profiles WHERE id=u $$;
    CREATE FUNCTION public.meu_escopo_departamento() RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT jsonb_build_object('gestaoPessoas',gp) FROM profiles WHERE id=auth.uid() $$;
    CREATE FUNCTION public.mural_publicado(d date,t timestamptz) RETURNS boolean LANGUAGE sql AS $$ SELECT d<=current_date AND (t IS NULL OR t<=now()) $$;
    CREATE TABLE public.mural_posts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),titulo text,texto text,imagem_path text,data_post date,visivel_ate date,autor_id uuid,criado_em timestamptz DEFAULT now(),tipo text,anos_casa integer,publicar_em timestamptz);
    CREATE TABLE public.mural_comentarios(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),post_id uuid,usuario_id uuid,texto text,gif_url text,criado_em timestamptz DEFAULT now(),editado_em timestamptz);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text);
    ALTER TABLE public.mural_posts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.mural_comentarios ENABLE ROW LEVEL SECURITY; ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "mural ler" ON public.mural_posts FOR SELECT TO authenticated USING (true);
    CREATE POLICY "mural criar" ON public.mural_posts FOR INSERT TO authenticated WITH CHECK (true);
    CREATE POLICY "mural editar" ON public.mural_posts FOR UPDATE TO authenticated USING (true);
    CREATE POLICY "mural apagar" ON public.mural_posts FOR DELETE TO authenticated USING (true);
    CREATE POLICY "coment ler" ON public.mural_comentarios FOR SELECT TO authenticated USING (true);
    CREATE POLICY "coment apagar" ON public.mural_comentarios FOR DELETE TO authenticated USING (true);
    CREATE POLICY "mural upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (true);
    CREATE POLICY "mural remover" ON storage.objects FOR DELETE TO authenticated USING (true);
    GRANT USAGE ON SCHEMA auth, storage TO authenticated;
    GRANT ALL ON public.mural_posts, public.mural_comentarios, storage.objects TO authenticated;
    INSERT INTO mural_posts(id,titulo,texto,data_post,autor_id,tipo) VALUES ('${publicado}','Hoje','x',current_date,'${admin}','geral'),('${agendado}','Futuro','x',current_date+10,'${admin}','geral');
    INSERT INTO mural_comentarios(post_id,usuario_id,texto) VALUES ('${publicado}','${gp}','oi');
  `);
  await db.exec(readFileSync("drizzle/migrations/0076_mural_gestao_admins_gp.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

describe("gestão de Conexões e Celebrações", () => {
  it("libera a gestão só para administradores e Gestão de Pessoas ativos", async () => {
    for (const [id, permitido] of [[admin, true], [gp, true], [coordenadora, false], [inativo, false]] as const) {
      await entrar(id);
      expect((await db.query<{ ok: boolean }>("SELECT pode_gerir_mural() AS ok")).rows[0]?.ok).toBe(permitido);
    }
  });
  it("esconde os agendados de quem tem apenas Editar conteúdos", async () => {
    await entrar(coordenadora);
    expect((await db.query<{ titulo: string }>("SELECT titulo FROM listar_mural()")).rows.map((r) => r.titulo)).toEqual(["Hoje"]);
    await entrar(gp);
    expect((await db.query("SELECT titulo FROM listar_mural()")).rows).toHaveLength(2);
  });
  it("impede quem tem apenas Editar conteúdos de criar, alterar, apagar posts, moderar e enviar imagens", async () => {
    await entrar(coordenadora);
    await expect(db.query("INSERT INTO mural_posts(titulo,texto,data_post,autor_id,tipo) VALUES ('n','x',current_date,$1,'geral')", [coordenadora])).rejects.toThrow();
    await expect(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('mural','a.png')")).rejects.toThrow();
    expect((await db.query("UPDATE mural_posts SET titulo='z' WHERE id=$1", [publicado])).affectedRows).toBe(0);
    expect((await db.query("DELETE FROM mural_posts WHERE id=$1", [agendado])).affectedRows).toBe(0);
    expect((await db.query("DELETE FROM mural_comentarios")).affectedRows).toBe(0);
  });
  it("permite à Gestão de Pessoas criar posts e enviar imagens", async () => {
    await entrar(gp);
    expect((await db.query("INSERT INTO mural_posts(titulo,texto,data_post,autor_id,tipo) VALUES ('n','x',current_date+5,$1,'geral')", [gp])).affectedRows).toBe(1);
    expect((await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('mural','a.png')")).affectedRows).toBe(1);
  });
});
