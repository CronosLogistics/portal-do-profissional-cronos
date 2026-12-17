import { describe, expect, it } from "vitest";
import { feriadosEm, motivosBloqueioInicio, pascoa } from "@/lib/ferias-inicio.rules";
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

  it("aplica Corpus Christi nacional em 04/06 conforme o calendário oficial de 2026", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(bloqueado("2026-06-02", "SÃO PAULO")).toBe(true);
    expect(bloqueado("2026-06-03", "SÃO PAULO")).toBe(true);
    expect(bloqueado("2026-06-02", "ITAJAÍ")).toBe(true);
  });

  it("considera feriados estaduais pela UF do escritório", () => {
    // 20/09/2027 (segunda) é feriado no RS: o domingo 19/09 fica bloqueado só nessa localidade.
    expect(motivosBloqueioInicio("2027-09-19", "RIO GRANDE DO SUL")).toEqual(["Antecede o feriado estadual de Revolução Farroupilha (20/09/2027)."]);
    expect(motivosBloqueioInicio("2027-09-19", "ITAJAÍ")).toEqual([]);
  });

  it("lista todos os motivos quando há mais de um impedimento", () => {
    expect(motivosBloqueioInicio("2026-04-03", "CURITIBA")).toEqual([
      "Antecede o descanso semanal remunerado de domingo (05/04/2026).",
      "Antecede o feriado nacional de Páscoa (05/04/2026).",
    ]);
  });
});

describe("Calendário oficial Cronos Brasil 2026", () => {
  it.each([
    ["2026-01-01", "Confraternização Universal"], ["2026-02-16", "Carnaval"], ["2026-02-17", "Carnaval"],
    ["2026-04-03", "Sexta-feira Santa"], ["2026-04-05", "Páscoa"], ["2026-04-21", "Tiradentes"],
    ["2026-05-01", "Dia do Trabalho"], ["2026-06-04", "Corpus Christi"], ["2026-09-07", "Independência do Brasil"],
    ["2026-10-12", "Nossa Senhora Aparecida"], ["2026-11-02", "Finados"], ["2026-11-15", "Proclamação da República"],
    ["2026-11-20", "Dia Nacional de Zumbi e da Consciência Negra"], ["2026-12-25", "Natal"],
  ])("reconhece %s como feriado nacional", (data, nome) => {
    expect(feriadosEm(data, null)).toEqual([{ data, nome, abrangencia: "nacional" }]);
  });

  it.each([
    ["2026-01-25", "SÃO PAULO", "municipal"], ["2026-07-09", "SÃO PAULO", "estadual"],
    ["2026-03-29", "CURITIBA", "municipal"], ["2026-09-08", "CURITIBA", "municipal"],
    ["2026-03-29", "SALVADOR", "municipal"], ["2026-06-24", "SALVADOR", "municipal"],
    ["2026-07-02", "SALVADOR", "estadual"], ["2026-12-08", "SALVADOR", "municipal"],
    ["2026-06-15", "ITAJAÍ", "municipal"], ["2026-05-26", "CAXIAS DO SUL", "municipal"],
    ["2026-06-20", "CAXIAS DO SUL", "municipal"], ["2026-09-20", "CAXIAS DO SUL", "estadual"],
  ])("reconhece %s somente no escritório %s", (data, escritorio, abrangencia) => {
    expect(feriadosEm(data, escritorio)).toHaveLength(1);
    expect(feriadosEm(data, escritorio)[0]?.abrangencia).toBe(abrangencia);
    expect(feriadosEm(data, null)).toEqual([]);
  });

  it.each(["2026-01-02", "2026-04-20", "2026-05-25", "2026-06-05", "2026-07-03", "2026-07-10", "2026-12-07"])("não trata home office em %s como feriado", (data) => {
    for (const escritorio of ["ITAJAÍ", "SÃO PAULO", "SALVADOR", "CAXIAS DO SUL", "CURITIBA"]) {
      expect(feriadosEm(data, escritorio)).toEqual([]);
    }
  });

  it("não inclui feriados ausentes do calendário de 2026 nem replica Carnaval em outros anos", () => {
    expect(feriadosEm("2026-12-19", "CURITIBA")).toEqual([]);
    expect(feriadosEm("2026-10-07", null)).toEqual([]);
    expect(feriadosEm("2027-02-16", null)).toEqual([]);
  });

  it("bloqueia os dois dias anteriores ao feriado de Salvador, mas não de outros escritórios", () => {
    for (const inicio of ["2026-12-06", "2026-12-07"]) {
      expect(bloqueado(inicio, "SALVADOR")).toBe(true);
      expect(bloqueado(inicio, "ITAJAÍ")).toBe(false);
    }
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
    diasRestantes: 30, periodo: "2025-04-03", dataDireito: "2026-04-02", limiteGozo: null, regime: "CLT", diasAcumulados: null, podeSolicitar: true,
  };
  const ctx = { hoje: "2026-12-01", escritorio: "ITAJAÍ", aplicaRegras: true, carencia: { bloqueado: false, admissao: null, liberaEm: null }, periodos: [p] };

  it("recusa início em data bloqueada e aceita data livre", () => {
    expect(motivosPedidoInvalido(p, { inicio: "2026-12-11", dias: 30 }, ctx)).toHaveLength(1);
    expect(motivosPedidoInvalido(p, { inicio: "2026-12-14", dias: 30 }, ctx)).toEqual([]);
  });

  it("recusa período ainda não concluído", () => {
    const futuro = { ...p, periodo: "2026-04-03", dataDireito: "2027-04-02" };
    expect(motivosPedidoInvalido(futuro, { inicio: "2027-05-03", dias: 30 }, { ...ctx, periodos: [futuro] })[0]).toContain("03/04/2027");
  });

  it("não aplica as regras de feriado, DSR e período para quem não é CLT", () => {
    const pj = { ...ctx, aplicaRegras: false };
    expect(motivosPedidoInvalido({ ...p, dataDireito: "2027-04-02" }, { inicio: "2026-12-11", dias: 30 }, pj)).toEqual([]);
  });
});
