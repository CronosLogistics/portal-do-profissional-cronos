import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import type { DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import {
  avaliarEdicaoAgendamento,
  buscarPessoas,
  duracaoDaTurmaHoras,
  formularioDoAgendamento,
  gerarTurmasEPresencas,
  montarAgendamento,
  montarNovoTreinamento,
  OPCOES_CLASSIFICACAO_CADASTRO,
  resolverInstrutores,
  treinamentosAgendaveis,
  type FormularioAgendamento,
  type FormularioCadastro,
} from "@/lib/treinamentos-cadastro.rules";
import { brasiliaParaUtc, fimDoDiaBrasiliaUtc, parseDuracaoHoras, utcParaCamposBrasilia } from "@/lib/treinamentos-formato";
import { calcularPrazoEfetivoTurmaUtc } from "@/lib/treinamentos.rules";
import type { PerfilTreinamento } from "@/lib/treinamentos-types";

const AGORA = AGORA_REFERENCIA_UTC;
const DIRETORIO = Object.values(PESSOAS);
const NOMES = Object.fromEntries(DIRETORIO.map((pessoa) => [pessoa.email.toLowerCase(), pessoa.nome]));
const DADOS: DadosTreinamentos = {
  treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS,
  avaliacoes: AVALIACOES, pontuacoes: PONTUACOES, nomes: NOMES,
};
const SEM_PAPEL: PerfilTreinamento = { lider: false, gestaoPessoas: false, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const LIDER: PerfilTreinamento = { ...SEM_PAPEL, lider: true };
const RESPONSAVEL: PerfilTreinamento = { ...SEM_PAPEL, responsavelEmAlgum: true };
const GP: PerfilTreinamento = { ...SEM_PAPEL, gestaoPessoas: true };

let contador = 0;
const novoId = (prefixo: string) => `${prefixo}-teste-${++contador}`;

describe("formulário: data, hora e duração", () => {
  it("converte Brasília em UTC e volta", () => {
    expect(brasiliaParaUtc("2026-12-10", "09:00")).toBe("2026-12-10T12:00:00.000Z");
    expect(brasiliaParaUtc("2026-12-10", "22:30")).toBe("2026-12-11T01:30:00.000Z");
    expect(utcParaCamposBrasilia("2026-12-11T01:30:00.000Z")).toEqual({ data: "2026-12-10", hora: "22:30" });
    expect(fimDoDiaBrasiliaUtc("2026-12-12")).toBe("2026-12-13T02:59:00.000Z");
  });

  it("rejeita datas e horas inválidas", () => {
    expect(brasiliaParaUtc("2026-02-31", "09:00")).toBeNull();
    expect(brasiliaParaUtc("2026-12-10", "25:00")).toBeNull();
    expect(brasiliaParaUtc("10/12/2026", "09:00")).toBeNull();
    expect(brasiliaParaUtc("", "")).toBeNull();
  });

  it("entende a duração como o responsável digita", () => {
    expect(parseDuracaoHoras("2")).toBe(2);
    expect(parseDuracaoHoras("2h")).toBe(2);
    expect(parseDuracaoHoras("2h30")).toBe(2.5);
    expect(parseDuracaoHoras("1,5")).toBe(1.5);
    expect(parseDuracaoHoras("40min")).toBe(0.67);
    expect(parseDuracaoHoras("1h 20min")).toBe(1.33);
    expect(parseDuracaoHoras("")).toBeNull();
    expect(parseDuracaoHoras("0")).toBeNull();
    expect(parseDuracaoHoras("abc")).toBeNull();
    expect(parseDuracaoHoras("48")).toBeNull();
  });
});

describe("instrutores e busca de pessoas", () => {
  const resolver = (tipo: string, internos: string[], externos = "") => resolverInstrutores({ tipo, internos, externos }, DIRETORIO);

  it("vários internos vêm da lista de profissionais, sem repetir; e-mail desconhecido é recusado no campo", () => {
    expect(resolver("Interno", [" FABIO.NUNES@cronoslogistics.com.br ", PESSOAS.ana.email, PESSOAS.fabio.email])).toEqual({
      internos: [{ email: PESSOAS.fabio.email, nome: "Fábio Nunes" }, { email: PESSOAS.ana.email, nome: "Ana Souza" }],
      externos: [],
      externo: false,
    });
    expect(resolver("Interno", ["ninguem@cronoslogistics.com.br"])).toMatchObject({ porCampo: { instrutoresInternos: expect.stringContaining("não está na lista") } });
    expect(resolver("Interno", [])).toMatchObject({ porCampo: { instrutoresInternos: expect.stringContaining("pelo menos um") } });
  });

  it("externos são e-mails separados por ponto e vírgula; inválido ou da Cronos é recusado no campo", () => {
    expect(resolver("Externo", [], " Maria@Consultoria.com.br ;joao@escola.org; maria@consultoria.com.br ")).toEqual({
      internos: [], externos: ["maria@consultoria.com.br", "joao@escola.org"], externo: true,
    });
    expect(resolver("Externo", [], "maria@consultoria.com.br, joao@escola.org")).toMatchObject({ porCampo: { instrutoresExternos: expect.stringContaining("ponto e vírgula") } });
    expect(resolver("Externo", [], PESSOAS.fabio.email)).toMatchObject({ porCampo: { instrutoresExternos: expect.stringContaining("é da Cronos") } });
    expect(resolver("Externo", [])).toMatchObject({ porCampo: { instrutoresExternos: expect.stringContaining("pelo menos um") } });
    expect(resolver("Talvez", [PESSOAS.fabio.email])).toHaveProperty("porCampo.tipoInstrutor");
  });

  it("externo pode ter também instrutores da Cronos", () => {
    expect(resolver("Externo", [PESSOAS.fabio.email], "maria@consultoria.com.br")).toMatchObject({ internos: [{ nome: "Fábio Nunes" }], externos: ["maria@consultoria.com.br"], externo: true });
  });

  it("busca por nome, e-mail ou departamento, sem acento, sem repetir quem já entrou nem externos", () => {
    expect(buscarPessoas(DIRETORIO, "fabio").map((p) => p.nome)).toEqual(["Fábio Nunes"]);
    expect(buscarPessoas(DIRETORIO, "operacoes").map((p) => p.nome)).toEqual(["Ana Souza", "Diego Rocha", "Helena Costa"]);
    expect(buscarPessoas(DIRETORIO, "operacoes", [PESSOAS.ana.email]).map((p) => p.nome)).not.toContain("Ana Souza");
    expect(buscarPessoas(DIRETORIO, "a")).toEqual([]);
    expect(buscarPessoas(DIRETORIO, "ricardo")).toEqual([]);
  });
});

describe("T7 · Cadastro de treinamento", () => {
  const base: FormularioCadastro = {
    titulo: "Negociação",
    classificacao: "Intradepartamental",
    formato: "Presencial",
    duracao: "2h30",
    tipoInstrutor: "Interno",
    instrutoresInternos: [PESSOAS.fabio.email, PESSOAS.ana.email],
    instrutoresExternos: "",
    objetivo: "Negociar melhor.",
    conteudoProgramatico: "Preparação; argumentos; fechamento.",
    resultadoEsperado: "Acordos melhores com fornecedores.",
    localInstituicao: "Cronos Logistics",
    localRealizacao: "Itajaí",
    metodologia: "Ativas",
    possuiPreRequisito: "Não",
    preRequisitos: "",
    analiseConhecimento: "Pendente de validação",
    necessitaReciclagem: "Não",
    prazoReciclagem: "",
    linkVideoValidacao: "",
    materialApoioUrl: "",
  };
  const montar = (formulario: FormularioCadastro) =>
    montarNovoTreinamento({ formulario, id: "trn-novo", responsavelEmail: PESSOAS.helena.email.toUpperCase(), setor: "Operações", agoraUtc: AGORA, diretorio: DIRETORIO });

  it("cria pendente, com o solicitante como responsável, vários instrutores e os detalhes do SharePoint", () => {
    const r = montar(base);
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.treinamento).toMatchObject({
      id: "trn-novo", titulo: "Negociação", status: "Pendente", duracaoHoras: 2.5, setor: "Operações",
      responsavelEmail: PESSOAS.helena.email, instrutorNome: "Fábio Nunes e Ana Souza", instrutorEmail: PESSOAS.fabio.email,
      instrutorExterno: false, instrutoresExternos: [], criadoEmUtc: AGORA,
      detalhes: {
        resultadoEsperado: "Acordos melhores com fornecedores.", localInstituicao: "Cronos Logistics", localRealizacao: "Itajaí",
        metodologia: "Ativas", preRequisitos: null, analiseConhecimento: "Pendente de validação", prazoReciclagem: null,
      },
    });
    expect(r.treinamento.instrutoresInternos?.map((i) => i.nome)).toEqual(["Fábio Nunes", "Ana Souza"]);
    expect(r.treinamento).not.toHaveProperty("linkVideoValidacao");
  });

  it("aceita todas as classificações do SharePoint, inclusive Obrigatório e ANT", () => {
    for (const { valor } of OPCOES_CLASSIFICACAO_CADASTRO) expect(montar({ ...base, classificacao: valor })).toHaveProperty("treinamento.classificacao", valor);
    expect(montar({ ...base, classificacao: "Onboarding" })).toHaveProperty("porCampo.classificacao");
  });

  it("externo com vários e-mails", () => {
    const r = montar({ ...base, tipoInstrutor: "Externo", instrutoresInternos: [], instrutoresExternos: "maria@consultoria.com.br; joao@escola.org" });
    expect(r).toMatchObject({ treinamento: { instrutorExterno: true, instrutorEmail: "maria@consultoria.com.br", instrutorNome: "maria@consultoria.com.br e joao@escola.org" } });
  });

  it("pré-requisito e reciclagem só exigem o complemento quando marcados como Sim", () => {
    expect(montar({ ...base, possuiPreRequisito: "Sim" })).toHaveProperty("porCampo.preRequisitos");
    expect(montar({ ...base, possuiPreRequisito: "Sim", preRequisitos: "Excel básico" })).toHaveProperty("treinamento.detalhes.preRequisitos", "Excel básico");
    expect(montar({ ...base, necessitaReciclagem: "Sim", prazoReciclagem: "0" })).toHaveProperty("porCampo.prazoReciclagem");
    expect(montar({ ...base, necessitaReciclagem: "Sim", prazoReciclagem: "12" })).toHaveProperty("treinamento.detalhes.prazoReciclagem", 12);
    expect(montar({ ...base, prazoReciclagem: "abc" })).toHaveProperty("treinamento.detalhes.prazoReciclagem", null);
  });

  it("vídeo aula exige link https; com link, ele vai no cadastro; material de apoio opcional também precisa ser https", () => {
    expect(montar({ ...base, formato: "Vídeo aula" })).toMatchObject({ porCampo: { linkVideoValidacao: "Vídeo aula exige o link do vídeo." } });
    expect(montar({ ...base, formato: "Vídeo aula", linkVideoValidacao: "http://inseguro.com/v" })).toHaveProperty("porCampo.linkVideoValidacao");
    const ok = montar({ ...base, formato: "Vídeo aula", linkVideoValidacao: "https://sp.example.com/video", materialApoioUrl: "https://sp.example.com/pdf" });
    expect(ok).toMatchObject({ treinamento: { linkVideoValidacao: "https://sp.example.com/video", materialApoioUrl: "https://sp.example.com/pdf" } });
    expect(montar({ ...base, materialApoioUrl: "javascript:alert(1)" })).toHaveProperty("porCampo.materialApoioUrl");
  });

  it("aponta cada erro no seu campo e também na lista geral", () => {
    const r = montar({ ...base, titulo: "  ", objetivo: "", duracao: "muito", formato: "Cursinho", metodologia: "", resultadoEsperado: "" });
    expect(r).toMatchObject({
      erros: expect.arrayContaining(["Informe o nome do treinamento.", "Descreva o objetivo do treinamento.", "Escolha a metodologia."]),
      porCampo: { titulo: expect.any(String), objetivo: expect.any(String), duracao: expect.any(String), formato: expect.any(String), metodologia: expect.any(String), resultadoEsperado: expect.any(String) },
    });
    expect(montar({ ...base, objetivo: "x".repeat(2001) })).toHaveProperty("porCampo.objetivo");
  });
});

describe("T8 · Agendamento", () => {
  const excel = TREINAMENTOS.find((t) => t.id === "trn-001")!;
  const lgpd = TREINAMENTOS.find((t) => t.id === "trn-003")!;
  const video = TREINAMENTOS.find((t) => t.id === "trn-004")!;
  const turma = (sobrescrever: Partial<FormularioAgendamento["turmas"][number]> = {}) => ({
    data: "2026-12-20", inicio: "13:00", fim: "15:00", sala: "Sala de Treinamento", participantes: [PESSOAS.ana.email, PESSOAS.bruno.email], ...sobrescrever,
  });
  const montar = (formulario: FormularioAgendamento, treinamento = excel, existente?: (typeof AGENDAMENTOS)[number]) =>
    montarAgendamento({ formulario, treinamento, responsavelEmail: PESSOAS.helena.email, ...(existente ? { existente } : {}), diretorio: DIRETORIO, agoraUtc: AGORA, novoId });
  const form = (turmas = [turma()]): FormularioAgendamento => ({
    treinamentoId: excel.id, turmas, modalidade: "nao", mensagemVideoAula: "", prazoVideoData: "", todaEmpresa: false,
    analiseConhecimento: "Não", necessitaReciclagem: "Não", dataReciclagem: "", departamentosIds: [],
  });

  it("agenda pendente de aprovação da GP, com turmas T1..Tn nas datas de Brasília", () => {
    const r = montar(form([turma(), turma({ data: "2026-12-22", participantes: [PESSOAS.carla.email] })]));
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento).toMatchObject({ treinamentoId: "trn-001", origem: "Portal", formato: "Presencial", statusAprovacao: "Aguardando aprovação GP", situacao: "Pendente", responsavelEmail: PESSOAS.helena.email, emailsInstrutor: [PESSOAS.fabio.email] });
    expect(r.agendamento.turmas.map((t) => [t.codigo, t.inicioUtc, t.fimUtc, t.sala, t.modalidadeTeams])).toEqual([
      ["T1", "2026-12-20T16:00:00.000Z", "2026-12-20T18:00:00.000Z", "Sala de Treinamento", "nao"],
      ["T2", "2026-12-22T16:00:00.000Z", "2026-12-22T18:00:00.000Z", "Sala de Treinamento", "nao"],
    ]);
  });

  it("agendamento devolvido pela GP volta para a fila ao ser reenviado, sem o motivo antigo", () => {
    const devolvido = { ...AGENDAMENTOS.find((a) => a.id === "agd-009")!, statusAprovacao: "Pendente" as const, motivoReprovacaoOuCancelamento: "Troque a sala." };
    const r = montar({ ...form([turma()]), treinamentoId: "trn-002" }, TREINAMENTOS.find((t) => t.id === "trn-002")!, devolvido);
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento).toMatchObject({ id: "agd-009", statusAprovacao: "Aguardando aprovação GP", emailsInstrutor: [PESSOAS.juliana.email] });
    expect(r.agendamento).not.toHaveProperty("motivoReprovacaoOuCancelamento");
  });

  it("só online usa a sala Online – Microsoft Teams; presencial + Teams exige sala; a modalidade é obrigatória", () => {
    const online = montar({ ...form([turma({ sala: "Sala qualquer" })]), treinamentoId: lgpd.id, modalidade: "online" }, lgpd);
    if ("erros" in online) throw new Error(online.erros.join(" "));
    expect(online.agendamento).toMatchObject({ formato: "Online (Teams)" });
    expect(online.agendamento.turmas[0]).toMatchObject({ modalidadeTeams: "online", sala: "Online – Microsoft Teams" });
    const presencialOnline = montar({ ...form([turma({ sala: "Sala qualquer" })]), modalidade: "online" }, excel);
    if ("erros" in presencialOnline) throw new Error(presencialOnline.erros.join(" "));
    expect(presencialOnline.agendamento).toMatchObject({ formato: "Online (Teams)" });
    expect(montar({ ...form(), modalidade: "hibrido" })).toHaveProperty("agendamento.turmas.0.modalidadeTeams", "hibrido");
    expect(montar({ ...form([turma({ sala: "" })]), modalidade: "hibrido" })).toMatchObject({ erros: [expect.stringContaining("sala")] });
    expect(montar({ ...form(), modalidade: "" })).toHaveProperty("erros");
  });

  it("cada turma mantém o código gravado: remover a T1 não move a T2; turma nova pega o código livre", () => {
    const existente = AGENDAMENTOS.find((a) => a.id === "agd-001")!;
    const r = montar(form([turma({ codigo: "T2", participantes: [PESSOAS.ana.email] }), turma({ data: "2026-12-22", participantes: [PESSOAS.carla.email] })]), excel, existente);
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento.turmas.map((t) => [t.codigo, t.participantesEmails])).toEqual([
      ["T1", [PESSOAS.carla.email]],
      ["T2", [PESSOAS.ana.email]],
    ]);
    const sem = montar(form([turma({ codigo: "T2" })]));
    expect(sem).toHaveProperty("agendamento.turmas.0.codigo", "T1");
  });

  it("grava análise, reciclagem e departamentos conferidos na lista", () => {
    const departamentos = [{ id: "7", nome: "Operações" }];
    const montarCom = (f: FormularioAgendamento) =>
      montarAgendamento({ formulario: f, treinamento: excel, responsavelEmail: PESSOAS.helena.email, diretorio: DIRETORIO, departamentos, agoraUtc: AGORA, novoId });
    const r = montarCom({ ...form(), analiseConhecimento: "Sim", necessitaReciclagem: "Sim", dataReciclagem: "2027-12-01", departamentosIds: ["7"] });
    expect(r).toMatchObject({ agendamento: { detalhes: { analiseConhecimento: true, reciclagemPrevistaUtc: "2027-12-01T15:00:00.000Z", departamentosIds: ["7"], todaEmpresa: false } } });
    expect(montarCom({ ...form(), necessitaReciclagem: "Sim" })).toMatchObject({ erros: [expect.stringContaining("reciclagem")] });
    expect(montarCom({ ...form(), departamentosIds: ["99"] })).toMatchObject({ erros: ["Escolha os departamentos na lista."] });
  });

  it("duração da turma é fim menos início", () => {
    expect(duracaoDaTurmaHoras("08:00", "10:00")).toBe(2);
    expect(duracaoDaTurmaHoras("13:00", "14:20")).toBe(1.33);
    expect(duracaoDaTurmaHoras("10:00", "08:00")).toBeNull();
    expect(duracaoDaTurmaHoras("", "10:00")).toBeNull();
  });

  it("recusa data passada, fim antes do início, sem sala, sem participantes, horário inválido e mais de 5 turmas", () => {
    expect(montar(form([turma({ data: "2026-12-01" })]))).toMatchObject({ erros: [expect.stringContaining("no futuro")] });
    expect(montar(form([turma({ inicio: "15:00", fim: "13:00" })]))).toMatchObject({ erros: [expect.stringContaining("fim")] });
    expect(montar(form([turma({ sala: " " })]))).toMatchObject({ erros: [expect.stringContaining("sala")] });
    expect(montarAgendamento({ formulario: form([turma({ sala: "Sala inventada" })]), treinamento: excel, responsavelEmail: PESSOAS.helena.email, diretorio: DIRETORIO, salas: [{ id: "4", nome: "Auditório" }], agoraUtc: AGORA, novoId })).toMatchObject({ erros: [expect.stringContaining("Lista de Salas")] });
    const comSala = montarAgendamento({ formulario: form([turma({ sala: "4" })]), treinamento: excel, responsavelEmail: PESSOAS.helena.email, diretorio: DIRETORIO, salas: [{ id: "4", nome: "Auditório" }], agoraUtc: AGORA, novoId });
    if ("erros" in comSala) throw new Error(comSala.erros.join(" "));
    expect(comSala.agendamento.turmas[0]).toMatchObject({ sala: "Auditório", salaId: "4" });
    expect(montar(form([turma({ participantes: [] })]))).toMatchObject({ erros: [expect.stringContaining("participante")] });
    expect(montar(form([turma({ inicio: "" })]))).toMatchObject({ erros: [expect.stringContaining("T1")] });
    expect(montar(form(Array.from({ length: 6 }, () => turma())))).toMatchObject({ erros: [expect.stringContaining("no máximo 5")] });
  });

  it("cada pessoa participa de uma turma só e precisa estar na lista de profissionais", () => {
    const duplicada = montar(form([turma(), turma({ data: "2026-12-22" })]));
    expect(duplicada).toMatchObject({ erros: [expect.stringContaining("Ana Souza está em T1 e em T2"), expect.stringContaining("Bruno Lima está em T1 e em T2")] });
    expect(montar(form([turma({ participantes: ["fantasma@cronoslogistics.com.br"] })]))).toMatchObject({ erros: [expect.stringContaining("não está na lista")] });
    expect(montar(form([turma({ participantes: [PESSOAS.ricardo.email] })]))).toHaveProperty("erros");
  });

  it("e-mails repetidos na mesma turma contam uma vez", () => {
    const r = montar(form([turma({ participantes: [PESSOAS.ana.email, PESSOAS.ana.email.toUpperCase()] })]));
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento.turmas[0]!.participantesEmails).toEqual([PESSOAS.ana.email]);
  });

  it("vídeo aula: uma turma, link do cadastro, mensagem opcional, toda a empresa e prazo no fim do dia", () => {
    const formulario: FormularioAgendamento = { ...form([turma({ data: "", inicio: "", fim: "", sala: "" })]), treinamentoId: video.id, mensagemVideoAula: "Assista até sexta", prazoVideoData: "2026-12-20" };
    const r = montar(formulario, video);
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento).toMatchObject({ formato: "Vídeo aula", mensagemVideoAula: "Assista até sexta", prazoVideoAulaUtc: "2026-12-21T02:59:00.000Z" });
    expect(r.agendamento.turmas).toHaveLength(1);
    expect(montar({ ...formulario, mensagemVideoAula: " " }, video)).toHaveProperty("agendamento");
    expect(montar({ ...formulario, todaEmpresa: true }, video)).toMatchObject({ agendamento: { turmas: [{ participantesEmails: [] }], detalhes: { todaEmpresa: true } } });
    expect(montar({ ...formulario, turmas: [turma({ participantes: [] })] }, video)).toHaveProperty("erros");
    const { linkVideoValidacao: _semLink, ...videoSemLink } = video;
    expect(montar(formulario, videoSemLink)).toMatchObject({ erros: [expect.stringContaining("link do vídeo")] });
    expect(montar({ ...formulario, prazoVideoData: "2026-12-01" }, video)).toHaveProperty("erros");
    expect(montar({ ...formulario, turmas: [turma(), turma()] }, video)).toHaveProperty("erros");
    expect(montar({ ...formulario, prazoVideoData: "xx" }, video)).toHaveProperty("erros");
  });

  it("editar mantém identificador, responsável, status e criação; não troca o treinamento", () => {
    const existente = AGENDAMENTOS.find((a) => a.id === "agd-009")!;
    const r = montar({ ...form([turma({ participantes: [PESSOAS.ana.email] })]), treinamentoId: existente.treinamentoId }, TREINAMENTOS.find((t) => t.id === existente.treinamentoId)!, existente);
    if ("erros" in r) throw new Error(r.erros.join(" "));
    expect(r.agendamento).toMatchObject({ id: "agd-009", responsavelEmail: existente.responsavelEmail, statusAprovacao: "Aguardando aprovação GP", criadoEmUtc: existente.criadoEmUtc });
    expect(montar(form(), excel, existente)).toHaveProperty("erros");
  });

  it("o formulário de edição devolve data, horas e participantes de Brasília", () => {
    const ui = formularioDoAgendamento(AGENDAMENTOS.find((a) => a.id === "agd-002")!, DIRETORIO);
    expect(ui.turmas[0]).toMatchObject({ data: "2026-12-10", inicio: "09:00", fim: "11:00", sala: "Sala de Reuniões 1" });
    expect(ui.turmas[0]!.participantes.map((p) => p.nome)).toEqual(["Ana Souza", "Carla Mendes", "Diego Rocha"]);
  });
});

