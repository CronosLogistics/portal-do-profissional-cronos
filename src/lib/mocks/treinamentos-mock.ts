/**
 * Dados de demonstração do módulo Treinamentos, para testar as telas sem SharePoint.
 * Nomes e e-mails são fictícios. As datas seguem os protótipos (Excel Avançado, Atendimento ao Cliente,
 * Integração de Segurança, Liderança Situacional, etc.) e são coerentes com as regras de
 * `treinamentos.rules.ts`; os testes em `src/test/treinamentos-mock.test.ts` verificam essa coerência.
 *
 * Referência de tempo fixa: quinta a sexta, 04/12/2026 às 14h08 de Brasília.
 */
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  AvisoTreinamento,
  ConfirmacaoVideoAula,
  PontuacaoSemestral,
  PresencaHistorico,
  PropostaTurma,
  ProfissionalRef,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "@/lib/treinamentos-types";

export const AGORA_REFERENCIA_UTC = "2026-12-04T17:08:00.000Z";

const DOMINIO = "cronoslogistics.com.br";

type PessoaChave = "ana" | "bruno" | "carla" | "diego" | "elisa" | "fabio" | "helena" | "gabriela" | "juliana" | "ricardo";

export const PESSOAS: Record<PessoaChave, ProfissionalRef> = {
  ana: { email: `ana.souza@${DOMINIO}`, nome: "Ana Souza", departamento: "Operações", escritorio: "Itajaí" },
  bruno: { email: `bruno.lima@${DOMINIO}`, nome: "Bruno Lima", departamento: "Comercial", escritorio: "São Paulo" },
  carla: { email: `carla.mendes@${DOMINIO}`, nome: "Carla Mendes", departamento: "Financeiro", escritorio: "São Paulo" },
  diego: { email: `diego.rocha@${DOMINIO}`, nome: "Diego Rocha", departamento: "Operações", escritorio: "Curitiba" },
  elisa: { email: `elisa.prado@${DOMINIO}`, nome: "Elisa Prado", departamento: "Qualidade", escritorio: "Itajaí" },
  fabio: { email: `fabio.nunes@${DOMINIO}`, nome: "Fábio Nunes", departamento: "Tecnologia", escritorio: "Caxias do Sul" },
  helena: { email: `helena.costa@${DOMINIO}`, nome: "Helena Costa", departamento: "Operações", escritorio: "Salvador" },
  gabriela: { email: `gabriela.torres@${DOMINIO}`, nome: "Gabriela Torres", departamento: "Gestão de Pessoas", escritorio: "São Paulo" },
  juliana: { email: `juliana.ramos@${DOMINIO}`, nome: "Juliana Ramos", departamento: "Comercial", escritorio: "Fortaleza" },
  ricardo: { email: "ricardo.alves@consultoria-externa.com.br", nome: "Ricardo Alves", departamento: "Externo", escritorio: "São Paulo" },
};

const TREINAMENTO_LINK_VIDEO = "https://cronoslogisticscombr.sharepoint.com/:v:/s/treinamentos-demo/integracao-seguranca";

