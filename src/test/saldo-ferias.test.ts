import { describe, expect, it } from "vitest";
import { carenciaFerias, dataTermino, emailSolicitacao, motivosPedidoInvalido, opcoesDias, periodoAnteriorPendente, periodoObrigatorioParaSolicitar, periodosDoProfissional, regimeDoProfissional } from "@/lib/saldo-ferias.rules";
import { principalNav } from "@/lib/portal-modules";

const linha = (id: string, nome: string, f: Record<string, unknown>) => ({ id, fields: { NomeLookupId: nome, Status: "Agendar Férias", Dias_x0020_Restantes: "30", Ano_x0020_Direito: "2.026", ...f } });

describe("Solicitação de férias", () => {
  it("lista apenas os períodos do próprio profissional", () => {
    const itens = [linha("1", "58", {}), linha("2", "77", {}), linha("3", "58", { Status: "Finalizado", Dias_x0020_Restantes: "0" })];
    expect(periodosDoProfissional(itens, ["58"]).map((p) => p.id).sort()).toEqual(["1", "3"]);
  });

  it("permite solicitar só com status Agendar Férias e saldo maior que zero", () => {
    const [aberto, finalizado, semSaldo] = periodosDoProfissional([
      linha("1", "58", { Per_x00ed_odo: "2025-12-02T03:00:00Z" }),
      linha("2", "58", { Status: "Finalizado", Per_x00ed_odo: "2024-12-02T03:00:00Z" }),
      linha("3", "58", { Dias_x0020_Restantes: "0", Per_x00ed_odo: "2023-12-02T03:00:00Z" }),
    ], ["58"]);
    expect([aberto?.podeSolicitar, finalizado?.podeSolicitar, semSaldo?.podeSolicitar]).toEqual([true, false, false]);
  });

  it("converte o ano 2.026 do SharePoint em 2026", () => {
    expect(periodosDoProfissional([linha("1", "58", {})], ["58"])[0]?.anoDireito).toBe("2026");
  });

  it("deriva o início do período aquisitivo quando o SharePoint não informa", () => {
    const [p] = periodosDoProfissional([linha("1", "58", { DatadeDireito: "2027-08-02T03:00:00Z" })], ["58"]);
    expect(p?.periodo).toBe("2026-08-03");
  });

  it("bloqueia a solicitação para quem tem menos de 1 ano de empresa (CLT)", () => {
    expect(carenciaFerias("2026-03-10", "2026-11-26", "CLT")).toEqual({ bloqueado: true, admissao: "2026-03-10", liberaEm: "2027-03-10" });
    expect(carenciaFerias("2025-11-27", "2026-11-26", "CLT").bloqueado).toBe(true);
  });

  it("libera a solicitação ao completar 1 ano de empresa", () => {
    expect(carenciaFerias("2025-11-26", "2026-11-26", "CLT").bloqueado).toBe(false);
    expect(carenciaFerias("2020-01-15", "2026-11-26", "CLT").bloqueado).toBe(false);
  });

  it("não bloqueia quando a data de admissão não está no cadastro", () => {
    expect(carenciaFerias(null, "2026-11-26", "CLT").bloqueado).toBe(false);
  });

  it("não aplica a carência de 1 ano para PJ e estágio", () => {
    expect(carenciaFerias("2026-03-10", "2026-11-26", "PJ").bloqueado).toBe(false);
    expect(carenciaFerias("2026-03-10", "2026-11-26", "ESTÁGIO").bloqueado).toBe(false);
  });

  it("em transições de regime vale o atual", () => {
    expect(carenciaFerias("2026-03-10", "2026-11-26", "ESTÁGIO/CLT").bloqueado).toBe(true);
    expect(carenciaFerias("2026-03-10", "2026-11-26", "CLT/PJ").bloqueado).toBe(false);
  });

  it("usa o regime do cadastro e, sem ele, o do período mais recente", () => {
    expect(regimeDoProfissional("PJ", [{ regime: "CLT" }])).toBe("PJ");
    expect(regimeDoProfissional(null, [{ regime: "" }, { regime: "clt" }])).toBe("CLT");
  });

  it("limita as quantidades de dias ao saldo disponível", () => {
    expect(opcoesDias(30)).toEqual([30, 20, 15, 14, 10, 5]);
    expect(opcoesDias(12)).toEqual([12, 10, 5]);
    expect(opcoesDias(0)).toEqual([]);
  });

  it("usa o Limite Ideal do Gozo no prazo exibido, com fallback para Limite do Gozo", () => {
    const [ideal, legado] = periodosDoProfissional([
      linha("1", "58", { LimitedoGozo: "2028-08-31T03:00:00Z", Limite_x0020_Ideal_x0020_do_x002: "2028-07-31T03:00:00Z" }),
      linha("2", "58", { LimitedoGozo: "2027-08-31T03:00:00Z" }),
    ], ["58"]);
    expect(ideal?.limiteGozo).toBe("2028-07-31");
    expect(legado?.limiteGozo).toBe("2027-08-31");
  });

  it("obriga a solicitar primeiro o período aquisitivo mais antigo", () => {
    const periodos = periodosDoProfissional([
      linha("novo", "58", { Ano_x0020_Direito: "2.027", Per_x00ed_odo: "2026-12-02T03:00:00Z" }),
      linha("antigo", "58", { Ano_x0020_Direito: "2.026", Per_x00ed_odo: "2025-12-02T03:00:00Z" }),
      linha("fechado", "58", { Status: "Finalizado", Dias_x0020_Restantes: "0", Per_x00ed_odo: "2024-12-02T03:00:00Z" }),
    ], ["58"]);
    const obrigatorio = periodoObrigatorioParaSolicitar(periodos);
    expect(obrigatorio?.id).toBe("antigo");
    expect(periodoAnteriorPendente(periodos.find((p) => p.id === "novo")!, periodos)?.id).toBe("antigo");
    expect(periodoAnteriorPendente(periodos.find((p) => p.id === "antigo")!, periodos)).toBeNull();
    const ctx = {
      hoje: "2026-12-17", escritorio: "ITAJAÍ", aplicaRegras: false,
      carencia: { bloqueado: false, admissao: null, liberaEm: null }, periodos,
    };
    expect(motivosPedidoInvalido(periodos.find((p) => p.id === "novo")!, { inicio: "2027-01-11", dias: 30 }, ctx)[0]).toContain("mais antigo");
    expect(motivosPedidoInvalido(periodos.find((p) => p.id === "antigo")!, { inicio: "2027-01-11", dias: 30 }, ctx)).toEqual([]);
  });

  it("calcula o último dia como início + dias − 1", () => {
    expect(dataTermino("2026-01-05", 30)).toBe("2026-02-03");
    expect(dataTermino("2026-12-20", 15)).toBe("2027-01-03");
  });

  it("envia para Gestão de Pessoas e Rayane com o assunto e os dados pedidos", () => {
    const e = emailSolicitacao({ nome: "Natan Borba Boos", departamento: "BI", gestor: "Fulano", anoDireito: "2026", inicio: "2026-01-05", dias: 10, saldo: 30 });
    expect(e.para).toBe("gestaodepessoas@cronoslogistics.com.br;rayane.betin@cronoslogistics.com.br");
    expect(e.assunto).toBe("Solicitação de Agendamento de Férias – Natan Borba Boos");
    expect(e.corpo).toContain("Data de término desejada: 14/01/2026");
    expect(e.corpo).toContain("Saldo disponível atual: 30");
    expect(e.mailto.startsWith("mailto:gestaodepessoas@cronoslogistics.com.br;rayane.betin@cronoslogistics.com.br?subject=")).toBe(true);
  });

  it.each(([[], ["funcionario"], ["funcionario", "rh"], ["funcionario", "admin"]] as Parameters<typeof principalNav>[0][]).map((roles) => ({ roles })))("libera Solicitar Férias e Solicitar Ausência no menu Férias e Ausências para os perfis $roles", ({ roles }) => {
    const grupo = principalNav(roles).find((e) => e.type === "group" && e.id === "feriasAusencias");
    expect(grupo).toMatchObject({
      id: "feriasAusencias",
      label: "Férias e Ausências",
      children: [
        { to: "/solicitar-ferias", label: "Solicitar Férias" },
        { to: "/saldos-ferias", label: "Saldos de férias" },
        { to: "/solicitar-ausencia", label: "Solicitar Ausência" },
        { to: "/ponto", label: "Ponto" },
      ],
    });
  });
});

