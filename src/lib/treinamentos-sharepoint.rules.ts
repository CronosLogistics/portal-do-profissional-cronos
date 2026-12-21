import { normalizarEmail } from "./departamentos.rules";
import { gerarTurmasEPresencas } from "./treinamentos-cadastro.rules";
import { rotuloInstrutores, separarEmails, textoEmailsInstrutor } from "./treinamentos.rules";
import {
  ANALISES_CONHECIMENTO,
  AVALIACAO_GERAL,
  CLASSIFICACOES_TREINAMENTO,
  METODOLOGIAS_CADASTRO,
  type DetalhesAgendamento,
  type DetalhesCadastro,
  CODIGOS_TURMA,
  ESCALA_CONCORDANCIA,
  STATUS_LISTA_TURMA,
  type AgendamentoTreinamento,
  type AvaliacaoGeral,
  type AvaliacaoTreinamento,
  type ClassificacaoTreinamento,
  type CodigoTurma,
  type Concordancia,
  type FormatoTreinamento,
  type PontuacaoSemestral,
  type PresencaHistorico,
  type PresencaStatus,
  type ProfissionalRef,
  type PropostaTurma,
  type RegistroAuditoriaManual,
  type SituacaoAgendamento,
  type StatusAprovacaoAgendamento,
  type StatusListaTurma,
  type TreinamentoCatalogo,
  type TurmaPresenca,
} from "./treinamentos-types";

/**
 * Tradução entre as listas do SharePoint (People Management Team Group) e os contratos do portal.
 * Arquivo puro: recebe os itens como o Graph devolve e nunca faz chamadas. Os nomes internos das colunas
 * ficam só aqui; o portal nunca grava os campos de controle dos fluxos (ID_T*, Cadastrado Histórico etc.).
 */

export type ItemSp = { id: string; fields: Record<string, unknown> };
export type PessoaSp = { email: string; nome: string };
/** Lista de usuários do site: ID de pesquisa → pessoa. */
export type UsuariosSp = ReadonlyMap<string, PessoaSp>;
export type CamposSp = Record<string, unknown>;

export type ComplementoCadastro = { responsavelEmail?: string; setor?: string; materialApoioUrl?: string; instrutorNome?: string };
export type ComplementoAgendamento = {
  fins?: Partial<Record<CodigoTurma, string>>;
  salas?: Partial<Record<CodigoTurma, string>>;
  salaIds?: Partial<Record<CodigoTurma, string>>;
};

const texto = (valor: unknown): string => (typeof valor === "string" ? valor.trim() : "");
const numero = (valor: unknown): number | null => {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  const t = texto(valor);
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};
const instante = (valor: unknown): string | undefined => {
  const t = texto(valor);
  if (!t) return undefined;
  const data = new Date(t);
  return Number.isNaN(data.getTime()) ? undefined : data.toISOString();
};
const idDe = (valor: unknown): string => {
  const n = numero(valor);
  return n === null ? "" : String(n);
};

export const nomeSemSufixo = (nome: string): string => nome.replace(/\s*-\s*Cronos Logistics$/i, "").trim();
export const idTurma = (agendamentoId: string, codigo: CodigoTurma): string => `${agendamentoId}-${codigo}`;
export const ehIdSharePoint = (id: string): boolean => /^\d+$/.test(id);

/** Campo de pessoa (uma ou várias) como o Graph devolve com `expand=fields`. */
function pessoasDoCampo(valor: unknown, usuarios: UsuariosSp): PessoaSp[] {
  if (!Array.isArray(valor)) return [];
  const pessoas: PessoaSp[] = [];
  for (const bruto of valor) {
    if (!bruto || typeof bruto !== "object") continue;
    const item = bruto as Record<string, unknown>;
    const conhecido = usuarios.get(idDe(item["LookupId"]));
    const email = normalizarEmail(texto(item["Email"]) || conhecido?.email || "");
    if (!email) continue;
    pessoas.push({ email, nome: conhecido?.nome || nomeSemSufixo(texto(item["LookupValue"])) || email });
  }
  return pessoas;
}

// ---------------------------------------------------------------------------
// Classificação e formato
// ---------------------------------------------------------------------------

const CLASSIFICACAO_DO_SP: Record<string, ClassificacaoTreinamento> = {
  "Treinamento (entre setores)": "Treinamento Interno (entre setores)",
  "Treinamento (intrassetores)": "Intradepartamental",
  "Treinamento sobre Campanhas/ Programas Corporativos": "Campanhas",
  "Pós Graduação/ Especialização": "Pós-graduação / Especialização",
};
const CLASSIFICACAO_PARA_SP: Partial<Record<ClassificacaoTreinamento, string>> = Object.fromEntries(
  Object.entries(CLASSIFICACAO_DO_SP).map(([sp, portal]) => [portal, sp]),
);