export const TREINAMENTOS: TreinamentoCatalogo[] = [
  {
    id: "trn-001", titulo: "Excel Avançado", classificacao: "Treinamento Interno (entre setores)", formato: "Presencial",
    duracaoHoras: 2, setor: "Tecnologia", objetivo: "Usar tabelas dinâmicas, PROCV/XLOOKUP e painéis.",
    conteudoProgramatico: "Tabelas dinâmicas; funções de busca; validação de dados; gráficos.",
    instrutorNome: PESSOAS.fabio.nome, instrutorEmail: PESSOAS.fabio.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.helena.email, status: "Aprovado", criadoEmUtc: "2026-10-20T12:00:00.000Z",
  },
  {
    id: "trn-002", titulo: "Atendimento ao Cliente", classificacao: "Treinamento Interno (entre setores)", formato: "Presencial",
    duracaoHoras: 2, setor: "Comercial", objetivo: "Padronizar o atendimento consultivo ao cliente.",
    conteudoProgramatico: "Escuta ativa; tratamento de objeções; registro de contatos.",
    instrutorNome: PESSOAS.juliana.nome, instrutorEmail: PESSOAS.juliana.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.bruno.email, status: "Aprovado", criadoEmUtc: "2026-10-22T12:00:00.000Z",
  },
  {
    id: "trn-003", titulo: "LGPD na Prática", classificacao: "Treinamento Interno (entre setores)", formato: "Online (Teams)",
    duracaoHoras: 1, setor: "Qualidade", objetivo: "Aplicar a LGPD no dia a dia das operações.",
    conteudoProgramatico: "Dados pessoais; bases legais; incidentes; boas práticas de e-mail.",
    instrutorNome: PESSOAS.elisa.nome, instrutorEmail: PESSOAS.elisa.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.elisa.email, status: "Aprovado", criadoEmUtc: "2026-11-02T12:00:00.000Z",
  },
  {
    id: "trn-004", titulo: "Integração de Segurança", classificacao: "Intradepartamental", formato: "Vídeo aula",
    duracaoHoras: 0.67, setor: "Operações", objetivo: "Regras básicas de segurança do trabalho nos armazéns.",
    conteudoProgramatico: "EPIs; rotas de evacuação; comunicação de incidentes.",
    instrutorNome: PESSOAS.helena.nome, instrutorEmail: PESSOAS.helena.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.diego.email, linkVideoValidacao: TREINAMENTO_LINK_VIDEO,
    status: "Aprovado", criadoEmUtc: "2026-11-20T12:00:00.000Z",
  },
  {
    id: "trn-005", titulo: "Liderança Situacional", classificacao: "Treinamento Interno (entre setores)", formato: "Presencial",
    duracaoHoras: 8, setor: "Gestão de Pessoas", objetivo: "Adaptar o estilo de liderança ao nível de maturidade da equipe.",
    conteudoProgramatico: "Modelo situacional; feedback; delegação; planos de desenvolvimento.",
    instrutorNome: PESSOAS.ricardo.nome, instrutorEmail: PESSOAS.ricardo.email, instrutorExterno: true,
    responsavelEmail: PESSOAS.helena.email, status: "Aprovado", criadoEmUtc: "2026-10-15T12:00:00.000Z",
  },
  {
    id: "trn-006", titulo: "LGPD Básico", classificacao: "Treinamento Interno (entre setores)", formato: "Online (Teams)",
    duracaoHoras: 1, setor: "Qualidade", objetivo: "Conceitos fundamentais da LGPD.",
    conteudoProgramatico: "Conceitos; direitos dos titulares; papéis (controlador e operador).",
    instrutorNome: PESSOAS.elisa.nome, instrutorEmail: PESSOAS.elisa.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.elisa.email, status: "Aprovado", criadoEmUtc: "2026-10-10T12:00:00.000Z",
  },
  {
    id: "trn-007", titulo: "Procedimento de Expedição", classificacao: "Intradepartamental", formato: "Presencial",
    duracaoHoras: 1.5, setor: "Operações", objetivo: "Padronizar a conferência e a liberação de cargas.",
    conteudoProgramatico: "Conferência; lacres; documentação de saída.",
    instrutorNome: PESSOAS.diego.nome, instrutorEmail: PESSOAS.diego.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.helena.email, status: "Aprovado", criadoEmUtc: "2026-10-05T12:00:00.000Z",
  },
  {
    id: "trn-008", titulo: "Comunicação Assertiva", classificacao: "Treinamento Interno (entre setores)", formato: "Presencial",
    duracaoHoras: 2, setor: "Comercial", objetivo: "Comunicar pontos de vista com clareza e respeito.",
    conteudoProgramatico: "Assertividade; escuta; feedback em situações difíceis.",
    instrutorNome: PESSOAS.juliana.nome, instrutorEmail: PESSOAS.juliana.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.bruno.email, status: "Aprovado", criadoEmUtc: "2026-09-30T12:00:00.000Z",
  },
  {
    id: "trn-009", titulo: "Gestão do Tempo", classificacao: "Treinamento Interno (entre setores)", formato: "Presencial",
    duracaoHoras: 2, setor: "Gestão de Pessoas", objetivo: "Organizar prioridades e rotina de trabalho.",
    conteudoProgramatico: "Priorização; planejamento semanal; gestão de interrupções.",
    instrutorNome: PESSOAS.gabriela.nome, instrutorEmail: PESSOAS.gabriela.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.diego.email, status: "Pendente", criadoEmUtc: "2026-12-03T13:00:00.000Z",
  },
  {
    id: "trn-010", titulo: "Integração de Segurança 2027", classificacao: "Intradepartamental", formato: "Vídeo aula",
    duracaoHoras: 0.67, setor: "Operações", objetivo: "Atualização das regras de segurança para 2027.",
    conteudoProgramatico: "Atualização de EPIs; novas rotas; incidentes.",
    instrutorNome: PESSOAS.helena.nome, instrutorEmail: PESSOAS.helena.email, instrutorExterno: false,
    responsavelEmail: PESSOAS.diego.email, linkVideoValidacao: TREINAMENTO_LINK_VIDEO,
    status: "Pendente", criadoEmUtc: "2026-12-02T13:00:00.000Z",
  },
];

