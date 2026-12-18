/** Regras puras do Controle de Saldos de férias (lista SharePoint "Férias Gozadas_"). */
import { dataValida, motivosBloqueioInicio } from "./ferias-inicio.rules";

export type ItemSaldo = { id: string; fields: Record<string, unknown> };

export type PeriodoFerias = {
  id: string;
  status: string;
  situacao: string;
  anoDireito: string;
  diasConcedidos: number;
  diasGozados: number;
  diasRestantes: number;
  /** Início do período aquisitivo (AAAA-MM-DD). */
  periodo: string | null;
  dataDireito: string | null;
  limiteGozo: string | null;
  regime: string;
  /** Coluna "Dias Acumulados" do Controle de Saldos; null quando a lista ainda não calculou (sem "Data Referência"). */
  diasAcumulados: number | null;
  /** Pode solicitar: status "Agendar Férias" com saldo maior que zero. */
  podeSolicitar: boolean;
};

export const EMAIL_GESTAO_PESSOAS = "gestaodepessoas@cronoslogistics.com.br";
export const EMAIL_RAYANE_FERIAS = "rayane.betin@cronoslogistics.com.br";
/** Gestão de Pessoas e a Rayane recebem o mesmo rascunho de solicitação. */
export const DESTINATARIOS_FERIAS = [EMAIL_GESTAO_PESSOAS, EMAIL_RAYANE_FERIAS] as const;

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const numero = (v: unknown) => {
  const n = Number(texto(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
/** Datas do SharePoint chegam em UTC à meia-noite de Brasília. */
export const dataCivil = (v: unknown) => {
  const s = texto(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
};
/** "2.026" (formatação numérica do SharePoint) vira "2026". */
export const anoLimpo = (v: unknown) => texto(v).replace(/\D/g, "");

/** Sem "Período" preenchido, o início do aquisitivo é o dia seguinte à Data de Direito do ano anterior. */
export function inicioAquisitivo(dataDireito: string | null): string | null {
  const m = dataDireito ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataDireito) : null;
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]) - 1, Number(m[2]) - 1, Number(m[3]) + 1)).toISOString().slice(0, 10);
}

/** Linhas do profissional (pelo ID na lista Profissionais Brasil), ordenadas pelo período aquisitivo mais recente. */
export function periodosDoProfissional(itens: ItemSaldo[], idsProfissional: string[]): PeriodoFerias[] {
  const ids = new Set(idsProfissional.map(String));
  return itens
    .filter((i) => ids.has(texto(i.fields["NomeLookupId"])))
    .map((i): PeriodoFerias => {
      const f = i.fields;
      const status = texto(f["Status"]);
      const diasRestantes = numero(f["Dias_x0020_Restantes"]);
      return {
        id: i.id,
        status,
        situacao: texto(f["Situa_x00e7__x00e3_o"]),
        anoDireito: anoLimpo(f["Ano_x0020_Direito"]),
        diasConcedidos: numero(f["Dias_x0020_Concedidos"]),
        diasGozados: numero(f["DiasGozados"]),
        diasRestantes,
        periodo: dataCivil(f["Per_x00ed_odo"]) ?? inicioAquisitivo(dataCivil(f["DatadeDireito"])),
        dataDireito: dataCivil(f["DatadeDireito"]),
        // Prazo mostrado ao colaborador: coluna calculada "Limite Ideal do Gozo" (1 mês antes do Limite do Gozo).
        limiteGozo: dataCivil(f["Limite_x0020_Ideal_x0020_do_x002"]) ?? dataCivil(f["LimitedoGozo"]),
        regime: texto(f["Regime"]),
        diasAcumulados: texto(f["DataReferencia"]) && texto(f["DiasAcumulados"]) ? numero(f["DiasAcumulados"]) : null,
        podeSolicitar: status.toLocaleLowerCase("pt-BR") === "agendar férias" && diasRestantes > 0,
      };
    })
    .sort((a, b) => (b.periodo ?? "").localeCompare(a.periodo ?? ""));
}

/** Data em que o profissional completa 12 meses de empresa (aniversário de 1 ano da admissão). */
export function dataUmAnoEmpresa(admissao: string | null): string | null {
  const m = admissao ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(admissao) : null;
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]) + 1, Number(m[2]) - 1, Number(m[3]))).toISOString().slice(0, 10);
}

