import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import {
  montarPlanilhaRelatorio,
  montarRelatorioPresenca,
  nomeArquivoRelatorio,
  periodoPadrao,
  rotuloNota,
  rotuloPercentual,
  type DadosRelatorio,
} from "@/lib/treinamentos-relatorios.rules";

const AGORA = AGORA_REFERENCIA_UTC;
const NOMES = Object.fromEntries(Object.values(PESSOAS).map((pessoa) => [pessoa.email.toLowerCase(), pessoa.nome]));
const DADOS: DadosRelatorio = {
  treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS,
  avaliacoes: AVALIACOES, pontuacoes: PONTUACOES, nomes: NOMES,
};

describe("relatório de presença (T11)", () => {
  it("período padrão é o semestre corrente e entra só turma finalizada", () => {
    expect(periodoPadrao(AGORA)).toBe("S:2026-2");
    const r = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, {}, AGORA);
    expect(r.filtros.periodo).toBe("S:2026-2");
    expect(r.periodoRotulo).toBe("2º semestre de 2026");
    // Finalizadas: tur-006 (Liderança), tur-007 (LGPD Básico), tur-008 (Expedição T1), tur-010 (Comunicação).
    expect(r.indicadores.treinamentosFinalizados).toBe(4);
    const total = r.porDepartamento.reduce((soma, l) => ({ c: soma.c + l.compareceram, f: soma.f + l.faltaram, q: soma.q + l.convidados }), { c: 0, f: 0, q: 0 });
    expect(total.q).toBe(total.c + total.f);
    expect(r.detalhe).toHaveLength(total.q + 0);
  });

  it("calcula taxa de presença, sem resposta no prazo e nota média só com o que foi finalizado", () => {
    const r = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { treinamentoId: "trn-005" }, AGORA);
    // Liderança Situacional: Ana C, Bruno C, Carla F(Não), Diego F(desmarcado), Elisa C.
    expect(r.indicadores).toMatchObject({ treinamentosFinalizados: 1, taxaPresenca: 3 / 5, percentualSemRespostaNoPrazo: 0, totalAvaliacoes: 2 });
    expect(r.indicadores.notaMedia).toBeCloseTo((5 + 5 + 4 + 4 + 4 + 4 + 5 + 3 + 2 + 4) / 10, 5);
    expect(r.porDepartamento.map((l) => [l.departamento, l.convidados, l.compareceram, l.faltaram, l.semResposta])).toEqual(
      expect.arrayContaining([["Operações", 2, 1, 1, 0], ["Comercial", 1, 1, 0, 0], ["Financeiro", 1, 0, 1, 0], ["Qualidade", 1, 1, 0, 0]]),
    );
  });

  it("presencial: falta é a desmarcação do responsável e não conta como sem resposta (isso é da vídeo aula)", () => {
    const r = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { treinamentoId: "trn-007" }, AGORA);
    // Expedição T1 finalizada: Diego e Elisa compareceram; Fábio foi desmarcado pelo responsável.
    expect(r.indicadores.percentualSemRespostaNoPrazo).toBe(0);
    expect(r.porDepartamento.find((l) => l.departamento === "Tecnologia")).toMatchObject({ faltaram: 1, semResposta: 0 });
  });

  it("filtra por departamento, classificação e mês, sem esconder as opções", () => {
    const todos = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { periodo: "todos" }, AGORA);
    const comercial = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { periodo: "todos", departamento: "Comercial" }, AGORA);
    expect(comercial.porDepartamento.map((l) => l.departamento)).toEqual(["Comercial"]);
    expect(comercial.opcoes.departamentos).toEqual(todos.opcoes.departamentos);

    const intra = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { periodo: "todos", classificacao: "Intradepartamental" }, AGORA);
    expect(intra.detalhe.every((l) => l.classificacao === "Intradepartamental")).toBe(true);

    const novembro = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { periodo: "M:2026-11" }, AGORA);
    expect(novembro.periodoRotulo).toBe("Novembro de 2026");
    expect(novembro.detalhe.every((l) => l.data.endsWith("/11/2026"))).toBe(true);
    const outubro = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { periodo: "M:2026-10" }, AGORA);
    expect(outubro.indicadores.treinamentosFinalizados).toBe(1);
  });

  it("responsável vê só os próprios treinamentos, e os filtros não ampliam esse escopo", () => {
    const helena = montarRelatorioPresenca(DADOS, "proprios", PESSOAS.helena.email, { periodo: "todos" }, AGORA);
    // Helena responde pela Liderança Situacional (tur-006) e pelo Procedimento de Expedição T1 (tur-008).
    expect(new Set(helena.detalhe.map((l) => l.responsavel))).toEqual(new Set(["Helena Costa"]));
    expect(helena.indicadores.treinamentosFinalizados).toBe(2);
    expect(helena.opcoes.treinamentos.map((t) => t.titulo)).toEqual(["Liderança Situacional", "Procedimento de Expedição"]);

    const outroTreinamento = montarRelatorioPresenca(DADOS, "proprios", PESSOAS.helena.email, { periodo: "todos", treinamentoId: "trn-008" }, AGORA);
    expect(outroTreinamento.detalhe).toEqual([]);
    expect(outroTreinamento.indicadores.treinamentosFinalizados).toBe(0);
    expect(outroTreinamento.indicadores.taxaPresenca).toBeNull();
  });

  it("rótulos de percentual e nota, com travessão quando não há base", () => {
    expect(rotuloPercentual(0.6)).toBe("60%");
    expect(rotuloPercentual(null)).toBe("—");
    expect(rotuloNota(4.25)).toBe("4,3");
    expect(rotuloNota(null)).toBe("—");
  });

  it("planilha: resumo com os filtros, presença por departamento e a lista completa", () => {
    const r = montarRelatorioPresenca(DADOS, "todos", PESSOAS.gabriela.email, { treinamentoId: "trn-005" }, AGORA);
    const planilha = montarPlanilhaRelatorio(r);
    expect(planilha.nomeArquivo).toBe("presenca-treinamentos-2-semestre-de-2026.xlsx");
    expect(planilha.abas.map((a) => a.nome)).toEqual(["Resumo", "Por departamento", "Presenças"]);
    const resumo = Object.fromEntries(planilha.abas[0]!.linhas.map((l) => [l["Indicador"], l["Valor"]]));
    expect(resumo).toMatchObject({ Período: "2º semestre de 2026", Treinamento: "Liderança Situacional", Departamento: "Todos", "Taxa de presença": "60%", "Treinamentos finalizados": 1 });
    expect(planilha.abas[2]!.linhas).toHaveLength(5);
    expect(planilha.abas[2]!.linhas[0]).toHaveProperty("E-mail");
  });

  it("nome do arquivo sem acentos nem caracteres especiais", () => {
    expect(nomeArquivoRelatorio("Novembro de 2026")).toBe("presenca-treinamentos-novembro-de-2026.xlsx");
    expect(nomeArquivoRelatorio("")).toBe("presenca-treinamentos-relatorio.xlsx");
  });
});
