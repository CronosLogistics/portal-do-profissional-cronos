/**
 * T7 (cadastro de treinamento) e T8 (agendamento de turmas): validação dos formulários e montagem dos registros
 * das listas. Puro: sem I/O, sem React e sem relógio implícito. Identificadores novos entram por parâmetro.
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { brasiliaParaUtc, fimDoDiaBrasiliaUtc, parseDuracaoHoras, rotuloDuracao, utcParaCamposBrasilia } from "./treinamentos-formato";
import {
  calcularPrazoEfetivoTurmaUtc,
  calcularPrazoVideoAulaUtc,
  ehTreinamentoDeCatalogo,
  podeAcessarPortal,
  podeCadastrarEAgendar,
  podeEditarOuCancelarAgendamento,
  validarAgendamento,
  validarCadastroTreinamento,
} from "./treinamentos.rules";
import { agendamentoAntesDaData, agendamentoEmAberto } from "./treinamentos-responsavel.rules";
import {
  CODIGOS_TURMA,
  FORMATOS_TREINAMENTO,
  type AgendamentoTreinamento,
  type ClassificacaoTreinamento,
  type FormatoTreinamento,
  type PerfilTreinamento,
  type PresencaHistorico,
  type ProfissionalRef,
  type PropostaTurma,
  type TreinamentoCatalogo,
  type TurmaPresenca,
} from "./treinamentos-types";

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const mesmoEmail = (a: string, b: string) => normalizarEmail(a) === normalizarEmail(b);

export const LIMITES_CADASTRO = { titulo: 120, texto: 2000, instrutor: 120, url: 500, mensagemVideo: 2000, sala: 80 } as const;

/** Classificações oferecidas no formulário do portal (as demais são lançadas pela Gestão de Pessoas). */
export const CLASSIFICACOES_CADASTRO: readonly ClassificacaoTreinamento[] = [
  "Treinamento Interno (entre setores)",
  "Intradepartamental",
  "Mudança de Função",
  "Onboarding",
  "Campanhas",
];

export const SALAS_SUGERIDAS = ["Sala de Treinamento", "Sala de Reuniões 1", "Sala de Reuniões 2", "Auditório"] as const;

// ---------------------------------------------------------------------------
// Diretório (Profissionais Brasil)
// ---------------------------------------------------------------------------

export type PessoaOpcao = { email: string; nome: string; departamento: string };

const corporativas = (diretorio: readonly ProfissionalRef[]) => diretorio.filter((p) => podeAcessarPortal(p.email));

export function buscarPessoas(diretorio: readonly ProfissionalRef[], termo: string, excluirEmails: readonly string[] = [], limite = 8): PessoaOpcao[] {
  const alvo = semAcento(termo);
  if (alvo.length < 2) return [];
  const fora = new Set(excluirEmails.map(normalizarEmail));
  return corporativas(diretorio)
    .filter((p) => !fora.has(normalizarEmail(p.email)) && semAcento(`${p.nome} ${p.email} ${p.departamento}`).includes(alvo))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, limite)
    .map(({ email, nome, departamento }) => ({ email: normalizarEmail(email), nome, departamento }));
}

export function pessoaPorEmail(diretorio: readonly ProfissionalRef[], email: string): ProfissionalRef | undefined {
  return corporativas(diretorio).find((p) => mesmoEmail(p.email, email));
}

// ---------------------------------------------------------------------------
// T7 · Cadastro de treinamento
// ---------------------------------------------------------------------------

export type FormularioCadastro = {
  titulo: string;
  classificacao: string;
  formato: string;
  /** "2h30", "1,5", "40min". */
  duracao: string;
  /** E-mail corporativo, e-mail externo ou nome do instrutor externo. */
  instrutor: string;
  objetivo: string;
  conteudoProgramatico: string;
  linkVideoValidacao: string;
  materialApoioUrl: string;
};