/** Opções antigas da lista viram as do portal; as que não têm equivalente seguem com o nome original (sem pontos). */
export function classificacaoDoSharePoint(valor: unknown): ClassificacaoTreinamento {
  const t = texto(valor);
  if ((CLASSIFICACOES_TREINAMENTO as readonly string[]).includes(t)) return t as ClassificacaoTreinamento;
  return CLASSIFICACAO_DO_SP[t] ?? ((t || "Intradepartamental") as ClassificacaoTreinamento);
}
export const classificacaoParaSharePoint = (classificacao: ClassificacaoTreinamento): string => CLASSIFICACAO_PARA_SP[classificacao] ?? classificacao;

export function formatoDoSharePoint(valor: unknown): FormatoTreinamento {
  const t = texto(valor).toLowerCase();
  if (t.startsWith("vídeo") || t.startsWith("video")) return "Vídeo aula";
  if (t.startsWith("híbrido") || t.startsWith("hibrido")) return "Híbrido";
  if (t.startsWith("online")) return "Online (Teams)";
  return "Presencial";
}
const FORMATO_PARA_SP: Record<FormatoTreinamento, string> = { Presencial: "Presencial", "Online (Teams)": "Online", Híbrido: "Híbrido - Síncrono", "Vídeo aula": "Vídeo aula" };

// ---------------------------------------------------------------------------
// 01 - Treinamentos
// ---------------------------------------------------------------------------

const escolha = <T extends string>(valor: unknown, opcoes: readonly T[], padrao: T): T => {
  const t = texto(valor);
  return (opcoes as readonly string[]).includes(t) ? (t as T) : padrao;
};

function detalhesDoItem(f: Record<string, unknown>): DetalhesCadastro {
  const reciclagem = texto(f["NecessitaReciclagem_x003f_"]) === "Sim";
  return {
    resultadoEsperado: texto(f["ResultadoEsperado"]),
    localInstituicao: texto(f["Local_x002f_Institui_x00e7__x00e"]),
    localRealizacao: texto(f["LocaldeRealiza_x00e7__x00e3_o"]),
    metodologia: escolha(f["Qualametodologiaqueser_x00e1_uti"], METODOLOGIAS_CADASTRO, "N/A"),
    preRequisitos: texto(f["Otreinamentopossuipr_x00e9__x002"]) === "Sim" ? texto(f["Seotreinamentopossuipr_x00e9__x0"]) || "Sim" : null,
    analiseConhecimento: escolha(f["NecessitaAn_x00e1_lisedeConhecim"], ANALISES_CONHECIMENTO, "Pendente de validação"),
    prazoReciclagem: reciclagem ? numero(f["Prazodereciclagem"]) ?? 0 : null,
  };
}

export function treinamentoDoItem(item: ItemSp, usuarios: UsuariosSp, complemento: ComplementoCadastro = {}): TreinamentoCatalogo {
  const f = item.fields;
  const internos = pessoasDoCampo(f["Instrutor_x0020_interno"], usuarios);
  const externoTexto = texto(f["InstrutorExterno"]);
  const externos = separarEmails(externoTexto);
  const tipo = texto(f["Externo_x002f_Interno"]);
  const status = texto(f["Status"]);
  const motivo = texto(f["MotivodaReprova_x00e7__x00e3_o"]);
  const link = texto(f["LinkVideoValidacao"]);
  const material = complemento.materialApoioUrl?.trim();
  const nomeExterno = internos.length === 0 ? complemento.instrutorNome?.trim() : undefined;
  return {
    id: item.id,
    titulo: texto(f["Title"]) || "Treinamento sem nome",
    classificacao: classificacaoDoSharePoint(f["Classifica_x00e7__x00e3_o"]),
    formato: formatoDoSharePoint(f["Formato"]),
    duracaoHoras: numero(f["TempodeDura_x00e7__x00e3_o"]) ?? 1,
    setor: complemento.setor?.trim() || "Geral",
    objetivo: texto(f["Objetivo"]),
    conteudoProgramatico: texto(f["PrincipaisT_x00f3_picos"]),
    instrutorNome: nomeExterno || rotuloInstrutores(internos.map((i) => i.nome), externos) || externoTexto || "Não informado",
    instrutorEmail: internos[0]?.email ?? externos[0] ?? "",
    instrutorExterno: tipo ? tipo === "Externo" : internos.length === 0,
    instrutoresInternos: internos,
    instrutoresExternos: externos,
    responsavelEmail: normalizarEmail(complemento.responsavelEmail || usuarios.get(idDe(f["AuthorLookupId"]))?.email || ""),
    ...(link ? { linkVideoValidacao: link } : {}),
    ...(material ? { materialApoioUrl: material } : {}),
    detalhes: detalhesDoItem(f),
    status: status === "Aprovado" || status === "Reprovado" ? status : "Pendente",
    ...(motivo ? { motivoReprovacao: motivo } : {}),
    criadoEmUtc: instante(f["Created"]) ?? new Date(0).toISOString(),
  };
}

