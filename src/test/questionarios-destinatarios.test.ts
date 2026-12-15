// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, it, expect } from "vitest";

let db: PGlite;
const gestor = "10000000-0000-0000-0000-000000000001";
const qualidade = "10000000-0000-0000-0000-000000000002";
const tecnologia = "10000000-0000-0000-0000-000000000003";
const perguntas = JSON.stringify([{ id: "p1", tipo: "texto", enunciado: "Como está?" }]);
const sql = (name: string) => readFileSync(new URL(`../../drizzle/migrations/${name}.sql`, import.meta.url), "utf8");
const usuario = (id: string) => db.query("SELECT set_config('test.uid',$1,false)", [id]);
let pesquisaQualidade = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text,email text,is_active boolean);
    INSERT INTO profiles VALUES('${gestor}','Gestor','g@test',true),('${qualidade}','Qualidade','q@test',true),('${tecnologia}','Tecnologia','t@test',true);
    CREATE FUNCTION is_active_user(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=$1 AND is_active) $$;
    CREATE FUNCTION tem_permissao(text) RETURNS boolean LANGUAGE sql AS $$ SELECT auth.uid()='${gestor}'::uuid AND $1='formularios.gerenciar' $$;
    CREATE TABLE departamentos_portal(id text PRIMARY KEY,nome text);
    INSERT INTO departamentos_portal VALUES('24','QUALIDADE'),('2','TECNOLOGIA');
    CREATE TABLE profissional_departamento(usuario_id uuid PRIMARY KEY,departamento_id text);
    INSERT INTO profissional_departamento VALUES('${qualidade}','24'),('${tecnologia}','2');
    CREATE TABLE questionarios_rascunhos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), autor_id uuid, titulo text DEFAULT '', descricao text DEFAULT '', anonimo boolean DEFAULT false, perguntas jsonb DEFAULT '[]'::jsonb, criado_em timestamptz DEFAULT now(), atualizado_em timestamptz DEFAULT now());`);
  await db.exec(sql("0027_questionarios_internos"));
  await db.exec(sql("0029_questionarios_edicao_resposta_unica"));
  await db.exec(sql("0030_questionarios_exclusao_segura"));
  await db.exec(sql("0039_questionarios_tipos_richtext"));
  await db.exec(sql("0044_questionarios_prazo_resposta"));
  await db.exec(sql("0045_questionarios_prazo_opcional_rpc"));
  await db.exec(sql("0094_questionarios_destinatarios_departamentos"));
  await db.exec(sql("0096_questionarios_destinatarios_pessoas"));
  await usuario(gestor);
  pesquisaQualidade = (await db.query<{ id: string }>(
    "SELECT criar_questionario_com_prazo('Clima Qualidade','',false,$1::jsonb,NULL,ARRAY['24']) AS id",
    [perguntas],
  )).rows[0]?.id ?? "";
}, 60000);

afterAll(async () => { await db.close(); });

it("departamento selecionado recebe a pesquisa na lista, no sino e no contador", async () => {
  await usuario(qualidade);
  const lista = (await db.query<{ lista: { id: string; destinado: boolean }[] }>("SELECT listar_questionarios() AS lista")).rows[0]?.lista ?? [];
  expect(lista.find((q) => q.id === pesquisaQualidade)?.destinado).toBe(true);
  expect((await db.query("SELECT * FROM notificacoes_questionarios() WHERE id=$1", [pesquisaQualidade])).rows).toHaveLength(1);
  expect((await db.query<{ n: number }>("SELECT contar_questionarios_pendentes() AS n")).rows[0]?.n).toBe(1);
});

it("outro departamento não recebe nem responde a pesquisa", async () => {
  await usuario(tecnologia);
  expect((await db.query<{ lista: { id: string }[] }>("SELECT listar_questionarios() AS lista")).rows[0]?.lista).toEqual([]);
  expect((await db.query("SELECT * FROM notificacoes_questionarios()")).rows).toEqual([]);
  expect((await db.query<{ n: number }>("SELECT contar_questionarios_pendentes() AS n")).rows[0]?.n).toBe(0);
  await expect(db.query("SELECT responder_questionario($1,'[\"Ok\"]'::jsonb)", [pesquisaQualidade])).rejects.toThrow(/departamento|indisponível/i);
});

it("gestor vê todas as pesquisas na gestão e a contagem respeita o público", async () => {
  await usuario(gestor);
  const lista = (await db.query<{ lista: { id: string; destinado: boolean }[] }>("SELECT listar_questionarios() AS lista")).rows[0]?.lista ?? [];
  expect(lista.some((q) => q.id === pesquisaQualidade)).toBe(true);
  const gestao = (await db.query<{ dados: { total: number; pendentes: number; pessoasPendentes: { email: string }[] } }>(
    "SELECT gestao_questionario($1) AS dados",
    [pesquisaQualidade],
  )).rows[0]?.dados;
  expect(gestao?.total).toBe(1);
  expect(gestao?.pendentes).toBe(1);
  expect(gestao?.pessoasPendentes?.map((p) => p.email)).toEqual(["q@test"]);
});

it("destinatários ficam bloqueados depois da publicação e IDs inválidos são rejeitados", async () => {
  await usuario(gestor);
  await expect(db.query("UPDATE questionarios_internos SET departamentos_ids=ARRAY['2'] WHERE id=$1", [pesquisaQualidade])).rejects.toThrow("não podem mudar");
  await expect(db.query(
    "SELECT criar_questionario_com_prazo('Inválido','',true,$1::jsonb,NULL,ARRAY['999'])",
    [perguntas],
  )).rejects.toThrow("válidos");
});

it("todos inclui profissionais ativos sem departamento", async () => {
  await usuario(gestor);
  const id = (await db.query<{ id: string }>(
    "SELECT criar_questionario_com_prazo('Todos','',true,$1::jsonb,NULL,'{}') AS id",
    [perguntas],
  )).rows[0]?.id ?? "";
  await usuario(gestor);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, gestor])).rows[0]?.v).toBe(true);
  await usuario(qualidade);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, qualidade])).rows[0]?.v).toBe(true);
});

it("departamento atual sincronizado determina acesso após transferência", async () => {
  await db.query("UPDATE profissional_departamento SET departamento_id='2' WHERE usuario_id=$1", [qualidade]);
  await usuario(qualidade);
  expect((await db.query("SELECT * FROM notificacoes_questionarios() WHERE id=$1", [pesquisaQualidade])).rows).toHaveLength(0);
  await db.query("UPDATE profissional_departamento SET departamento_id='24' WHERE usuario_id=$1", [qualidade]);
  expect((await db.query("SELECT * FROM notificacoes_questionarios() WHERE id=$1", [pesquisaQualidade])).rows).toHaveLength(1);
});

it("pessoa selecionada recebe a pesquisa mesmo fora do departamento", async () => {
  await usuario(gestor);
  const id = (await db.query<{ id: string }>(
    "SELECT criar_questionario_com_prazo('Só Tecnologia','',false,$1::jsonb,NULL,'{}',ARRAY[$2::uuid]) AS id",
    [perguntas, tecnologia],
  )).rows[0]?.id ?? "";
  await usuario(tecnologia);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, tecnologia])).rows[0]?.v).toBe(true);
  expect((await db.query("SELECT * FROM notificacoes_questionarios() WHERE id=$1", [id])).rows).toHaveLength(1);
  await usuario(qualidade);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, qualidade])).rows[0]?.v).toBe(false);
  await usuario(gestor);
  const gestao = (await db.query<{ dados: { total: number; pessoasPendentes: { email: string }[] } }>(
    "SELECT gestao_questionario($1) AS dados",
    [id],
  )).rows[0]?.dados;
  expect(gestao?.total).toBe(1);
  expect(gestao?.pessoasPendentes?.map((p) => p.email)).toEqual(["t@test"]);
});

it("união de pessoa e departamento inclui ambos os públicos", async () => {
  await usuario(gestor);
  const id = (await db.query<{ id: string }>(
    "SELECT criar_questionario_com_prazo('Misto','',false,$1::jsonb,NULL,ARRAY['24'],ARRAY[$2::uuid]) AS id",
    [perguntas, tecnologia],
  )).rows[0]?.id ?? "";
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, qualidade])).rows[0]?.v).toBe(true);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, tecnologia])).rows[0]?.v).toBe(true);
  expect((await db.query<{ v: boolean }>("SELECT questionario_para_usuario($1,$2) AS v", [id, gestor])).rows[0]?.v).toBe(false);
});
