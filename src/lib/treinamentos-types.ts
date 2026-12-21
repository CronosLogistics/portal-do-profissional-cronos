/**
 * Contratos do módulo Treinamentos, espelhando as listas do SharePoint (People Management Team Group)
 * descritas em "Treinamentos no Portal – Regras de Negócio".
 *
 * Nomes em português com acentos ficam só no TypeScript; os nomes internos das colunas do SharePoint
 * estão indicados em comentários. Datas são instantes ISO em UTC (sufixo `Utc`) e a UI exibe
 * sempre no horário de Brasília.
 *
 * Arquivo puro e compartilhado entre telas, mocks e regras: não importa nada de servidor.
 */

export const CLASSIFICACOES_TREINAMENTO = [
  "Treinamento externo promovido pela Cronos",
  "Treinamento Interno (entre setores)",
  "Pós-graduação / Especialização",
  "Curso/Treinamento externo por iniciativa do profissional",
  "Intradepartamental",
  "Mudança de Função",
  "Onboarding",
  "Campanhas",
  "Treinamento Obrigatório (Normativo/Regulatório)",
  "Levantamento de Necessidades de Treinamento - ANT",
] as const;
export type ClassificacaoTreinamento = (typeof CLASSIFICACOES_TREINAMENTO)[number];

export const FORMATOS_TREINAMENTO = ["Presencial", "Online (Teams)", "Híbrido", "Vídeo aula"] as const;
export type FormatoTreinamento = (typeof FORMATOS_TREINAMENTO)[number];

export const CODIGOS_TURMA = ["T1", "T2", "T3", "T4", "T5"] as const;
export type CodigoTurma = (typeof CODIGOS_TURMA)[number];

/** Lista 01 - Treinamentos, coluna Status: Pendente → Aprovado ou Reprovado (duas aprovações da GP no ciclo completo). */
export type StatusCadastroTreinamento = "Pendente" | "Aprovado" | "Reprovado";

/** Lista 02 - Agendamento, coluna Status. */
export type StatusAprovacaoAgendamento = "Pendente" | "Aguardando aprovação GP" | "Aprovado" | "Reprovado" | "Cancelado";

/** Lista 02 - Agendamento, coluna Situação. */
export type SituacaoAgendamento = "Pendente" | "Agendado" | "Finalizado" | "Cancelado";

/** Lista Anexos - Treinamento, coluna Status: a etapa da turma, mudada pelos fluxos de presença. */
export const STATUS_LISTA_TURMA = [
  "Pendente",
  "Aguardando responsável",
  "Aguardando participantes",
  "Aguardando conferência",
  "Aguardando GP",
  "Finalizado",
  "Treinamento Cancelado",
] as const;
export type StatusListaTurma = (typeof STATUS_LISTA_TURMA)[number];

/** Lista Presença - Histórico Treinamento, coluna Presença. */
export type PresencaStatus = "Pendente" | "Compareceu" | "Faltou" | "Treinamento Cancelado";

/** Lista Presença - Histórico, coluna Resposta do participante (Sim / Não / Sem resposta). */
export type RespostaParticipante = "Sim" | "Nao" | "Sem resposta";

/** Papéis cumulativos: uma pessoa pode ser participante e responsável ao mesmo tempo. */
export type PapelTreinamento = "participante" | "responsavel" | "instrutor" | "gp" | "admin";

/** Escala de concordância das perguntas 6 a 9 e 11 da avaliação. */
export const ESCALA_CONCORDANCIA = [
  "Concordo totalmente",
  "Concordo",
  "Não concordo e nem discordo",
  "Discordo",
  "Discordo totalmente",
] as const;
export type Concordancia = (typeof ESCALA_CONCORDANCIA)[number];

export const AVALIACAO_GERAL = ["Excelente", "Bom", "Regular", "Ruim"] as const;
export type AvaliacaoGeral = (typeof AVALIACAO_GERAL)[number];