function camposDosDetalhes(d: DetalhesCadastro): CamposSp {
  return {
    ResultadoEsperado: d.resultadoEsperado,
    Local_x002f_Institui_x00e7__x00e: d.localInstituicao,
    LocaldeRealiza_x00e7__x00e3_o: d.localRealizacao,
    Qualametodologiaqueser_x00e1_uti: d.metodologia,
    Otreinamentopossuipr_x00e9__x002: d.preRequisitos ? "Sim" : "Não",
    Seotreinamentopossuipr_x00e9__x0: d.preRequisitos ?? "",
    NecessitaAn_x00e1_lisedeConhecim: d.analiseConhecimento,
    NecessitaReciclagem_x003f_: d.prazoReciclagem === null ? "Não" : "Sim",
    Prazodereciclagem: d.prazoReciclagem,
  };
}

/** Instrutores internos do cadastro (os antigos guardavam só o principal em `instrutorEmail`). */
export const instrutoresInternosDe = (t: Pick<TreinamentoCatalogo, "instrutoresInternos" | "instrutorExterno" | "instrutorEmail" | "instrutorNome">): readonly { email: string; nome: string }[] =>
  t.instrutoresInternos ?? (!t.instrutorExterno && t.instrutorEmail ? [{ email: t.instrutorEmail, nome: t.instrutorNome }] : []);

/** Campos graváveis do cadastro. `idUsuario` devolve o ID de pesquisa do e-mail na lista de usuários do site. */
export function camposDoTreinamento(t: TreinamentoCatalogo, idUsuario: (email: string) => number | undefined): CamposSp {
  const internos = instrutoresInternosDe(t).map((i) => idUsuario(i.email)).filter((id): id is number => id !== undefined);
  const externos = t.instrutoresExternos ? t.instrutoresExternos.join(";") : t.instrutorExterno ? t.instrutorEmail || t.instrutorNome : "";
  return {
    Title: t.titulo,
    TempodeDura_x00e7__x00e3_o: t.duracaoHoras,
    Classifica_x00e7__x00e3_o: classificacaoParaSharePoint(t.classificacao),
    Externo_x002f_Interno: t.instrutorExterno ? "Externo" : "Interno",
    Objetivo: t.objetivo,
    PrincipaisT_x00f3_picos: t.conteudoProgramatico,
    Formato: FORMATO_PARA_SP[t.formato],
    Status: t.status,
    MotivodaReprova_x00e7__x00e3_o: t.motivoReprovacao ?? "",
    InstrutorExterno: externos,
    "Instrutor_x0020_internoLookupId@odata.type": "Collection(Edm.Int32)",
    Instrutor_x0020_internoLookupId: internos,
    LinkVideoValidacao: t.linkVideoValidacao ?? "",
    ...(t.detalhes ? camposDosDetalhes(t.detalhes) : {}),
  };
}

/** Valores das colunas obrigatórias da lista 01 para cadastros sem `detalhes`: entram só na criação. */
export function camposPadraoNovoTreinamento(t: TreinamentoCatalogo): CamposSp {
  const local = t.formato === "Vídeo aula" || t.formato === "Online (Teams)" ? "Online" : "Cronos Logistics";
  return {
    Local_x002f_Institui_x00e7__x00e: "Cronos Logistics",
    LocaldeRealiza_x00e7__x00e3_o: local,
    ResultadoEsperado: "N/A",
    NecessitaAn_x00e1_lisedeConhecim: "Pendente de validação",
    NecessitaReciclagem_x003f_: "Não",
    Qualametodologiaqueser_x00e1_uti: "N/A",
    Otreinamentopossuipr_x00e9__x002: "Não",
  };
}

// ---------------------------------------------------------------------------
// 02 - Agendamento de Treinamentos
// ---------------------------------------------------------------------------

const COLUNAS_TURMA: readonly { codigo: CodigoTurma; data: string; pessoas: string; sala: string; link: string; deseja?: string }[] = [
  { codigo: "T1", data: "DataSugerida", pessoas: "Turma1", sala: "Cason_x00e3_osejaonline_x002c_em", link: "LinkdaReuni_x00e3_o" },
  { codigo: "T2", data: "DataSugerida_x002d_2_x00aa_Turma", pessoas: "_x0032__x00aa_Turma", sala: "ReservaSala_x002d_2_x00aa_Turma_", link: "LinkdaReuni_x00e3_o_x002d_T2", deseja: "Deseja_x0020_cadastrar_x0020_uma" },
  { codigo: "T3", data: "DataSugerida_x002d_3_x00aa_Turma", pessoas: "_x0033__x00aa_Turma", sala: "ReservaSala_x002d_3_x00aa_Turma_", link: "LinkdaReuni_x00e3_o_x002d_T3", deseja: "Deseja_x0020_cadastrar_x0020_uma0" },
  { codigo: "T4", data: "DataSugerida_x002d_4_x00aa_Turma", pessoas: "_x0034__x00aa_Turma", sala: "ReservaSala_x002d_4_x00aa_Turma_", link: "LinkdaReuniao_T4", deseja: "Desejacadastraruma4_x00ba_turma_" },
  { codigo: "T5", data: "DataSugerida_x002d_5_x00aa_Turma", pessoas: "_x0035__x00aa_Turma", sala: "ReservaSala_x002d_5_x00aa_Turma_", link: "LinkdaReuniao_T5", deseja: "Desejacadastraruma5_x00aa_turma_" },
];

