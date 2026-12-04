/**
 * Relatório "Presença em treinamentos" (T11). Puro: o escopo (todos ou só os treinamentos do responsável) é
 * decidido pelo servidor a partir do perfil, e só turmas finalizadas entram nos números (presenças já validadas).
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { dataCompleta, rotuloSemestre } from "./treinamentos-formato";
import { calcularIndicadores, dataBrasilia, semestreDe } from "./treinamentos.rules";
import type { AvaliacaoTreinamento, PresencaHistorico, TreinamentoCatalogo, TurmaPresenca } from "./treinamentos-types";

export type EscopoRelatorio = "todos" | "proprios";

export type DadosRelatorio = Omit<DadosTreinamentos, "avaliacoes"> & { avaliacoes: readonly AvaliacaoTreinamento[] };

export type FiltrosRelatorio = {
  /** "todos" · "S:2026-2" (semestre) · "M:2026-12" (mês). */
  periodo: string;
  /** Vazio = todos. */
  departamento: string;
  treinamentoId: string;
  classificacao: string;
};

export type OpcoesRelatorio = {
  periodos: { valor: string; rotulo: string }[];
  departamentos: string[];
  treinamentos: { id: string; titulo: string }[];
  classificacoes: string[];
};

export type LinhaDepartamento = { departamento: string; convidados: number; compareceram: number; faltaram: number; semResposta: number };

export type LinhaDetalheRelatorio = {
  treinamento: string;
  classificacao: string;
  turma: string;
  data: string;
  responsavel: string;
  participante: string;
  email: string;
  departamento: string;
  presenca: string;
  resposta: string;
};

