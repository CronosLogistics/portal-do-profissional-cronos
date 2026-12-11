import { describe, expect, it } from "vitest";
import { normalizarEmail } from "@/lib/departamentos.rules";
import {
  elegiveisParaConsultaTangerino,
  estadoAposReversao,
  mesclarRegistroPonto,
  parseParticipaControle,
  planejarApplyPonto,
  podeReverterCargaPonto,
  validarCargaPonto,
  type LinhaPlanilhaPonto,
  type RegistroPontoMapeamento,
} from "@/lib/ponto-mapeamento.rules";

const linha = (p: Partial<LinhaPlanilhaPonto> & Pick<LinhaPlanilhaPonto, "email_corporativo" | "sharepoint_item_id">): LinhaPlanilhaPonto => ({
  participa_controle_ponto: "nao",
  tangerino_id: "",
  situacao_cadastro: "ATIVO",
  nome: "Pessoa",
  ...p,
});

const ctx = (relacoes: string[] = [], sharepoint: string[] = []) => ({
  emailsNasRelacoes: new Set(relacoes.map(normalizarEmail)),
  emailsNoSharePoint: new Set(sharepoint.map(normalizarEmail)),
});

describe("parseParticipaControle", () => {
  it.each([
    ["sim", true],
    ["SIM", true],
    ["true", true],
    ["1", true],
    ["nao", false],
    ["não", false],
    ["false", false],
    ["0", false],
  ] as const)("interpreta %s", (entrada, esperado) => {
    expect(parseParticipaControle(entrada)).toBe(esperado);
  });

  it("rejeita valor ambíguo", () => {
    expect(parseParticipaControle("talvez")).toBeNull();
    expect(parseParticipaControle("")).toBeNull();
  });
});

describe("validarCargaPonto", () => {
  it("normaliza e-mail como departamentos", () => {
    const r = validarCargaPonto(
      [linha({ email_corporativo: "  Ana@Cronos.TEST ", sharepoint_item_id: "1", participa_controle_ponto: "nao" })],
      ctx(["ana@cronos.test"], ["ana@cronos.test"]),
    );
    expect(r.linhas[0]?.email).toBe(normalizarEmail("  Ana@Cronos.TEST "));
    expect(r.podeAplicar).toBe(true);
    expect(r.linhas[0]?.resultado).toBe("ok");
  });

  it("bloqueia participante sem ID Tangerino", () => {
    const r = validarCargaPonto(
      [linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "" })],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    expect(r.podeAplicar).toBe(false);
    expect(r.erros).toBe(1);
    expect(r.linhas[0]?.mensagens.some((m) => m.includes("exige ID Tangerino"))).toBe(true);
  });

  it("bloqueia não participante com ID Tangerino", () => {
    const r = validarCargaPonto(
      [linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "nao", tangerino_id: "99" })],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    expect(r.podeAplicar).toBe(false);
    expect(r.linhas[0]?.mensagens.some((m) => m.includes("não pode ter ID Tangerino"))).toBe(true);
  });

  it("bloqueia e-mail, item e tangerino duplicados", () => {
    const r = validarCargaPonto(
      [
        linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "10" }),
        linha({ email_corporativo: "A@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "10" }),
      ],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    expect(r.podeAplicar).toBe(false);
    expect(r.tangerinoDuplicados).toEqual(["10"]);
    expect(r.linhas.every((l) => l.resultado === "erro")).toBe(true);
  });

  it("diferencia ausência nas relações, sem SharePoint e válido sem relações", () => {
    const r = validarCargaPonto(
      [
        linha({ email_corporativo: "na-hierarquia@c.com", sharepoint_item_id: "1" }),
        linha({ email_corporativo: "so-sp@c.com", sharepoint_item_id: "2" }),
        linha({ email_corporativo: "orfao@c.com", sharepoint_item_id: "3" }),
      ],
      ctx(["na-hierarquia@c.com"], ["na-hierarquia@c.com", "so-sp@c.com"]),
    );
    expect(r.podeAplicar).toBe(true);
    expect(r.emailsSemCorrespondenciaSharePoint).toEqual(["orfao@c.com"]);
    expect(r.emailsValidosSemRelacoesHierarquicas).toEqual(["so-sp@c.com"]);
    expect(r.emailsAusentesNasRelacoes.sort()).toEqual(["orfao@c.com", "so-sp@c.com"]);
    expect(r.linhas.find((l) => l.email === "na-hierarquia@c.com")?.resultado).toBe("ok");
    expect(r.linhas.find((l) => l.email === "so-sp@c.com")?.resultado).toBe("aviso");
    expect(r.linhas.find((l) => l.email === "orfao@c.com")?.resultado).toBe("aviso");
  });

  it("conta participantes com ID e não participantes", () => {
    const r = validarCargaPonto(
      [
        linha({ email_corporativo: "pj@c.com", sharepoint_item_id: "1", participa_controle_ponto: "nao" }),
        linha({ email_corporativo: "clt@c.com", sharepoint_item_id: "2", participa_controle_ponto: "sim", tangerino_id: "55" }),
      ],
      ctx(["pj@c.com", "clt@c.com"], ["pj@c.com", "clt@c.com"]),
    );
    expect(r.participantesComId).toBe(1);
    expect(r.naoParticipantes).toBe(1);
    expect(r.linhas.find((l) => l.email === "pj@c.com")?.registro?.tangerino_id).toBeNull();
  });
});

