// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const admin = "00000000-0000-0000-0000-000000000001";
const comum = "00000000-0000-0000-0000-000000000002";
let db: PGlite;
const entrar = async (id: string) => { await db.exec(`RESET ROLE; SET test.uid='${id}'; SET ROLE authenticated;`); };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid',true)::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, administrador boolean);
    INSERT INTO profiles VALUES ('${admin}', true), ('${comum}', false);
    CREATE FUNCTION public.usuario_tem_permissao(u uuid, p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
      SELECT administrador FROM profiles WHERE id = u AND p LIKE 'admin.%'
    $$;
    CREATE TABLE public.auditoria_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      criado_em timestamptz NOT NULL DEFAULT now(),
      autor_id uuid,
      autor_nome text NOT NULL DEFAULT 'Sistema',
      modulo text NOT NULL,
      operacao text NOT NULL,
      acao text NOT NULL,
      alvo text NOT NULL DEFAULT '',
      antes jsonb,
      depois jsonb
    );
    GRANT SELECT ON public.auditoria_logs TO authenticated;
    GRANT ALL ON public.auditoria_logs TO service_role;
    ALTER TABLE public.auditoria_logs ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Somente administradores leem auditoria" ON public.auditoria_logs
      FOR SELECT TO authenticated
      USING (public.usuario_tem_permissao(auth.uid(), 'admin.usuarios') OR public.usuario_tem_permissao(auth.uid(), 'admin.perfis'));
    CREATE FUNCTION public.listar_auditoria(_autor uuid, _modulo text, _de date, _ate date, _limite integer, _deslocamento integer)
    RETURNS TABLE(id uuid, criado_em timestamptz, autor_id uuid, autor_nome text, modulo text, operacao text, acao text, alvo text, antes jsonb, depois jsonb, total bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
    BEGIN
      IF NOT (usuario_tem_permissao(auth.uid(),'admin.usuarios') OR usuario_tem_permissao(auth.uid(),'admin.perfis')) THEN
        RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
      END IF;
      RETURN QUERY
      SELECT l.id, l.criado_em, l.autor_id, l.autor_nome, l.modulo, l.operacao, l.acao, l.alvo, l.antes, l.depois, count(*) OVER()
      FROM auditoria_logs l
      WHERE (_autor IS NULL OR l.autor_id = _autor)
        AND (_modulo IS NULL OR l.modulo = _modulo)
        AND (_de IS NULL OR l.criado_em >= (_de::timestamp AT TIME ZONE 'America/Sao_Paulo'))
        AND (_ate IS NULL OR l.criado_em < ((_ate + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
      ORDER BY l.criado_em DESC
      LIMIT least(greatest(coalesce(_limite,50),1),200) OFFSET greatest(coalesce(_deslocamento,0),0);
    END $$;
    CREATE FUNCTION public.autores_auditoria()
    RETURNS TABLE(id uuid, nome text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
    BEGIN
      IF NOT (usuario_tem_permissao(auth.uid(),'admin.usuarios') OR usuario_tem_permissao(auth.uid(),'admin.perfis')) THEN
        RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
      END IF;
      RETURN QUERY SELECT DISTINCT ON (l.autor_id) l.autor_id, l.autor_nome FROM auditoria_logs l WHERE l.autor_id IS NOT NULL ORDER BY l.autor_id, l.criado_em DESC;
    END $$;
  `);
  await db.exec(readFileSync("drizzle/migrations/0105_auditoria_retencao_45_dias.sql", "utf8"));
}, 30000);

beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE auditoria_logs;`);
});
afterAll(async () => { await db?.close(); });

async function inserir(diasAtras: number, autor = admin) {
  await db.exec("RESET ROLE");
  const r = await db.query<{ id: string }>(
    `INSERT INTO auditoria_logs(criado_em, autor_id, autor_nome, modulo, operacao, acao, alvo)
     VALUES (now() - ($1::int * interval '1 day'), $2, 'Admin', 'Avisos', 'INSERT', 'Publicou o aviso', 'Teste')
     RETURNING id`,
    [diasAtras, autor],
  );
  return r.rows[0]!.id;
}

describe("retenção de 45 dias dos logs de auditoria", () => {
  it("mantém o registro até completar 45 dias e impede alteração", async () => {
    const id = await inserir(10);
    await db.exec("RESET ROLE");
    await expect(db.query("UPDATE auditoria_logs SET acao = 'x' WHERE id = $1", [id])).rejects.toThrow(/não podem ser alterados/);
    await expect(db.query("DELETE FROM auditoria_logs WHERE id = $1", [id])).rejects.toThrow(/45 dias/);
    expect((await db.query("SELECT id FROM auditoria_logs WHERE id = $1", [id])).rows).toHaveLength(1);
  });

  it("apaga só o que passou de 45 dias", async () => {
    const recente = await inserir(44);
    const vencido = await inserir(46);
    await db.exec("RESET ROLE");
    expect((await db.query<{ n: number }>("SELECT purgar_auditoria_logs() AS n")).rows[0]?.n).toBe(1);
    const ids = (await db.query<{ id: string }>("SELECT id FROM auditoria_logs")).rows.map((r) => r.id);
    expect(ids).toEqual([recente]);
    expect(ids).not.toContain(vencido);
  });

  it("a consulta do histórico remove o vencido e recusa quem não é administrador", async () => {
    await inserir(10);
    await inserir(50);
    await entrar(admin);
    const lista = await db.query<{ acao: string; total: string | number }>("SELECT acao, total FROM listar_auditoria(NULL,NULL,NULL,NULL,50,0)");
    expect(lista.rows).toHaveLength(1);
    expect(Number(lista.rows[0]?.total)).toBe(1);
    await entrar(comum);
    await expect(db.query("SELECT * FROM listar_auditoria(NULL,NULL,NULL,NULL,50,0)")).rejects.toThrow(/Acesso negado/);
    await expect(db.query("SELECT purgar_auditoria_logs()")).rejects.toThrow();
  });

  it("está registrada no journal", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((entry) => entry.idx === 105)).toMatchObject({ idx: 105, tag: "0105_auditoria_retencao_45_dias" });
  });
});