export function resolverInstrutor(texto: string, diretorio: readonly ProfissionalRef[]): { nome: string; email: string; externo: boolean } | { erro: string } {
  const informado = texto.trim();
  if (!informado) return { erro: "Informe o instrutor." };
  if (informado.length > LIMITES_CADASTRO.instrutor) return { erro: "O instrutor aceita até 120 caracteres." };

  if (informado.includes("@")) {
    const email = normalizarEmail(informado);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erro: "Informe um e-mail válido para o instrutor." };
    if (podeAcessarPortal(email)) {
      const pessoa = pessoaPorEmail(diretorio, email);
      return pessoa ? { nome: pessoa.nome, email: normalizarEmail(pessoa.email), externo: false } : { erro: "Não encontramos esse e-mail corporativo na lista de profissionais." };
    }
    const nome = email.split("@")[0]!.replace(/[._-]+/g, " ").replace(/\b\p{L}/gu, (letra) => letra.toUpperCase());
    return { nome, email, externo: true };
  }

  const igual = corporativas(diretorio).filter((p) => semAcento(p.nome) === semAcento(informado));
  if (igual.length === 1) return { nome: igual[0]!.nome, email: normalizarEmail(igual[0]!.email), externo: false };
  if (igual.length > 1) return { erro: "Há mais de um profissional com esse nome. Informe o e-mail do instrutor." };
  return { nome: informado, email: "", externo: true };
}

const ehHttps = (valor: string) => {
  try {
    return new URL(valor).protocol === "https:";
  } catch {
    return false;
  }
};

export function montarNovoTreinamento(entrada: {
  formulario: FormularioCadastro;
  id: string;
  responsavelEmail: string;
  setor: string;
  agoraUtc: string;
  diretorio: readonly ProfissionalRef[];
}): { treinamento: TreinamentoCatalogo } | { erros: string[] } {
  const f = entrada.formulario;
  const erros: string[] = [];
  const titulo = f.titulo.trim();
  const objetivo = f.objetivo.trim();
  const conteudo = f.conteudoProgramatico.trim();
  const link = f.linkVideoValidacao.trim();
  const material = f.materialApoioUrl.trim();

  if (titulo.length > LIMITES_CADASTRO.titulo) erros.push("O nome do treinamento aceita até 120 caracteres.");
  if (objetivo.length > LIMITES_CADASTRO.texto || conteudo.length > LIMITES_CADASTRO.texto) erros.push("Objetivo e conteúdo aceitam até 2.000 caracteres cada.");
  if (!(CLASSIFICACOES_CADASTRO as readonly string[]).includes(f.classificacao)) erros.push("Escolha a classificação.");
  if (!(FORMATOS_TREINAMENTO as readonly string[]).includes(f.formato)) erros.push("Escolha o formato.");
  const duracaoHoras = parseDuracaoHoras(f.duracao);
  if (duracaoHoras === null) erros.push("Informe a duração, por exemplo 2h30, 1,5 ou 40min.");
  const instrutor = resolverInstrutor(f.instrutor, entrada.diretorio);
  if ("erro" in instrutor) erros.push(instrutor.erro);
  if (link && (!ehHttps(link) || link.length > LIMITES_CADASTRO.url)) erros.push("O link do vídeo precisa começar com https://.");
  if (material && (!ehHttps(material) || material.length > LIMITES_CADASTRO.url)) erros.push("O link do material de apoio precisa começar com https://.");
  if (erros.length || duracaoHoras === null || "erro" in instrutor) return { erros: erros.length ? erros : ["Revise os campos do formulário."] };

  const formato = f.formato as FormatoTreinamento;
  const classificacao = f.classificacao as ClassificacaoTreinamento;
  const treinamento: TreinamentoCatalogo = {
    id: entrada.id,
    titulo,
    classificacao,
    formato,
    duracaoHoras,
    setor: entrada.setor.trim() || "Geral",
    objetivo,
    conteudoProgramatico: conteudo,
    instrutorNome: instrutor.nome,
    instrutorEmail: instrutor.email,
    instrutorExterno: instrutor.externo,
    responsavelEmail: normalizarEmail(entrada.responsavelEmail),
    ...(formato === "Vídeo aula" ? { linkVideoValidacao: link } : {}),
    ...(material ? { materialApoioUrl: material } : {}),
    status: "Pendente",
    criadoEmUtc: entrada.agoraUtc,
  };
  const validacao = validarCadastroTreinamento(treinamento);
  return validacao.length ? { erros: validacao } : { treinamento };
}

