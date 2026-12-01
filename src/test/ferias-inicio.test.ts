import { describe, expect, it } from "vitest";
import { motivosBloqueioInicio, pascoa } from "@/lib/ferias-inicio.rules";
import { liberacaoPeriodo, motivosPedidoInvalido, type PeriodoFerias } from "@/lib/saldo-ferias.rules";

const bloqueado = (data: string, escritorio = "ITAJAÍ") => motivosBloqueioInicio(data, escritorio).length > 0;

describe("Início das férias: DSR", () => {
  it("até 15/12/2026 (DSR domingo) bloqueia sexta e sábado", () => {
    expect(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"].map((d) => bloqueado(d))).toEqual([false, true, true, false, false]);
  });

  it("a partir de 16/12/2026 (DSR sábado e domingo) bloqueia quinta, sexta e sábado", () => {
    expect(["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map((d) => bloqueado(d))).toEqual([false, true, true, true, false, false]);
  });
});

describe("Início das férias: feriados", () => {
  it("bloqueia os dois dias anteriores a um feriado nacional", () => {
    // 01/01/2026 é quinta-feira: terça e quarta ficam bloqueadas.
    expect(motivosBloqueioInicio("2025-12-30", "ITAJAÍ")).toEqual(["Antecede o feriado nacional de Confraternização Universal (01/01/2026)."]);
    expect(bloqueado("2025-12-31")).toBe(true);
    expect(bloqueado("2025-12-29")).toBe(false);
  });

  it("considera feriados municipais só na localidade do profissional", () => {
    // Corpus Christi 2026 (quinta, 04/06) é feriado municipal em São Paulo, não em Itajaí.
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(bloqueado("2026-06-02", "SÃO PAULO")).toBe(true);
    expect(bloqueado("2026-06-03", "SÃO PAULO")).toBe(true);
    expect(bloqueado("2026-06-02", "ITAJAÍ")).toBe(false);
  });

  it("considera feriados estaduais pela UF do escritório", () => {
    // 20/09/2027 (segunda) é feriado no RS: o domingo 19/09 fica bloqueado só nessa localidade.
    expect(motivosBloqueioInicio("2027-09-19", "RIO GRANDE DO SUL")).toEqual(["Antecede o feriado estadual de Revolução Farroupilha (20/09/2027)."]);
    expect(motivosBloqueioInicio("2027-09-19", "ITAJAÍ")).toEqual([]);
  });

  it("lista todos os motivos quando há mais de um impedimento", () => {
    // Curitiba, 17/12/2026: sábado 19/12 é DSR e feriado estadual do Paraná; sexta 18/12 nada.
    expect(motivosBloqueioInicio("2026-12-17", "CURITIBA")).toEqual([
      "Antecede o descanso semanal remunerado de sábado (19/12/2026).",
      "Antecede o feriado estadual de Emancipação Política do Paraná (19/12/2026).",
    ]);
  });
});

describe("Período aquisitivo não concluído", () => {
  const periodo = { periodo: "2026-04-03", dataDireito: "2027-04-02" };

  it("bloqueia até completar os 12 meses e libera no dia seguinte ao fim do ciclo", () => {
    expect(liberacaoPeriodo(periodo, "2026-12-01")).toBe("2027-04-03");
    expect(liberacaoPeriodo(periodo, "2027-04-02")).toBe("2027-04-03");
    expect(liberacaoPeriodo(periodo, "2027-04-03")).toBeNull();
  });

  it("mantém bloqueados os períodos futuros", () => {
    expect(liberacaoPeriodo({ periodo: "2027-04-03", dataDireito: "2028-04-02" }, "2026-12-01")).toBe("2028-04-03");
  });
});

describe("Validação do pedido", () => {
  const p: PeriodoFerias = {
    id: "1", status: "Agendar Férias", situacao: "Dentro do prazo", anoDireito: "2026", diasConcedidos: 30, diasGozados: 0,
    diasRestantes: 30, periodo: "2025-04-03", dataDireito: "2026-04-02", limiteGozo: null, regime: "CLT", podeSolicitar: true,
  };
  const ctx = { hoje: "2026-12-01", escritorio: "ITAJAÍ", aplicaRegras: true, carencia: { bloqueado: false, admissao: null, liberaEm: null } };

  it("recusa início em data bloqueada e aceita data livre", () => {
    expect(motivosPedidoInvalido(p, { inicio: "2026-12-11", dias: 30 }, ctx)).toHaveLength(1);
    expect(motivosPedidoInvalido(p, { inicio: "2026-12-14", dias: 30 }, ctx)).toEqual([]);
  });

  it("recusa período ainda não concluído", () => {
    const futuro = { ...p, periodo: "2026-04-03", dataDireito: "2027-04-02" };
    expect(motivosPedidoInvalido(futuro, { inicio: "2027-05-03", dias: 30 }, ctx)[0]).toContain("03/04/2027");
  });

  it("não aplica as regras de feriado, DSR e período para quem não é CLT", () => {
    const pj = { ...ctx, aplicaRegras: false };
    expect(motivosPedidoInvalido({ ...p, dataDireito: "2027-04-02" }, { inicio: "2026-12-11", dias: 30 }, pj)).toEqual([]);
  });
});
