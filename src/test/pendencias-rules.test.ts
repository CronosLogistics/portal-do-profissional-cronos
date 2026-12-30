import { describe, expect, it } from "vitest";
import { pendenciasDoUsuario, statusPorTempo, revisoesDoUsuario, textoSimples, lossDoUsuario } from "@/lib/pendencias.rules";

const usuarios = new Map([["1", { email: "ana@cronos.com", nome: "Ana" }], ["2", { email: "bia@cronos.com", nome: "Bia" }]]);
const agora = new Date("2026-10-30T12:00:00Z");
const item = (id: string, resp: string, criado: string, extra = {}) => ({ id, fields: { NCLookupId: "9", Respons_x00e1_velLookupId: resp, Created: criado, Situa_x00e7__x00e3_odaAn_x00e1_l: "Aguardando Resposta", ...extra } });

describe("Revisão de documentos", () => {
  const data = new Date("2026-11-03T12:00:00Z");
  const revisao = (id: string, extra = {}) => ({ id, fields: { Title: "MR-02-01", NdaRevis_x00e3_o: "1", Respons_x00e1_velpelaRevis_x00e3LookupId: "1", Created: "2026-10-30T12:00:00Z", StatusparaRevisarDocumento: "AGUARDANDO ANÁLISE", ...extra } });
  it("mostra somente as revisões do responsável", () => {
    const r = revisoesDoUsuario([revisao("6"), revisao("7", { Respons_x00e1_velpelaRevis_x00e3LookupId: "2" })], "ANA@cronos.com", usuarios, data);
    expect(r.map(p => p.id)).toEqual(["6"]);
    expect(r[0]?.documento).toBe("MR-02-01");
    expect(r[0]?.link).toBe("https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/Reviso%20de%20Documentos/EditForm.aspx?ID=6");
    expect(revisoesDoUsuario([revisao("6")], "", usuarios, data)).toEqual([]);
  });
  it("traz código e descrição do documento pelo Controle RQ-00-01", () => {
    const docs = new Map([["1046", { codigo: "EXTERNO", descricao: "Remote Area List" }]]);
    const [r] = revisoesDoUsuario([revisao("170", { Title: "EXTERNO", DocumentoLookupId: "1046" })], "ana@cronos.com", usuarios, data, docs);
    expect(r?.documento).toBe("EXTERNO");
    expect(r?.descricao).toBe("Remote Area List");
    expect(revisoesDoUsuario([revisao("6")], "ana@cronos.com", usuarios, data, docs)[0]?.descricao).toBe("-");
    expect(textoSimples("SELO SOCIAL<br>( 4; 8 )")).toBe("SELO SOCIAL ( 4; 8 )");
  });
  it("remove finalizadas e análises concluídas sem revisão pendente", () => {
    expect(revisoesDoUsuario([
      revisao("1", { StatusparaRevisarDocumento: "FINALIZADO" }),
      revisao("2", { Status_x0020_Envio_x0020_da_x002: "Concluído dentro do prazo", Odocumentonecessitarevis_x00e3_o: "NÃO" }),
      revisao("3", { DatadeConclus_x00e3_o: "2026-11-01T00:00:00Z" }),
    ], "ana@cronos.com", usuarios, data)).toEqual([]);
  });
  it("mantém entrega pendente após análise concluída e calcula atraso além de sete dias", () => {
    const [r] = revisoesDoUsuario([revisao("6", { Status_x0020_Envio_x0020_da_x002: "Concluído fora do prazo", Odocumentonecessitarevis_x00e3_o: "SIM", StatusparaRevisarDocumento: "PENDENTE", DataRespostadaAn_x00e1_lise: "2026-10-23T03:00:00Z" })], "ana@cronos.com", usuarios, data);
    expect(r?.diasAtrasoDocumento).toBe(4);
    expect(r?.diasAtrasoAnalise).toBe(0);
  });
  it("recalcula os limites de um e dois dias sem depender do status salvo", () => {
    const itens = [0.5, 1, 2, 2.01].map((dias, n) => revisao(String(n), { Created: new Date(data.getTime() - dias * 86_400_000).toISOString(), Status_x0020_Envio_x0020_da_x002: "No prazo" }));
    const r = revisoesDoUsuario(itens, "ana@cronos.com", usuarios, data);
    expect(itens.map(i => r.find(p => p.id === i.id)?.statusAnalise)).toEqual(["A vencer", "No prazo", "No prazo", "Vencido"]);
  });
});