// ---------------------------------------------------------------------------
// T8 · Agendamento
// ---------------------------------------------------------------------------

export type OpcaoTreinamento = {
  id: string;
  titulo: string;
  formato: FormatoTreinamento;
  /** "Presencial · 2h" */
  meta: string;
  instrutor: string;
};

/** Quem agenda: líder, GP e admin (qualquer treinamento aprovado) e o responsável indicado no cadastro, nos seus. */
export function podeAgendarTreinamento(perfil: PerfilTreinamento, email: string, treinamento: Pick<TreinamentoCatalogo, "status" | "classificacao" | "responsavelEmail">): boolean {
  if (!ehTreinamentoDeCatalogo(treinamento)) return false;
  return podeCadastrarEAgendar(perfil) || mesmoEmail(treinamento.responsavelEmail, email);
}

export function treinamentosAgendaveis(dados: DadosTreinamentos, perfil: PerfilTreinamento, email: string): OpcaoTreinamento[] {
  return dados.treinamentos
    .filter((t) => podeAgendarTreinamento(perfil, email, t))
    .map((t) => ({
      id: t.id,
      titulo: t.titulo,
      formato: t.formato,
      meta: `${t.formato} · ${rotuloDuracao(t.duracaoHoras)}`,
      instrutor: t.instrutorNome,
    }))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
}

export type FormularioTurma = {
  /** AAAA-MM-DD (Brasília). */
  data: string;
  /** HH:MM */
  inicio: string;
  fim: string;
  sala: string;
  participantes: string[];
};

export type FormularioAgendamento = {
  treinamentoId: string;
  turmas: FormularioTurma[];
  /** Somente Vídeo aula. */
  mensagemVideoAula: string;
  /** Somente Vídeo aula: AAAA-MM-DD, opcional (vazio = 7 dias após a aprovação). */
  prazoVideoData: string;
};

const MODALIDADE_TEAMS: Record<FormatoTreinamento, PropostaTurma["modalidadeTeams"]> = {
  Presencial: "nao",
  "Online (Teams)": "online",
  Híbrido: "hibrido",
  "Vídeo aula": "nao",
};