const turmasProposta = (
  codigo: "T1" | "T2",
  inicioUtc: string,
  fimUtc: string,
  modalidadeTeams: "nao" | "online",
  sala: string | undefined,
  participantes: ProfissionalRef[],
): PropostaTurma => ({
  codigo,
  inicioUtc,
  fimUtc,
  modalidadeTeams,
  ...(sala === undefined ? {} : { sala }),
  participantesEmails: participantes.map((p) => p.email),
});

const LISTA_EXCEL_T1 = [PESSOAS.ana, PESSOAS.bruno, PESSOAS.carla, PESSOAS.diego, PESSOAS.elisa, PESSOAS.fabio];

export const AGENDAMENTOS: AgendamentoTreinamento[] = [
  {
    id: "agd-001", treinamentoId: "trn-001", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.helena.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-25T13:00:00.000Z",
    turmas: [
      turmasProposta("T1", "2026-12-03T16:00:00.000Z", "2026-12-03T18:00:00.000Z", "nao", "Sala de Treinamento", LISTA_EXCEL_T1),
      turmasProposta("T2", "2026-12-17T16:00:00.000Z", "2026-12-17T18:00:00.000Z", "nao", "Sala de Treinamento", [PESSOAS.ana, PESSOAS.carla]),
    ],
  },
  {
    id: "agd-002", treinamentoId: "trn-002", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.bruno.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-28T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-12-10T12:00:00.000Z", "2026-12-10T14:00:00.000Z", "nao", "Sala de Reuniões 1", [PESSOAS.ana, PESSOAS.carla, PESSOAS.diego])],
  },
  {
    id: "agd-003", treinamentoId: "trn-003", origem: "Portal", formato: "Online (Teams)", responsavelEmail: PESSOAS.elisa.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-30T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-12-15T17:00:00.000Z", "2026-12-15T18:00:00.000Z", "online", undefined, [PESSOAS.ana, PESSOAS.bruno])],
  },
  {
    id: "agd-004", treinamentoId: "trn-004", origem: "Portal", formato: "Vídeo aula", responsavelEmail: PESSOAS.diego.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-27T13:00:00.000Z",
    mensagemVideoAula: "Assista ao vídeo inteiro em https://cronoslogistics.sharepoint.com/sites/treinamentos/videos/integracao-seguranca e confirme no portal até 12/12.",
    prazoVideoAulaUtc: "2026-12-13T02:59:00.000Z",
    turmas: [turmasProposta("T1", "2026-11-28T12:00:00.000Z", "2026-11-28T12:00:00.000Z", "nao", undefined, [PESSOAS.ana, PESSOAS.bruno, PESSOAS.carla, PESSOAS.diego])],
  },
  {
    id: "agd-005", treinamentoId: "trn-005", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.helena.email,
    statusAprovacao: "Aprovado", situacao: "Finalizado", criadoEmUtc: "2026-11-10T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-11-25T12:00:00.000Z", "2026-11-25T20:00:00.000Z", "nao", "Sala de Treinamento", [PESSOAS.ana, PESSOAS.bruno, PESSOAS.carla, PESSOAS.diego, PESSOAS.elisa])],
  },
  {
    id: "agd-006", treinamentoId: "trn-006", origem: "Portal", formato: "Online (Teams)", responsavelEmail: PESSOAS.elisa.email,
    statusAprovacao: "Aprovado", situacao: "Finalizado", criadoEmUtc: "2026-11-05T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-11-18T17:00:00.000Z", "2026-11-18T18:00:00.000Z", "online", undefined, [PESSOAS.ana, PESSOAS.bruno, PESSOAS.carla, PESSOAS.diego])],
  },
  {
    id: "agd-007", treinamentoId: "trn-007", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.helena.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-06T13:00:00.000Z",
    turmas: [
      turmasProposta("T1", "2026-11-10T12:00:00.000Z", "2026-11-10T14:00:00.000Z", "nao", "Galpão – Sala 2", [PESSOAS.diego, PESSOAS.elisa, PESSOAS.fabio]),
      turmasProposta("T2", "2026-11-25T17:00:00.000Z", "2026-11-25T18:30:00.000Z", "nao", "Galpão – Sala 2", [PESSOAS.ana, PESSOAS.carla, PESSOAS.elisa]),
    ],
  },
  {
    id: "agd-008", treinamentoId: "trn-008", origem: "SharePoint", formato: "Presencial", responsavelEmail: PESSOAS.bruno.email,
    statusAprovacao: "Aprovado", situacao: "Finalizado", criadoEmUtc: "2026-10-20T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-10-28T17:00:00.000Z", "2026-10-28T19:00:00.000Z", "nao", "Sala de Reuniões 1", [PESSOAS.carla, PESSOAS.diego, PESSOAS.elisa])],
  },
  {
    id: "agd-009", treinamentoId: "trn-002", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.bruno.email,
    statusAprovacao: "Aguardando aprovação GP", situacao: "Pendente", criadoEmUtc: "2026-12-03T15:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-12-16T12:00:00.000Z", "2026-12-16T14:00:00.000Z", "nao", "Sala de Reuniões 1", [PESSOAS.ana, PESSOAS.bruno])],
  },
  {
    // Turma de hoje (09h às 11h) que terminou e aguarda o responsável marcar quem participou.
    id: "agd-010", treinamentoId: "trn-008", origem: "Portal", formato: "Presencial", responsavelEmail: PESSOAS.helena.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-30T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-12-04T12:00:00.000Z", "2026-12-04T14:00:00.000Z", "nao", "Sala de Reuniões 1", [PESSOAS.carla, PESSOAS.diego, PESSOAS.elisa])],
  },
  {
    // Turma de 01/12 cuja lista já está com a GP, aguardando finalização.
    id: "agd-011", treinamentoId: "trn-003", origem: "Portal", formato: "Online (Teams)", responsavelEmail: PESSOAS.elisa.email,
    statusAprovacao: "Aprovado", situacao: "Agendado", criadoEmUtc: "2026-11-24T13:00:00.000Z",
    turmas: [turmasProposta("T1", "2026-12-01T12:00:00.000Z", "2026-12-01T14:00:00.000Z", "online", undefined, [PESSOAS.carla, PESSOAS.diego, PESSOAS.fabio])],
  },
];