export type CarenciaFerias = { bloqueado: boolean; admissao: string | null; liberaEm: string | null };

/** Regime atual: em transições ("ESTÁGIO/CLT", "CLT/PJ") vale o último. */
export function regimeAtual(regime: string | null | undefined): string {
  const partes = (regime ?? "").split("/").map((p) => p.trim().toLocaleUpperCase("pt-BR")).filter(Boolean);
  return partes[partes.length - 1] ?? "";
}

/** Regime do cadastro (Profissionais Brasil); sem ele, o do período aquisitivo mais recente. */
export function regimeDoProfissional(regimeCadastro: string | null | undefined, periodos: Pick<PeriodoFerias, "regime">[]): string {
  return regimeAtual(regimeCadastro) || regimeAtual(periodos.find((p) => p.regime)?.regime);
}

/** Só CLT: com menos de 1 ano de empresa as férias ainda não podem ser solicitadas. Outros regimes ou sem admissão conhecida, não bloqueia. */
export function carenciaFerias(admissao: string | null, hoje: string, regime: string): CarenciaFerias {
  if (regimeAtual(regime) !== "CLT") return { bloqueado: false, admissao: null, liberaEm: null };
  const liberaEm = dataUmAnoEmpresa(admissao);
  return { bloqueado: !!liberaEm && hoje < liberaEm, admissao: liberaEm ? admissao : null, liberaEm };
}

export type MinhasFerias = {
  nome: string; departamento: string | null; gestor: string | null;
  periodos: PeriodoFerias[]; carencia: CarenciaFerias; erro: string | null;
  /** Data de hoje em Brasília (AAAA-MM-DD), a mesma usada pelo servidor. */
  hoje: string;
  escritorio: string | null;
  /** Regras de período concluído, feriados e DSR (só CLT). */
  aplicaRegras: boolean;
  /** Líder, coordenador ou supervisor: o pedido vai direto à Gestão de Pessoas, sem aprovação do gestor. */
  solicitaDiretoGP: boolean;
};

/** As regras de período aquisitivo concluído, feriados e DSR valem para o regime atual CLT. */
export const aplicaRegrasFerias = (regime: string) => regimeAtual(regime) === "CLT";

/** Enquanto o período aquisitivo não termina, devolve a data em que a solicitação é liberada (dia seguinte ao fim do ciclo). */
export function liberacaoPeriodo(p: Pick<PeriodoFerias, "periodo" | "dataDireito">, hoje: string): string | null {
  const m = p.dataDireito ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.dataDireito) : null;
  const libera = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1)).toISOString().slice(0, 10)
    : dataUmAnoEmpresa(p.periodo);
  return libera && hoje < libera ? libera : null;
}

export type PeriodoLiderado = Pick<PeriodoFerias, "id" | "anoDireito" | "diasRestantes" | "diasConcedidos" | "limiteGozo" | "situacao"> & {
  /** Data em que o período passa a poder ser solicitado; null quando já está liberado. */
  liberaEm: string | null;
};
export type FeriasProgramadas = { inicio: string; dias: number };
export type SaldoLiderado = { id: string; nome: string; admissao: string | null; disponiveis: number; emAquisicao: number; programados: FeriasProgramadas[]; periodos: PeriodoLiderado[] };
export type FeriasLiderados = { temLiderados: boolean; liderados: SaldoLiderado[]; erro: string | null };

export const DIAS_POR_MES_AQUISITIVO = 2.5;

/** Meses (avos) já adquiridos no período aquisitivo: meses completos e mais um quando a fração tem 15 dias ou mais, até 12. */
export function mesesAquisitivos(inicio: string | null, hoje: string): number {
  const i = inicio ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(inicio) : null;
  const h = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoje);
  if (!i || !h || hoje < (inicio ?? "")) return 0;
  const [ai, mi, di] = [Number(i[1]), Number(i[2]), Number(i[3])];
  const [ah, mh, dh] = [Number(h[1]), Number(h[2]), Number(h[3])];
  const completos = (ah - ai) * 12 + (mh - mi) - (dh < di ? 1 : 0);
  // Aniversário mensal mais recente; dia 31 em mês curto cai no último dia do mês.
  const ultimoDia = new Date(Date.UTC(ai, mi - 1 + completos + 1, 0)).getUTCDate();
  const marco = Date.UTC(ai, mi - 1 + completos, Math.min(di, ultimoDia));
  const fracao = Math.round((Date.UTC(ah, mh - 1, dh) - marco) / 86_400_000) + 1;
  return Math.min(12, Math.max(0, completos + (fracao >= 15 ? 1 : 0)));
}

