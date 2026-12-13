// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const admin = "10000000-0000-0000-0000-000000000001";
const gestor = "10000000-0000-0000-0000-000000000002";
const sistema = "20000000-0000-0000-0000-000000000001";
const depto = "20000000-0000-0000-0000-000000000002";

const CODIGOS_ATUAIS = [
  "admin.usuarios",
  "admin.perfis",
  "avisos.publicar",
  "avisos.gerenciar",
  "avisos.insider",
  "avisos.confirmacao",
  "avisos.interacao",
  "conteudo.editar",
  "documentos.gerenciar",
  "formularios.gerenciar",
  "pendencias.liderados",
];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, email text, is_active boolean);
    CREATE TABLE public.perfis(id uuid PRIMARY KEY, nome text, ativo boolean NOT NULL DEFAULT true, sistema boolean NOT NULL DEFAULT false, departamento_sp_id text);
    CREATE TABLE public.perfil_permissoes(
      perfil_id uuid REFERENCES public.perfis(id),
      permissao text CONSTRAINT perfil_permissoes_permissao_check CHECK (permissao = ANY (ARRAY[${CODIGOS_ATUAIS.map((c) => `'${c}'`).join(",")}])),
      PRIMARY KEY (perfil_id, permissao)
    );
    CREATE TABLE public.usuario_perfis(usuario_id uuid, perfil_id uuid, PRIMARY KEY(usuario_id, perfil_id));
    CREATE TABLE public.departamentos_sincronizacao(id boolean PRIMARY KEY, ativada boolean);
    CREATE TABLE public.permissoes_individuais(usuario_id uuid, permissao text, PRIMARY KEY(usuario_id, permissao));
    CREATE FUNCTION public.pode_ver_relatorios_acesso() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    INSERT INTO public.profiles VALUES ('${admin}','admin@test',true),('${gestor}','gestor@test',true);
    INSERT INTO public.perfis VALUES ('${sistema}','Administrador',true,true,null),('${depto}','TI — Coordenador/Gerente',true,false,'10');
    INSERT INTO public.usuario_perfis VALUES ('${admin}','${sistema}'),('${gestor}','${depto}');
    INSERT INTO public.departamentos_sincronizacao VALUES (true, true);
    GRANT EXECUTE ON FUNCTION public.pode_ver_relatorios_acesso() TO authenticated;
  `);
  await db.exec(`CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(_user_id uuid,_permissao text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
    SELECT EXISTS(SELECT 1 FROM public.usuario_perfis up JOIN public.perfis pf ON pf.id=up.perfil_id AND pf.ativo JOIN public.profiles p ON p.id=up.usuario_id AND p.is_active WHERE up.usuario_id=_user_id AND ((pf.sistema AND pf.departamento_sp_id IS NULL) OR (_permissao NOT LIKE 'admin.%' AND NOT pf.sistema AND (pf.departamento_sp_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.departamentos_sincronizacao WHERE id AND ativada)) AND EXISTS(SELECT 1 FROM public.perfil_permissoes pp WHERE pp.perfil_id=pf.id AND pp.permissao=_permissao))))
    OR (_permissao NOT LIKE 'admin.%' AND EXISTS(SELECT 1 FROM public.permissoes_individuais pi JOIN public.profiles p ON p.id=pi.usuario_id AND p.is_active WHERE pi.usuario_id=_user_id AND pi.permissao=_permissao));
  $$;
  CREATE OR REPLACE FUNCTION public.minhas_permissoes() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
    SELECT coalesce(array_agg(c),'{}'::text[]) || CASE WHEN public.pode_ver_relatorios_acesso() THEN ARRAY['acessos.relatorios'] ELSE '{}'::text[] END
    FROM unnest(ARRAY['admin.usuarios','admin.perfis','avisos.publicar','avisos.gerenciar','avisos.insider','avisos.confirmacao','avisos.interacao','conteudo.editar','documentos.gerenciar','formularios.gerenciar','pendencias.liderados']) c
    WHERE public.usuario_tem_permissao(auth.uid(),c);
  $$;
  GRANT EXECUTE ON FUNCTION public.minhas_permissoes() TO authenticated;`);
  await db.exec(readFileSync(new URL("../../drizzle/migrations/0092_ponto_liderados_permissao.sql", import.meta.url), "utf8"));
}, 30000);

afterAll(async () => {
  await db.close();
});

function codigosDaConstraint(def: string) {
  return [...def.matchAll(/'((?:[^']|'')+)'/g)].map((m) => m[1]!.replaceAll("''", "'"));
}

async function aplicar0092ComConstraint(checkSql: string) {
  const local = new PGlite();
  await local.exec(`
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE TABLE public.perfil_permissoes(
      perfil_id uuid,
      permissao text CONSTRAINT perfil_permissoes_permissao_check ${checkSql},
      PRIMARY KEY (perfil_id, permissao)
    );
    CREATE FUNCTION public.pode_ver_relatorios_acesso() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.usuario_tem_permissao(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
  `);
  const antes = (await local.query<{ def: string }>(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='perfil_permissoes_permissao_check'",
  )).rows[0]?.def ?? "";
  return { local, antes };
}

it("preserva todos os códigos anteriores e adiciona só ponto.liderados", async () => {
  const def = (await db.query<{ def: string }>(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='perfil_permissoes_permissao_check'",
  )).rows[0]?.def ?? "";
  expect(codigosDaConstraint(def).sort()).toEqual([...CODIGOS_ATUAIS, "ponto.liderados"].sort());
  await db.query("INSERT INTO public.perfil_permissoes(perfil_id, permissao) VALUES ($1,'ponto.liderados')", [depto]);
  await expect(db.query("INSERT INTO public.perfil_permissoes(perfil_id, permissao) VALUES ($1,'inventada')", [depto])).rejects.toThrow();
});

it.each([
  `CHECK (permissao IN (${CODIGOS_ATUAIS.map((c) => `'${c}'`).join(",")}))`,
  `CHECK (permissao = ANY (ARRAY[${CODIGOS_ATUAIS.map((c) => `'${c}'`).join(",")}]))`,
])("preserva a lista existente na forma %s", async (checkSql) => {
  const { local, antes } = await aplicar0092ComConstraint(checkSql);
  try {
    await local.exec(readFileSync(new URL("../../drizzle/migrations/0092_ponto_liderados_permissao.sql", import.meta.url), "utf8"));
    const depois = (await local.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='perfil_permissoes_permissao_check'",
    )).rows[0]?.def ?? "";
    expect(codigosDaConstraint(antes).sort()).toEqual([...CODIGOS_ATUAIS].sort());
    expect(codigosDaConstraint(depois).sort()).toEqual([...CODIGOS_ATUAIS, "ponto.liderados"].sort());
  } finally {
    await local.close();
  }
});

it("garante avisos.interacao atribuível por perfil mesmo se a constraint da 0031 não a listar", async () => {
  const codigos0031 = [
    "admin.usuarios",
    "admin.perfis",
    "avisos.publicar",
    "avisos.gerenciar",
    "avisos.insider",
    "avisos.confirmacao",
    "conteudo.editar",
    "documentos.gerenciar",
    "formularios.gerenciar",
    "pendencias.liderados",
  ];
  const { local } = await aplicar0092ComConstraint(
    `CHECK (permissao IN (${codigos0031.map((c) => `'${c}'`).join(",")}))`,
  );
  try {
    await local.exec(readFileSync(new URL("../../drizzle/migrations/0092_ponto_liderados_permissao.sql", import.meta.url), "utf8"));
    const depois = (await local.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='perfil_permissoes_permissao_check'",
    )).rows[0]?.def ?? "";
    expect(codigosDaConstraint(depois).sort()).toEqual([...codigos0031, "avisos.interacao", "ponto.liderados"].sort());
    await local.query("INSERT INTO public.perfil_permissoes(perfil_id, permissao) VALUES ('20000000-0000-0000-0000-000000000010','avisos.interacao')");
  } finally {
    await local.close();
  }
});

it("aborta se a constraint tiver condição além da lista de códigos", async () => {
  const { local, antes } = await aplicar0092ComConstraint(
    `CHECK (permissao IN (${CODIGOS_ATUAIS.map((c) => `'${c}'`).join(",")}) AND char_length(permissao) > 0)`,
  );
  try {
    await expect(
      local.exec(readFileSync(new URL("../../drizzle/migrations/0092_ponto_liderados_permissao.sql", import.meta.url), "utf8")),
    ).rejects.toThrow(/lista exclusiva de codigos/i);
    const depois = (await local.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='perfil_permissoes_permissao_check'",
    )).rows[0]?.def ?? "";
    expect(depois).toBe(antes);
    expect(codigosDaConstraint(depois)).not.toContain("ponto.liderados");
  } finally {
    await local.close();
  }
});

it("Administrador de sistema herda ponto.liderados pelo catálogo", async () => {
  await db.query("SELECT set_config('test.uid',$1,false)", [admin]);
  expect((await db.query<{ p: string[] }>("SELECT minhas_permissoes() AS p")).rows[0]?.p).toContain("ponto.liderados");
});

it("perfil departamental com admin.* não recebe ponto.liderados", async () => {
  await db.query("DELETE FROM public.perfil_permissoes WHERE perfil_id=$1 AND permissao='ponto.liderados'", [depto]);
  await db.query("INSERT INTO public.perfil_permissoes(perfil_id, permissao) VALUES ($1,'admin.usuarios') ON CONFLICT DO NOTHING", [depto]);
  await db.query("SELECT set_config('test.uid',$1,false)", [gestor]);
  expect((await db.query<{ permitido: boolean }>("SELECT usuario_tem_permissao($1,'ponto.liderados') AS permitido", [gestor])).rows[0]?.permitido).toBe(false);
  expect((await db.query<{ permitido: boolean }>("SELECT usuario_tem_permissao($1,'admin.usuarios') AS permitido", [gestor])).rows[0]?.permitido).toBe(false);
});

it("remoção departamental não apaga concessão individual independente", async () => {
  await db.query("INSERT INTO public.permissoes_individuais(usuario_id, permissao) VALUES ($1,'ponto.liderados')", [gestor]);
  await db.query("DELETE FROM public.perfil_permissoes WHERE perfil_id=$1 AND permissao='ponto.liderados'", [depto]);
  expect((await db.query<{ permitido: boolean }>("SELECT usuario_tem_permissao($1,'ponto.liderados') AS permitido", [gestor])).rows[0]?.permitido).toBe(true);
});

it("CREATE OR REPLACE de minhas_permissoes preserva EXECUTE para authenticated", async () => {
  const r = await db.query<{ ok: boolean }>("SELECT has_function_privilege('authenticated','public.minhas_permissoes()','EXECUTE') AS ok");
  expect(r.rows[0]?.ok).toBe(true);
});
