import { describe, expect, it } from "vitest";
import {
  agendamentoDoItem,
  anexoDoItem,
  camposDaPresenca,
  camposDoAgendamento,
  camposDoTreinamento,
  classificacaoDoSharePoint,
  classificacaoParaSharePoint,
  codigoDaTurma,
  comIdsDefinitivos,
  diferencaDeCampos,
  formatoDoSharePoint,
  montarTurmas,
  normalizarStatusLista,
  presencaDoItem,
  semVazios,
  treinamentoDoItem,
  type PessoaSp,
} from "@/lib/treinamentos-sharepoint.rules";
import { CAMPOS_CONTROLE_FLUXO } from "@/lib/treinamentos-types";

const usuarios = new Map<string, PessoaSp>([
  ["117", { email: "eloah.cruz@cronoslogistics.com.br", nome: "Eloah Cruz" }],
  ["143", { email: "lider@cronoslogistics.com.br", nome: "Líder" }],
  ["184", { email: "autor@cronoslogistics.com.br", nome: "Autor" }],
]);
const ids = new Map([...usuarios].map(([id, p]) => [p.email, Number(id)]));
const resolver = { idUsuario: (email: string) => ids.get(email), idSala: (nome: string) => (nome === "Auditório" ? 1 : undefined) };
const salas = new Map([["1", "Auditório"]]);

const item02 = {
  id: "24",
  fields: {
    Title: "NC 154/26", TreinamentoLookupId: "12", DataSugerida: "2026-07-08T19:20:00Z",
    Turma1: [{ LookupId: 117, LookupValue: "Eloah Cruz - Cronos Logistics", Email: "Eloah.Cruz@cronoslogistics.com.br" }],
    Aprovado: "Aprovado", StatusdoTreinamento: "Finalizado", Online_x003f_: "Não", Respons_x00e1_velpeloTreinamentoLookupId: "143",
    Cason_x00e3_osejaonline_x002c_emLookupId: "1", Created: "2026-07-01T12:00:00Z",
  },
};
const treinamento = { formato: "Presencial" as const, duracaoHoras: 1.5 };