describe("mesclarRegistroPonto e planejarApplyPonto", () => {
  const base: RegistroPontoMapeamento = {
    email_corporativo: "a@c.com",
    sharepoint_item_id: "1",
    participa_controle: true,
    tangerino_id: "100",
    situacao: "ATIVO",
  };

  it("ao sair do controle de ponto, anula o ID", () => {
    expect(mesclarRegistroPonto(base, { ...base, participa_controle: false, tangerino_id: "100" }).tangerino_id).toBeNull();
  });

  it("preserva ID atual se incoming participante vier sem ID (defesa)", () => {
    expect(mesclarRegistroPonto(base, { ...base, tangerino_id: null }).tangerino_id).toBe("100");
  });

  it("substituicao_total só com tabela vazia no apply", () => {
    const relatorio = validarCargaPonto(
      [linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "9" })],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    const bloqueado = planejarApplyPonto({ modo: "substituicao_total", relatorio, estadoAtual: [base], tabelaVaziaNoApply: false });
    expect(bloqueado.podeAplicar).toBe(false);
    expect(bloqueado.motivoBloqueio).toMatch(/vazia/i);

    const ok = planejarApplyPonto({ modo: "substituicao_total", relatorio, estadoAtual: [], tabelaVaziaNoApply: true });
    expect(ok.podeAplicar).toBe(true);
    expect(ok.inserir).toHaveLength(1);
    expect(ok.estadoFinal).toHaveLength(1);
  });

  it("incremental faz upsert sem remover ausentes da planilha", () => {
    const relatorio = validarCargaPonto(
      [linha({ email_corporativo: "novo@c.com", sharepoint_item_id: "2", participa_controle_ponto: "sim", tangerino_id: "2" })],
      ctx(["novo@c.com", "a@c.com"], ["novo@c.com", "a@c.com"]),
    );
    const plano = planejarApplyPonto({ modo: "incremental", relatorio, estadoAtual: [base], tabelaVaziaNoApply: false });
    expect(plano.podeAplicar).toBe(true);
    expect(plano.inserir.map((r) => r.email_corporativo)).toEqual(["novo@c.com"]);
    expect(plano.remover).toEqual([]);
    expect(plano.estadoFinal.map((r) => r.email_corporativo).sort()).toEqual(["a@c.com", "novo@c.com"]);
  });

  it("incremental idempotente não agenda update sem mudança", () => {
    const relatorio = validarCargaPonto(
      [linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "100", situacao_cadastro: "ATIVO" })],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    const plano = planejarApplyPonto({ modo: "incremental", relatorio, estadoAtual: [base], tabelaVaziaNoApply: false });
    expect(plano.inserir).toEqual([]);
    expect(plano.atualizar).toEqual([]);
  });

  it("dry-run com erro impede apply", () => {
    const relatorio = validarCargaPonto(
      [linha({ email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle_ponto: "sim", tangerino_id: "" })],
      ctx(["a@c.com"], ["a@c.com"]),
    );
    const plano = planejarApplyPonto({ modo: "substituicao_total", relatorio, estadoAtual: [], tabelaVaziaNoApply: true });
    expect(plano.podeAplicar).toBe(false);
  });
});

describe("elegiveisParaConsultaTangerino", () => {
  it("só devolve participantes com ID dentro do escopo", () => {
    const mapa: RegistroPontoMapeamento[] = [
      { email_corporativo: "clt@c.com", sharepoint_item_id: "1", participa_controle: true, tangerino_id: "1", situacao: null },
      { email_corporativo: "pj@c.com", sharepoint_item_id: "2", participa_controle: false, tangerino_id: null, situacao: null },
      { email_corporativo: "outro@c.com", sharepoint_item_id: "3", participa_controle: true, tangerino_id: "3", situacao: null },
    ];
    expect(elegiveisParaConsultaTangerino(mapa, new Set(["CLT@c.com", "pj@c.com"])).map((r) => r.email_corporativo)).toEqual(["clt@c.com"]);
  });
});

describe("podeReverterCargaPonto", () => {
  it("permite reverter a última carga aplicada com snapshot", () => {
    expect(podeReverterCargaPonto({
      status: "aplicada",
      cargaId: "c1",
      cargasAplicadasPosteriores: [],
      temSnapshotAntes: true,
    })).toEqual({ permitido: true, motivo: null });
  });

  it("bloqueia reversão se houve carga posterior", () => {
    const r = podeReverterCargaPonto({
      status: "aplicada",
      cargaId: "c1",
      cargasAplicadasPosteriores: ["c2"],
      temSnapshotAntes: true,
    });
    expect(r.permitido).toBe(false);
    expect(r.motivo).toMatch(/depois/i);
  });

  it("bloqueia sem snapshot ou status inadequado", () => {
    expect(podeReverterCargaPonto({ status: "dry_run", cargaId: "c1", cargasAplicadasPosteriores: [], temSnapshotAntes: true }).permitido).toBe(false);
    expect(podeReverterCargaPonto({ status: "aplicada", cargaId: "c1", cargasAplicadasPosteriores: [], temSnapshotAntes: false }).permitido).toBe(false);
  });

  it("restaura o snapshot sem mutar a referência original", () => {
    const snap: RegistroPontoMapeamento[] = [
      { email_corporativo: "a@c.com", sharepoint_item_id: "1", participa_controle: false, tangerino_id: null, situacao: null },
    ];
    const restaurado = estadoAposReversao(snap);
    expect(restaurado).toEqual(snap);
    expect(restaurado).not.toBe(snap);
    restaurado[0]!.situacao = "X";
    expect(snap[0]?.situacao).toBeNull();
  });
});