const MODALIDADE: Record<FormatoTreinamento, PropostaTurma["modalidadeTeams"]> = { Presencial: "nao", "Online (Teams)": "online", Híbrido: "hibrido", "Vídeo aula": "nao" };

function statusAprovacaoDoSp(valor: unknown): StatusAprovacaoAgendamento {
  const t = texto(valor);
  if (t === "Programado") return "Aprovado";
  return t === "Aprovado" || t === "Reprovado" || t === "Cancelado" || t === "Aguardando aprovação GP" ? t : "Pendente";
}
function situacaoDoSp(valor: unknown): SituacaoAgendamento {
  const t = texto(valor);
  if (t === "Reprovado") return "Cancelado";
  return t === "Agendado" || t === "Finalizado" || t === "Cancelado" ? t : "Pendente";
}

export function agendamentoDoItem(
  item: ItemSp,
  usuarios: UsuariosSp,
  treinamento: Pick<TreinamentoCatalogo, "formato" | "duracaoHoras"> | undefined,
  salas: ReadonlyMap<string, string>,
  complemento: ComplementoAgendamento | undefined,
): AgendamentoTreinamento {
  const f = item.fields;
  const criadoEmUtc = instante(f["Created"]) ?? new Date(0).toISOString();
  const video = f["VideoAula"] === true || treinamento?.formato === "Vídeo aula";
  const precisaLink = texto(f["Online_x003f_"]);
  const duracaoMs = Math.max(0.25, treinamento?.duracaoHoras ?? 1) * 3_600_000;
  // A modalidade escolhida no agendamento vale mais que o formato do cadastro.
  const modalidade: PropostaTurma["modalidadeTeams"] = video
    ? "nao"
    : precisaLink === "Só online" ? "online" : precisaLink === "Sim" ? "hibrido" : precisaLink === "Não" ? "nao" : MODALIDADE[treinamento?.formato ?? "Presencial"];
  const formato: FormatoTreinamento = video
    ? "Vídeo aula"
    : modalidade === "online" ? "Online (Teams)" : modalidade === "hibrido" ? "Híbrido" : "Presencial";

  const turmas: PropostaTurma[] = [];
  for (const coluna of COLUNAS_TURMA) {
    const participantes = pessoasDoCampo(f[coluna.pessoas], usuarios).map((p) => p.email);
    const inicio = instante(f[coluna.data]);
    if (!inicio && participantes.length === 0) continue;
    if (!inicio && !video) continue;
    const inicioUtc = inicio ?? criadoEmUtc;
    const fimSalvo = complemento?.fins?.[coluna.codigo];
    const fimUtc = video ? inicioUtc : fimSalvo && fimSalvo > inicioUtc ? fimSalvo : new Date(new Date(inicioUtc).getTime() + duracaoMs).toISOString();
    const salaId = idDe(f[`${coluna.sala}LookupId`]) || complemento?.salaIds?.[coluna.codigo] || "";
    const sala = (salaId ? salas.get(salaId) : undefined) ?? complemento?.salas?.[coluna.codigo];
    turmas.push({
      codigo: coluna.codigo,
      inicioUtc,
      fimUtc,
      ...(sala && !video ? { sala } : {}),
      ...(salaId && !video ? { salaId } : {}),
      modalidadeTeams: modalidade,
      participantesEmails: [...new Set(participantes)],
    });
  }

  const mensagem = texto(f["CorpoEmailVideo"]);
  const prazo = instante(f["PrazoVideo"]);
  const emailsInstrutor = separarEmails(texto(f["E_x002d_mailInstrutor"]));
  const motivo = texto(f["Motivodareprova_x00e7__x00e3_o"]);
  const departamentosIds = Array.isArray(f["Departamento"])
    ? (f["Departamento"] as unknown[]).map((d) => (d && typeof d === "object" ? idDe((d as Record<string, unknown>)["LookupId"]) : "")).filter(Boolean)
    : [];
  const detalhes: DetalhesAgendamento = {
    analiseConhecimento: texto(f["H_x00e1_necessidadedeAn_x00e1_li"]) === "Sim",
    reciclagemPrevistaUtc: texto(f["NecessidadedeReciclagem"]) === "Sim" ? instante(f["DataPrevistaparaReciclagem"]) ?? null : null,
    departamentosIds,
    todaEmpresa: video && texto(f["Aplica_x00e7__x00e3_oatodaaempre"]) === "Sim",
  };
  return {
    id: item.id,
    treinamentoId: idDe(f["TreinamentoLookupId"]),
    origem: complemento ? "Portal" : "SharePoint",
    formato,
    responsavelEmail: normalizarEmail(usuarios.get(idDe(f["Respons_x00e1_velpeloTreinamentoLookupId"]))?.email ?? ""),
    statusAprovacao: statusAprovacaoDoSp(f["Aprovado"]),
    situacao: situacaoDoSp(f["StatusdoTreinamento"]),
    turmas,
    ...(video && mensagem ? { mensagemVideoAula: mensagem } : {}),
    ...(video && prazo ? { prazoVideoAulaUtc: prazo } : {}),
    ...(emailsInstrutor.length ? { emailsInstrutor } : {}),
    detalhes,
    ...(motivo ? { motivoReprovacaoOuCancelamento: motivo } : {}),
    criadoEmUtc,
  };
}