/** Turmas ativas (criadas quando a GP aprova o agendamento). Prazos já calculados pelas regras. */
export const TURMAS: TurmaPresenca[] = [
  {
    id: "tur-001", anexoId: "anx-001", agendamentoId: "agd-001", codigoTurma: "T1", formato: "Presencial", sala: "Sala de Treinamento",
    inicioUtc: "2026-12-03T16:00:00.000Z", fimUtc: "2026-12-03T18:00:00.000Z", prazoConfirmacaoUtc: "2026-12-04T18:00:00.000Z",
    statusLista: "Aguardando participantes", marcadoEmUtc: "2026-12-03T18:40:00.000Z", auditoria: [],
  },
  {
    id: "tur-002", anexoId: "anx-002", agendamentoId: "agd-001", codigoTurma: "T2", formato: "Presencial", sala: "Sala de Treinamento",
    inicioUtc: "2026-12-17T16:00:00.000Z", fimUtc: "2026-12-17T18:00:00.000Z", prazoConfirmacaoUtc: "2026-12-18T18:00:00.000Z",
    statusLista: "Pendente", auditoria: [],
  },
  {
    id: "tur-003", anexoId: "anx-003", agendamentoId: "agd-002", codigoTurma: "T1", formato: "Presencial", sala: "Sala de Reuniões 1",
    inicioUtc: "2026-12-10T12:00:00.000Z", fimUtc: "2026-12-10T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-11T14:00:00.000Z",
    statusLista: "Pendente", auditoria: [],
  },
  {
    id: "tur-004", anexoId: "anx-004", agendamentoId: "agd-003", codigoTurma: "T1", formato: "Online (Teams)", linkReuniaoTeams: "https://teams.microsoft.com/l/meetup-join/demo-lgpd-t1",
    inicioUtc: "2026-12-15T17:00:00.000Z", fimUtc: "2026-12-15T18:00:00.000Z", prazoConfirmacaoUtc: "2026-12-16T18:00:00.000Z",
    statusLista: "Pendente", auditoria: [],
  },
  {
    id: "tur-005", agendamentoId: "agd-004", codigoTurma: "T1", formato: "Vídeo aula",
    inicioUtc: "2026-11-28T12:00:00.000Z", fimUtc: "2026-11-28T12:00:00.000Z", prazoConfirmacaoUtc: "2026-12-13T02:59:00.000Z",
    statusLista: "Aguardando participantes", auditoria: [],
  },
  {
    id: "tur-006", anexoId: "anx-006", agendamentoId: "agd-005", codigoTurma: "T1", formato: "Presencial", sala: "Sala de Treinamento",
    inicioUtc: "2026-11-25T12:00:00.000Z", fimUtc: "2026-11-25T20:00:00.000Z", prazoConfirmacaoUtc: "2026-11-26T20:00:00.000Z",
    statusLista: "Finalizado", enviadoGpEmUtc: "2026-11-26T21:00:00.000Z", finalizadoPorEmail: PESSOAS.gabriela.email,
    finalizadoEmUtc: "2026-12-01T15:00:00.000Z",
    auditoria: [{ acao: "Finalizou o treinamento", autorEmail: PESSOAS.gabriela.email, autorNome: PESSOAS.gabriela.nome, dataUtc: "2026-12-01T15:00:00.000Z" }],
  },
  {
    id: "tur-007", anexoId: "anx-007", agendamentoId: "agd-006", codigoTurma: "T1", formato: "Online (Teams)", linkReuniaoTeams: "https://teams.microsoft.com/l/meetup-join/demo-lgpd-basico",
    inicioUtc: "2026-11-18T17:00:00.000Z", fimUtc: "2026-11-18T18:00:00.000Z", prazoConfirmacaoUtc: "2026-11-19T18:00:00.000Z",
    statusLista: "Finalizado", enviadoGpEmUtc: "2026-11-19T19:00:00.000Z", finalizadoPorEmail: PESSOAS.gabriela.email,
    finalizadoEmUtc: "2026-11-23T14:00:00.000Z", auditoria: [],
  },
  {
    id: "tur-008", anexoId: "anx-008", agendamentoId: "agd-007", codigoTurma: "T1", formato: "Presencial", sala: "Galpão – Sala 2",
    inicioUtc: "2026-11-10T12:00:00.000Z", fimUtc: "2026-11-10T14:00:00.000Z", prazoConfirmacaoUtc: "2026-11-11T14:00:00.000Z",
    statusLista: "Finalizado", enviadoGpEmUtc: "2026-11-11T15:00:00.000Z", finalizadoPorEmail: PESSOAS.gabriela.email,
    finalizadoEmUtc: "2026-11-12T13:00:00.000Z", auditoria: [],
  },
  {
    id: "tur-009", anexoId: "anx-009", agendamentoId: "agd-007", codigoTurma: "T2", formato: "Presencial", sala: "Galpão – Sala 2",
    inicioUtc: "2026-11-25T17:00:00.000Z", fimUtc: "2026-11-25T18:30:00.000Z", prazoConfirmacaoUtc: "2026-11-26T18:30:00.000Z",
    statusLista: "Aguardando conferência", marcadoEmUtc: "2026-11-25T19:10:00.000Z", auditoria: [],
  },
  {
    id: "tur-010", anexoId: "anx-010", agendamentoId: "agd-008", codigoTurma: "T1", formato: "Presencial", sala: "Sala de Reuniões 1",
    inicioUtc: "2026-10-28T17:00:00.000Z", fimUtc: "2026-10-28T19:00:00.000Z", prazoConfirmacaoUtc: "2026-10-29T19:00:00.000Z",
    statusLista: "Finalizado", enviadoGpEmUtc: "2026-10-29T19:30:00.000Z", finalizadoPorEmail: PESSOAS.gabriela.email,
    finalizadoEmUtc: "2026-10-30T13:00:00.000Z", auditoria: [],
  },
  {
    id: "tur-011", anexoId: "anx-011", agendamentoId: "agd-010", codigoTurma: "T1", formato: "Presencial", sala: "Sala de Reuniões 1",
    inicioUtc: "2026-12-04T12:00:00.000Z", fimUtc: "2026-12-04T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-07T14:00:00.000Z",
    statusLista: "Aguardando responsável", auditoria: [],
  },
  {
    id: "tur-012", anexoId: "anx-012", agendamentoId: "agd-011", codigoTurma: "T1", formato: "Online (Teams)", linkReuniaoTeams: "https://teams.microsoft.com/l/meetup-join/demo-lgpd-pratica-t1",
    inicioUtc: "2026-12-01T12:00:00.000Z", fimUtc: "2026-12-01T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-02T14:00:00.000Z",
    statusLista: "Aguardando GP", marcadoEmUtc: "2026-12-01T14:30:00.000Z", enviadoGpEmUtc: "2026-12-03T20:00:00.000Z",
    observacaoResponsavel: "Fábio saiu antes do fim da turma por um chamado urgente.", auditoria: [],
  },
];