export function montarAgendamento(entrada: {
  formulario: FormularioAgendamento;
  treinamento: TreinamentoCatalogo;
  responsavelEmail: string;
  existente?: AgendamentoTreinamento;
  diretorio: readonly ProfissionalRef[];
  agoraUtc: string;
  novoId: (prefixo: string) => string;
}): { agendamento: AgendamentoTreinamento } | { erros: string[] } {
  const { formulario, treinamento, existente, diretorio, agoraUtc } = entrada;
  const erros: string[] = [];
  const formato = treinamento.formato;
  const video = formato === "Vídeo aula";

  if (existente && existente.treinamentoId !== treinamento.id) return { erros: ["Não é possível trocar o treinamento de um agendamento. Crie um novo."] };
  if (formulario.turmas.length > CODIGOS_TURMA.length) return { erros: [`Agende no máximo ${CODIGOS_TURMA.length} turmas.`] };

  const vistos = new Map<string, string>();
  const turmas: PropostaTurma[] = formulario.turmas.map((turma, indice) => {
    const codigo = CODIGOS_TURMA[indice]!;
    const emails = [...new Set(turma.participantes.map(normalizarEmail))];
    for (const email of emails) {
      const pessoa = pessoaPorEmail(diretorio, email);
      if (!pessoa) erros.push(`${codigo}: ${email} não está na lista de profissionais.`);
      const anterior = vistos.get(email);
      if (anterior) erros.push(`${pessoa?.nome ?? email} está em ${anterior} e em ${codigo}. Cada pessoa participa de uma única turma.`);
      else vistos.set(email, codigo);
    }
    if (video) {
      return { codigo, inicioUtc: agoraUtc, fimUtc: agoraUtc, modalidadeTeams: "nao", participantesEmails: emails };
    }
    const inicio = brasiliaParaUtc(turma.data, turma.inicio);
    const fim = brasiliaParaUtc(turma.data, turma.fim);
    if (!inicio || !fim) erros.push(`${codigo}: informe a data e os horários de início e fim.`);
    const sala = turma.sala.trim();
    if (sala.length > LIMITES_CADASTRO.sala) erros.push(`${codigo}: a sala aceita até 80 caracteres.`);
    const usaSala = formato === "Presencial" || formato === "Híbrido";
    return {
      codigo,
      inicioUtc: inicio ?? agoraUtc,
      fimUtc: fim ?? agoraUtc,
      modalidadeTeams: MODALIDADE_TEAMS[formato],
      ...(usaSala && sala ? { sala } : {}),
      participantesEmails: emails,
    };
  });

  const mensagem = formulario.mensagemVideoAula.trim();
  if (mensagem.length > LIMITES_CADASTRO.mensagemVideo) erros.push("A mensagem aceita até 2.000 caracteres.");
  let prazoVideoAulaUtc: string | undefined;
  if (video && formulario.prazoVideoData.trim()) {
    prazoVideoAulaUtc = fimDoDiaBrasiliaUtc(formulario.prazoVideoData.trim()) ?? undefined;
    if (!prazoVideoAulaUtc) erros.push("Informe um prazo válido para o vídeo.");
  }
  if (erros.length) return { erros };

  const validacao = validarAgendamento({
    agoraUtc,
    formato,
    turmas,
    ...(video ? { mensagemVideoAula: mensagem } : {}),
    ...(prazoVideoAulaUtc ? { prazoVideoAulaUtc } : {}),
  });
  if (validacao.length) return { erros: validacao };

  const agendamento: AgendamentoTreinamento = {
    id: existente?.id ?? entrada.novoId("agd"),
    treinamentoId: treinamento.id,
    origem: existente?.origem ?? "Portal",
    formato,
    responsavelEmail: normalizarEmail(existente?.responsavelEmail ?? entrada.responsavelEmail),
    // Agendamento devolvido pela GP (Pendente) volta para a fila quando o responsável reenvia; o motivo some.
    statusAprovacao: !existente || existente.statusAprovacao === "Pendente" ? "Aguardando aprovação GP" : existente.statusAprovacao,
    situacao: existente?.situacao ?? "Pendente",
    turmas,
    ...(video ? { mensagemVideoAula: mensagem } : {}),
    ...(prazoVideoAulaUtc ? { prazoVideoAulaUtc } : {}),
    criadoEmUtc: existente?.criadoEmUtc ?? agoraUtc,
  };
  return { agendamento };
}

/** Editar: GP/admin sempre; o responsável só antes da data da turma e enquanto o agendamento não foi encerrado. */
export function avaliarEdicaoAgendamento(
  perfil: PerfilTreinamento,
  email: string,
  agendamento: Pick<AgendamentoTreinamento, "responsavelEmail" | "turmas" | "formato" | "statusAprovacao" | "situacao">,
  agoraUtc: string,
): { pode: boolean; motivo: string | null } {
  if (!agendamentoEmAberto(agendamento)) {
    return { pode: false, motivo: agendamento.situacao === "Finalizado" ? "Este agendamento já foi finalizado." : "Este agendamento foi encerrado e não pode mais ser editado." };
  }
  const antesDaData = agendamentoAntesDaData(agendamento, agoraUtc);
  const permitido = podeEditarOuCancelarAgendamento(perfil, { ehResponsavelDoAgendamento: mesmoEmail(agendamento.responsavelEmail, email), antesDaData });
  if (permitido) return { pode: true, motivo: null };
  return {
    pode: false,
    motivo: antesDaData ? "Só o responsável pelo agendamento e a Gestão de Pessoas editam." : "As turmas já começaram: depois da data, só a Gestão de Pessoas altera.",
  };
}

export type TurmaFormularioUI = { data: string; inicio: string; fim: string; sala: string; participantes: PessoaOpcao[] };

export type FormularioAgendamentoUI = {
  treinamentoId: string;
  turmas: TurmaFormularioUI[];
  mensagemVideoAula: string;
  prazoVideoData: string;
};

