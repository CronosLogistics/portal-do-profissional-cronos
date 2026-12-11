import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  ABA_MAPEAMENTO_PONTO,
  dryRunAPartirDaPlanilha,
  mapearLinhaPlanilhaPonto,
  normalizarCabecalhoPlanilha,
  parseCsvPonto,
  parseObjetosPlanilhaPonto,
  parseXlsxPonto,
  resolverMapaCabecalhos,
  resumirParticipacaoPlanilha,
} from "@/lib/ponto-mapeamento-planilha.rules";
import { parseParticipaControle } from "@/lib/ponto-mapeamento.rules";

const CABECALHOS_REAIS = [
  "Colaborador",
  "E-mail corporativo (SharePoint/Portal)",
  "Cargo",
  "Departamento",
  "Regime",
  "Papel na hierarquia",
  "ID interno (SharePoint)",
  "Participa da hierarquia Portal?",
  "Participa do controle de ponto?",
  "Motivo fora do ponto",
  "ID Tangerino",
  "Situação cruzamento API",
  "Método de match",
  "Gestor direto",
  "E-mail corporativo gestor direto",
  "Papel do gestor direto",
] as const;

function linhaFake(parcial: Record<string, string | null> = {}): Record<string, unknown> {
  return {
    Colaborador: "Pessoa Teste",
    "E-mail corporativo (SharePoint/Portal)": "pessoa.teste@cronos.test",
    Cargo: null,
    Departamento: "TI",
    Regime: "CLT",
    "Papel na hierarquia": "Colaborador",
    "ID interno (SharePoint)": "1001",
    "Participa da hierarquia Portal?": "Sim",
    "Participa do controle de ponto?": "Sim",
    "Motivo fora do ponto": null,
    "ID Tangerino": "tg-fake-1001",
    "Situação cruzamento API": "OK",
    "Método de match": "teste",
    "Gestor direto": "Gestor Teste",
    "E-mail corporativo gestor direto": "gestor.teste@cronos.test",
    "Papel do gestor direto": "Supervisor",
    ...parcial,
  };
}

function xlsxBuffer(abas: { nome: string; linhas: Record<string, unknown>[] }[]): Buffer {
  const wb = XLSX.utils.book_new();
  for (const aba of abas) {
    const folha = aba.linhas.length
      ? XLSX.utils.json_to_sheet(aba.linhas)
      : XLSX.utils.aoa_to_sheet([[...CABECALHOS_REAIS]]);
    XLSX.utils.book_append_sheet(wb, folha, aba.nome);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const PLANILHA_REAL =
  "c:/Users/MariaGerotti-CronosL/Desktop/portal-prof-scripts/relacao-lider-liderados-id.xlsx";

describe("normalizarCabecalhoPlanilha e aliases", () => {
  it("ignora maiúsculas, acentos e espaços extras", () => {
    expect(normalizarCabecalhoPlanilha("  E-mail Corporativo (SharePoint/Portal) ")).toBe(
      "e-mail corporativo (sharepoint/portal)",
    );
    expect(normalizarCabecalhoPlanilha("Situação cruzamento API")).toBe("situacao cruzamento api");
  });

  it("mapeia os cabeçalhos reais do XLSX", () => {
    const r = resolverMapaCabecalhos([...CABECALHOS_REAIS]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const campos = [...r.mapa.values()];
    expect(campos).toContain("email_corporativo");
    expect(campos).toContain("sharepoint_item_id");
    expect(campos).toContain("participa_controle_ponto");
    expect(campos).toContain("tangerino_id");
    expect(campos).toContain("gestor_direto_email");
    expect(campos).toContain("nivel_hierarquico");
  });
});

describe("parseXlsxPonto — aba Mapeamento", () => {
  it("lê somente a aba Mapeamento", () => {
    const buf = xlsxBuffer([
      { nome: "Resumo", linhas: [linhaFake({ "E-mail corporativo (SharePoint/Portal)": "outro@cronos.test", "ID interno (SharePoint)": "9" })] },
      {
        nome: ABA_MAPEAMENTO_PONTO,
        linhas: [
          linhaFake({ "E-mail corporativo (SharePoint/Portal)": "a@cronos.test", "ID interno (SharePoint)": "1", "Participa do controle de ponto?": "Sim", "ID Tangerino": "tg-a" }),
          linhaFake({ "E-mail corporativo (SharePoint/Portal)": "b@cronos.test", "ID interno (SharePoint)": "2", "Participa do controle de ponto?": "Não", "ID Tangerino": null }),
        ],
      },
    ]);
    const r = parseXlsxPonto(buf);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aba).toBe(ABA_MAPEAMENTO_PONTO);
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas.map((l) => l.email_corporativo).sort()).toEqual(["a@cronos.test", "b@cronos.test"]);
  });

  it("falha sem a aba Mapeamento", () => {
    const buf = xlsxBuffer([{ nome: "Hierarquia Portal", linhas: [linhaFake()] }]);
    const r = parseXlsxPonto(buf);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/Mapeamento/i);
  });

  it("falha com arquivo inválido ou vazio", () => {
    expect(parseXlsxPonto(Buffer.from("nao-e-xlsx")).ok).toBe(false);
    expect(parseXlsxPonto(Buffer.alloc(0)).ok).toBe(false);
  });
});