describe("pendências de análise de NC", () => {
  it("mostra só as NCs em que a pessoa é a responsável", () => {
    const r = pendenciasDoUsuario([item("1", "1", "2026-10-30T10:00:00Z"), item("2", "2", "2026-10-30T10:00:00Z")], "ANA@cronos.com", usuarios, new Map([["9", "561/26"]]), agora);
    expect(r.map((p) => p.id)).toEqual(["1"]);
    expect(r[0]?.nc).toBe("561/26");
    expect(r[0]?.ncLookupId).toBe("9");
    expect(r[0]?.link).toContain("EditForm.aspx?ID=1");
  });
  it("ignora análises fechadas", () => {
    expect(pendenciasDoUsuario([item("1", "1", "2026-10-01T10:00:00Z", { Data_Fechamento: "2026-10-05T00:00:00Z" })], "ana@cronos.com", usuarios, new Map(), agora)).toEqual([]);
  });
  it("vence a partir de 1 dia sem resposta", () => {
    expect(statusPorTempo(0)).toBe("No prazo");
    expect(statusPorTempo(1)).toBe("Vencido");
    const [p] = pendenciasDoUsuario([item("1", "1", "2026-10-28T10:00:00Z")], "ana@cronos.com", usuarios, new Map(), agora);
    expect(p?.diasSemResposta).toBe(2);
    expect(p?.status).toBe("Vencido");
  });
});

describe("Análise de NC maior", async () => {
  const { pendenciasDoUsuario } = await import("@/lib/pendencias.rules");
  const usuarios = new Map([["1", { email: "a@x.com", nome: "Ana" }]]);
  const agora = new Date("2026-01-20T12:00:00Z");
  const item = (id: string, dias: number, extra = {}) => ({ id, fields: { Respons_x00e1_velLookupId: "1", Created: new Date(agora.getTime() - dias * 86_400_000).toISOString(), ...extra } });
  it("vence com 8 dias, 'A vencer' com 7 e ignora finalizadas", () => {
    const r = pendenciasDoUsuario([item("1", 8), item("2", 7), item("3", 6), item("4", 9, { StatusAn_x00e1_liseMaior: "Finalizado" })], "a@x.com", usuarios, new Map(), agora, "maior");
    expect(r.map((p) => [p.id, p.status])).toEqual([["1", "Vencido"], ["2", "A vencer"], ["3", "No prazo"]]);
    expect(r[0]?.link).toContain("PLANO%20DE%20AO1/EditForm.aspx?ID=1");
  });
});

import { planosDoUsuario, statusPlanoAcao } from "@/lib/pendencias.rules";
describe("plano de ação", () => {
  const agora = new Date("2026-10-30T12:00:00Z");
  const us = new Map([["1", { email: "resp@x.com", nome: "Resp" }], ["2", { email: "gestor@x.com", nome: "Gestor" }]]);
  const itens = [
    { id: "a", fields: { NCLookupId: "9", Respons_x00e1_velLookupId: "1", GestorRespons_x00e1_velLookupId: "2", Prazo: "2026-10-20T07:00:00Z", Status: "Em andamento" } },
    { id: "b", fields: { Respons_x00e1_velLookupId: "1", GestorRespons_x00e1_velLookupId: "2", Prazo: "2026-10-20T07:00:00Z", Essaa_x00e7__x00e3_oest_x00e1_fi: "Sim" } },
  ];
  it("gestor responsável também vê; finalizadas somem", () => {
    expect(planosDoUsuario(itens, "gestor@x.com", us, new Map(), agora).map((p) => p.id)).toEqual(["a"]);
    expect(planosDoUsuario(itens, "outro@x.com", us, new Map(), agora)).toEqual([]);
  });
  it("status pelo prazo", () => {
    expect(statusPlanoAcao("2026-10-20T07:00:00Z", agora)).toEqual({ status: "Vencido", diasAtraso: 10 });
    expect(statusPlanoAcao("2026-11-01T07:00:00Z", agora).status).toBe("A vencer");
    expect(statusPlanoAcao("2026-11-10T07:00:00Z", agora).status).toBe("No prazo");
  });
});

