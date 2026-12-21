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
  emailsInstrutoresDoCadastro,
  podeAcessarPortal,
  podeCadastrarEAgendar,
  podeEditarOuCancelarAgendamento,
  rotuloInstrutores,
  validarAgendamento,
  validarCadastroTreinamento,
} from "./treinamentos.rules";
import { agendamentoAntesDaData, agendamentoEmAberto } from "./treinamentos-responsavel.rules";
import {
  ANALISES_CONHECIMENTO,
  CODIGOS_TURMA,
  FORMATOS_TREINAMENTO,
  METODOLOGIAS_CADASTRO,
  SALA_SO_ONLINE,
  type AgendamentoTreinamento,
  type ClassificacaoTreinamento,
  type CodigoTurma,
  type DepartamentoOpcao,
  type SalaOpcao,
  type DetalhesCadastro,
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

export const LIMITES_CADASTRO = { titulo: 120, texto: 2000, instrutor: 120, url: 500, mensagemVideo: 2000, sala: 80, local: 255, externos: 1000 } as const;

/** Classificações da coluna Classificação da lista 01, com o nome que o SharePoint mostra. */
export const OPCOES_CLASSIFICACAO_CADASTRO: readonly { valor: ClassificacaoTreinamento; rotulo: string }[] = [
  { valor: "Treinamento Interno (entre setores)", rotulo: "Treinamento (entre setores)" },
  { valor: "Intradepartamental", rotulo: "Treinamento (intrassetores)" },
  { valor: "Treinamento Obrigatório (Normativo/Regulatório)", rotulo: "Treinamento Obrigatório (Normativo/Regulatório)" },
  { valor: "Campanhas", rotulo: "Treinamento sobre Campanhas/ Programas Corporativos" },
  { valor: "Pós-graduação / Especialização", rotulo: "Pós Graduação/ Especialização" },
  { valor: "Curso/Treinamento externo por iniciativa do profissional", rotulo: "Curso/Treinamento externo por iniciativa do profissional" },
  { valor: "Levantamento de Necessidades de Treinamento - ANT", rotulo: "Levantamento de Necessidades de Treinamento - ANT" },
];
export const CLASSIFICACOES_CADASTRO: readonly ClassificacaoTreinamento[] = OPCOES_CLASSIFICACAO_CADASTRO.map((o) => o.valor);

/** Salas da demonstração local, quando a Lista de Salas do SharePoint não é lida. */
export const SALAS_DEMONSTRACAO: readonly SalaOpcao[] = [
  { id: "1", nome: "Sala de Treinamento" },
  { id: "2", nome: "Sala de Reuniões 1" },
  { id: "3", nome: "Sala de Reuniões 2" },
  { id: "4", nome: "Auditório" },
  { id: "5", nome: "Galpão – Sala 2" },
  { id: "6", nome: SALA_SO_ONLINE },
];

export function salasPresenciais(salas: readonly SalaOpcao[]): SalaOpcao[] {
  return salas.filter((sala) => sala.nome !== SALA_SO_ONLINE);
}

function salaDaLista(valor: string, salas: readonly SalaOpcao[]): SalaOpcao | undefined {
  const alvo = valor.trim();
  if (!alvo) return undefined;
  return salas.find((sala) => sala.id === alvo) ?? salas.find((sala) => sala.nome.toLowerCase() === alvo.toLowerCase());
}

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
  /** "Interno" (entre profissionais Cronos) ou "Externo" (terceiro). */
  tipoInstrutor: string;
  /** E-mails corporativos escolhidos na lista de profissionais. */
  instrutoresInternos: string[];
  /** E-mails de instrutores externos separados por ";". */
  instrutoresExternos: string;
  objetivo: string;
  conteudoProgramatico: string;
  resultadoEsperado: string;
  localInstituicao: string;
  localRealizacao: string;
  metodologia: string;
  /** "Sim" ou "Não". */
  possuiPreRequisito: string;
  preRequisitos: string;
  analiseConhecimento: string;
  /** "Sim" ou "Não". */
  necessitaReciclagem: string;
  prazoReciclagem: string;
  linkVideoValidacao: string;
  materialApoioUrl: string;
};

export type CampoCadastro = keyof FormularioCadastro;
/** Um erro por campo, para a tela mostrar junto dele sem perder o que foi preenchido. */
export type ErrosCadastro = { erros: string[]; porCampo: Partial<Record<CampoCadastro, string>> };

