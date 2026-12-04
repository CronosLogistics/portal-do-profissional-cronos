/**
 * Navegação do módulo Treinamentos, como no protótipo: um submenu na barra lateral com quatro seções
 * (Meus treinamentos, Gerenciar treinamentos, Gestão de Pessoas, Como funciona) e abas dentro de cada seção.
 * Puro: sem React e sem I/O. A visibilidade reaproveita as regras de `treinamentos.rules.ts`; a rota só
 * confirma o acesso, e os dados de cada tela são protegidos pelo servidor.
 */
import { escopoRelatorios, menusTreinamento } from "./treinamentos.rules";
import type { PerfilTreinamento } from "./treinamentos-types";

type DefinicaoAba = {
  id: string;
  to: `/treinamentos/${string}`;
  label: string;
  /** Sem a função, a aba aparece para todos que veem a seção. */
  visivel?: (perfil: PerfilTreinamento | null | undefined) => boolean;
};

type DefinicaoSecao = {
  id: string;
  to: `/treinamentos/${string}`;
  /** Texto do submenu na barra lateral e título da página. */
  menu: string;
  subtitulo: string;
  /** Sem perfil carregado (carregando ou erro) só as seções de todos aparecem. */
  visivel: (perfil: PerfilTreinamento | null | undefined) => boolean;
  abas: readonly DefinicaoAba[];
};

const todos = () => true;
const gerencia = (perfil: PerfilTreinamento | null | undefined) => !!perfil && menusTreinamento(perfil).gerenciarTreinamentos;
const gestaoPessoas = (perfil: PerfilTreinamento | null | undefined) => !!perfil && menusTreinamento(perfil).gestaoPessoas;
/** Relatório dentro de Gerenciar: responsável (só os dele) e admin (todos). A GP já tem a aba na própria seção. */
const relatorioEmGerenciar = (perfil: PerfilTreinamento | null | undefined) => !!perfil && !perfil.gestaoPessoas && escopoRelatorios(perfil) !== null;

/** Ordem do submenu da barra lateral. A primeira aba de cada seção é a própria rota da seção. */
export const SECOES_TREINAMENTO = [
  {
    id: "meus",
    to: "/treinamentos/meus",
    menu: "Meus treinamentos",
    subtitulo: "Suas pendências, sua agenda, seu histórico, seus avisos e os treinamentos da Cronos.",
    visivel: todos,
    abas: [
      { id: "agenda", to: "/treinamentos/meus", label: "Pendências e agenda" },
      { id: "historico", to: "/treinamentos/meus/historico", label: "Histórico e pontos" },
      { id: "catalogo", to: "/treinamentos/meus/catalogo", label: "Catálogo" },
      { id: "avisos", to: "/treinamentos/meus/avisos", label: "Avisos" },
    ],
  },
  {
    id: "gerenciar",
    to: "/treinamentos/gerenciar",
    menu: "Gerenciar treinamentos",
    subtitulo: "Treinamentos que você organiza e o catálogo para agendar de novo.",
    visivel: gerencia,
    abas: [
      { id: "responsavel", to: "/treinamentos/gerenciar", label: "Meus treinamentos como responsável" },
      { id: "catalogo", to: "/treinamentos/gerenciar/catalogo", label: "Catálogo" },
      { id: "relatorios", to: "/treinamentos/gerenciar/relatorios", label: "Relatórios", visivel: relatorioEmGerenciar },
    ],
  },
  {
    id: "gestao",
    to: "/treinamentos/gestao",
    menu: "Gestão de Pessoas",
    subtitulo: "Aprovações, listas para finalizar e relatórios.",
    visivel: gestaoPessoas,
    abas: [
      { id: "painel", to: "/treinamentos/gestao", label: "Painel" },
      { id: "relatorios", to: "/treinamentos/gestao/relatorios", label: "Relatórios" },
    ],
  },
  {
    id: "como-funciona",
    to: "/treinamentos/como-funciona",
    menu: "Como funciona",
    subtitulo: "Regras e passo a passo dos treinamentos da Cronos.",
    visivel: todos,
    abas: [],
  },
] as const satisfies readonly DefinicaoSecao[];