describe("listas do SharePoint → portal", () => {
  it("converte as classificações e os formatos antigos da lista 01", () => {
    expect(classificacaoDoSharePoint("Treinamento (entre setores)")).toBe("Treinamento Interno (entre setores)");
    expect(classificacaoDoSharePoint("Treinamento (intrassetores)")).toBe("Intradepartamental");
    expect(classificacaoDoSharePoint("Onboarding")).toBe("Onboarding");
    expect(classificacaoParaSharePoint("Campanhas")).toBe("Treinamento sobre Campanhas/ Programas Corporativos");
    expect(classificacaoParaSharePoint("Onboarding")).toBe("Onboarding");
    expect(formatoDoSharePoint("Híbrido - Assíncrono")).toBe("Híbrido");
    expect(formatoDoSharePoint("Online")).toBe("Online (Teams)");
  });

  it("lê o cadastro com o autor como responsável e o complemento do portal por cima", () => {
    const item = { id: "8", fields: { Title: "Dados", TempodeDura_x00e7__x00e3_o: 1, Classifica_x00e7__x00e3_o: "Pós Graduação/ Especialização", Formato: "Online", Status: "Reprovado", AuthorLookupId: "184", Created: "2026-06-30T12:44:13Z" } };
    expect(treinamentoDoItem(item, usuarios)).toMatchObject({ id: "8", classificacao: "Pós-graduação / Especialização", formato: "Online (Teams)", status: "Reprovado", responsavelEmail: "autor@cronoslogistics.com.br", setor: "Geral" });
    expect(treinamentoDoItem(item, usuarios, { responsavelEmail: "lider@cronoslogistics.com.br", setor: "Comercial" })).toMatchObject({ responsavelEmail: "lider@cronoslogistics.com.br", setor: "Comercial" });
  });

  it("lê e grava vários instrutores e os campos obrigatórios da lista 01 com as opções do SharePoint", () => {
    const item = {
      id: "9",
      fields: {
        Title: "NR-35", Classifica_x00e7__x00e3_o: "Treinamento Obrigatório (Normativo/Regulatório)", Formato: "Presencial", Status: "Pendente", AuthorLookupId: "184",
        Externo_x002f_Interno: "Externo", InstrutorExterno: "consultor@seguranca.com.br;outra@seguranca.com.br",
        Instrutor_x0020_interno: [{ LookupId: 117, LookupValue: "Eloah Cruz" }, { LookupId: 143, LookupValue: "Líder" }],
        ResultadoEsperado: "Trabalho em altura seguro.", Local_x002f_Institui_x00e7__x00e: "Cronos Logistics", LocaldeRealiza_x00e7__x00e3_o: "Itajaí",
        Qualametodologiaqueser_x00e1_uti: "Ambas", Otreinamentopossuipr_x00e9__x002: "Sim", Seotreinamentopossuipr_x00e9__x0: "ASO em dia",
        NecessitaAn_x00e1_lisedeConhecim: "Sim", NecessitaReciclagem_x003f_: "Sim", Prazodereciclagem: 24,
      },
    };
    const t = treinamentoDoItem(item, usuarios);
    expect(t).toMatchObject({
      classificacao: "Treinamento Obrigatório (Normativo/Regulatório)", instrutorExterno: true, instrutorEmail: "eloah.cruz@cronoslogistics.com.br",
      instrutoresExternos: ["consultor@seguranca.com.br", "outra@seguranca.com.br"],
      detalhes: { resultadoEsperado: "Trabalho em altura seguro.", metodologia: "Ambas", preRequisitos: "ASO em dia", analiseConhecimento: "Sim", prazoReciclagem: 24 },
    });
    expect(t.instrutoresInternos?.map((i) => i.nome)).toEqual(["Eloah Cruz", "Líder"]);
    expect(camposDoTreinamento(t, resolver.idUsuario)).toMatchObject({
      Classifica_x00e7__x00e3_o: "Treinamento Obrigatório (Normativo/Regulatório)", Externo_x002f_Interno: "Externo",
      InstrutorExterno: "consultor@seguranca.com.br;outra@seguranca.com.br", Instrutor_x0020_internoLookupId: [117, 143],
      Qualametodologiaqueser_x00e1_uti: "Ambas", Otreinamentopossuipr_x00e9__x002: "Sim", Seotreinamentopossuipr_x00e9__x0: "ASO em dia",
      NecessitaAn_x00e1_lisedeConhecim: "Sim", NecessitaReciclagem_x003f_: "Sim", Prazodereciclagem: 24,
    });
    expect(camposDoTreinamento({ ...t, detalhes: { ...t.detalhes!, preRequisitos: null, prazoReciclagem: null } }, resolver.idUsuario)).toMatchObject({
      Otreinamentopossuipr_x00e9__x002: "Não", Seotreinamentopossuipr_x00e9__x0: "", NecessitaReciclagem_x003f_: "Não", Prazodereciclagem: null,
    });
  });

  it("monta a turma com fim pela duração, sala e responsável", () => {
    const ag = agendamentoDoItem(item02, usuarios, treinamento, salas, undefined);
    expect(ag).toMatchObject({ id: "24", treinamentoId: "12", origem: "SharePoint", statusAprovacao: "Aprovado", situacao: "Finalizado", responsavelEmail: "lider@cronoslogistics.com.br" });
    expect(agendamentoDoItem({ ...item02, fields: { ...item02.fields, E_x002d_mailInstrutor: "Eloah.Cruz@cronoslogistics.com.br; consultor@seguranca.com.br" } }, usuarios, treinamento, salas, undefined).emailsInstrutor)
      .toEqual(["eloah.cruz@cronoslogistics.com.br", "consultor@seguranca.com.br"]);
    expect(ag.turmas).toEqual([{ codigo: "T1", inicioUtc: "2026-07-08T19:20:00.000Z", fimUtc: "2026-07-08T20:50:00.000Z", sala: "Auditório", salaId: "1", modalidadeTeams: "nao", participantesEmails: ["eloah.cruz@cronoslogistics.com.br"] }]);
    const comFim = agendamentoDoItem(item02, usuarios, treinamento, salas, { fins: { T1: "2026-07-08T21:00:00.000Z" } });
    expect(comFim.origem).toBe("Portal");
    expect(comFim.turmas[0]?.fimUtc).toBe("2026-07-08T21:00:00.000Z");
  });

  it("cadastro presencial agendado como só online vira turma Online (Teams)", () => {
    const ag = agendamentoDoItem({ ...item02, fields: { ...item02.fields, Online_x003f_: "Só online" } }, usuarios, treinamento, salas, undefined);
    expect(ag).toMatchObject({ formato: "Online (Teams)", turmas: [{ modalidadeTeams: "online" }] });
  });

  it("trata a linha de presença antiga contabilizada como validada e usa sempre o ID do agendamento", () => {
    const linha = { id: "232", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "117", Presen_x00e7_a: "Compareceu", Turma: "T1", Contabilizado: true } };
    expect(presencaDoItem(linha, usuarios, new Set())).toMatchObject({ agendamentoId: "24", turmaId: "24-T1", participanteEmail: "eloah.cruz@cronoslogistics.com.br", marcadoPeloResponsavel: true, validadoPelaGp: true, respostaParticipante: "Sem resposta" });
    const nova = { id: "900", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "117", Presen_x00e7_a: "Pendente", Turma: "T2", Marcadopelorespons_x00e1_vel: true, Respostadoparticipante: "Não", ValidadopelaGest_x00e3_odePessoa: false } };
    expect(presencaDoItem(nova, usuarios, new Set())).toMatchObject({ turmaId: "24-T2", marcadoPeloResponsavel: true, respostaParticipante: "Nao", validadoPelaGp: false });
    expect(presencaDoItem({ id: "1", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "999" } }, usuarios, new Set())).toBeNull();
  });

  it("só pede avaliação de turmas validadas pela GP no portal e ainda não avaliadas", () => {
    const antiga = { id: "232", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "117", Presen_x00e7_a: "Compareceu", Turma: "T1", Contabilizado: true } };
    expect(presencaDoItem(antiga, usuarios, new Set())?.avaliacaoRespondida).toBe(true);
    const validada = { id: "901", fields: { ...antiga.fields, ValidadopelaGest_x00e3_odePessoa: true } };
    expect(presencaDoItem(validada, usuarios, new Set())?.avaliacaoRespondida).toBe(false);
    expect(presencaDoItem(validada, usuarios, new Set(["24|T1|eloah.cruz@cronoslogistics.com.br"]))?.avaliacaoRespondida).toBe(true);
  });

  it("finaliza as turmas derivadas quando a lista 02 já diz Finalizado e respeita a turma gravada pelo portal", () => {
    const ag = agendamentoDoItem(item02, usuarios, treinamento, salas, undefined);
    const derivadas = montarTurmas({ agendamentos: [ag], links: { "24": { T1: "https://teams.microsoft.com/x" } }, gravadas: [], diretorio: [] });
    expect(derivadas).toHaveLength(1);
    expect(derivadas[0]).toMatchObject({ id: "24-T1", statusLista: "Finalizado", linkReuniaoTeams: "https://teams.microsoft.com/x" });
    const aberto = { ...ag, situacao: "Agendado" as const };
    const gravada = { ...derivadas[0]!, statusLista: "Aguardando GP" as const, observacaoResponsavel: "ok" };
    expect(montarTurmas({ agendamentos: [aberto], links: {}, gravadas: [gravada], diretorio: [] })[0]).toMatchObject({ statusLista: "Aguardando GP", observacaoResponsavel: "ok" });
    const gravadaPresencial = { ...gravada, formato: "Presencial" as const };
    const online = { ...aberto, formato: "Online (Teams)" as const, turmas: [{ ...aberto.turmas[0]!, modalidadeTeams: "online" as const, sala: "Online – Microsoft Teams" }] };
    expect(montarTurmas({ agendamentos: [online], links: {}, gravadas: [gravadaPresencial], diretorio: [] })[0]).toMatchObject({ formato: "Online (Teams)", sala: "Online – Microsoft Teams" });
    expect(montarTurmas({ agendamentos: [{ ...aberto, statusAprovacao: "Aguardando aprovação GP" }], links: {}, gravadas: [], diretorio: [] })).toEqual([]);
  });

  it("lê o item de Anexos - Treinamento: Turma 1 vira T1 e os nomes antigos de etapa são traduzidos", () => {
    const item = { id: "55", fields: { Solicita_x00e7__x00e3_odeTreinamLookupId: "24", Turma: "Turma 1", Status: "Aguardando participantes", PrazoParticipantes: "2026-07-09T23:59:00Z" } };
    expect(anexoDoItem(item)).toEqual({ id: "55", agendamentoId: "24", codigoTurma: "T1", status: "Aguardando participantes", prazoParticipantesUtc: "2026-07-09T23:59:00.000Z" });
    expect(anexoDoItem({ id: "56", fields: { Solicita_x00e7__x00e3_odeTreinamLookupId: "24", Turma: "T2", Status: "Aguardando GP" } })).toEqual({ id: "56", agendamentoId: "24", codigoTurma: "T2", status: "Aguardando GP" });
    expect(anexoDoItem({ id: "57", fields: { Turma: "Turma 1" } })).toBeNull();
    expect(anexoDoItem({ id: "58", fields: { Solicita_x00e7__x00e3_odeTreinamLookupId: "24", Turma: "Turma 9" } })).toBeNull();
    expect(codigoDaTurma(" turma 3 ")).toBe("T3");
    expect(normalizarStatusLista("Com a GP")).toBe("Aguardando GP");
    expect(normalizarStatusLista("Aguardando envio")).toBe("Aguardando conferência");
    expect(normalizarStatusLista("Finalizado")).toBe("Finalizado");
    expect(normalizarStatusLista("qualquer coisa")).toBe("Pendente");
  });

  it("a etapa e o prazo das assinaturas vêm do item mais recente de Anexos, nunca para vídeo aula", () => {
    const ag = { ...agendamentoDoItem(item02, usuarios, treinamento, salas, undefined), situacao: "Agendado" as const };
    const anexos = [
      { id: "10", agendamentoId: "24", codigoTurma: "T1" as const, status: "Aguardando responsável" as const },
      { id: "12", agendamentoId: "24", codigoTurma: "T1" as const, status: "Aguardando participantes" as const, prazoParticipantesUtc: "2026-07-09T23:59:00.000Z" },
    ];
    expect(montarTurmas({ agendamentos: [ag], links: {}, gravadas: [], diretorio: [], anexos })[0]).toMatchObject({
      anexoId: "12", statusLista: "Aguardando participantes", prazoConfirmacaoUtc: "2026-07-09T23:59:00.000Z",
    });
    const finalizadoNaLista02 = montarTurmas({ agendamentos: [{ ...ag, situacao: "Finalizado" }], links: {}, gravadas: [], diretorio: [], anexos: [anexos[0]!] })[0]!;
    expect(finalizadoNaLista02).toMatchObject({ anexoId: "10", statusLista: "Aguardando responsável" });
    const video = agendamentoDoItem(item02, usuarios, { formato: "Vídeo aula", duracaoHoras: 1 }, salas, undefined);
    expect(montarTurmas({ agendamentos: [{ ...video, situacao: "Agendado" }], links: {}, gravadas: [], diretorio: [], anexos })[0]?.anexoId).toBeUndefined();
  });
});

