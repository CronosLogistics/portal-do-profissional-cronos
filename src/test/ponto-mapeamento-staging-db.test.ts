// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const admin = "00000000-0000-4000-8000-0000000000a1";
let db: PGlite;

/** SHA-256 hex de 64 chars (simula o hash que a server function calculará). */
function hashOf(rotulo: string): string {
  return createHash("sha256").update(rotulo).digest("hex");
}

function linha(parcial: {
  linha_numero: number;
  email?: string;
  item?: string;
  participa?: boolean;
  tangerino?: string | null;
  resultado?: "ok" | "aviso" | "erro";
  mensagens?: string[];
}) {
  const participa = parcial.participa ?? false;
  return {
    linha_numero: parcial.linha_numero,
    email_corporativo: parcial.email ?? `p${parcial.linha_numero}@cronos.test`,
    sharepoint_item_id: parcial.item ?? String(parcial.linha_numero),
    nome: `Pessoa ${parcial.linha_numero}`,
    departamento: "TESTE",
    regime: participa ? "CLT" : "PJ",
    nivel_hierarquico: "Colaborador",
    gestor_direto_email: null,
    participa_controle: participa,
    tangerino_id: participa ? (parcial.tangerino ?? `tg-${parcial.linha_numero}`) : null,
    situacao_cadastro: null,
    resultado: parcial.resultado ?? "ok",
    mensagens: parcial.mensagens ?? [],
  };
}

function lote150() {
  return Array.from({ length: 150 }, (_, i) => {
    const n = i + 1;
    const participa = n <= 104;
    return linha({ linha_numero: n, participa, tangerino: participa ? `tg-lote-${n}` : null });
  });
}

async function comoServiceRole() {
  await db.exec(`RESET ROLE; SET test.uid='${admin}'; SET ROLE service_role;`);
}

async function comoAuthenticated() {
  await db.exec(`RESET ROLE; SET test.uid='${admin}'; SET ROLE authenticated;`);
}