/**
 * Dias de um período em aquisição: a coluna "Dias Acumulados" do Controle de Saldos (sem ela, 2,5 por mês calculados aqui),
 * limitada ao total concedido e descontado o que já foi gozado ou programado.
 */
export function saldoEmAquisicao(p: Pick<PeriodoFerias, "periodo" | "diasConcedidos" | "diasGozados"> & { diasAcumulados?: number | null }, hoje: string): number {
  const acumulado = Math.min(p.diasConcedidos, p.diasAcumulados ?? mesesAquisitivos(p.periodo, hoje) * DIAS_POR_MES_AQUISITIVO);
  return Math.max(0, acumulado - p.diasGozados);
}

/**
 * Saldo que o gestor acompanha: só períodos em "Agendar Férias" com saldo. "Dias Restantes" do Controle de Saldos já desconta
 * o que foi gozado e o que está programado; para CLT, período ainda não concluído conta como "em aquisição", proporcional aos meses.
 */
export function resumoSaldo(periodos: PeriodoFerias[], hoje: string, aplicaRegras: boolean): Pick<SaldoLiderado, "disponiveis" | "emAquisicao" | "periodos"> {
  const lista = periodos.filter((p) => p.podeSolicitar).map((p): PeriodoLiderado => {
    const liberaEm = aplicaRegras ? liberacaoPeriodo(p, hoje) : null;
    return {
      id: p.id, anoDireito: p.anoDireito, diasConcedidos: p.diasConcedidos, limiteGozo: p.limiteGozo, situacao: p.situacao, liberaEm,
      diasRestantes: liberaEm ? saldoEmAquisicao(p, hoje) : p.diasRestantes,
    };
  });
  const soma = (itens: PeriodoLiderado[]) => itens.reduce((total, p) => total + p.diasRestantes, 0);
  return { disponiveis: soma(lista.filter((p) => !p.liberaEm)), emAquisicao: soma(lista.filter((p) => p.liberaEm)), periodos: lista };
}

/** Férias já agendadas na Programação de Férias com início depois de hoje (dias vendidos não são dias de ausência). */
export function feriasProgramadas(itens: ItemSaldo[], idsProfissional: string[], hoje: string): FeriasProgramadas[] {
  const ids = new Set(idsProfissional.map(String));
  return itens
    .filter((i) => ids.has(texto(i.fields["NomeLookupId"])) && i.fields["Vendida"] !== true)
    .map((i) => ({ inicio: dataCivil(i.fields["Inicio"]) ?? "", dias: numero(i.fields["Dias"]) }))
    .filter((f) => f.inicio > hoje && f.dias > 0)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}

export type PedidoFerias = { inicio: string; dias: number };

/**
 * Entre os períodos disponíveis para agendar, o obrigatório é o de início aquisitivo mais antigo.
 * Assim o profissional não deixa férias vencendo para pedir um período mais novo.
 */
export function periodoObrigatorioParaSolicitar(periodos: readonly PeriodoFerias[]): PeriodoFerias | null {
  return [...periodos]
    .filter((p) => p.podeSolicitar)
    .sort((a, b) => (a.periodo ?? "").localeCompare(b.periodo ?? "") || a.anoDireito.localeCompare(b.anoDireito) || a.id.localeCompare(b.id))[0] ?? null;
}

/** Se este período não for o mais antigo disponível, devolve o período que precisa ser pedido antes. */
export function periodoAnteriorPendente(periodo: Pick<PeriodoFerias, "id">, periodos: readonly PeriodoFerias[]): PeriodoFerias | null {
  const obrigatorio = periodoObrigatorioParaSolicitar(periodos);
  return obrigatorio && obrigatorio.id !== periodo.id ? obrigatorio : null;
}