/** Campos de controle dos fluxos do Power Automate: o portal nunca os grava. */
export const CAMPOS_CONTROLE_FLUXO = [
  "CadastradoHistorico",
  "Conclusao",
  "ID_T1",
  "ID_T2",
  "ID_T3",
  "ID_T4",
  "ID_T5",
  "LinksReuniao",
  "VideoEncerrado",
  "Contabilizado",
  "TotalPontuacao",
] as const;

/** Pessoa conhecida pelo portal (lista Profissionais Brasil + login corporativo). */
export type ProfissionalRef = {
  email: string;
  nome: string;
  /** Lista Profissionais Brasil: departamento atual (copiado para a Presença - Histórico). */
  departamento: string;
  /** Escritório/unidade: define o calendário de feriados do prazo. */
  escritorio: string;
};

/** Lista 01 - Treinamentos (catálogo, cadastro e aprovação). */
export type TreinamentoCatalogo = {
  id: string;
  /** Title: nome do treinamento. */
  titulo: string;
  classificacao: ClassificacaoTreinamento;
  formato: FormatoTreinamento;
  /** Duração em horas (ex.: 0,67 para 40 min). */
  duracaoHoras: number;
  /** Setor/área dona do treinamento, usado nos filtros do Catálogo. */
  setor: string;
  objetivo: string;
  conteudoProgramatico: string;
  /** Nomes de todos os instrutores, para exibição ("Ana Souza e consultor@empresa.com"). */
  instrutorNome: string;
  /** Primeiro instrutor interno (ou o e-mail externo, quando não há interno). */
  instrutorEmail: string;
  /** Externo_x002f_Interno = "Externo" (terceiro). */
  instrutorExterno: boolean;
  /** Instrutor_x0020_interno (pessoa, vários). */
  instrutoresInternos?: readonly { email: string; nome: string }[];
  /** InstrutorExterno: e-mails separados por ";". */
  instrutoresExternos?: readonly string[];
  responsavelEmail: string;
  /** Link SharePoint para a GP validar o vídeo (obrigatório em Vídeo aula). */
  linkVideoValidacao?: string;
  materialApoioUrl?: string;
  /** Demais colunas obrigatórias da lista 01. Ausente nos cadastros que o portal ainda não leu do SharePoint. */
  detalhes?: DetalhesCadastro;
  status: StatusCadastroTreinamento;
  motivoReprovacao?: string;
  criadoEmUtc: string;
};

export const METODOLOGIAS_CADASTRO = ["Ativas", "Tradicionais", "Ambas", "N/A"] as const;
export const ANALISES_CONHECIMENTO = ["Sim", "Não", "Pendente de validação"] as const;

/** Colunas da lista 01 que o formulário do SharePoint exige além de título, classificação, formato e textos. */
export type DetalhesCadastro = {
  /** ResultadoEsperado */
  resultadoEsperado: string;
  /** Local_x002f_Institui_x00e7__x00e */
  localInstituicao: string;
  /** LocaldeRealiza_x00e7__x00e3_o */
  localRealizacao: string;
  /** Qualametodologiaqueser_x00e1_uti */
  metodologia: (typeof METODOLOGIAS_CADASTRO)[number];
  /** Otreinamentopossuipr_x00e9__x002 (Sim/Não) e Seotreinamentopossuipr_x00e9__x0 (quais). */
  preRequisitos: string | null;
  /** NecessitaAn_x00e1_lisedeConhecim */
  analiseConhecimento: (typeof ANALISES_CONHECIMENTO)[number];
  /** NecessitaReciclagem_x003f_ (Sim/Não) e Prazodereciclagem (número). */
  prazoReciclagem: number | null;
};

/** Turma proposta no agendamento (fica na lista 02 até a GP aprovar). */
export type PropostaTurma = {
  codigo: CodigoTurma;
  inicioUtc: string;
  fimUtc: string;
  sala?: string;
  /** ID do item na Lista de Salas do SharePoint. */
  salaId?: string;
  /** Presencial: sem Teams. Híbrido e Online: exigem link de reunião do Teams. */
  modalidadeTeams: "nao" | "hibrido" | "online";
  participantesEmails: string[];
};