import { npsDoUsuario as _nps, planosDoUsuario as _planos } from "@/lib/pendencias.rules";
describe("NPS e Plano de ação SM", () => {
  const u = new Map([["1", { email: "g@c.com", nome: "G" }], ["2", { email: "r@c.com", nome: "R" }]]);
  it("NPS só aparece para o gestor responsável e some quando finalizado", () => {
    const itens = [
      { id: "a", fields: { Title: "X", Status: "Aguardando Resposta Evidência", Respons_x00e1_velpeloNPS_x0028_gLookupId: "1", Respons_x00e1_velOperacional_LookupId: "2" } },
      { id: "b", fields: { Title: "Y", Status: "Finalizado", Respons_x00e1_velpeloNPS_x0028_gLookupId: "1" } },
    ];
    expect(_nps(itens, "g@c.com", u).map((p) => p.id)).toEqual(["a"]);
    expect(_nps(itens, "r@c.com", u)).toEqual([]);
  });
  it("Plano SM marcado como concluído não aparece", () => {
    const itens = [{ id: "p", fields: { Respons_x00e1_velLookupId: "2", GestorRespons_x00e1_velLookupId: "1", Status: "Não concluído", Conclu_x00ed_do_x003f_: true } }];
    expect(_planos(itens, "g@c.com", u, new Map(), new Date())).toEqual([]);
  });
});

describe("Controle de Loss", () => {
  const loss = (id: string, extra = {}) => ({ id, fields: { Title: "698/26", NCLookupId: "975", ResponsavelLookupId: "1", LossInformado: "USD 500,00", ValorLossBRL: 2830, AcaoReversao: "cobrar o cliente", FormaReversao: "Cobrança do cliente", EnviarQualidade: false, StatusLoss: "Pendente", DataAbertura: "2026-12-23T13:53:58Z", Attachments: true, ...extra } });
  it("só o status Pendente vira pendência", () => {
    const itens = [loss("1"), loss("2", { StatusLoss: "Em validação" }), loss("3", { StatusLoss: "Finalizada" }), loss("4", { StatusLoss: "Cancelada" }), loss("5", { StatusLoss: undefined })];
    expect(lossDoUsuario(itens, "ana@cronos.com", usuarios).map(p => p.id)).toEqual(["1"]);
  });
  it("entrega a pendência somente a quem está na coluna Responsável", () => {
    const itens = [loss("1"), loss("2", { ResponsavelLookupId: "2" }), loss("3", { ResponsavelLookupId: undefined })];
    expect(lossDoUsuario(itens, "ANA@cronos.com", usuarios).map(p => p.id)).toEqual(["1"]);
    expect(lossDoUsuario(itens, "bia@cronos.com", usuarios).map(p => p.id)).toEqual(["2"]);
    expect(lossDoUsuario(itens, "", usuarios)).toEqual([]);
  });
  it("leva todas as colunas da lista e os links do item e da NC", () => {
    const [p] = lossDoUsuario([loss("7", { ValorRevertidoBRL: 1698, Observacao: "parcial", EvidenciaDeAcordo: "Não", MotivoRecusa: "sem evidência", ResultadoReversao: "Revertido parcial", ValorRevertido: "USD 300,00", ValorRestante: "USD 200,00", DataFinalizacao: "2026-12-23T14:40:46Z" })], "ana@cronos.com", usuarios);
    expect(p).toEqual({
      id: "7", nc: "698/26", responsavel: "Ana", lossInformado: "USD 500,00", valorLossBRL: 2830, acaoReversao: "cobrar o cliente", formaReversao: "Cobrança do cliente",
      valorRevertidoBRL: 1698, observacao: "parcial", enviarQualidade: false, evidenciaDeAcordo: "Não", motivoRecusa: "sem evidência", status: "Pendente",
      dataAbertura: "2026-12-23T13:53:58Z", dataFinalizacao: "2026-12-23T14:40:46Z", resultadoReversao: "Revertido parcial", valorRevertido: "USD 300,00", valorRestante: "USD 200,00", anexos: true,
      link: "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/ControleDeLoss/EditForm.aspx?ID=7",
      linkNc: "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/RQ0002%20%20Controle%20de%20NC%20%20v2/DispForm.aspx?ID=975",
    });
  });
});

