import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diasDeEspera, emailAprovacaoGestor, motivoRecusaValido, nivelEspera, solicitaFeriasDiretoGP, textoEspera } from "@/lib/ferias-solicitacoes.rules";

describe("tempo de espera das solicitações de férias", () => {
  const agora = new Date("2026-12-16T15:00:00Z");

  it("conta dias corridos no calendário de Brasília até hoje enquanto pendente", () => {
    expect(diasDeEspera("2026-12-12T12:00:00Z", null, agora)).toBe(4);
    expect(diasDeEspera("2026-12-16T11:00:00Z", null, agora)).toBe(0);
    // 02:00 UTC ainda é o dia anterior (14/12) em Brasília.
    expect(diasDeEspera("2026-12-15T02:00:00Z", null, agora)).toBe(2);
  });

  it("para de contar na resposta", () => {
    expect(diasDeEspera("2026-12-10T12:00:00Z", "2026-12-12T12:00:00Z", agora)).toBe(2);
  });

  it("descreve pendências e respostas", () => {
    expect(textoEspera("pendente_gestor", 4)).toBe("Pendente há 4 dias");
    expect(textoEspera("pendente_gestor", 1)).toBe("Pendente há 1 dia");
    expect(textoEspera("pendente_gestor", 0)).toBe("Pendente desde hoje");
    expect(textoEspera("aprovada_gestor", 2)).toBe("Respondida em 2 dias");
  });

  it("alerta apenas pedidos sem resposta do gestor", () => {
    expect(nivelEspera("pendente_gestor", 1)).toBe("normal");
    expect(nivelEspera("pendente_gestor", 2)).toBe("atencao");
    expect(nivelEspera("pendente_gestor", 3)).toBe("atencao");
    expect(nivelEspera("pendente_gestor", 4)).toBe("critico");
    expect(nivelEspera("aprovada_gestor", 10)).toBe("normal");
    expect(nivelEspera("recusada_gestor", 10)).toBe("normal");
  });
});

describe("quem solicita direto à Gestão de Pessoas", () => {
  const v = (nivel: string | null, extra: Partial<{ ativo: boolean; sistema: boolean; departamentoId: string | null }> = {}) =>
    ({ nivel, ativo: true, sistema: false, departamentoId: "d1", ...extra });

  it("líder, coordenador e supervisor têm autonomia", () => {
    for (const nivel of ["lider", "coordenador", "supervisor"]) expect(solicitaFeriasDiretoGP([v(nivel)])).toBe(true);
  });

  it("liderados comuns e perfis sem departamento passam pelo gestor", () => {
    expect(solicitaFeriasDiretoGP([])).toBe(false);
    expect(solicitaFeriasDiretoGP([v(null)])).toBe(false);
    expect(solicitaFeriasDiretoGP([v("analista")])).toBe(false);
    expect(solicitaFeriasDiretoGP([v("lider", { ativo: false })])).toBe(false);
    expect(solicitaFeriasDiretoGP([v("lider", { sistema: true })])).toBe(false);
    expect(solicitaFeriasDiretoGP([v("lider", { departamentoId: null })])).toBe(false);
  });
});

describe("justificativa de recusa", () => {
  it("exige texto real e respeita o limite", () => {
    expect(motivoRecusaValido("")).toBe(false);
    expect(motivoRecusaValido("  ab  ")).toBe(false);
    expect(motivoRecusaValido("Equipe reduzida na semana")).toBe(true);
    expect(motivoRecusaValido("x".repeat(1001))).toBe(false);
  });
});

describe("e-mail de aprovação do gestor", () => {
  it("vai para Gestão de Pessoas e Rayane informando o gestor aprovador", () => {
    const e = emailAprovacaoGestor({
      colaborador: "Maria Souza", departamento: "BI", gestor: "João Lima", anoDireito: 2026,
      inicio: "2027-01-11", termino: "2027-01-20", dias: 10, abono: false, observacoes: null,
    });
    expect(e.para).toContain("gestaodepessoas@cronoslogistics.com.br");
    expect(e.para).toContain("rayane.betin@cronoslogistics.com.br");
    expect(e.assunto).toContain("aprovadas pelo gestor");
    expect(e.corpo).toContain("João Lima");
    expect(e.corpo).toContain("11/01/2027");
    expect(e.corpo).toContain("20/01/2027");
    expect(e.mailto.startsWith("mailto:")).toBe(true);
  });
});

describe("migração 0101", () => {
  const sql = readFileSync("drizzle/migrations/0101_solicitacoes_ferias_fluxo_gestor.sql", "utf8");

  it("mantém RLS e impede escrita direta pelo navegador", () => {
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toMatch(/GRANT SELECT ON public\.solicitacoes_ferias TO authenticated/);
    expect(sql).not.toMatch(/GRANT[^;]*(INSERT|UPDATE)[^;]*TO authenticated/);
  });

  it("recusa grava aviso individual direcionado só ao colaborador", () => {
    expect(sql).toContain("ARRAY[s.usuario_id]");
    expect(sql).toContain("'Atualização sobre sua solicitação de férias'");
  });

  it("está registrada no journal", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((entry) => entry.idx === 101)).toMatchObject({ idx: 101, tag: "0101_solicitacoes_ferias_fluxo_gestor" });
    expect(journal.entries.find((entry) => entry.idx === 103)).toMatchObject({ tag: "0103_cancelar_solicitacao_ferias" });
  });

  it("cancelamento só pelo dono e só enquanto o gestor não respondeu", () => {
    const cancelar = readFileSync("drizzle/migrations/0103_cancelar_solicitacao_ferias.sql", "utf8");
    expect(cancelar).toContain("s.usuario_id IS DISTINCT FROM auth.uid()");
    expect(cancelar).toContain("s.status <> 'pendente_gestor'");
    expect(cancelar).toContain("SET status = 'cancelada'");
    expect(cancelar).not.toMatch(/GRANT[^;]*UPDATE/);
  });
});