describe("saldo de férias que o gestor acompanha", () => {
  const linha = (id: string, restantes: string, status: string, direito: string) => ({
    id, fields: { NomeLookupId: "7", Status: status, Dias_x0020_Restantes: restantes, Ano_x0020_Direito: "2.026", Dias_x0020_Concedidos: "30", DatadeDireito: `${direito}T03:00:00Z`, Regime: "CLT" },
  });
  const itens = [linha("1", "10", "Agendar Férias", "2026-02-09"), linha("2", "30", "Agendar Férias", "2027-02-09"), linha("3", "5", "Finalizado", "2025-02-09")];

  it("separa dias já liberados dos dias de período ainda em aquisição (CLT)", async () => {
    const { resumoSaldo } = await import("@/lib/saldo-ferias.rules");
    const r = resumoSaldo(periodosDoProfissional(itens, ["7"]), "2026-12-03", true);
    expect(r.disponiveis).toBe(10);
    // Período iniciado em 10/02/2026: 10 meses em 03/12/2026 = 25 dias acumulados.
    expect(r.emAquisicao).toBe(25);
    expect(r.periodos.map(p => p.id).sort()).toEqual(["1", "2"]);
    expect(r.periodos.find(p => p.id === "2")?.liberaEm).toBe("2027-02-10");
  });
  it("fora da CLT todo o saldo em aberto conta como disponível", async () => {
    const { resumoSaldo } = await import("@/lib/saldo-ferias.rules");
    const r = resumoSaldo(periodosDoProfissional(itens, ["7"]), "2026-12-03", false);
    expect(r.disponiveis).toBe(40);
    expect(r.emAquisicao).toBe(0);
  });
  it("acumula 2,5 dias por mês no período em aquisição, como na relação da folha (data-base 21/12/2026)", async () => {
    const { mesesAquisitivos, saldoEmAquisicao } = await import("@/lib/saldo-ferias.rules");
    const saldo = (periodo: string) => saldoEmAquisicao({ periodo, diasConcedidos: 30, diasGozados: 0 }, "2026-12-21");
    expect([saldo("2026-11-23"), saldo("2026-11-03"), saldo("2026-09-08"), saldo("2026-06-10"), saldo("2026-01-29")]).toEqual([2.5, 5, 7.5, 15, 27.5]);
    expect(mesesAquisitivos("2026-12-10", "2026-12-21")).toBe(0);
    expect(mesesAquisitivos("2025-01-31", "2026-12-21")).toBe(12);
    expect(mesesAquisitivos("2027-01-05", "2026-12-21")).toBe(0);
  });
  it("desconta do acumulado o que já foi gozado ou programado no período em aquisição, sem ficar negativo", async () => {
    const { saldoEmAquisicao } = await import("@/lib/saldo-ferias.rules");
    expect(saldoEmAquisicao({ periodo: "2026-06-10", diasConcedidos: 30, diasGozados: 10 }, "2026-12-21")).toBe(5);
    expect(saldoEmAquisicao({ periodo: "2026-11-03", diasConcedidos: 30, diasGozados: 15 }, "2026-12-21")).toBe(0);
  });
  it("usa a coluna Dias Acumulados do Controle de Saldos no período em aquisição e só calcula quando ela não foi preenchida", async () => {
    const { resumoSaldo } = await import("@/lib/saldo-ferias.rules");
    const aberta = (id: string, extra: Record<string, unknown>) => ({
      id, fields: { NomeLookupId: "7", Status: "Agendar Férias", Dias_x0020_Restantes: "25", Ano_x0020_Direito: "2.027", Dias_x0020_Concedidos: "30", DiasGozados: 5, Per_x00ed_odo: "2026-03-24T03:00:00Z", DatadeDireito: "2027-03-23T03:00:00Z", Regime: "CLT", ...extra },
    });
    // Lista informa 22,5 acumulados e 5 gozados: 17,5 em aquisição.
    const comColuna = resumoSaldo(periodosDoProfissional([aberta("1", { DataReferencia: "2026-12-10T03:00:00Z", DiasAcumulados: "22,5" })], ["7"]), "2026-12-10", true);
    expect(comColuna.emAquisicao).toBe(17.5);
    expect(comColuna.periodos[0]?.diasRestantes).toBe(17.5);
    // Sem Data Referência a lista devolve 0: vale o cálculo de 2,5 por mês (9 meses = 22,5; menos 5 gozados).
    const semColuna = resumoSaldo(periodosDoProfissional([aberta("2", { DiasAcumulados: "0,0" })], ["7"]), "2026-12-10", true);
    expect(semColuna.emAquisicao).toBe(17.5);
    const zerada = resumoSaldo(periodosDoProfissional([aberta("3", { DataReferencia: "2026-12-10T03:00:00Z", DiasAcumulados: "0,0" })], ["7"]), "2026-12-10", true);
    expect(zerada.emAquisicao).toBe(0);
  });
  it("lista só as férias futuras já programadas do profissional, sem dias vendidos", async () => {
    const { feriasProgramadas } = await import("@/lib/saldo-ferias.rules");
    const ag = (id: string, nome: string, inicio: string, dias: number, vendida = false) => ({ id, fields: { NomeLookupId: nome, Inicio: `${inicio}T03:00:00Z`, Dias: dias, Vendida: vendida } });
    const itens = [ag("1", "7", "2027-01-18", 15), ag("2", "7", "2026-11-23", 5), ag("3", "8", "2027-01-04", 20), ag("4", "7", "2027-03-01", 10, true), ag("5", "7", "2026-12-28", 5)];
    expect(feriasProgramadas(itens, ["7"], "2026-12-04")).toEqual([{ inicio: "2026-12-28", dias: 5 }, { inicio: "2027-01-18", dias: 15 }]);
  });
});