import { campoNcPreenchido, formatarValorLossNc, lookupIdsNc, montarDetalheNC, textoNc } from "@/lib/pendencias.rules";
describe("Ficha do Controle de NC", () => {
  const usuariosNc = new Map([["21", { email: "preenche@cronos.com", nome: "Quem Preencheu" }], ["32", { email: "resp@cronos.com", nome: "Colaborador Resp" }]]);
  const item = (extra: Record<string, unknown> = {}) => ({
    id: "975",
    fields: {
      Title: "698/26",
      field_4: "IA12321/25",
      AuthorLookupId: "21",
      field_8: "Externa",
      field_10: "Operação - IA",
      COLABORADORRESPONS_x00c1_VEL_NEWLookupId: "32",
      field_14: "HEINZ",
      field_17: "Sim",
      field_19: "Agente",
      field_18: "TRACOSA",
      field_20: "O cliente pediu<br>ajuste",
      field_23: "Supervisor envolvido",
      field_27: "0",
      field_35: "Não",
      ...extra,
    },
  });
  it("mapeia os campos da lista e resolve pessoas pelo lookup", () => {
    expect(montarDetalheNC(item(), usuariosNc)).toEqual({
      id: "975",
      numero: "698/26",
      referenciasInternas: "IA12321/25",
      responsavelPreenchimento: "Quem Preencheu",
      origem: "Externa",
      departamentoResponsavel: "Operação - IA",
      profissionalResponsavel: "Colaborador Resp",
      profissionalForaDoQuadro: "",
      cliente: "HEINZ",
      reclamacaoCliente: "Sim",
      tipoFornecedor: "Agente",
      nomeFornecedor: "TRACOSA",
      detalhamento: "O cliente pediu\najuste",
      acoesImediatas: "Supervisor envolvido",
      valorLoss: formatarValorLossNc("0"),
      ajusteFinanceiro: "Não",
    });
  });
  it("formata loss numérico em BRL e preserva texto em outra moeda", () => {
    expect(formatarValorLossNc("2830").replace(/\s/g, " ")).toBe("R$ 2.830,00");
    expect(formatarValorLossNc("USD 500,00")).toBe("USD 500,00");
    expect(formatarValorLossNc("", 1698).replace(/\s/g, " ")).toBe("R$ 1.698,00");
    expect(campoNcPreenchido("")).toBe(false);
    expect(campoNcPreenchido("-")).toBe(false);
    expect(campoNcPreenchido(null)).toBe(false);
    expect(campoNcPreenchido(0)).toBe(true);
    expect(textoNc("A<br>B")).toBe("A\nB");
  });
  it("só considera lookups das pendências visíveis", () => {
    expect([...lookupIdsNc([{ ncLookupId: "9" }, { ncLookupId: "" }, { ncLookupId: "9" }])]).toEqual(["9"]);
  });
});