/** Agendamento gravado → valores iniciais do formulário de edição. */
export function formularioDoAgendamento(agendamento: AgendamentoTreinamento, diretorio: readonly ProfissionalRef[]): FormularioAgendamentoUI {
  return {
    treinamentoId: agendamento.treinamentoId,
    mensagemVideoAula: agendamento.mensagemVideoAula ?? "",
    prazoVideoData: agendamento.prazoVideoAulaUtc ? utcParaCamposBrasilia(agendamento.prazoVideoAulaUtc).data : "",
    turmas: agendamento.turmas.map((turma) => {
      const campos = utcParaCamposBrasilia(turma.inicioUtc);
      return {
        data: agendamento.formato === "Vídeo aula" ? "" : campos.data,
        inicio: agendamento.formato === "Vídeo aula" ? "" : campos.hora,
        fim: agendamento.formato === "Vídeo aula" ? "" : utcParaCamposBrasilia(turma.fimUtc).hora,
        sala: turma.sala ?? "",
        participantes: turma.participantesEmails.map((email) => {
          const pessoa = pessoaPorEmail(diretorio, email);
          return { email: normalizarEmail(email), nome: pessoa?.nome ?? email, departamento: pessoa?.departamento ?? "" };
        }),
      };
    }),
  };
}

/**
 * Turmas e presenças de um agendamento aprovado, a partir das propostas. Usada na aprovação da GP e quando o
 * responsável edita um agendamento já aprovado antes da data: reaproveita turmas (por código) e presenças
 * (por e-mail) e recalcula o prazo. Marcações anteriores são apagadas (remarcação).
 */
export function gerarTurmasEPresencas(entrada: {
  agendamento: AgendamentoTreinamento;
  turmasExistentes: readonly TurmaPresenca[];
  presencasExistentes: readonly PresencaHistorico[];
  diretorio: readonly ProfissionalRef[];
  agoraUtc: string;
  novoId: (prefixo: string) => string;
}): { turmas: TurmaPresenca[]; presencas: PresencaHistorico[] } {
  const { agendamento, diretorio, agoraUtc } = entrada;
  const video = agendamento.formato === "Vídeo aula";
  const turmas: TurmaPresenca[] = [];
  const presencas: PresencaHistorico[] = [];

  for (const proposta of agendamento.turmas) {
    const anterior = entrada.turmasExistentes.find((t) => t.agendamentoId === agendamento.id && t.codigoTurma === proposta.codigo);
    const escritorios = proposta.participantesEmails.map((email) => pessoaPorEmail(diretorio, email)?.escritorio ?? null);
    const prazo = video ? calcularPrazoVideoAulaUtc(agoraUtc, agendamento.prazoVideoAulaUtc) : calcularPrazoEfetivoTurmaUtc(proposta.fimUtc, escritorios);
    const turma: TurmaPresenca = {
      id: anterior?.id ?? entrada.novoId("tur"),
      agendamentoId: agendamento.id,
      codigoTurma: proposta.codigo,
      formato: agendamento.formato,
      ...(proposta.sala ? { sala: proposta.sala } : {}),
      ...(anterior?.linkReuniaoTeams ? { linkReuniaoTeams: anterior.linkReuniaoTeams } : {}),
      inicioUtc: proposta.inicioUtc,
      fimUtc: proposta.fimUtc,
      prazoConfirmacaoUtc: prazo,
      statusLista: video ? "Aguardando participantes" : "Aguardando turma",
      auditoria: anterior?.auditoria ?? [],
    };
    turmas.push(turma);

    for (const email of proposta.participantesEmails) {
      const pessoa = pessoaPorEmail(diretorio, email);
      const existente = entrada.presencasExistentes.find((p) => p.agendamentoId === agendamento.id && mesmoEmail(p.participanteEmail, email) && p.codigoTurma === proposta.codigo);
      presencas.push({
        id: existente?.id ?? entrada.novoId("pre"),
        agendamentoId: agendamento.id,
        turmaId: turma.id,
        codigoTurma: proposta.codigo,
        participanteEmail: normalizarEmail(email),
        participanteNome: pessoa?.nome ?? email,
        departamento: pessoa?.departamento ?? "",
        marcadoPeloResponsavel: video,
        respostaParticipante: "Sem resposta",
        presenca: "Pendente",
        validadoPelaGp: false,
        avaliacaoRespondida: false,
        auditoria: existente?.auditoria ?? [],
      });
    }
  }
  return { turmas, presencas };
}