async function gravar(args: {
  nome?: string;
  hash: string;
  modo?: string;
  relatorio?: Record<string, unknown>;
  linhas: ReturnType<typeof linha>[];
}) {
  await comoServiceRole();
  return db.query<{ r: Record<string, unknown> }>(
    `SELECT public.gravar_carga_ponto_staging($1,$2,$3,$4,$5::jsonb,$6::jsonb) AS r`,
    [
      args.nome ?? "mapeamento.xlsx",
      args.hash,
      args.modo ?? "substituicao_total",
      admin,
      JSON.stringify(args.relatorio ?? { total: args.linhas.length }),
      JSON.stringify(args.linhas),
    ],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT NULLIF(current_setting('test.uid', true), '')::uuid
    $$;
    CREATE TABLE public.profiles (
      id uuid PRIMARY KEY,
      full_name text,
      email text,
      is_active boolean DEFAULT true
    );
    INSERT INTO public.profiles(id, full_name, email, is_active)
    VALUES ('${admin}', 'Admin Teste', 'admin@cronos.test', true);
    CREATE TABLE public.auditoria_logs (
      id bigserial PRIMARY KEY,
      autor_id uuid,
      autor_nome text,
      modulo text,
      operacao text,
      acao text,
      alvo text,
      antes jsonb,
      depois jsonb,
      criado_em timestamptz DEFAULT now()
    );
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
  `);
  await db.exec(readFileSync("drizzle/migrations/0082_ponto_mapeamento.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0083_ponto_mapeamento_staging.sql", "utf8"));
  // No Supabase, service_role ignora RLS; no PGlite isso precisa de policy explícita.
  await db.exec(`
    GRANT ALL ON TABLE public.ponto_mapeamento, public.ponto_mapeamento_cargas, public.ponto_mapeamento_carga_linhas TO service_role;
    GRANT EXECUTE ON FUNCTION public.gravar_carga_ponto_staging(text, text, text, uuid, jsonb, jsonb) TO service_role;
    GRANT EXECUTE ON FUNCTION public.validar_integridade_carga_ponto(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.marcar_carga_ponto_pronta(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.cancelar_carga_ponto(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.aplicar_carga_ponto_mapeamento(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.reverter_carga_ponto_mapeamento(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.ponto_mapeamento_snapshot() TO service_role;
    CREATE POLICY ponto_cargas_service ON public.ponto_mapeamento_cargas
      FOR ALL TO service_role USING (true) WITH CHECK (true);
    CREATE POLICY ponto_linhas_service ON public.ponto_mapeamento_carga_linhas
      FOR ALL TO service_role USING (true) WITH CHECK (true);
    CREATE POLICY ponto_mapa_service ON public.ponto_mapeamento
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  `);
}, 60000);

afterAll(async () => {
  await db?.close();
});

describe("0082 gravar_carga_ponto_staging", () => {
  it("grava atomicamente 150 linhas em dry_run", async () => {
    const linhas = lote150();
    const res = await gravar({ hash: hashOf("150-ok"), linhas });
    const r = res.rows[0]?.r;
    expect(r?.["status"]).toBe("dry_run");
    expect(r?.["total_linhas"]).toBe(150);
    expect(r?.["tem_erros"]).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/tg-lote-/);

    const qtd = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento_carga_linhas WHERE carga_id = $1`,
      [r?.["carga_id"]],
    );
    expect(qtd.rows[0]?.n).toBe(150);

    const definitivos = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    expect(definitivos.rows[0]?.n).toBe(0);
  });

  it("aceita hash SHA-256 hex de 64 caracteres", async () => {
    const hash = hashOf("valido-hex");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const res = await gravar({
      hash,
      linhas: [linha({ linha_numero: 1, participa: false })],
    });
    expect(res.rows[0]?.r?.["status"]).toBe("dry_run");
  });

  it("rejeita hash inválido com mensagem genérica", async () => {
    const linhas = [linha({ linha_numero: 1, participa: false })];
    for (const hash of ["", "abc", "hash-curto", "g".repeat(64), hashOf("x").slice(0, 63)]) {
      await expect(gravar({ hash, linhas })).rejects.toThrow(/Hash do arquivo inválido/i);
    }
  });

  it("faz rollback integral quando a inserção falha", async () => {
    const hash = hashOf("rollback");
    const antes = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento_cargas`);
    const linhas = [
      linha({ linha_numero: 1, participa: false }),
      { ...linha({ linha_numero: 2, participa: false }), resultado: "invalido" },
    ];
    await expect(gravar({ hash, linhas: linhas as never })).rejects.toThrow();

    const depois = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento_cargas`);
    expect(depois.rows[0]?.n).toBe(antes.rows[0]?.n);

    const orfa = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento_cargas WHERE arquivo_hash = $1`,
      [hash],
    );
    expect(orfa.rows[0]?.n).toBe(0);
  });

  it("rejeita arquivo duplicado com carga aberta", async () => {
    const hash = hashOf("dup");
    const linhas = [linha({ linha_numero: 1, participa: false })];
    await gravar({ hash, linhas });
    await expect(gravar({ hash, linhas })).rejects.toThrow(/carga aberta/i);
  });

  it("permite nova tentativa após cancelamento", async () => {
    const hash = hashOf("reenvio");
    const linhas = [linha({ linha_numero: 1, participa: false })];
    const primeira = await gravar({ hash, linhas });
    const cargaId = primeira.rows[0]?.r?.["carga_id"];
    await db.query(`SELECT public.cancelar_carga_ponto($1)`, [cargaId]);

    const status = await db.query<{ status: string }>(
      `SELECT status FROM ponto_mapeamento_cargas WHERE id = $1`,
      [cargaId],
    );
    expect(status.rows[0]?.status).toBe("cancelada");

    const segunda = await gravar({ hash, linhas });
    expect(segunda.rows[0]?.r?.["status"]).toBe("dry_run");
    expect(segunda.rows[0]?.r?.["carga_id"]).not.toBe(cargaId);
  });

  it("deduplicação sob concorrência lógica (índice único parcial)", async () => {
    // PGlite é single-connection: validamos a exclusão mútua pelo índice único,
    // o mesmo mecanismo que serializa corridas reais com o advisory lock da RPC.
    const hash = hashOf("race");
    await comoServiceRole();
    await db.query(
      `INSERT INTO ponto_mapeamento_cargas (arquivo_nome, arquivo_hash, modo, status)
       VALUES ('a.xlsx', $1, 'incremental', 'dry_run')`,
      [hash],
    );
    await expect(
      db.query(
        `INSERT INTO ponto_mapeamento_cargas (arquivo_nome, arquivo_hash, modo, status)
         VALUES ('b.xlsx', $1, 'incremental', 'pronta')`,
        [hash],
      ),
    ).rejects.toThrow();
  });

  it("bloqueia exclusão física de carga dry_run com linhas (histórico)", async () => {
    const res = await gravar({
      hash: hashOf("dry-run-delete"),
      linhas: [
        linha({ linha_numero: 1, participa: false }),
        linha({ linha_numero: 2, participa: true, tangerino: "tg-dry-del" }),
      ],
    });
    const cargaId = res.rows[0]?.r?.["carga_id"];

    const antesLinhas = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento_carga_linhas WHERE carga_id = $1`,
      [cargaId],
    );
    expect(antesLinhas.rows[0]?.n).toBe(2);

    await expect(db.query(`DELETE FROM ponto_mapeamento_cargas WHERE id = $1`, [cargaId])).rejects.toThrow(
      /dry_run/i,
    );

    const depois = await db.query<{ status: string }>(
      `SELECT status FROM ponto_mapeamento_cargas WHERE id = $1`,
      [cargaId],
    );
    expect(depois.rows[0]?.status).toBe("dry_run");

    const depoisLinhas = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento_carga_linhas WHERE carga_id = $1`,
      [cargaId],
    );
    expect(depoisLinhas.rows[0]?.n).toBe(2);
  });

  it("não permite excluir linhas de carga protegida (pronta)", async () => {
    const res = await gravar({
      hash: hashOf("linhas-protegidas"),
      linhas: [linha({ linha_numero: 1, participa: false })],
    });
    const cargaId = res.rows[0]?.r?.["carga_id"] as string;
    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);

    await expect(
      db.query(`DELETE FROM ponto_mapeamento_carga_linhas WHERE carga_id = $1`, [cargaId]),
    ).rejects.toThrow(/imutáveis|pronta/i);

    const qtd = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ponto_mapeamento_carga_linhas WHERE carga_id = $1`,
      [cargaId],
    );
    expect(qtd.rows[0]?.n).toBe(1);
  });

  it("mensagens de integridade não expõem valores de tangerino_id", async () => {
    const idSecreto = "tg-nao-pode-aparecer-888";
    const linhas = [
      linha({ linha_numero: 1, email: "a@cronos.test", item: "10", participa: true, tangerino: idSecreto }),
      linha({ linha_numero: 2, email: "b@cronos.test", item: "11", participa: true, tangerino: idSecreto }),
    ];
    const res = await gravar({ hash: hashOf("tg-dup"), linhas });
    const cargaId = res.rows[0]?.r?.["carga_id"];

    let mensagem = "";
    try {
      await db.query(`SELECT public.validar_integridade_carga_ponto($1)`, [cargaId]);
    } catch (e) {
      mensagem = e instanceof Error ? e.message : String(e);
    }
    expect(mensagem).toMatch(/linhas:\s*1,\s*2/i);
    expect(mensagem).not.toContain(idSecreto);

    let msgPronta = "";
    try {
      await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    } catch (e) {
      msgPronta = e instanceof Error ? e.message : String(e);
    }
    expect(msgPronta).not.toContain(idSecreto);
  });

  it("nega execute das RPCs a authenticated", async () => {
    await comoAuthenticated();
    await expect(
      db.query(`SELECT public.gravar_carga_ponto_staging($1,$2,$3,$4,'{}'::jsonb,'[]'::jsonb)`, [
        "x.xlsx",
        hashOf("auth"),
        "incremental",
        admin,
      ]),
    ).rejects.toThrow();
    await expect(db.query(`SELECT public.validar_integridade_carga_ponto($1)`, [admin])).rejects.toThrow();
    await expect(db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [admin])).rejects.toThrow();
  });

  it("preserva apply e rollback da 0081 após staging da 0082", async () => {
    const linhas = [
      linha({ linha_numero: 1, email: "clt@cronos.test", item: "100", participa: true, tangerino: "tg-apply-1" }),
      linha({ linha_numero: 2, email: "pj@cronos.test", item: "101", participa: false }),
    ];
    const res = await gravar({ hash: hashOf("apply-flow"), modo: "substituicao_total", linhas });
    const cargaId = res.rows[0]?.r?.["carga_id"] as string;

    await db.query(`SELECT public.marcar_carga_ponto_pronta($1)`, [cargaId]);
    await db.query(`SELECT public.aplicar_carga_ponto_mapeamento($1)`, [cargaId]);

    const mapa = await db.query<{ email_corporativo: string; participa_controle: boolean }>(
      `SELECT email_corporativo, participa_controle FROM ponto_mapeamento ORDER BY email_corporativo`,
    );
    expect(mapa.rows).toHaveLength(2);

    const vazamento = await db.query(
      `SELECT relatorio::text AS r FROM ponto_mapeamento_cargas WHERE id = $1`,
      [cargaId],
    );
    expect(JSON.stringify(vazamento.rows[0])).not.toContain("tg-apply-1");

    await db.query(`SELECT public.reverter_carga_ponto_mapeamento($1)`, [cargaId]);
    const apos = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ponto_mapeamento`);
    expect(apos.rows[0]?.n).toBe(0);

    const st = await db.query<{ status: string }>(`SELECT status FROM ponto_mapeamento_cargas WHERE id = $1`, [
      cargaId,
    ]);
    expect(st.rows[0]?.status).toBe("revertida");
  });

  it("não permite excluir carga cancelada (histórico)", async () => {
    const linhas = [linha({ linha_numero: 1, participa: false })];
    const res = await gravar({ hash: hashOf("cancel-hist"), linhas });
    const cargaId = res.rows[0]?.r?.["carga_id"];
    await db.query(`SELECT public.cancelar_carga_ponto($1)`, [cargaId]);
    await expect(db.query(`DELETE FROM ponto_mapeamento_cargas WHERE id = $1`, [cargaId])).rejects.toThrow(
      /cancelada/i,
    );
  });
});