/** Link da reunião do Teams de cada turma (campo de hiperlink preenchido pelo fluxo; só leitura). */
export function linksDeReuniao(item: ItemSp): Partial<Record<CodigoTurma, string>> {
  const links: Partial<Record<CodigoTurma, string>> = {};
  for (const coluna of COLUNAS_TURMA) {
    const valor = item.fields[coluna.link];
    const url = typeof valor === "string" ? valor.trim() : valor && typeof valor === "object" ? texto((valor as Record<string, unknown>)["Url"]) : "";
    if (url.startsWith("https://")) links[coluna.codigo] = url;
  }
  return links;
}

export type ResolucaoSp = {
  idUsuario: (email: string) => number | undefined;
  idSala: (nome: string) => number | undefined;
};

/**
 * Campos graváveis do agendamento. Pessoas sem cadastro na lista de usuários do site voltam em `semCadastro`:
 * o chamador decide se bloqueia a gravação (só quando esses campos realmente mudam).
 */
export function camposDoAgendamento(agendamento: AgendamentoTreinamento, titulo: string, resolver: ResolucaoSp): { campos: CamposSp; semCadastro: string[] } {
  const semCadastro: string[] = [];
  const idDaPessoa = (email: string) => {
    const id = resolver.idUsuario(email);
    if (id === undefined) semCadastro.push(email);
    return id;
  };
  const video = agendamento.formato === "Vídeo aula";
  const modalidade = agendamento.turmas[0]?.modalidadeTeams ?? MODALIDADE[agendamento.formato];
  const responsavel = idDaPessoa(agendamento.responsavelEmail);
  const campos: CamposSp = {
    Title: titulo,
    TreinamentoLookupId: Number(agendamento.treinamentoId),
    Aprovado: agendamento.statusAprovacao,
    StatusdoTreinamento: agendamento.situacao,
    Motivodareprova_x00e7__x00e3_o: agendamento.motivoReprovacaoOuCancelamento ?? "",
    Online_x003f_: modalidade === "online" ? "Só online" : modalidade === "hibrido" ? "Sim" : "Não",
    Respons_x00e1_velpeloTreinamentoLookupId: responsavel ?? null,
    VideoAula: video,
    CorpoEmailVideo: agendamento.mensagemVideoAula ?? "",
    PrazoVideo: agendamento.prazoVideoAulaUtc ?? null,
    E_x002d_mailInstrutor: textoEmailsInstrutor(agendamento.emailsInstrutor ?? []),
  };
  for (const coluna of COLUNAS_TURMA) {
    const turma = agendamento.turmas.find((t) => t.codigo === coluna.codigo);
    if (coluna.deseja) campos[coluna.deseja] = turma ? "Sim" : "Não";
    campos[coluna.data] = turma && !video ? turma.inicioUtc : null;
    campos[`${coluna.pessoas}LookupId@odata.type`] = "Collection(Edm.Int32)";
    campos[`${coluna.pessoas}LookupId`] = (turma?.participantesEmails ?? []).map(idDaPessoa).filter((id): id is number => id !== undefined);
    const idSala = turma?.salaId && /^\d+$/.test(turma.salaId) ? Number(turma.salaId) : turma?.sala ? resolver.idSala(turma.sala) : undefined;
    campos[`${coluna.sala}LookupId`] = idSala ?? null;
  }
  const d = agendamento.detalhes;
  if (d) {
    campos["H_x00e1_necessidadedeAn_x00e1_li"] = d.analiseConhecimento ? "Sim" : "Não";
    campos["NecessidadedeReciclagem"] = d.reciclagemPrevistaUtc ? "Sim" : "Não";
    campos["DataPrevistaparaReciclagem"] = d.reciclagemPrevistaUtc;
    campos["DepartamentoLookupId@odata.type"] = "Collection(Edm.Int32)";
    campos["DepartamentoLookupId"] = d.departamentosIds.map(Number).filter((id) => Number.isInteger(id) && id > 0);
    campos["Aplica_x00e7__x00e3_oatodaaempre"] = video && d.todaEmpresa ? "Sim" : "Não";
    campos["DataSugerida_x0028_todaempresa_x"] = video && d.todaEmpresa ? agendamento.criadoEmUtc : null;
  }
  return { campos, semCadastro: [...new Set(semCadastro)] };
}

export const CAMPOS_PADRAO_NOVO_AGENDAMENTO: CamposSp = {
  H_x00e1_necessidadedeAn_x00e1_li: "Não",
  NecessidadedeReciclagem: "Não",
  Aplica_x00e7__x00e3_oatodaaempre: "Não",
};