/** Validação completa do pedido (mesma regra na tela e no servidor antes de montar o e-mail). */
export function motivosPedidoInvalido(periodo: PeriodoFerias, pedido: PedidoFerias, ctx: Pick<MinhasFerias, "hoje" | "escritorio" | "aplicaRegras" | "carencia" | "periodos">): string[] {
  if (!periodo.podeSolicitar) return ["Este período não está disponível para solicitação."];
  const anterior = periodoAnteriorPendente(periodo, ctx.periodos);
  if (anterior) {
    return [`Há um período aquisitivo mais antigo em aberto (${anterior.anoDireito || formatarDataBr(anterior.periodo)}). Solicite primeiro as férias desse período para não deixá-las vencer.`];
  }
  if (ctx.carencia.bloqueado) return [`Pela CLT, as férias só podem ser solicitadas após 12 meses de empresa (a partir de ${formatarDataBr(ctx.carencia.liberaEm)}).`];
  const libera = ctx.aplicaRegras ? liberacaoPeriodo(periodo, ctx.hoje) : null;
  if (libera) return [`O período aquisitivo ainda não foi concluído. A solicitação fica disponível a partir de ${formatarDataBr(libera)}.`];
  const motivos: string[] = [];
  if (!opcoesDias(periodo.diasRestantes).includes(pedido.dias)) motivos.push("Quantidade de dias indisponível para o saldo deste período.");
  if (!dataValida(pedido.inicio)) motivos.push("Informe uma data de início válida.");
  else if (ctx.aplicaRegras) motivos.push(...motivosBloqueioInicio(pedido.inicio, ctx.escritorio));
  return motivos;
}

/** Quantidades oferecidas no modal, limitadas ao saldo e sempre incluindo o saldo integral. */
export function opcoesDias(saldo: number): number[] {
  if (saldo <= 0) return [];
  const base = [5, 10, 14, 15, 20, 30].filter((d) => d <= saldo);
  if (!base.includes(saldo)) base.push(saldo);
  return base.sort((a, b) => b - a);
}

/** Último dia de férias: início + quantidade − 1 (datas civis AAAA-MM-DD). */
export function dataTermino(inicio: string, dias: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inicio);
  if (!m || dias < 1) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias - 1));
  return d.toISOString().slice(0, 10);
}

export const formatarDataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "-");

export type DadosEmailFerias = {
  nome: string; departamento: string | null; gestor: string | null;
  anoDireito: string; inicio: string; dias: number; saldo: number;
  abono?: boolean; observacoes?: string;
};

/** Monta o e-mail padrão de solicitação para Gestão de Pessoas e Rayane. */
export function emailSolicitacao(d: DadosEmailFerias): { para: string; assunto: string; corpo: string; mailto: string } {
  const termino = dataTermino(d.inicio, d.dias);
  const extras = [
    d.abono ? "Abono pecuniário: Sim (venda de 1/3 das férias)" : null,
    d.observacoes?.trim() ? `Observações: ${d.observacoes.trim()}` : null,
  ].filter((l): l is string => !!l);
  const assunto = `Solicitação de Agendamento de Férias – ${d.nome}`;
  const corpo = [
    "Olá!",
    "",
    "Gostaria de solicitar o agendamento de parte dos meus dias de férias, conforme as informações abaixo:",
    "",
    "Dados do profissional",
    "",
    `Nome: ${d.nome}`,
    "",
    `Departamento: ${d.departamento ?? "-"}`,
    "",
    `Gestor direto: ${d.gestor ?? "-"}`,
    "",
    "Dados da solicitação",
    "",
    `Período aquisitivo: ${d.anoDireito}`,
    "",
    `Data de início desejada: ${formatarDataBr(d.inicio)}`,
    "",
    `Data de término desejada: ${formatarDataBr(termino)}`,
    "",
    `Quantidade de dias solicitados: ${d.dias}`,
    "",
    `Saldo disponível atual: ${d.saldo}`,
    "",
    ...extras.flatMap((l) => [l, ""]),
    "Solicito a avaliação e o retorno quanto à possibilidade de agendamento nas datas indicadas.",
    "",
    "Aguardo a confirmação.",
    "",
    "Atenciosamente,",
    d.nome,
  ].join("\n");
  const para = DESTINATARIOS_FERIAS.join(";");
  const mailto = `mailto:${para}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  return { para, assunto, corpo, mailto };
}