/** Coluna "Precisa de link de reunião?" (Online_x003f_) da lista 02: Não / Sim / Só online. */
export const MODALIDADES_TURMA: readonly { valor: PropostaTurma["modalidadeTeams"]; rotulo: string }[] = [
  { valor: "nao", rotulo: "Presencial" },
  { valor: "hibrido", rotulo: "Presencial + Teams" },
  { valor: "online", rotulo: "Só online" },
];
export const SALA_SO_ONLINE = "Online – Microsoft Teams";

/** Colunas da lista 02 que não são de turma. */
export type DetalhesAgendamento = {
  analiseConhecimento: boolean;
  /** Data prevista para a reciclagem (meio-dia de Brasília, em UTC); nulo quando não há reciclagem. */
  reciclagemPrevistaUtc: string | null;
  /** IDs dos itens da lista Departamentos do SharePoint. */
  departamentosIds: readonly string[];
  /** Vídeo aula: o fluxo preenche a turma com todos os ativos, menos sócios. */
  todaEmpresa: boolean;
};

export type DepartamentoOpcao = { id: string; nome: string };
/** Item da Lista de Salas do SharePoint. */
export type SalaOpcao = { id: string; nome: string };

/** Lista 02 - Agendamento de Treinamentos. */
export type AgendamentoTreinamento = {
  id: string;
  treinamentoId: string;
  /** Campo novo: Portal ou SharePoint (agendamentos antigos). */
  origem: "Portal" | "SharePoint";
  formato: FormatoTreinamento;
  responsavelEmail: string;
  statusAprovacao: StatusAprovacaoAgendamento;
  situacao: SituacaoAgendamento;
  turmas: PropostaTurma[];
  /** Somente Vídeo aula: mensagem enviada aos participantes e prazo informado (se vazio, 7 dias). */
  mensagemVideoAula?: string;
  prazoVideoAulaUtc?: string;
  /** E_x002d_mailInstrutor: e-mails dos instrutores do cadastro, internos e externos. */
  emailsInstrutor?: readonly string[];
  /** Ausente nos agendamentos lidos antes destes campos existirem no portal. */
  detalhes?: DetalhesAgendamento;
  motivoReprovacaoOuCancelamento?: string;
  /** Campos de controle dos fluxos: somente leitura para o portal. */
  readonly fluxoControle?: Partial<Record<(typeof CAMPOS_CONTROLE_FLUXO)[number], string | number | boolean>>;
  criadoEmUtc: string;
};

export type RegistroAuditoriaManual = {
  acao: string;
  autorEmail: string;
  autorNome: string;
  dataUtc: string;
  motivo?: string;
};

/**
 * Turma de um agendamento aprovado. Presencial e Teams têm um item em Anexos - Treinamento (`anexoId`), cujo Status
 * manda na etapa da lista; vídeo aula não tem item e segue o prazo do vídeo.
 */
export type TurmaPresenca = {
  id: string;
  /** Sempre o ID do agendamento (lista 02), nunca o do catálogo. */
  agendamentoId: string;
  codigoTurma: CodigoTurma;
  /** ID do item da turma em Anexos - Treinamento: é o que os fluxos de presença recebem. */
  anexoId?: string;
  formato: FormatoTreinamento;
  sala?: string;
  linkReuniaoTeams?: string;
  inicioUtc: string;
  fimUtc: string;
  /** Prazo dos participantes (Anexos: até o fim do próximo dia útil) ou prazo do vídeo aula. */
  prazoConfirmacaoUtc: string;
  statusLista: StatusListaTurma;
  marcadoEmUtc?: string;
  enviadoGpEmUtc?: string;
  observacaoResponsavel?: string;
  finalizadoPorEmail?: string;
  finalizadoEmUtc?: string;
  /** Prazo reaberto uma única vez pela GP, com motivo registrado. */
  prazoReabertoEmUtc?: string;
  motivoReaberturaPrazo?: string;
  auditoria: RegistroAuditoriaManual[];
};