export function complementoDoAgendamento(agendamento: AgendamentoTreinamento): ComplementoAgendamento {
  const fins: Partial<Record<CodigoTurma, string>> = {};
  const salas: Partial<Record<CodigoTurma, string>> = {};
  const salaIds: Partial<Record<CodigoTurma, string>> = {};
  for (const turma of agendamento.turmas) {
    fins[turma.codigo] = turma.fimUtc;
    if (turma.sala) salas[turma.codigo] = turma.sala;
    if (turma.salaId) salaIds[turma.codigo] = turma.salaId;
  }
  return { fins, salas, salaIds };
}

// ---------------------------------------------------------------------------
// Presença - Histórico Treinamento
// ---------------------------------------------------------------------------

const PRESENCAS: readonly PresencaStatus[] = ["Pendente", "Compareceu", "Faltou", "Treinamento Cancelado"];

export function presencaDoItem(
  item: ItemSp,
  usuarios: UsuariosSp,
  avaliadas: ReadonlySet<string>,
  auditoria: RegistroAuditoriaManual[] = [],
): PresencaHistorico | null {
  const f = item.fields;
  const agendamentoId = idDe(f["TreinamentoLookupId"]);
  const pessoa = usuarios.get(idDe(f["ProfissionalLookupId"]));
  if (!agendamentoId || !pessoa?.email) return null;
  const turmaBruta = texto(f["Turma"]);
  const codigoTurma = (CODIGOS_TURMA as readonly string[]).includes(turmaBruta) ? (turmaBruta as CodigoTurma) : "T1";
  const presencaBruta = texto(f["Presen_x00e7_a"]);
  const presenca = (PRESENCAS as readonly string[]).includes(presencaBruta) ? (presencaBruta as PresencaStatus) : "Pendente";
  const resposta = texto(f["Respostadoparticipante"]);
  const respondidoEm = instante(f["Dataehoradaresposta"]);
  const email = normalizarEmail(pessoa.email);
  const marcado = f["Marcadopelorespons_x00e1_vel"];
  return {
    id: item.id,
    agendamentoId,
    turmaId: idTurma(agendamentoId, codigoTurma),
    codigoTurma,
    participanteEmail: email,
    participanteNome: pessoa.nome || nomeSemSufixo(texto(f["Title"])) || email,
    departamento: texto(f["Departamento"]),
    // Linhas anteriores ao portal não têm os campos novos: quem compareceu foi marcado, e o que já foi contabilizado foi validado.
    marcadoPeloResponsavel: typeof marcado === "boolean" ? marcado || (presenca === "Compareceu" && f["Contabilizado"] === true) : presenca === "Compareceu",
    respostaParticipante: resposta === "Sim" ? "Sim" : resposta === "Não" ? "Nao" : "Sem resposta",
    ...(respondidoEm ? { dataRespostaUtc: respondidoEm } : {}),
    presenca,
    validadoPelaGp: f["ValidadopelaGest_x00e3_odePessoa"] === true || f["Contabilizado"] === true,
    // Só turmas finalizadas pelo portal pedem avaliação: as antigas foram avaliadas pelo Forms.
    avaliacaoRespondida: f["ValidadopelaGest_x00e3_odePessoa"] !== true || avaliadas.has(chaveAvaliacao(agendamentoId, codigoTurma, email)),
    auditoria,
  };
}

/** O portal só atualiza a Presença e os campos novos; as linhas são criadas pelo fluxo Registrar Resultado. */
export function camposDaPresenca(p: PresencaHistorico): CamposSp {
  return {
    Presen_x00e7_a: p.presenca,
    Marcadopelorespons_x00e1_vel: p.marcadoPeloResponsavel,
    Respostadoparticipante: p.respostaParticipante === "Nao" ? "Não" : p.respostaParticipante,
    Dataehoradaresposta: p.dataRespostaUtc ?? null,
    ValidadopelaGest_x00e3_odePessoa: p.validadoPelaGp,
  };
}

// ---------------------------------------------------------------------------
// 06 - Avaliação, Confirmações de Vídeo Aula e Pontuação semestral
// ---------------------------------------------------------------------------

export const chaveAvaliacao = (agendamentoId: string, turma: string, email: string): string => `${agendamentoId}|${turma}|${normalizarEmail(email)}`;