type DadosPresenca = Pick<PresencaHistorico, "marcadoPeloResponsavel" | "respostaParticipante" | "presenca" | "validadoPelaGp" | "avaliacaoRespondida"> & {
  dataRespostaUtc?: string;
  auditoria?: PresencaHistorico["auditoria"];
};

const presenca = (id: string, turmaId: string, pessoa: ProfissionalRef, dados: DadosPresenca): PresencaHistorico => {
  const turma = TURMAS.find((t) => t.id === turmaId);
  if (!turma) throw new Error(`Turma inexistente no mock: ${turmaId}`);
  return {
    id,
    agendamentoId: turma.agendamentoId,
    turmaId,
    codigoTurma: turma.codigoTurma,
    participanteEmail: pessoa.email,
    participanteNome: pessoa.nome,
    departamento: pessoa.departamento,
    auditoria: [],
    ...dados,
  };
};

const C = (dataRespostaUtc?: string, validado = false, avaliado = false): DadosPresenca => ({
  marcadoPeloResponsavel: true, respostaParticipante: "Sim", presenca: "Compareceu", validadoPelaGp: validado, avaliacaoRespondida: avaliado,
  ...(dataRespostaUtc === undefined ? {} : { dataRespostaUtc }),
});
const F = (resposta: DadosPresenca["respostaParticipante"], validado = false, marcado = true, dataRespostaUtc?: string): DadosPresenca => ({
  marcadoPeloResponsavel: marcado, respostaParticipante: resposta, presenca: "Faltou", validadoPelaGp: validado, avaliacaoRespondida: false,
  ...(dataRespostaUtc === undefined ? {} : { dataRespostaUtc }),
});
const P = (marcado = true): DadosPresenca => ({
  marcadoPeloResponsavel: marcado, respostaParticipante: "Sem resposta", presenca: "Pendente", validadoPelaGp: false, avaliacaoRespondida: false,
});
/** Marcado presente pelo responsável e ainda sem assinatura. */
const A = (): DadosPresenca => ({
  marcadoPeloResponsavel: true, respostaParticipante: "Sem resposta", presenca: "Compareceu", validadoPelaGp: false, avaliacaoRespondida: false,
});