const ehHttps = (valor: string) => {
  try {
    return new URL(valor).protocol === "https:";
  } catch {
    return false;
  }
};

/** Instrutores internos (lista de profissionais) e externos (e-mails separados por ";"), validados por campo. */
export function resolverInstrutores(
  entrada: { tipo: string; internos: readonly string[]; externos: string },
  diretorio: readonly ProfissionalRef[],
): { internos: { email: string; nome: string }[]; externos: string[]; externo: boolean } | { porCampo: Partial<Record<CampoCadastro, string>> } {
  const porCampo: Partial<Record<CampoCadastro, string>> = {};
  if (entrada.tipo !== "Interno" && entrada.tipo !== "Externo") porCampo.tipoInstrutor = "Diga se o treinamento é interno ou externo.";

  const internos: { email: string; nome: string }[] = [];
  for (const email of [...new Set(entrada.internos.map(normalizarEmail))]) {
    const pessoa = pessoaPorEmail(diretorio, email);
    if (pessoa) internos.push({ email: normalizarEmail(pessoa.email), nome: pessoa.nome });
    else porCampo.instrutoresInternos = `${email} não está na lista de profissionais.`;
  }

  const textoExternos = entrada.externos.trim();
  const externos = [...new Set(textoExternos.split(";").map((t) => normalizarEmail(t)).filter(Boolean))];
  const invalido = externos.find((email) => !/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email));
  const corporativo = externos.find((email) => podeAcessarPortal(email));
  if (textoExternos.length > LIMITES_CADASTRO.externos) porCampo.instrutoresExternos = "Os instrutores externos aceitam até 1.000 caracteres.";
  else if (invalido) porCampo.instrutoresExternos = `"${invalido}" não é um e-mail válido. Separe os e-mails com ponto e vírgula (;).`;
  else if (corporativo) porCampo.instrutoresExternos = `${corporativo} é da Cronos: inclua em Instrutores internos.`;

  if (!porCampo.instrutoresInternos && !porCampo.instrutoresExternos) {
    if (entrada.tipo === "Interno" && internos.length === 0) porCampo.instrutoresInternos = "Treinamento interno precisa de pelo menos um instrutor da Cronos.";
    if (entrada.tipo === "Externo" && externos.length === 0) porCampo.instrutoresExternos = "Treinamento externo precisa do e-mail de pelo menos um instrutor externo.";
  }
  return Object.keys(porCampo).length ? { porCampo } : { internos, externos, externo: entrada.tipo === "Externo" };
}