export type SecaoTreinamento = (typeof SECOES_TREINAMENTO)[number];
export type SecaoTreinamentoId = SecaoTreinamento["id"];
export type SecaoTreinamentoTo = SecaoTreinamento["to"];
export type AbaTreinamentoTo = SecaoTreinamento["abas"][number]["to"];

export function secaoPorId(id: SecaoTreinamentoId): SecaoTreinamento {
  const secao = SECOES_TREINAMENTO.find((item) => item.id === id);
  if (!secao) throw new Error(`Seção de Treinamentos desconhecida: ${id}`);
  return secao;
}

/** Abas que este perfil vê dentro da seção (algumas aparecem só para certos papéis). */
export function abasVisiveis(id: SecaoTreinamentoId, perfil: PerfilTreinamento | null | undefined): SecaoTreinamento["abas"][number][] {
  return secaoPorId(id).abas.filter((aba: DefinicaoAba) => !aba.visivel || aba.visivel(perfil));
}

export function secoesVisiveis(perfil: PerfilTreinamento | null | undefined): SecaoTreinamento[] {
  return SECOES_TREINAMENTO.filter((secao) => secao.visivel(perfil));
}

export function podeAcessarSecao(id: SecaoTreinamentoId, perfil: PerfilTreinamento | null | undefined): boolean {
  return secaoPorId(id).visivel(perfil);
}

/** Rotas de seção que o submenu da barra lateral deve esconder para este perfil. */
export function secoesOcultas(perfil: PerfilTreinamento | null | undefined): SecaoTreinamentoTo[] {
  return SECOES_TREINAMENTO.filter((secao) => !secao.visivel(perfil)).map((secao) => secao.to);
}

/** Telas de ação do colaborador: abrem fora das abas, mas pertencem a "Meus treinamentos". */
const TELAS_DE_ACAO = [
  { prefixo: "/treinamentos/presenca/", titulo: "Confirmar presença" },
  { prefixo: "/treinamentos/video/", titulo: "Vídeo aula" },
  { prefixo: "/treinamentos/avaliacao/", titulo: "Avaliação" },
] as const;

/** Para o menu lateral, as telas de ação contam como "Meus treinamentos". */
export function rotaDeMenuTreinamentos(pathname: string): string {
  return TELAS_DE_ACAO.some((tela) => pathname.startsWith(tela.prefixo)) ? "/treinamentos/meus" : pathname;
}

const dentroDe = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

/** Telas do responsável que abrem dentro de "Gerenciar treinamentos" sem o cabeçalho de abas. */
const SUBPAGINAS = [
  { prefixo: "/treinamentos/gerenciar/cadastrar", titulo: "Cadastrar treinamento" },
  { prefixo: "/treinamentos/gerenciar/cadastro/", titulo: "Cadastro do treinamento" },
  { prefixo: "/treinamentos/gerenciar/agendar", titulo: "Agendar turmas" },
  { prefixo: "/treinamentos/gerenciar/agendamento/", titulo: "Agendar turmas" },
  { prefixo: "/treinamentos/gerenciar/lista/", titulo: "Lista de participantes" },
] as const;

/** Verdadeiro nas telas das abas (cabeçalho com título e abas); falso nas telas de ação, que têm o próprio cabeçalho. */
export function ehTelaDeAba(pathname: string): boolean {
  const limpo = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return !SUBPAGINAS.some((item) => limpo.startsWith(item.prefixo.replace(/\/$/, "")));
}

/** Trilha do topo, como no protótipo: "Treinamentos › Meus treinamentos › Histórico e pontos". Nulo fora do módulo. */
export function tituloTreinamentos(pathname: string): string | null {
  if (!dentroDe(pathname, "/treinamentos")) return null;
  const tela = TELAS_DE_ACAO.find((item) => pathname.startsWith(item.prefixo));
  if (tela) return `Treinamentos › ${tela.titulo}`;
  const secao = SECOES_TREINAMENTO.find((item) => dentroDe(pathname, item.to));
  if (!secao) return "Treinamentos";
  const subpagina = SUBPAGINAS.find((item) => pathname.startsWith(item.prefixo));
  if (subpagina) return ["Treinamentos", secao.menu, subpagina.titulo].join(" › ");
  const aba = secao.abas.find((item) => item.to !== secao.to && dentroDe(pathname, item.to));
  return ["Treinamentos", secao.menu, aba?.label].filter(Boolean).join(" › ");
}