describe("Quem agenda e quem edita", () => {
  it("líder, GP e admin agendam qualquer treinamento aprovado; o responsável só os seus; certificação nunca", () => {
    expect(treinamentosAgendaveis(DADOS, LIDER, PESSOAS.bruno.email).map((o) => o.id)).toEqual(
      TREINAMENTOS.filter((t) => t.status === "Aprovado").map((t) => t.id).sort((a, b) => TREINAMENTOS.find((t) => t.id === a)!.titulo.localeCompare(TREINAMENTOS.find((t) => t.id === b)!.titulo, "pt-BR")),
    );
    expect(treinamentosAgendaveis(DADOS, RESPONSAVEL, PESSOAS.helena.email).map((o) => o.titulo)).toEqual(["Excel Avançado", "Liderança Situacional", "Procedimento de Expedição"]);
    expect(treinamentosAgendaveis(DADOS, SEM_PAPEL, PESSOAS.ana.email)).toEqual([]);
    const comCertificacao: DadosTreinamentos = { ...DADOS, treinamentos: [...TREINAMENTOS, { ...TREINAMENTOS[0]!, id: "trn-cert", titulo: "Pós", classificacao: "Pós-graduação / Especialização" }] };
    expect(treinamentosAgendaveis(comCertificacao, GP, PESSOAS.gabriela.email).some((o) => o.id === "trn-cert")).toBe(false);
  });

  it("edição: responsável antes da data; GP sempre que está em aberto; encerrados nunca", () => {
    const atendimento = AGENDAMENTOS.find((a) => a.id === "agd-002")!;
    const excelAgd = AGENDAMENTOS.find((a) => a.id === "agd-001")!;
    expect(avaliarEdicaoAgendamento(RESPONSAVEL, PESSOAS.bruno.email, atendimento, AGORA).pode).toBe(true);
    expect(avaliarEdicaoAgendamento(RESPONSAVEL, PESSOAS.ana.email, atendimento, AGORA).pode).toBe(false);
    expect(avaliarEdicaoAgendamento(RESPONSAVEL, PESSOAS.helena.email, excelAgd, AGORA)).toMatchObject({ pode: false, motivo: expect.stringContaining("já começaram") });
    expect(avaliarEdicaoAgendamento(GP, PESSOAS.gabriela.email, excelAgd, AGORA).pode).toBe(true);
    const finalizado = AGENDAMENTOS.find((a) => a.id === "agd-005")!;
    expect(avaliarEdicaoAgendamento(GP, PESSOAS.gabriela.email, finalizado, AGORA)).toMatchObject({ pode: false, motivo: expect.stringContaining("finalizado") });
    expect(avaliarEdicaoAgendamento(GP, PESSOAS.gabriela.email, { ...atendimento, statusAprovacao: "Reprovado" }, AGORA).pode).toBe(false);
    expect(avaliarEdicaoAgendamento(RESPONSAVEL, PESSOAS.diego.email, AGENDAMENTOS.find((a) => a.id === "agd-004")!, AGORA).pode).toBe(false);
  });
});