export const PRESENCAS: PresencaHistorico[] = [
  // Excel Avançado T1: lista enviada para assinatura; os presentes assinam até 04/12 às 15h.
  presenca("pre-001", "tur-001", PESSOAS.ana, A()),
  presenca("pre-002", "tur-001", PESSOAS.bruno, A()),
  presenca("pre-003", "tur-001", PESSOAS.carla, C("2026-12-04T13:05:00.000Z")),
  presenca("pre-004", "tur-001", PESSOAS.diego, A()),
  presenca("pre-005", "tur-001", PESSOAS.elisa, F("Sem resposta", false, false)),
  presenca("pre-006", "tur-001", PESSOAS.fabio, A()),
  // Excel Avançado T2 e Atendimento T1 e LGPD na Prática: ainda não aconteceram.
  presenca("pre-007", "tur-002", PESSOAS.ana, P()),
  presenca("pre-008", "tur-002", PESSOAS.carla, P()),
  presenca("pre-009", "tur-003", PESSOAS.ana, P()),
  presenca("pre-010", "tur-003", PESSOAS.carla, P()),
  presenca("pre-011", "tur-003", PESSOAS.diego, P()),
  presenca("pre-012", "tur-004", PESSOAS.ana, P()),
  presenca("pre-013", "tur-004", PESSOAS.bruno, P()),
  // Integração de Segurança (vídeo aula): sem marcação do responsável; quem convidado responde direto.
  presenca("pre-014", "tur-005", PESSOAS.ana, P()),
  presenca("pre-015", "tur-005", PESSOAS.bruno, F("Nao", false, true, "2026-12-01T10:00:00.000Z")),
  presenca("pre-016", "tur-005", PESSOAS.carla, P()),
  presenca("pre-017", "tur-005", PESSOAS.diego, P()),
  // Liderança Situacional (finalizada): 60 pts para quem compareceu.
  presenca("pre-018", "tur-006", PESSOAS.ana, C(undefined, true, false)),
  presenca("pre-019", "tur-006", PESSOAS.bruno, C(undefined, true, true)),
  presenca("pre-020", "tur-006", PESSOAS.carla, F("Sem resposta", true, false)),
  presenca("pre-021", "tur-006", PESSOAS.diego, {
    ...F("Sem resposta", true, false),
    auditoria: [{ acao: "Desmarcado da lista", autorEmail: PESSOAS.helena.email, autorNome: PESSOAS.helena.nome, dataUtc: "2026-11-25T21:00:00.000Z", motivo: "Não participou da turma" }],
  }),
  presenca("pre-022", "tur-006", PESSOAS.elisa, C(undefined, true, true)),
  // LGPD Básico (finalizado): 60 pts.
  presenca("pre-023", "tur-007", PESSOAS.ana, C("2026-11-18T17:20:00.000Z", true)),
  presenca("pre-024", "tur-007", PESSOAS.bruno, F("Sem resposta", true, false)),
  presenca("pre-025", "tur-007", PESSOAS.carla, C("2026-11-18T17:05:00.000Z", true)),
  presenca("pre-026", "tur-007", PESSOAS.diego, C("2026-11-18T17:10:00.000Z", true)),
  // Procedimento de Expedição: T1 finalizada; T2 aguardando conferência (prazo das assinaturas venceu sem a da Carla).
  presenca("pre-027", "tur-008", PESSOAS.diego, C("2026-11-10T12:30:00.000Z", true)),
  presenca("pre-028", "tur-008", PESSOAS.elisa, C("2026-11-10T12:45:00.000Z", true)),
  presenca("pre-029", "tur-008", PESSOAS.fabio, F("Sem resposta", true, false)),
  presenca("pre-030", "tur-009", PESSOAS.ana, C("2026-11-25T18:00:00.000Z")),
  presenca("pre-031", "tur-009", PESSOAS.carla, A()),
  presenca("pre-032", "tur-009", PESSOAS.elisa, F("Sem resposta", false, false)),
  // Comunicação Assertiva (finalizada em 30/10): 60 pts para quem compareceu.
  presenca("pre-033", "tur-010", PESSOAS.carla, C("2026-10-28T17:40:00.000Z", true)),
  presenca("pre-034", "tur-010", PESSOAS.diego, F("Sem resposta", true, false)),
  presenca("pre-035", "tur-010", PESSOAS.elisa, C("2026-10-28T17:50:00.000Z", true)),
  // Comunicação Assertiva T1 de hoje: o responsável ainda não marcou quem participou.
  presenca("pre-036", "tur-011", PESSOAS.carla, P(false)),
  presenca("pre-037", "tur-011", PESSOAS.diego, P(false)),
  presenca("pre-038", "tur-011", PESSOAS.elisa, P(false)),
  // LGPD na Prática T1 (01/12): lista enviada à GP; falta a finalização para validar e lançar os pontos.
  presenca("pre-039", "tur-012", PESSOAS.carla, C("2026-12-01T14:40:00.000Z")),
  presenca("pre-040", "tur-012", PESSOAS.diego, C("2026-12-01T15:10:00.000Z")),
  presenca("pre-041", "tur-012", PESSOAS.fabio, F("Sem resposta", false, false)),
];