export function montarNovoTreinamento(entrada: {
  formulario: FormularioCadastro;
  id: string;
  responsavelEmail: string;
  setor: string;
  agoraUtc: string;
  diretorio: readonly ProfissionalRef[];
}): { treinamento: TreinamentoCatalogo } | ErrosCadastro {
  const f = entrada.formulario;
  const porCampo: Partial<Record<CampoCadastro, string>> = {};
  const exigir = (campo: CampoCadastro, valor: string, mensagem: string, limite: number = LIMITES_CADASTRO.texto) => {
    if (!valor) porCampo[campo] = mensagem;
    else if (valor.length > limite) porCampo[campo] = `Este campo aceita até ${limite.toLocaleString("pt-BR")} caracteres.`;
    return valor;
  };

  const titulo = exigir("titulo", f.titulo.trim(), "Informe o nome do treinamento.", LIMITES_CADASTRO.titulo);
  if (!(CLASSIFICACOES_CADASTRO as readonly string[]).includes(f.classificacao)) porCampo.classificacao = "Escolha a classificação.";
  if (!(FORMATOS_TREINAMENTO as readonly string[]).includes(f.formato)) porCampo.formato = "Escolha o formato.";
  const duracaoHoras = parseDuracaoHoras(f.duracao);
  if (duracaoHoras === null) porCampo.duracao = "Informe a duração, por exemplo 2h30, 1,5 ou 40min.";
  const instrutores = resolverInstrutores({ tipo: f.tipoInstrutor, internos: f.instrutoresInternos, externos: f.instrutoresExternos }, entrada.diretorio);
  if ("porCampo" in instrutores) Object.assign(porCampo, instrutores.porCampo);
  const objetivo = exigir("objetivo", f.objetivo.trim(), "Descreva o objetivo do treinamento.");
  const conteudo = exigir("conteudoProgramatico", f.conteudoProgramatico.trim(), "Descreva os principais tópicos.");
  const resultadoEsperado = exigir("resultadoEsperado", f.resultadoEsperado.trim(), "Descreva o resultado esperado.");
  const localInstituicao = exigir("localInstituicao", f.localInstituicao.trim(), "Informe o local ou a instituição.", LIMITES_CADASTRO.local);
  const localRealizacao = exigir("localRealizacao", f.localRealizacao.trim(), "Informe o local de realização.", LIMITES_CADASTRO.local);
  if (!(METODOLOGIAS_CADASTRO as readonly string[]).includes(f.metodologia)) porCampo.metodologia = "Escolha a metodologia.";
  if (!(ANALISES_CONHECIMENTO as readonly string[]).includes(f.analiseConhecimento)) porCampo.analiseConhecimento = "Diga se o treinamento precisa de análise de conhecimento.";

  const comPreRequisito = f.possuiPreRequisito === "Sim";
  if (f.possuiPreRequisito !== "Sim" && f.possuiPreRequisito !== "Não") porCampo.possuiPreRequisito = "Diga se o treinamento tem pré-requisito.";
  const preRequisitos = comPreRequisito ? exigir("preRequisitos", f.preRequisitos.trim(), "Indique os pré-requisitos.") : "";

  const reciclagem = f.necessitaReciclagem === "Sim";
  if (f.necessitaReciclagem !== "Sim" && f.necessitaReciclagem !== "Não") porCampo.necessitaReciclagem = "Diga se o treinamento precisa de reciclagem.";
  const prazoReciclagem = reciclagem ? Number(f.prazoReciclagem.trim().replace(",", ".")) : null;
  if (reciclagem && !(prazoReciclagem !== null && Number.isInteger(prazoReciclagem) && prazoReciclagem > 0 && prazoReciclagem <= 120)) {
    porCampo.prazoReciclagem = "Informe o prazo de reciclagem em meses (de 1 a 120).";
  }

  const video = f.formato === "Vídeo aula";
  const link = f.linkVideoValidacao.trim();
  const material = f.materialApoioUrl.trim();
  if (video && !link) porCampo.linkVideoValidacao = "Vídeo aula exige o link do vídeo.";
  else if (video && (!ehHttps(link) || link.length > LIMITES_CADASTRO.url)) porCampo.linkVideoValidacao = "O link do vídeo precisa começar com https://.";
  if (material && (!ehHttps(material) || material.length > LIMITES_CADASTRO.url)) porCampo.materialApoioUrl = "O link do material de apoio precisa começar com https://.";

  if (Object.keys(porCampo).length || duracaoHoras === null || "porCampo" in instrutores) {
    const erros = Object.values(porCampo);
    return { erros: erros.length ? erros : ["Revise os campos do formulário."], porCampo };
  }

  const formato = f.formato as FormatoTreinamento;
  const treinamento: TreinamentoCatalogo = {
    id: entrada.id,
    titulo,
    classificacao: f.classificacao as ClassificacaoTreinamento,
    formato,
    duracaoHoras,
    setor: entrada.setor.trim() || "Geral",
    objetivo,
    conteudoProgramatico: conteudo,
    instrutorNome: rotuloInstrutores(instrutores.internos.map((i) => i.nome), instrutores.externos),
    instrutorEmail: instrutores.internos[0]?.email ?? instrutores.externos[0] ?? "",
    instrutorExterno: instrutores.externo,
    instrutoresInternos: instrutores.internos,
    instrutoresExternos: instrutores.externos,
    responsavelEmail: normalizarEmail(entrada.responsavelEmail),
    ...(video ? { linkVideoValidacao: link } : {}),
    ...(material ? { materialApoioUrl: material } : {}),
    detalhes: {
      resultadoEsperado,
      localInstituicao,
      localRealizacao,
      metodologia: f.metodologia as DetalhesCadastro["metodologia"],
      preRequisitos: comPreRequisito ? preRequisitos : null,
      analiseConhecimento: f.analiseConhecimento as DetalhesCadastro["analiseConhecimento"],
      prazoReciclagem,
    },
    status: "Pendente",
    criadoEmUtc: entrada.agoraUtc,
  };
  const validacao = validarCadastroTreinamento(treinamento);
  return validacao.length ? { erros: validacao, porCampo: {} } : { treinamento };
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
  /** Vídeo aula: o link informado no cadastro, que vai para os participantes. */
  linkVideo?: string;
};