describe("Gerar turmas e presenças (aprovação e edição de agendamento aprovado)", () => {
  const gerar = (agendamento: (typeof AGENDAMENTOS)[number], existentes = { turmas: [] as typeof TURMAS, presencas: [] as typeof PRESENCAS }) =>
    gerarTurmasEPresencas({ agendamento, turmasExistentes: existentes.turmas, presencasExistentes: existentes.presencas, diretorio: DIRETORIO, agoraUtc: AGORA, novoId });

  it("cria uma turma por proposta, com prazo do maior escritório, e uma presença por participante com departamento", () => {
    const agendamento = AGENDAMENTOS.find((a) => a.id === "agd-009")!;
    const { turmas, presencas } = gerar(agendamento);
    expect(turmas).toHaveLength(1);
    expect(turmas[0]).toMatchObject({ agendamentoId: "agd-009", codigoTurma: "T1", statusLista: "Pendente", formato: "Presencial" });
    expect(turmas[0]!.prazoConfirmacaoUtc).toBe(calcularPrazoEfetivoTurmaUtc(agendamento.turmas[0]!.fimUtc, [PESSOAS.ana.escritorio, PESSOAS.bruno.escritorio]));
    expect(presencas.map((p) => [p.participanteNome, p.departamento, p.agendamentoId, p.turmaId, p.presenca, p.marcadoPeloResponsavel])).toEqual([
      ["Ana Souza", "Operações", "agd-009", turmas[0]!.id, "Pendente", false],
      ["Bruno Lima", "Comercial", "agd-009", turmas[0]!.id, "Pendente", false],
    ]);
  });

  it("vídeo aula nasce aguardando os participantes, todos convidados, com prazo de 7 dias se não informado", () => {
    const original = { ...AGENDAMENTOS.find((a) => a.id === "agd-004")!, id: "agd-novo" };
    const semPrazo = Object.fromEntries(Object.entries(original).filter(([chave]) => chave !== "prazoVideoAulaUtc")) as typeof original;
    const { turmas, presencas } = gerar(semPrazo);
    expect(turmas[0]).toMatchObject({ statusLista: "Aguardando participantes", prazoConfirmacaoUtc: "2026-12-11T17:08:00.000Z" });
    expect(presencas.every((p) => p.marcadoPeloResponsavel)).toBe(true);
  });

  it("regerar reaproveita ids de turmas e presenças e inclui só os novos participantes", () => {
    const agendamento = AGENDAMENTOS.find((a) => a.id === "agd-002")!;
    const primeira = gerar(agendamento);
    const editado = { ...agendamento, turmas: [{ ...agendamento.turmas[0]!, participantesEmails: [PESSOAS.ana.email, PESSOAS.elisa.email] }] };
    const segunda = gerar(editado, { turmas: primeira.turmas as typeof TURMAS, presencas: primeira.presencas as typeof PRESENCAS });
    expect(segunda.turmas[0]!.id).toBe(primeira.turmas[0]!.id);
    const idDaAna = primeira.presencas.find((p) => p.participanteEmail === PESSOAS.ana.email)!.id;
    expect(segunda.presencas.find((p) => p.participanteEmail === PESSOAS.ana.email)!.id).toBe(idDaAna);
    expect(segunda.presencas.map((p) => p.participanteNome)).toEqual(["Ana Souza", "Elisa Prado"]);
  });
});