describe("portal → listas do SharePoint", () => {
  it("nunca grava os campos de controle dos fluxos", () => {
    const ag = agendamentoDoItem(item02, usuarios, treinamento, salas, undefined);
    const campos = Object.keys(camposDoAgendamento(ag, "NC", resolver).campos);
    const proibidos = ["CadastradoHist_x00f3_rico", "Conclus_x00e3_o", "LinkdaReuni_x00e3_o", "VideoEncerrado", "Contabilizado", "TotalPontua_x00e7__x00e3_o", ...CAMPOS_CONTROLE_FLUXO];
    expect(campos.filter((campo) => proibidos.includes(campo))).toEqual([]);
    const presenca = presencaDoItem({ id: "1", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "117" } }, usuarios, new Set())!;
    expect(Object.keys(camposDaPresenca(presenca)).sort()).toEqual(["Dataehoradaresposta", "Marcadopelorespons_x00e1_vel", "Presen_x00e7_a", "Respostadoparticipante", "ValidadopelaGest_x00e3_odePessoa"]);
  });

  it("na aprovação envia só o status, sem regravar participantes", () => {
    const ag = agendamentoDoItem({ ...item02, fields: { ...item02.fields, Aprovado: "Aguardando aprovação GP", StatusdoTreinamento: "Pendente" } }, usuarios, treinamento, salas, undefined);
    const antes = camposDoAgendamento(ag, "NC", resolver).campos;
    const depois = camposDoAgendamento({ ...ag, statusAprovacao: "Aprovado", situacao: "Agendado" }, "NC", resolver).campos;
    expect(diferencaDeCampos(antes, depois)).toEqual({ Aprovado: "Aprovado", StatusdoTreinamento: "Agendado" });
  });

  it("grava participantes como coleção de IDs e avisa quem não está na lista de usuários do site", () => {
    const ag = agendamentoDoItem(item02, usuarios, treinamento, salas, undefined);
    const { campos, semCadastro } = camposDoAgendamento({ ...ag, turmas: [{ ...ag.turmas[0]!, participantesEmails: ["eloah.cruz@cronoslogistics.com.br", "novo@cronoslogistics.com.br"] }] }, "NC", resolver);
    expect(campos["Turma1LookupId"]).toEqual([117]);
    expect(campos["Turma1LookupId@odata.type"]).toBe("Collection(Edm.Int32)");
    expect(campos["Cason_x00e3_osejaonline_x002c_emLookupId"]).toBe(1);
    expect(camposDoAgendamento({ ...ag, turmas: [{ ...ag.turmas[0]!, sala: "Sala sem cadastro", salaId: "8" }] }, "NC", resolver).campos["Cason_x00e3_osejaonline_x002c_emLookupId"]).toBe(8);
    expect(camposDoAgendamento({ ...ag, emailsInstrutor: ["eloah.cruz@cronoslogistics.com.br", "consultor@seguranca.com.br"] }, "NC", resolver).campos["E_x002d_mailInstrutor"])
      .toBe("eloah.cruz@cronoslogistics.com.br;consultor@seguranca.com.br");
    expect(semCadastro).toEqual(["novo@cronoslogistics.com.br"]);
    const criacao = semVazios(campos);
    expect(criacao["_x0032__x00aa_TurmaLookupId"]).toBeUndefined();
    expect(criacao["Turma1LookupId@odata.type"]).toBe("Collection(Edm.Int32)");
  });

  it("a decisão da GP sobre o cadastro altera só status e motivo", () => {
    const t = treinamentoDoItem({ id: "8", fields: { Title: "Dados", Status: "Pendente", AuthorLookupId: "184" } }, usuarios);
    const id = (email: string) => ids.get(email);
    expect(diferencaDeCampos(camposDoTreinamento(t, id), camposDoTreinamento({ ...t, status: "Reprovado", motivoReprovacao: "Falta conteúdo" }, id))).toEqual({ Status: "Reprovado", MotivodaReprova_x00e7__x00e3_o: "Falta conteúdo" });
  });

  it("usa o ID estável da turma nas turmas e presenças geradas", () => {
    const ag = agendamentoDoItem(item02, usuarios, treinamento, salas, undefined);
    const turma = montarTurmas({ agendamentos: [ag], links: {}, gravadas: [], diretorio: [] })[0]!;
    const presenca = presencaDoItem({ id: "1", fields: { TreinamentoLookupId: "24", ProfissionalLookupId: "117" } }, usuarios, new Set())!;
    const final = comIdsDefinitivos({ turmas: [{ ...turma, id: "tur-x" }], presencas: [{ ...presenca, turmaId: "tur-x" }] });
    expect(final.turmas[0]?.id).toBe("24-T1");
    expect(final.presencas[0]?.turmaId).toBe("24-T1");
  });
});