/** Lista Presença - Histórico Treinamento: uma linha por pessoa por turma. */
export type PresencaHistorico = {
  id: string;
  /** Sempre o ID do agendamento (regra 4 do PDF). */
  agendamentoId: string;
  turmaId: string;
  codigoTurma: CodigoTurma;
  participanteEmail: string;
  participanteNome: string;
  /** Campo novo: departamento copiado da Profissionais Brasil. */
  departamento: string;
  /** Campo novo: marcado pelo responsável (Sim/Não). */
  marcadoPeloResponsavel: boolean;
  /** Campo novo: resposta do próprio participante. */
  respostaParticipante: RespostaParticipante;
  /** Campo novo: data e hora da resposta. */
  dataRespostaUtc?: string;
  presenca: PresencaStatus;
  /** Campo novo: validado pela GP (Sim/Não). Só validados entram na pontuação. */
  validadoPelaGp: boolean;
  avaliacaoRespondida: boolean;
  auditoria: RegistroAuditoriaManual[];
};

/** Lista Confirmações de Vídeo Aula, gravada pelo portal (substitui o Forms). */
export type ConfirmacaoVideoAula = {
  id: string;
  agendamentoId: string;
  turmaId: string;
  participanteEmail: string;
  assistiuIntegralmente: boolean;
  respondidoEmUtc: string;
};

/** Lista 06 - Avaliação de Treinamento (uma linha por participante e turma). Nomes internos sem acento. */
export type AvaliacaoTreinamento = {
  id: string;
  /** Title: nome do treinamento (pergunta 2 do Forms). */
  Treinamento: string;
  Agendamento: string;
  Turma: CodigoTurma;
  Participante: string;
  Instrutor: string;
  DataTreinamento: string;
  DataResposta: string;
  P06ConteudoRelevante: Concordancia;
  P07DominioInstrutor: Concordancia;
  P08DidaticaInstrutor: Concordancia;
  P09CargaHoraria: Concordancia;
  P11PreparadoAplicar: Concordancia;
  P12AvaliacaoGeral: AvaliacaoGeral;
  P13MaisGostou?: string;
  P14PoderiaMelhorar?: string;
  P15TemasFuturos?: string;
};

export const TIPOS_AVISO = ["PRESENCA", "VIDEO_AULA", "AVALIACAO", "AGENDA", "PONTOS", "RESPONSAVEL", "GP"] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];

/** Nova lista Avisos - Portal: central de avisos de cada pessoa. */
export type AvisoTreinamento = {
  id: string;
  destinatarioEmail: string;
  tipo: TipoAviso;
  titulo: string;
  texto: string;
  linkPortal: string;
  lido: boolean;
  enviarEmail: boolean;
  criadoEmUtc: string;
  /** Quando a pessoa leu; o aviso lido fica na central por 90 dias a partir daqui. */
  lidoEmUtc?: string;
};

/** Lista Pontuação Final por Profissional - Semestral: somente leitura, alimentada pelos fluxos. */
export type PontuacaoSemestral = {
  emailProfissional: string;
  ano: number;
  semestre: 1 | 2;
  totalPontos: number;
};

/** Dados de um profissional para as regras de acesso (derivados de SharePoint e do cadastro de treinamentos). */
export type PerfilTreinamento = {
  /** Gestor/líder na estrutura de departamentos: pode cadastrar treinamentos e agendar turmas. */
  lider: boolean;
  gestaoPessoas: boolean;
  admin: boolean;
  /** Verdadeiro se a pessoa está cadastrada como responsável em pelo menos um treinamento. */
  responsavelEmAlgum: boolean;
  /** Verdadeiro se a pessoa está cadastrada como instrutora em pelo menos um treinamento. */
  instrutorEmAlgum: boolean;
};