export type RelatorioPresenca = {
  escopo: EscopoRelatorio;
  filtros: FiltrosRelatorio;
  opcoes: OpcoesRelatorio;
  /** Rótulo do período aplicado, para o cabeçalho e o nome do arquivo. */
  periodoRotulo: string;
  indicadores: {
    treinamentosFinalizados: number;
    taxaPresenca: number | null;
    percentualSemRespostaNoPrazo: number | null;
    notaMedia: number | null;
    totalAvaliacoes: number;
  };
  porDepartamento: LinhaDepartamento[];
  detalhe: LinhaDetalheRelatorio[];
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

const chaveSemestre = (utc: string) => {
  const { ano, semestre } = semestreDe(utc);
  return `S:${ano}-${semestre}`;
};
const chaveMes = (utc: string) => `M:${dataBrasilia(utc).slice(0, 7)}`;

function rotuloPeriodo(valor: string): string {
  if (valor === "todos") return "Todos os períodos";
  const [tipo, resto = ""] = valor.split(":");
  if (tipo === "S") {
    const [ano, semestre] = resto.split("-");
    return rotuloSemestre({ ano: Number(ano), semestre: semestre === "1" ? 1 : 2 });
  }
  const [ano, mes] = resto.split("-");
  const nome = MESES[Number(mes) - 1] ?? resto;
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${ano}`;
}

/** Período padrão do relatório: o semestre corrente. */
export function periodoPadrao(agoraUtc: string): string {
  return chaveSemestre(agoraUtc);
}

type TurmaFinalizada = { turma: TurmaPresenca; treinamento: TreinamentoCatalogo; responsavelEmail: string };

function turmasFinalizadasNoEscopo(dados: DadosRelatorio, escopo: EscopoRelatorio, email: string): TurmaFinalizada[] {
  const alvo = normalizarEmail(email);
  return dados.turmas.flatMap((turma): TurmaFinalizada[] => {
    if (turma.statusLista !== "Finalizada") return [];
    const agendamento = dados.agendamentos.find((a) => a.id === turma.agendamentoId);
    const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
    if (!agendamento || !treinamento) return [];
    if (escopo === "proprios" && normalizarEmail(agendamento.responsavelEmail) !== alvo) return [];
    return [{ turma, treinamento, responsavelEmail: agendamento.responsavelEmail }];
  });
}

const rotuloPresenca = (p: Pick<PresencaHistorico, "presenca">) => (p.presenca === "Treinamento Cancelado" ? "Treinamento cancelado" : p.presenca);
const rotuloResposta = (p: Pick<PresencaHistorico, "respostaParticipante" | "marcadoPeloResponsavel">, video: boolean) =>
  !video && !p.marcadoPeloResponsavel ? "Desmarcado pelo responsável" : p.respostaParticipante === "Nao" ? "Não" : p.respostaParticipante;

export function montarRelatorioPresenca(
  dados: DadosRelatorio,
  escopo: EscopoRelatorio,
  email: string,
  filtrosEntrada: Partial<FiltrosRelatorio>,
  agoraUtc: string,
): RelatorioPresenca {
  const base = turmasFinalizadasNoEscopo(dados, escopo, email);
  const filtros: FiltrosRelatorio = {
    periodo: filtrosEntrada.periodo || periodoPadrao(agoraUtc),
    departamento: filtrosEntrada.departamento ?? "",
    treinamentoId: filtrosEntrada.treinamentoId ?? "",
    classificacao: filtrosEntrada.classificacao ?? "",
  };

  const presencasPorTurma = new Map<string, PresencaHistorico[]>();
  for (const p of dados.presencas) presencasPorTurma.set(p.turmaId, [...(presencasPorTurma.get(p.turmaId) ?? []), p]);

  // Opções saem de todo o escopo, não do que já está filtrado, para o filtro nunca "se esconder".
  const periodos = new Set<string>([periodoPadrao(agoraUtc)]);
  const departamentos = new Set<string>();
  const treinamentos = new Map<string, string>();
  const classificacoes = new Set<string>();
  for (const { turma, treinamento } of base) {
    periodos.add(chaveSemestre(turma.inicioUtc));
    periodos.add(chaveMes(turma.inicioUtc));
    treinamentos.set(treinamento.id, treinamento.titulo);
    classificacoes.add(treinamento.classificacao);
    for (const p of presencasPorTurma.get(turma.id) ?? []) if (p.departamento) departamentos.add(p.departamento);
  }
  const ordemPeriodo = (valor: string) => (valor.startsWith("S:") ? 0 : 1);
  const opcoes: OpcoesRelatorio = {
    periodos: [
      { valor: "todos", rotulo: rotuloPeriodo("todos") },
      ...[...periodos]
        .sort((a, b) => ordemPeriodo(a) - ordemPeriodo(b) || b.localeCompare(a))
        .map((valor) => ({ valor, rotulo: rotuloPeriodo(valor) })),
    ],
    departamentos: [...departamentos].sort((a, b) => a.localeCompare(b, "pt-BR")),
    treinamentos: [...treinamentos].map(([id, titulo]) => ({ id, titulo })).sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR")),
    classificacoes: [...classificacoes].sort((a, b) => a.localeCompare(b, "pt-BR")),
  };

  const noPeriodo = (turma: TurmaPresenca) =>
    filtros.periodo === "todos" || (filtros.periodo.startsWith("S:") ? chaveSemestre(turma.inicioUtc) : chaveMes(turma.inicioUtc)) === filtros.periodo;

  const selecionadas = base.filter(
    ({ turma, treinamento }) =>
      noPeriodo(turma) &&
      (!filtros.treinamentoId || treinamento.id === filtros.treinamentoId) &&
      (!filtros.classificacao || treinamento.classificacao === filtros.classificacao),
  );

  const nomeDe = (valor: string) => dados.nomes[normalizarEmail(valor)] ?? valor;
  const turmasComDados = new Set<string>();
  const presencas: PresencaHistorico[] = [];
  const detalhe: LinhaDetalheRelatorio[] = [];
  for (const { turma, treinamento, responsavelEmail } of selecionadas) {
    const video = turma.formato === "Vídeo aula";
    for (const p of presencasPorTurma.get(turma.id) ?? []) {
      if (p.presenca === "Treinamento Cancelado") continue;
      if (filtros.departamento && p.departamento !== filtros.departamento) continue;
      turmasComDados.add(turma.id);
      presencas.push(p);
      detalhe.push({
        treinamento: treinamento.titulo,
        classificacao: treinamento.classificacao,
        turma: `Turma ${turma.codigoTurma.slice(1)}`,
        data: dataCompleta(turma.inicioUtc),
        responsavel: nomeDe(responsavelEmail),
        participante: p.participanteNome,
        email: p.participanteEmail,
        departamento: p.departamento,
        presenca: rotuloPresenca(p),
        resposta: rotuloResposta(p, video),
      });
    }
  }
  detalhe.sort((a, b) => a.treinamento.localeCompare(b.treinamento, "pt-BR") || a.turma.localeCompare(b.turma) || a.participante.localeCompare(b.participante, "pt-BR"));

  const chavesPresenca = new Set(presencas.map((p) => `${p.agendamentoId}|${p.codigoTurma}|${normalizarEmail(p.participanteEmail)}`));
  const avaliacoes = dados.avaliacoes.filter((a) => chavesPresenca.has(`${a.Agendamento}|${a.Turma}|${normalizarEmail(a.Participante)}`));
  const indicadores = calcularIndicadores(presencas, avaliacoes);

  const porDepto = new Map<string, LinhaDepartamento>();
  for (const p of presencas) {
    const nome = p.departamento || "Sem departamento";
    const linha = porDepto.get(nome) ?? { departamento: nome, convidados: 0, compareceram: 0, faltaram: 0, semResposta: 0 };
    if (p.presenca === "Compareceu") linha.compareceram += 1;
    if (p.presenca === "Faltou") {
      linha.faltaram += 1;
      if (p.marcadoPeloResponsavel && p.respostaParticipante === "Sem resposta") linha.semResposta += 1;
    }
    linha.convidados = linha.compareceram + linha.faltaram;
    porDepto.set(nome, linha);
  }

  return {
    escopo,
    filtros,
    opcoes,
    periodoRotulo: rotuloPeriodo(filtros.periodo),
    indicadores: {
      treinamentosFinalizados: turmasComDados.size,
      taxaPresenca: indicadores.taxaPresenca,
      percentualSemRespostaNoPrazo: indicadores.percentualSemRespostaNoPrazo,
      notaMedia: indicadores.notaMediaConcordancia,
      totalAvaliacoes: indicadores.totalAvaliacoes,
    },
    porDepartamento: [...porDepto.values()].sort((a, b) => b.convidados - a.convidados || a.departamento.localeCompare(b.departamento, "pt-BR")),
    detalhe,
  };
}

/** "87%" para taxas; "—" quando não há base de cálculo. */
export function rotuloPercentual(valor: number | null): string {
  return valor === null ? "—" : `${Math.round(valor * 100)}%`;
}

/** "4,3" (escala de 1 a 5); "—" sem avaliações. */
export function rotuloNota(valor: number | null): string {
  return valor === null ? "—" : valor.toFixed(1).replace(".", ",");
}

/** Nome do arquivo do Excel exportado. */
export function nomeArquivoRelatorio(periodoRotulo: string): string {
  const slug = periodoRotulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `presenca-treinamentos-${slug || "relatorio"}.xlsx`;
}

export type PlanilhaRelatorio = {
  nomeArquivo: string;
  abas: { nome: string; linhas: Record<string, string | number>[] }[];
};

/** Conteúdo do Excel: resumo com os filtros aplicados, presença por departamento e a lista completa. */
export function montarPlanilhaRelatorio(relatorio: RelatorioPresenca): PlanilhaRelatorio {
  const { indicadores, filtros, opcoes } = relatorio;
  const treinamento = opcoes.treinamentos.find((t) => t.id === filtros.treinamentoId)?.titulo ?? "Todos";
  return {
    nomeArquivo: nomeArquivoRelatorio(relatorio.periodoRotulo),
    abas: [
      {
        nome: "Resumo",
        linhas: [
          { Indicador: "Período", Valor: relatorio.periodoRotulo },
          { Indicador: "Departamento", Valor: filtros.departamento || "Todos" },
          { Indicador: "Treinamento", Valor: treinamento },
          { Indicador: "Classificação", Valor: filtros.classificacao || "Todas" },
          { Indicador: "Treinamentos finalizados", Valor: indicadores.treinamentosFinalizados },
          { Indicador: "Taxa de presença", Valor: rotuloPercentual(indicadores.taxaPresenca) },
          { Indicador: "Sem resposta no prazo", Valor: rotuloPercentual(indicadores.percentualSemRespostaNoPrazo) },
          { Indicador: "Nota média da avaliação (1 a 5)", Valor: rotuloNota(indicadores.notaMedia) },
          { Indicador: "Avaliações respondidas", Valor: indicadores.totalAvaliacoes },
        ],
      },
      {
        nome: "Por departamento",
        linhas: relatorio.porDepartamento.map((l) => ({ Departamento: l.departamento, Convidados: l.convidados, Compareceram: l.compareceram, Faltaram: l.faltaram, "Sem resposta": l.semResposta })),
      },
      {
        nome: "Presenças",
        linhas: relatorio.detalhe.map((l) => ({
          Treinamento: l.treinamento,
          "Classificação": l.classificacao,
          Turma: l.turma,
          Data: l.data,
          "Responsável": l.responsavel,
          Participante: l.participante,
          "E-mail": l.email,
          Departamento: l.departamento,
          "Presença": l.presenca,
          Resposta: l.resposta,
        })),
      },
    ],
  };
}