export function avaliacaoDoItem(item: ItemSp, usuarios: UsuariosSp): AvaliacaoTreinamento | null {
  const f = item.fields;
  const agendamento = idDe(f["AgendamentoLookupId"]);
  const participante = usuarios.get(idDe(f["ParticipanteLookupId"]))?.email;
  const turma = texto(f["Turma"]);
  if (!agendamento || !participante || !(CODIGOS_TURMA as readonly string[]).includes(turma)) return null;
  const concordancia = (campo: string): Concordancia => {
    const valor = texto(f[campo]);
    return (ESCALA_CONCORDANCIA as readonly string[]).includes(valor) ? (valor as Concordancia) : "Não concordo e nem discordo";
  };
  const geral = texto(f["P12AvaliacaoGeral"]);
  const livre = <Campo extends string>(campo: Campo) => (texto(f[campo]) ? ({ [campo]: texto(f[campo]) } as Record<Campo, string>) : {});
  return {
    id: item.id,
    Treinamento: texto(f["Title"]),
    Agendamento: agendamento,
    Turma: turma as CodigoTurma,
    Participante: normalizarEmail(participante),
    Instrutor: texto(f["Instrutor"]),
    DataTreinamento: texto(f["DataTreinamento"]),
    DataResposta: texto(f["DataResposta"]),
    P06ConteudoRelevante: concordancia("P06ConteudoRelevante"),
    P07DominioInstrutor: concordancia("P07DominioInstrutor"),
    P08DidaticaInstrutor: concordancia("P08DidaticaInstrutor"),
    P09CargaHoraria: concordancia("P09CargaHoraria"),
    P11PreparadoAplicar: concordancia("P11PreparadoAplicar"),
    P12AvaliacaoGeral: (AVALIACAO_GERAL as readonly string[]).includes(geral) ? (geral as AvaliacaoGeral) : "Regular",
    ...livre("P13MaisGostou"),
    ...livre("P14PoderiaMelhorar"),
    ...livre("P15TemasFuturos"),
  };
}

export function camposDaAvaliacao(a: AvaliacaoTreinamento, idParticipante: number, inicioTurmaUtc: string): CamposSp {
  return {
    Title: a.Treinamento,
    AgendamentoLookupId: Number(a.Agendamento),
    Turma: a.Turma,
    ParticipanteLookupId: idParticipante,
    Instrutor: a.Instrutor,
    DataTreinamento: inicioTurmaUtc,
    DataResposta: a.DataResposta,
    P06ConteudoRelevante: a.P06ConteudoRelevante,
    P07DominioInstrutor: a.P07DominioInstrutor,
    P08DidaticaInstrutor: a.P08DidaticaInstrutor,
    P09CargaHoraria: a.P09CargaHoraria,
    P11PreparadoAplicar: a.P11PreparadoAplicar,
    P12AvaliacaoGeral: a.P12AvaliacaoGeral,
    P13MaisGostou: a.P13MaisGostou ?? "",
    P14PoderiaMelhorar: a.P14PoderiaMelhorar ?? "",
    P15TemasFuturos: a.P15TemasFuturos ?? "",
  };
}

export function pontuacaoDoItem(item: ItemSp, usuarios: UsuariosSp): PontuacaoSemestral | null {
  const f = item.fields;
  const titulo = texto(f["Title"]);
  const email = normalizarEmail(titulo.includes("@") ? titulo : usuarios.get(idDe(f["NomeLookupId"]))?.email ?? "");
  const ano = numero(f["Ano"]);
  const semestre = numero(f["Semestre"]);
  if (!email || ano === null || (semestre !== 1 && semestre !== 2)) return null;
  return { emailProfissional: email, ano, semestre, totalPontos: numero(f["TotaldePontua_x00e7__x00e3_o"]) ?? 0 };
}

// ---------------------------------------------------------------------------
// Turmas (guardadas no banco do portal) e gravação parcial
// ---------------------------------------------------------------------------

/** Troca os IDs provisórios das turmas pelo ID estável "<agendamento>-<turma>", inclusive nas presenças. */
export function comIdsDefinitivos<G extends { turmas: readonly TurmaPresenca[]; presencas: readonly PresencaHistorico[] }>(geradas: G): { turmas: TurmaPresenca[]; presencas: PresencaHistorico[] } {
  return {
    turmas: geradas.turmas.map((t) => ({ ...t, id: idTurma(t.agendamentoId, t.codigoTurma) })),
    presencas: geradas.presencas.map((p) => ({ ...p, turmaId: idTurma(p.agendamentoId, p.codigoTurma) })),
  };
}

// ---------------------------------------------------------------------------
// Anexos - Treinamento: a lista de presença de cada turma (o Status é a etapa da turma)
// ---------------------------------------------------------------------------

export type AnexoTurma = { id: string; agendamentoId: string; codigoTurma: CodigoTurma; status: StatusListaTurma; prazoParticipantesUtc?: string };

const STATUS_ANTIGOS: Readonly<Record<string, StatusListaTurma>> = {
  "Aguardando turma": "Pendente",
  "Aguardando envio": "Aguardando conferência",
  "Com a GP": "Aguardando GP",
  Finalizada: "Finalizado",
};

/** Etapa gravada no banco do portal antes dos fluxos (nomes antigos) ou vinda do SharePoint. */
export function normalizarStatusLista(valor: unknown): StatusListaTurma {
  const t = texto(valor);
  if ((STATUS_LISTA_TURMA as readonly string[]).includes(t)) return t as StatusListaTurma;
  return STATUS_ANTIGOS[t] ?? "Pendente";
}