/** Quem agenda: líder, GP e admin (qualquer treinamento aprovado) e o responsável indicado no cadastro, nos seus. */
export function podeAgendarTreinamento(perfil: PerfilTreinamento, email: string, treinamento: Pick<TreinamentoCatalogo, "status" | "classificacao" | "responsavelEmail">): boolean {
  if (!ehTreinamentoDeCatalogo(treinamento)) return false;
  return podeCadastrarEAgendar(perfil) || mesmoEmail(treinamento.responsavelEmail, email);
}

export const opcaoDoTreinamento = (t: TreinamentoCatalogo): OpcaoTreinamento => ({
  id: t.id,
  titulo: t.titulo,
  formato: t.formato,
  meta: `${t.formato} · ${rotuloDuracao(t.duracaoHoras)}`,
  instrutor: t.instrutorNome,
  ...(t.formato === "Vídeo aula" && t.linkVideoValidacao ? { linkVideo: t.linkVideoValidacao } : {}),
});

export function treinamentosAgendaveis(dados: DadosTreinamentos, perfil: PerfilTreinamento, email: string): OpcaoTreinamento[] {
  return dados.treinamentos
    .filter((t) => podeAgendarTreinamento(perfil, email, t))
    .map(opcaoDoTreinamento)
    .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
}

export type FormularioTurma = {
  /** Código já gravado (T1 a T5). Vazio em turma nova: recebe o primeiro código livre. */
  codigo?: string | undefined;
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
  /** Presencial ("nao"), Presencial + Teams ("hibrido") ou Só online ("online"); ignorado em vídeo aula. */
  modalidade: string;
  /** Somente Vídeo aula: texto opcional; o link do vídeo vem do cadastro. */
  mensagemVideoAula: string;
  /** Somente Vídeo aula: AAAA-MM-DD, opcional (vazio = 7 dias após a aprovação). */
  prazoVideoData: string;
  /** Somente Vídeo aula. */
  todaEmpresa: boolean;
  analiseConhecimento: string;
  necessitaReciclagem: string;
  /** AAAA-MM-DD, quando há reciclagem. */
  dataReciclagem: string;
  departamentosIds: string[];
};

/** Modalidade sugerida pelo formato do cadastro; o responsável pode trocar no agendamento. */
export const modalidadePadrao = (formato: FormatoTreinamento): PropostaTurma["modalidadeTeams"] =>
  formato === "Online (Teams)" ? "online" : formato === "Híbrido" ? "hibrido" : "nao";

const ehModalidade = (valor: string): valor is PropostaTurma["modalidadeTeams"] => valor === "nao" || valor === "hibrido" || valor === "online";

/** O tipo escolhido no agendamento vale mais que o formato do cadastro. */
export function formatoDaModalidade(modalidade: PropostaTurma["modalidadeTeams"], video = false): FormatoTreinamento {
  if (video) return "Vídeo aula";
  if (modalidade === "online") return "Online (Teams)";
  if (modalidade === "hibrido") return "Híbrido";
  return "Presencial";
}

