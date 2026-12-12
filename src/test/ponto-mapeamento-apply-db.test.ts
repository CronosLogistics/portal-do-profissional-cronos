// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const admin = "00000000-0000-4000-8000-0000000000b1";
let db: PGlite;

function hashOf(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

function linha(n: number, email: string, item: string, participa: boolean, tg: string | null) {
  return {
    linha_numero: n,
    email_corporativo: email,
    sharepoint_item_id: item,
    nome: `P${n}`,
    departamento: "T",
    regime: participa ? "CLT" : "PJ",
    nivel_hierarquico: "Colaborador",
    gestor_direto_email: null,
    participa_controle: participa,
    tangerino_id: tg,
    situacao_cadastro: null,
    resultado: "ok",
    mensagens: [],
  };
}

async function service() {
  await db.exec(`RESET ROLE; SET test.uid='${admin}'; SET ROLE service_role;`);
}

async function gravar(hash: string, modo: string, linhas: ReturnType<typeof linha>[]) {
  await service();
  const r = await db.query<{ r: { carga_id: string } }>(
    `SELECT public.gravar_carga_ponto_staging($1,$2,$3,$4,$5::jsonb,$6::jsonb) AS r`,
    ["mapa.xlsx", hash, modo, admin, JSON.stringify({ total: linhas.length, erros: 0 }), JSON.stringify(linhas)],
  );
  return r.rows[0]!.r.carga_id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT NULLIF(current_setting('test.uid', true), '')::uuid
    $$;
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, email text, is_active boolean DEFAULT true);
    INSERT INTO public.profiles VALUES ('${admin}', 'Admin', 'a@c.test', true);
    CREATE TABLE public.auditoria_logs (
      id bigserial PRIMARY KEY, autor_id uuid, autor_nome text, modulo text, operacao text,
      acao text, alvo text, antes jsonb, depois jsonb, criado_em timestamptz DEFAULT now()
    );
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
  `);
  await db.exec(readFileSync("drizzle/migrations/0082_ponto_mapeamento.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0083_ponto_mapeamento_staging.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0086_ponto_mapeamento_apply_robusto.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0088_ponto_mapeamento_apply_sem_alter_trigger.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0090_ponto_mapeamento_delete_com_where.sql", "utf8"));
  await db.exec(`
    GRANT ALL ON TABLE public.ponto_mapeamento, public.ponto_mapeamento_cargas, public.ponto_mapeamento_carga_linhas TO service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
    CREATE POLICY ponto_cargas_service ON public.ponto_mapeamento_cargas FOR ALL TO service_role USING (true) WITH CHECK (true);
    CREATE POLICY ponto_linhas_service ON public.ponto_mapeamento_carga_linhas FOR ALL TO service_role USING (true) WITH CHECK (true);
    CREATE POLICY ponto_mapa_service ON public.ponto_mapeamento FOR ALL TO service_role USING (true) WITH CHECK (true);
  `);
}, 60000);

afterAll(async () => {
  await db?.close();
});

describe("aplicação e reversão (0081) — PGlite", () => {
  it("aplica substituicao_total em tabela vazia com snapshots e status aplicada", async () => {
    const idSecreto = "tg-apply-db-secreto";
    const cargaId = await gravar(hashOf("sub-total-1"), "substituicao_total", [
      linha(1, "clt@cronos.test", "1", true, idSecreto),
      linha(2, "pj@cronos.test", "2", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    const ret = await db.query<{ r: { status: string; modo: string; total_linhas: number } }>(
      `SELECT public.aplicar_carga_ponto_mapeamento($1) AS r`,
      [cargaId],
    );
    expect(ret.rows[0]?.r.status).toBe("aplicada");
    expect(ret.rows[0]?.r.total_linhas).toBe(2);

    const st = await db.query<{ status: string; tem_antes: boolean; tem_depois: boolean }>(
      `SELECT status,
              (snapshot_antes IS NOT NULL) AS tem_antes,
              (snapshot_depois IS NOT NULL) AS tem_depois
         FROM ponto_mapeamento_cargas WHERE id = $1`,
      [cargaId],
    );
    expect(st.rows[0]?.status).toBe("aplicada");
    expect(st.rows[0]?.tem_antes).toBe(true);
    expect(st.rows[0]?.tem_depois).toBe(true);

    const mapa = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    expect(mapa.rows[0]?.n).toBe(2);
    const aud = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM auditoria_logs WHERE modulo = 'Ponto' AND acao LIKE 'Aplicou%'`,
    );
    expect(aud.rows[0]?.n).toBe(1);

    // DTO/cliente não deve receber snapshot; o valor no banco contém ID, mas a RPC de leitura pública não o devolve.
    const snap = await db.query<{ s: string }>(
      `SELECT snapshot_depois::text AS s FROM ponto_mapeamento_cargas WHERE id = $1`,
      [cargaId],
    );
    expect(snap.rows[0]?.s).toContain(idSecreto);
  });

  it("bloqueia substituicao_total quando ponto_mapeamento não está vazia", async () => {
    const cargaId = await gravar(hashOf("sub-total-bloqueada"), "substituicao_total", [
      linha(1, "outro@cronos.test", "99", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await expect(db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow(
      /vazia|substituicao_total/i,
    );
  });

  it("aplica incremental com upsert sem apagar registros existentes", async () => {
    const antes = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    const cargaId = await gravar(hashOf("incr-1"), "incremental", [
      linha(1, "novo@cronos.test", "50", false, null),
      linha(2, "clt@cronos.test", "1", true, "tg-apply-db-secreto"),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId]);
    const depois = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    expect((depois.rows[0]?.n ?? 0) ).toBeGreaterThanOrEqual((antes.rows[0]?.n ?? 0));
    expect(depois.rows[0]?.n).toBe((antes.rows[0]?.n ?? 0) + 1);
  });

  it("bloqueia apply se status não for pronta", async () => {
    const cargaId = await gravar(hashOf("dry-only"), "incremental", [
      linha(1, "dry@cronos.test", "70", false, null),
    ]);
    await expect(db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow(/pronta/i);
  });

  it("reverte a última carga aplicada e restaura o snapshot_antes", async () => {
    const snapAntes = await db.query<{ s: string }>(
      `SELECT public.ponto_mapeamento_snapshot()::text AS s`,
    );
    const cargaId = await gravar(hashOf("rev-ok"), "incremental", [
      linha(1, "temp-rev@cronos.test", "80", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId]);
    await db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId]);

    const st = await db.query<{ status: string }>(`SELECT status FROM ponto_mapeamento_cargas WHERE id = $1`, [
      cargaId,
    ]);
    expect(st.rows[0]?.status).toBe("revertida");

    const snapDepois = await db.query<{ s: string }>(`SELECT public.ponto_mapeamento_snapshot()::text AS s`);
    expect(snapDepois.rows[0]?.s).toBe(snapAntes.rows[0]?.s);
  });

  it("bloqueia reversão se não for a última carga aplicada", async () => {
    const c1 = await gravar(hashOf("rev-old"), "incremental", [
      linha(1, "old@cronos.test", "81", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [c1]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [c1]);

    const c2 = await gravar(hashOf("rev-new"), "incremental", [
      linha(1, "new@cronos.test", "82", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [c2]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [c2]);

    await expect(db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [c1])).rejects.toThrow(
      /última|ultima/i,
    );
  });

  it("bloqueia reversão quando o estado atual difere do snapshot_depois", async () => {
    const cargaId = await gravar(hashOf("rev-drift"), "incremental", [
      linha(1, "drift@cronos.test", "83", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId]);
    await db.query(`UPDATE ponto_mapeamento SET situacao = 'alterado' WHERE email_corporativo = 'drift@cronos.test'`);
    await expect(db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow(
      /difere|bloqueada/i,
    );
  });

  it("nega execute de apply/revert a authenticated (concorrência lógica via lock na RPC)", async () => {
    await db.exec(`RESET ROLE; SET test.uid='${admin}'; SET ROLE authenticated;`);
    await expect(db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [admin])).rejects.toThrow();
    await expect(db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [admin])).rejects.toThrow();
  });

  it("restaura registro atualizado ao reverter", async () => {
    await service();
    const antes = await db.query<{ item: string; situacao: string | null }>(
      `SELECT sharepoint_item_id AS item, situacao FROM ponto_mapeamento WHERE email_corporativo = 'clt@cronos.test'`,
    );
    expect(antes.rows[0]?.item).toBeTruthy();

    const cargaId = await gravar(hashOf("rev-update"), "incremental", [
      linha(1, "clt@cronos.test", "item-alterado-rev", true, "tg-apply-db-secreto"),
    ]);
    await db.query(
      `UPDATE ponto_mapeamento_carga_linhas SET situacao_cadastro = 'nova-situacao' WHERE carga_id = $1`,
      [cargaId],
    );
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId]);

    const meio = await db.query<{ item: string; situacao: string | null }>(
      `SELECT sharepoint_item_id AS item, situacao FROM ponto_mapeamento WHERE email_corporativo = 'clt@cronos.test'`,
    );
    expect(meio.rows[0]?.item).toBe("item-alterado-rev");
    expect(meio.rows[0]?.situacao).toBe("nova-situacao");

    await db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId]);
    const depois = await db.query<{ item: string; situacao: string | null }>(
      `SELECT sharepoint_item_id AS item, situacao FROM ponto_mapeamento WHERE email_corporativo = 'clt@cronos.test'`,
    );
    expect(depois.rows[0]?.item).toBe(antes.rows[0]?.item);
    expect(depois.rows[0]?.situacao).toBe(antes.rows[0]?.situacao ?? null);
  });

  it("restaura registro que deixou de existir após a aplicação", async () => {
    await service();
    await db.query(`UPDATE ponto_mapeamento_cargas SET status = 'revertida' WHERE status = 'aplicada'`);
    await db.query(`DELETE FROM ponto_mapeamento`);

    const cargaId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const snapAntes = JSON.stringify([
      {
        email_corporativo: "restaurar@cronos.test",
        sharepoint_item_id: "rest-1",
        participa_controle: false,
        tangerino_id: null,
        situacao: null,
        origem_carga_id: null,
        atualizado_em: new Date().toISOString(),
      },
    ]);
    await db.query(
      `INSERT INTO ponto_mapeamento_cargas
        (id, criado_por, arquivo_nome, arquivo_hash, modo, status, relatorio, snapshot_antes, snapshot_depois, aplicada_em)
       VALUES ($1, $2, 'rest.xlsx', $3, 'substituicao_total', 'aplicada', '{}'::jsonb, $4::jsonb, '[]'::jsonb, now())`,
      [cargaId, admin, hashOf("rest-deleted"), snapAntes],
    );

    const ausente = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento WHERE email_corporativo = 'restaurar@cronos.test'`,
    );
    expect(ausente.rows[0]?.n).toBe(0);

    await db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId]);
    const restaurado = await db.query<{ item: string }>(
      `SELECT sharepoint_item_id AS item FROM ponto_mapeamento WHERE email_corporativo = 'restaurar@cronos.test'`,
    );
    expect(restaurado.rows[0]?.item).toBe("rest-1");
  });

  it("bloqueia reversão quando snapshot está ausente", async () => {
    await service();
    await db.query(`UPDATE ponto_mapeamento_cargas SET status = 'revertida' WHERE status = 'aplicada'`);
    const cargaId = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
    await db.query(
      `INSERT INTO ponto_mapeamento_cargas
        (id, criado_por, arquivo_nome, arquivo_hash, modo, status, relatorio, snapshot_antes, snapshot_depois, aplicada_em)
       VALUES ($1, $2, 'sem-snap.xlsx', $3, 'incremental', 'aplicada', '{}'::jsonb, NULL, NULL, now())`,
      [cargaId, admin, hashOf("sem-snap")],
    );
    await expect(db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow(
      /snapshot/i,
    );
  });

  it("falha transacional de apply não deixa persistência parcial", async () => {
    await service();
    await db.query(
      `INSERT INTO ponto_mapeamento (email_corporativo, sharepoint_item_id, participa_controle, tangerino_id, situacao)
       VALUES ('ocupante@cronos.test', 'item-unico-ocupado', false, NULL, NULL)
       ON CONFLICT (email_corporativo) DO NOTHING`,
    );
    const antes = await db.query<{ n: number; emails: string }>(
      `SELECT count(*)::int AS n,
              coalesce(string_agg(email_corporativo, ',' ORDER BY email_corporativo), '') AS emails
         FROM ponto_mapeamento`,
    );

    const cargaId = await gravar(hashOf("tx-parcial"), "incremental", [
      linha(1, "parcial-ok@cronos.test", "parcial-ok-item", false, null),
      linha(2, "parcial-conflito@cronos.test", "item-unico-ocupado", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await expect(db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow();

    const depois = await db.query<{ n: number; emails: string; status: string }>(
      `SELECT (SELECT count(*)::int FROM ponto_mapeamento) AS n,
              (SELECT coalesce(string_agg(email_corporativo, ',' ORDER BY email_corporativo), '') FROM ponto_mapeamento) AS emails,
              (SELECT status FROM ponto_mapeamento_cargas WHERE id = $1) AS status`,
      [cargaId],
    );
    expect(depois.rows[0]?.n).toBe(antes.rows[0]?.n);
    expect(depois.rows[0]?.emails).toBe(antes.rows[0]?.emails);
    expect(depois.rows[0]?.status).toBe("pronta");
    const vazou = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento WHERE email_corporativo = 'parcial-ok@cronos.test'`,
    );
    expect(vazou.rows[0]?.n).toBe(0);
  });

  it("substituicao_total bloqueada não altera o mapeamento nem o status da carga", async () => {
    await service();
    const mapaAntes = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    expect((mapaAntes.rows[0]?.n ?? 0) > 0).toBe(true);

    const cargaId = await gravar(hashOf("sub-tx-safe"), "substituicao_total", [
      linha(1, "sub-safe@cronos.test", "sub-safe-1", false, null),
    ]);
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await expect(db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId])).rejects.toThrow(
      /vazia|substituicao_total/i,
    );

    const mapaDepois = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    const st = await db.query<{ status: string }>(`SELECT status FROM ponto_mapeamento_cargas WHERE id = $1`, [
      cargaId,
    ]);
    expect(mapaDepois.rows[0]?.n).toBe(mapaAntes.rows[0]?.n);
    expect(st.rows[0]?.status).toBe("pronta");
  });
});