describe("mapeamento de campos e normalização", () => {
  it("interpreta Sim e Não", () => {
    const mapa = resolverMapaCabecalhos([...CABECALHOS_REAIS]);
    expect(mapa.ok).toBe(true);
    if (!mapa.ok) return;
    const sim = mapearLinhaPlanilhaPonto(linhaFake({ "Participa do controle de ponto?": "Sim" }), mapa.mapa);
    const nao = mapearLinhaPlanilhaPonto(linhaFake({ "Participa do controle de ponto?": "Não", "ID Tangerino": null }), mapa.mapa);
    expect(parseParticipaControle(sim!.participa_controle_ponto)).toBe(true);
    expect(parseParticipaControle(nao!.participa_controle_ponto)).toBe(false);
  });

  it("normaliza e-mails corporativos", () => {
    const mapa = resolverMapaCabecalhos([...CABECALHOS_REAIS]);
    expect(mapa.ok).toBe(true);
    if (!mapa.ok) return;
    const l = mapearLinhaPlanilhaPonto(
      linhaFake({
        "E-mail corporativo (SharePoint/Portal)": "  Ana.Teste@Cronos.TEST ",
        "E-mail corporativo gestor direto": " GESTOR@Cronos.TEST ",
      }),
      mapa.mapa,
    );
    expect(l?.email_corporativo).toBe("ana.teste@cronos.test");
    expect(l?.gestor_direto_email).toBe("gestor@cronos.test");
  });

  it("ignora linhas vazias sem gerar registros", () => {
    const r = parseObjetosPlanilhaPonto([
      linhaFake({ "E-mail corporativo (SharePoint/Portal)": "ok@cronos.test", "ID interno (SharePoint)": "1" }),
      Object.fromEntries(CABECALHOS_REAIS.map((c) => [c, null])),
      linhaFake({ "E-mail corporativo (SharePoint/Portal)": "dois@cronos.test", "ID interno (SharePoint)": "2", "Participa do controle de ponto?": "Não", "ID Tangerino": null }),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.linhas).toHaveLength(2);
  });

  it("detecta colunas obrigatórias ausentes", () => {
    const r = parseObjetosPlanilhaPonto([
      { Colaborador: "X", Departamento: "Y" },
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/obrigat/i);
  });
});

describe("parseCsvPonto", () => {
  it("aceita CSV com estrutura válida", () => {
    const csv = [
      "E-mail corporativo (SharePoint/Portal),ID interno (SharePoint),Participa do controle de ponto?,ID Tangerino,Colaborador",
      "um@cronos.test,10,Sim,tg-um,Um",
      "dois@cronos.test,11,Não,,Dois",
    ].join("\n");
    const r = parseCsvPonto(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.origem).toBe("csv");
    expect(resumirParticipacaoPlanilha(r.linhas)).toEqual({
      total: 2,
      participantes: 1,
      naoParticipantes: 1,
      participacaoIndefinida: 0,
    });
  });

  it("rejeita CSV vazio", () => {
    expect(parseCsvPonto("   ").ok).toBe(false);
  });
});

describe("encaminhamento às regras existentes", () => {
  it("dryRunAPartirDaPlanilha usa validarCargaPonto sem duplicar regras", () => {
    const parsed = parseObjetosPlanilhaPonto([
      linhaFake({
        "E-mail corporativo (SharePoint/Portal)": "clt@cronos.test",
        "ID interno (SharePoint)": "1",
        "Participa do controle de ponto?": "Sim",
        "ID Tangerino": "tg-clt",
      }),
      linhaFake({
        "E-mail corporativo (SharePoint/Portal)": "pj@cronos.test",
        "ID interno (SharePoint)": "2",
        "Participa do controle de ponto?": "Não",
        "ID Tangerino": null,
      }),
    ]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const rel = dryRunAPartirDaPlanilha(parsed.linhas, {
      emailsNasRelacoes: new Set(["clt@cronos.test", "pj@cronos.test"]),
      emailsNoSharePoint: new Set(["clt@cronos.test", "pj@cronos.test"]),
    });
    expect(rel.podeAplicar).toBe(true);
    expect(rel.participantesComId).toBe(1);
    expect(rel.naoParticipantes).toBe(1);
    // Preview seguro: nunca assertar o valor do ID Tangerino.
    expect(rel.linhas.every((l) => typeof l.participaControle === "boolean")).toBe(true);
  });
});

describe("planilha real Mapeamento (150 / 104 / 46)", () => {
  it.skipIf(!existsSync(PLANILHA_REAL))(
    "interpreta a aba Mapeamento com as contagens esperadas sem expor IDs",
    () => {
      const buf = readFileSync(PLANILHA_REAL);
      const r = parseXlsxPonto(buf);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.aba).toBe(ABA_MAPEAMENTO_PONTO);
      const resumo = resumirParticipacaoPlanilha(r.linhas);
      expect(resumo.total).toBe(150);
      expect(resumo.participantes).toBe(104);
      expect(resumo.naoParticipantes).toBe(46);
      expect(resumo.participacaoIndefinida).toBe(0);
      const comId = r.linhas.filter(
        (l) => parseParticipaControle(l.participa_controle_ponto) === true && !!l.tangerino_id,
      );
      expect(comId.length).toBe(104);
    },
  );
});