/** Horas entre início e fim no mesmo dia (08:00 às 10:00 = 2); nulo se não der para calcular. */
export function duracaoDaTurmaHoras(inicio: string, fim: string): number | null {
  const minutos = (hora: string) => {
    const m = /^(\d{2}):(\d{2})$/.exec(hora);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = minutos(inicio), b = minutos(fim);
  return a === null || b === null || b <= a ? null : Math.round(((b - a) / 60) * 100) / 100;
}

/**
 * Cada turma mantém o código com que foi gravada (as colunas, o item de Anexos e as presenças são por código);
 * turmas novas ficam com os códigos livres. Assim, remover a T2 não move a T3 para as colunas da T2.
 */
function codigosDasTurmas(turmas: readonly FormularioTurma[], existentes: readonly string[]): (CodigoTurma | null)[] {
  const usados = new Set<string>();
  const fixos = turmas.map((t) => {
    const codigo = t.codigo?.trim() ?? "";
    if ((CODIGOS_TURMA as readonly string[]).includes(codigo) && existentes.includes(codigo) && !usados.has(codigo)) {
      usados.add(codigo);
      return codigo as CodigoTurma;
    }
    return null;
  });
  const livres = CODIGOS_TURMA.filter((c) => !usados.has(c));
  return fixos.map((codigo) => codigo ?? livres.shift() ?? null);
}

export function montarAgendamento(entrada: {
  formulario: FormularioAgendamento;
  treinamento: TreinamentoCatalogo;
  responsavelEmail: string;
  existente?: AgendamentoTreinamento;
  diretorio: readonly ProfissionalRef[];
  /** Itens da lista Departamentos; sem a lista, os IDs não são conferidos. */
  departamentos?: readonly DepartamentoOpcao[];
  /** Itens da Lista de Salas; com a lista, a sala precisa ser um desses IDs (ou o nome correspondente). */
  salas?: readonly SalaOpcao[];
  agoraUtc: string;
  novoId: (prefixo: string) => string;
}): { agendamento: AgendamentoTreinamento } | { erros: string[] } {
  const { formulario, treinamento, existente, diretorio, agoraUtc } = entrada;
  const erros: string[] = [];
  const video = treinamento.formato === "Vídeo aula";

  if (existente && existente.treinamentoId !== treinamento.id) return { erros: ["Não é possível trocar o treinamento de um agendamento. Crie um novo."] };
  if (formulario.turmas.length > CODIGOS_TURMA.length) return { erros: [`Agende no máximo ${CODIGOS_TURMA.length} turmas.`] };
  if (!video && !ehModalidade(formulario.modalidade)) erros.push("Escolha se a turma é presencial, presencial + Teams ou só online.");
  const modalidade = video || !ehModalidade(formulario.modalidade) ? "nao" : formulario.modalidade;
  const formato = formatoDaModalidade(modalidade, video);
  const todaEmpresa = video && formulario.todaEmpresa;
  if (video && !treinamento.linkVideoValidacao) erros.push("O cadastro desta vídeo aula não tem o link do vídeo. Peça à Gestão de Pessoas para incluir.");

  const codigos = codigosDasTurmas(formulario.turmas, existente?.turmas.map((t) => t.codigo) ?? []);
  const vistos = new Map<string, string>();
  const turmas: PropostaTurma[] = formulario.turmas.map((turma, indice) => {
    const codigo = codigos[indice] ?? CODIGOS_TURMA[indice]!;
    const emails = todaEmpresa ? [] : [...new Set(turma.participantes.map(normalizarEmail))];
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
    const escolhida = modalidade === "online" ? SALA_SO_ONLINE : turma.sala.trim();
    const daLista = entrada.salas ? salaDaLista(escolhida, entrada.salas) : undefined;
    if (entrada.salas && modalidade !== "online" && escolhida && !daLista) erros.push(`${codigo}: escolha a sala na Lista de Salas.`);
    const sala = daLista?.nome ?? escolhida;
    const salaId = daLista?.id ?? (modalidade === "online" ? salaDaLista(SALA_SO_ONLINE, entrada.salas ?? [])?.id : undefined);
    if (sala.length > LIMITES_CADASTRO.sala) erros.push(`${codigo}: a sala aceita até 80 caracteres.`);
    return {
      codigo,
      inicioUtc: inicio ?? agoraUtc,
      fimUtc: fim ?? agoraUtc,
      modalidadeTeams: modalidade,
      ...(sala ? { sala } : {}),
      ...(salaId ? { salaId } : {}),
      participantesEmails: emails,
    };
  });
  turmas.sort((a, b) => a.codigo.localeCompare(b.codigo));

  const mensagem = formulario.mensagemVideoAula.trim();
  if (mensagem.length > LIMITES_CADASTRO.mensagemVideo) erros.push("A mensagem aceita até 2.000 caracteres.");
  let prazoVideoAulaUtc: string | undefined;
  if (video && formulario.prazoVideoData.trim()) {
    prazoVideoAulaUtc = fimDoDiaBrasiliaUtc(formulario.prazoVideoData.trim()) ?? undefined;
    if (!prazoVideoAulaUtc) erros.push("Informe um prazo válido para o vídeo.");
  }

  if (formulario.analiseConhecimento !== "Sim" && formulario.analiseConhecimento !== "Não") erros.push("Diga se há necessidade de análise de conhecimento.");
  if (formulario.necessitaReciclagem !== "Sim" && formulario.necessitaReciclagem !== "Não") erros.push("Diga se há necessidade de reciclagem.");
  let reciclagemPrevistaUtc: string | null = null;
  if (formulario.necessitaReciclagem === "Sim") {
    reciclagemPrevistaUtc = brasiliaParaUtc(formulario.dataReciclagem.trim(), "12:00");
    if (!reciclagemPrevistaUtc) erros.push("Informe a data prevista para a reciclagem.");
    else if (Date.parse(reciclagemPrevistaUtc) <= Date.parse(agoraUtc)) erros.push("A data prevista para a reciclagem precisa estar no futuro.");
  }
  const departamentosIds = [...new Set(formulario.departamentosIds.map((id) => id.trim()).filter(Boolean))];
  if (entrada.departamentos) {
    const conhecidos = new Set(entrada.departamentos.map((d) => d.id));
    if (departamentosIds.some((id) => !conhecidos.has(id))) erros.push("Escolha os departamentos na lista.");
  }
  if (erros.length) return { erros };

  const validacao = validarAgendamento({
    agoraUtc,
    formato,
    turmas,
    ...(prazoVideoAulaUtc ? { prazoVideoAulaUtc } : {}),
    todaEmpresa,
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
    emailsInstrutor: emailsInstrutoresDoCadastro(treinamento),
    detalhes: { analiseConhecimento: formulario.analiseConhecimento === "Sim", reciclagemPrevistaUtc, departamentosIds, todaEmpresa },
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

export type TurmaFormularioUI = { codigo?: string; data: string; inicio: string; fim: string; sala: string; participantes: PessoaOpcao[] };

export type FormularioAgendamentoUI = Omit<FormularioAgendamento, "turmas"> & { turmas: TurmaFormularioUI[] };

/** Agendamento gravado → valores iniciais do formulário de edição. */
export function formularioDoAgendamento(agendamento: AgendamentoTreinamento, diretorio: readonly ProfissionalRef[], salas: readonly SalaOpcao[] = []): FormularioAgendamentoUI {
  const video = agendamento.formato === "Vídeo aula";
  const detalhes = agendamento.detalhes;
  return {
    treinamentoId: agendamento.treinamentoId,
    modalidade: agendamento.turmas[0]?.modalidadeTeams ?? modalidadePadrao(agendamento.formato),
    mensagemVideoAula: agendamento.mensagemVideoAula ?? "",
    prazoVideoData: agendamento.prazoVideoAulaUtc ? utcParaCamposBrasilia(agendamento.prazoVideoAulaUtc).data : "",
    todaEmpresa: detalhes?.todaEmpresa ?? false,
    analiseConhecimento: detalhes?.analiseConhecimento ? "Sim" : "Não",
    necessitaReciclagem: detalhes?.reciclagemPrevistaUtc ? "Sim" : "Não",
    dataReciclagem: detalhes?.reciclagemPrevistaUtc ? utcParaCamposBrasilia(detalhes.reciclagemPrevistaUtc).data : "",
    departamentosIds: [...(detalhes?.departamentosIds ?? [])],
    turmas: agendamento.turmas.map((turma) => {
      const campos = utcParaCamposBrasilia(turma.inicioUtc);
      const salaLista = turma.salaId ? salas.find((s) => s.id === turma.salaId) : salaDaLista(turma.sala ?? "", salas);
      return {
        codigo: turma.codigo,
        data: video ? "" : campos.data,
        inicio: video ? "" : campos.hora,
        fim: video ? "" : utcParaCamposBrasilia(turma.fimUtc).hora,
        sala: turma.modalidadeTeams === "online" ? "" : salas.length ? salaLista?.id ?? "" : turma.sala ?? "",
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
  const formatoDaTurma = (proposta: PropostaTurma): FormatoTreinamento => formatoDaModalidade(proposta.modalidadeTeams, video);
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
      formato: formatoDaTurma(proposta),
      ...(proposta.sala ? { sala: proposta.sala } : {}),
      ...(anterior?.linkReuniaoTeams ? { linkReuniaoTeams: anterior.linkReuniaoTeams } : {}),
      inicioUtc: proposta.inicioUtc,
      fimUtc: proposta.fimUtc,
      prazoConfirmacaoUtc: prazo,
      statusLista: video ? "Aguardando participantes" : "Pendente",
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