export const CONFIRMACOES_VIDEO: ConfirmacaoVideoAula[] = [
  { id: "vid-002", agendamentoId: "agd-004", turmaId: "tur-005", participanteEmail: PESSOAS.bruno.email, assistiuIntegralmente: false, respondidoEmUtc: "2026-12-01T10:00:00.000Z" },
];

/** Avaliações pós-treinamento (lista 06). Ana ainda não respondeu a da Liderança Situacional. */
export const AVALIACOES: AvaliacaoTreinamento[] = [
  {
    id: "ava-001", Treinamento: "Liderança Situacional", Agendamento: "agd-005", Turma: "T1",
    Participante: PESSOAS.bruno.email, Instrutor: PESSOAS.ricardo.nome, DataTreinamento: "2026-11-25", DataResposta: "2026-11-27T13:00:00.000Z",
    P06ConteudoRelevante: "Concordo totalmente", P07DominioInstrutor: "Concordo totalmente", P08DidaticaInstrutor: "Concordo",
    P09CargaHoraria: "Concordo", P11PreparadoAplicar: "Concordo", P12AvaliacaoGeral: "Excelente",
    P13MaisGostou: "Os exemplos de situações reais da operação.",
  },
  {
    id: "ava-002", Treinamento: "Liderança Situacional", Agendamento: "agd-005", Turma: "T1",
    Participante: PESSOAS.elisa.email, Instrutor: PESSOAS.ricardo.nome, DataTreinamento: "2026-11-25", DataResposta: "2026-11-26T09:20:00.000Z",
    P06ConteudoRelevante: "Concordo", P07DominioInstrutor: "Concordo totalmente", P08DidaticaInstrutor: "Não concordo e nem discordo",
    P09CargaHoraria: "Discordo", P11PreparadoAplicar: "Concordo", P12AvaliacaoGeral: "Bom",
    P14PoderiaMelhorar: "Mais tempo para prática em grupo.", P15TemasFuturos: "Gestão de conflitos.",
  },
];