/** "Turma 1" (Anexos) ou "T1" (Presença) viram o código da turma. */
export function codigoDaTurma(valor: unknown): CodigoTurma | null {
  const t = texto(valor).replace(/^turma\s*/i, "T").toUpperCase();
  return (CODIGOS_TURMA as readonly string[]).includes(t) ? (t as CodigoTurma) : null;
}

export function anexoDoItem(item: ItemSp): AnexoTurma | null {
  const f = item.fields;
  const agendamentoId = idDe(f["Solicita_x00e7__x00e3_odeTreinamLookupId"]);
  const codigoTurma = codigoDaTurma(f["Turma"]);
  if (!agendamentoId || !codigoTurma) return null;
  const prazo = instante(f["PrazoParticipantes"]);
  return { id: item.id, agendamentoId, codigoTurma, status: normalizarStatusLista(f["Status"]), ...(prazo ? { prazoParticipantesUtc: prazo } : {}) };
}

/**
 * Turmas de todos os agendamentos aprovados. As que o portal já gravou valem como estão; as demais (agendamentos
 * aprovados antes do portal) são derivadas da proposta, e ficam finalizadas quando a lista 02 já diz Finalizado.
 * Quando a turma tem item em Anexos - Treinamento, a etapa e o prazo das assinaturas vêm de lá (os fluxos os mudam).
 */
export function montarTurmas(entrada: {
  agendamentos: readonly AgendamentoTreinamento[];
  links: Readonly<Record<string, Partial<Record<CodigoTurma, string>>>>;
  gravadas: readonly TurmaPresenca[];
  diretorio: readonly ProfissionalRef[];
  anexos?: readonly AnexoTurma[];
}): TurmaPresenca[] {
  const anexos = new Map<string, AnexoTurma>();
  for (const anexo of entrada.anexos ?? []) {
    const chave = idTurma(anexo.agendamentoId, anexo.codigoTurma);
    const atual = anexos.get(chave);
    if (!atual || Number(anexo.id) > Number(atual.id)) anexos.set(chave, anexo);
  }
  const turmas: TurmaPresenca[] = [];
  for (const agendamento of entrada.agendamentos) {
    const gravadas = entrada.gravadas.filter((t) => t.agendamentoId === agendamento.id);
    if (agendamento.statusAprovacao !== "Aprovado") continue;
    if (agendamento.situacao === "Cancelado" && gravadas.length === 0) continue;
    const derivadas = gerarTurmasEPresencas({ agendamento, turmasExistentes: [], presencasExistentes: [], diretorio: entrada.diretorio, agoraUtc: agendamento.criadoEmUtc, novoId: () => "" }).turmas;
    for (const derivada of derivadas) {
      const id = idTurma(agendamento.id, derivada.codigoTurma);
      const gravada = gravadas.find((t) => t.codigoTurma === derivada.codigoTurma);
      const link = entrada.links[agendamento.id]?.[derivada.codigoTurma];
      const anexo = derivada.formato === "Vídeo aula" ? undefined : anexos.get(id);
      const origem = gravada ?? derivada;
      let base: TurmaPresenca = {
        ...origem,
        id,
        formato: derivada.formato,
        inicioUtc: derivada.inicioUtc,
        fimUtc: derivada.fimUtc,
        ...(derivada.sala ? { sala: derivada.sala } : {}),
        statusLista: normalizarStatusLista(origem.statusLista),
        ...(link ? { linkReuniaoTeams: link } : {}),
      };
      if (anexo) {
        base = { ...base, anexoId: anexo.id, statusLista: anexo.status, ...(anexo.prazoParticipantesUtc ? { prazoConfirmacaoUtc: anexo.prazoParticipantesUtc } : {}) };
      } else if (agendamento.situacao === "Finalizado" && base.statusLista !== "Finalizado") {
        base = { ...base, statusLista: "Finalizado" };
      }
      turmas.push(base);
    }
  }
  return turmas;
}

/** Só os campos que mudaram entre dois conjuntos (com a anotação de tipo das coleções quando necessária). */
export function diferencaDeCampos(antes: CamposSp, depois: CamposSp): CamposSp {
  const mudou: CamposSp = {};
  for (const [campo, valor] of Object.entries(depois)) {
    if (campo.endsWith("@odata.type")) continue;
    if (JSON.stringify(antes[campo] ?? null) === JSON.stringify(valor ?? null)) continue;
    const tipo = depois[`${campo}@odata.type`];
    if (tipo !== undefined) mudou[`${campo}@odata.type`] = tipo;
    mudou[campo] = valor;
  }
  return mudou;
}

/** Na criação, campos vazios não são enviados. */
export function semVazios(campos: CamposSp): CamposSp {
  const cheios: CamposSp = {};
  for (const [campo, valor] of Object.entries(campos)) {
    if (campo.endsWith("@odata.type")) continue;
    if (valor === null || valor === "" || (Array.isArray(valor) && valor.length === 0)) continue;
    const tipo = campos[`${campo}@odata.type`];
    if (tipo !== undefined) cheios[`${campo}@odata.type`] = tipo;
    cheios[campo] = valor;
  }
  return cheios;
}