const aviso = (id: string, destinatario: ProfissionalRef, dados: Omit<AvisoTreinamento, "id" | "destinatarioEmail">): AvisoTreinamento => ({
  id, destinatarioEmail: destinatario.email, ...dados,
});

/** Central de avisos da Ana (colaboradora) e da Helena (responsável): cada aviso leva à tela da ação. */
export const AVISOS: AvisoTreinamento[] = [
  aviso("av-001", PESSOAS.ana, { tipo: "PRESENCA", titulo: "Confirme sua presença em Excel Avançado", texto: "O responsável marcou você como participante da Turma 1. Prazo: hoje, 15h00.", linkPortal: "/treinamentos/presenca/tur-001", lido: false, enviarEmail: true, criadoEmUtc: "2026-12-04T11:00:00.000Z" }),
  aviso("av-002", PESSOAS.ana, { tipo: "VIDEO_AULA", titulo: "Vídeo aula liberada: Integração de Segurança", texto: "Assista e responda até 12/12.", linkPortal: "/treinamentos/video/tur-005", lido: true, enviarEmail: true, criadoEmUtc: "2026-11-28T17:20:00.000Z" }),
  aviso("av-003", PESSOAS.ana, { tipo: "AVALIACAO", titulo: "Liderança Situacional foi finalizado", texto: "Seus pontos foram lançados. Responda a avaliação do treinamento.", linkPortal: "/treinamentos/avaliacao/tur-006", lido: false, enviarEmail: false, criadoEmUtc: "2026-12-02T13:05:00.000Z" }),
  aviso("av-004", PESSOAS.ana, { tipo: "AGENDA", titulo: "Você foi convidada para Atendimento ao Cliente", texto: "10/12, 09h00 às 11h00, Sala de Reuniões 1. O convite está na sua agenda do Teams.", linkPortal: "/treinamentos/meus", lido: true, enviarEmail: false, criadoEmUtc: "2026-12-01T12:00:00.000Z" }),
  aviso("av-006", PESSOAS.helena, { tipo: "RESPONSAVEL", titulo: "Marque quem participou: Comunicação Assertiva · Turma 1", texto: "A turma terminou às 11h00. Desmarque quem não participou e confirme a lista.", linkPortal: "/treinamentos/gerenciar/lista/tur-011", lido: false, enviarEmail: true, criadoEmUtc: "2026-12-04T14:05:00.000Z" }),
  aviso("av-005", PESSOAS.ana, { tipo: "PONTOS", titulo: "Pontos lançados: LGPD Básico", texto: "A pontuação do semestre foi atualizada.", linkPortal: "/treinamentos/meus/historico", lido: true, enviarEmail: false, criadoEmUtc: "2026-11-23T14:00:00.000Z" }),
];

/** Lista de pontuação semestral: somente leitura, alimentada pelos fluxos. Confere com `calcularPontosSemestre`. */
export const PONTUACOES: PontuacaoSemestral[] = [
  { emailProfissional: PESSOAS.ana.email, ano: 2026, semestre: 2, totalPontos: 120 },
  { emailProfissional: PESSOAS.bruno.email, ano: 2026, semestre: 2, totalPontos: 60 },
  { emailProfissional: PESSOAS.carla.email, ano: 2026, semestre: 2, totalPontos: 120 },
  { emailProfissional: PESSOAS.diego.email, ano: 2026, semestre: 2, totalPontos: 60 },
  { emailProfissional: PESSOAS.elisa.email, ano: 2026, semestre: 2, totalPontos: 120 },
];