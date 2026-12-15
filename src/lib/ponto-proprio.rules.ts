/**
 * Regras puras da consulta do próprio ponto.
 * Classificação de batidas e previsão de saída são interpretações do portal.
 * Não lê banco, sessão nem Tangerino.
 */
import { parseDataCivilBr } from "./tangerino.rules";
import type { BatidaConsultaPonto } from "./ponto-consulta.rules";
import {
  respostaContemCampoTangerino,
  respostaContemIdsTangerino,
} from "./ponto-mapeamento-staging.rules";
import type {
  CalendarioFeriadoTangerino,
  EscalaTangerino,
  TurnoEscalaTangerino,
} from "./tangerino.rules";

export const FUSO_PONTO = "America/Sao_Paulo";

export type SituacaoMeuPonto =
  | "inelegivel"
  | "sem_batidas"
  | "nao_iniciado"
  | "em_andamento"
  | "em_intervalo"
  | "encerrado"
  | "saida_registrada"
  | "inconsistente"
  | "erro";

export type TipoMarcacaoMeuPonto =
  | "entrada"
  | "saida_intervalo"
  | "retorno"
  | "saida_final"
  | "saida_registrada"
  | "aberto"
  | "ignorada"
  | "inconsistente";

export type BatidaMeuPonto = BatidaConsultaPonto & {
  ajuste: boolean | null;
  tipoEntrada: TipoMarcacaoMeuPonto | null;
  tipoSaida: TipoMarcacaoMeuPonto | null;
};

export type MotivoInelegibilidadeMeuPonto =
  | "sem_email"
  | "sem_mapeamento"
  | "nao_participa"
  | "sem_id";

export const CODIGO_ESCALA_HISTORICA_INDISPONIVEL = "escala_historica_indisponivel";

export const MOTIVO_ESCALA_HISTORICA_INDISPONIVEL =
  "As batidas históricas estão disponíveis, mas não há informação suficiente para confirmar a escala vigente naquela data.";

export type CodigoPrevisaoMeuPonto = typeof CODIGO_ESCALA_HISTORICA_INDISPONIVEL | null;

export type ResultadoMeuPonto = {
  data: string;
  elegivel: boolean;
  motivoInelegibilidade: MotivoInelegibilidadeMeuPonto | null;
  mensagemInelegibilidade: string | null;
  situacao: SituacaoMeuPonto;
  primeiraEntradaIso: string | null;
  ultimaBatidaIso: string | null;
  previstoSaidaIso: string | null;
  previsaoDisponivel: boolean;
  previstoEntradaIso: string | null;
  saidaRealIso: string | null;
  saidaRealDisponivel: boolean;
  motivoSaidaReal: string | null;
  motivoPrevisao: string | null;
  codigoPrevisao: CodigoPrevisaoMeuPonto;
  tempoRestanteMs: number | null;
  horasTrabalhadasMs: number | null;
  horasParciais: boolean;
  horasDefinitivas: boolean;
  jornadaNoturna: boolean;
  jornadaPrevistaMs: number | null;
  folga: boolean;
  feriado: boolean;
  batidas: BatidaMeuPonto[];
  avisos: string[];
  erro: string | null;
};

export type InputConsultaMeuPonto = {
  data?: string;
};

const CAMPOS_IDENTIDADE = [
  "email",
  "employeeId",
  "employee_id",
  "tangerino_id",
  "tangerinoId",
  "id",
] as const;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function partesNoFuso(ms: number, fuso: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const mapa: Record<string, string> = {};
  for (const parte of fmt.formatToParts(new Date(ms))) {
    if (parte.type !== "literal") mapa[parte.type] = parte.value;
  }
  return {
    data: `${mapa["year"]}-${mapa["month"]}-${mapa["day"]}`,
    hora: Number(mapa["hour"]),
    minuto: Number(mapa["minute"]),
    segundo: Number(mapa["second"]),
  };
}

/** Converte um horário civil do fuso em epoch millis, sem offset fixo. */
export function instanteCivilNoFuso(
  dataCivil: string,
  hora: number,
  minuto: number,
  segundo: number,
  millis: number,
  fuso = FUSO_PONTO,
): number {
  parseDataCivilBr(dataCivil);
  const alvoParede =
    Date.parse(`${dataCivil}T00:00:00.000Z`) +
    hora * 3_600_000 +
    minuto * 60_000 +
    segundo * 1_000;
  let palpite = alvoParede;
  for (let i = 0; i < 4; i++) {
    const visto = partesNoFuso(palpite, fuso);
    const vistoParede =
      Date.parse(`${visto.data}T00:00:00.000Z`) +
      visto.hora * 3_600_000 +
      visto.minuto * 60_000 +
      visto.segundo * 1_000;
    const delta = alvoParede - vistoParede;
    if (delta === 0) return palpite - (palpite % 1000) + millis;
    palpite += delta;
  }
  const conferido = partesNoFuso(palpite, fuso);
  if (
    conferido.data !== dataCivil ||
    conferido.hora !== hora ||
    conferido.minuto !== minuto ||
    conferido.segundo !== segundo
  ) {
    throw new Error("Não foi possível converter o horário no fuso America/Sao_Paulo.");
  }
  return palpite - (palpite % 1000) + millis;
}

export function dataCivilNoFuso(agora: Date = new Date(), fuso = FUSO_PONTO): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

export function somarDiasCivis(dataCivil: string, dias: number): string {
  const { ano, mes, dia } = parseDataCivilBr(dataCivil);
  const utc = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

/** 1 = domingo … 7 = sábado, no fuso America/Sao_Paulo. */
export function diaSemanaTangerino(dataCivil: string, fuso = FUSO_PONTO): number {
  const meio = instanteCivilNoFuso(dataCivil, 12, 0, 0, 0, fuso);
  const semana = new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short" }).format(
    new Date(meio),
  );
  const mapa: Record<string, number> = {
    Sun: 1,
    Mon: 2,
    Tue: 3,
    Wed: 4,
    Thu: 5,
    Fri: 6,
    Sat: 7,
  };
  const dia = mapa[semana];
  if (!dia) throw new Error("Não foi possível identificar o dia da semana.");
  return dia;
}

export function bordasDiaCivilNoFuso(
  dataCivil: string,
  fuso = FUSO_PONTO,
): { startDateInMillis: number; endDateInMillis: number } {
  return {
    startDateInMillis: instanteCivilNoFuso(dataCivil, 0, 0, 0, 0, fuso),
    endDateInMillis: instanteCivilNoFuso(dataCivil, 23, 59, 59, 999, fuso),
  };
}

/**
 * Offsets da escala: o exemplo oficial 8h–18h usa 39600000 (11:00 UTC = 08:00 em São Paulo).
 * Por isso o deslocamento é somado à meia-noite UTC da data civil consultada.
 */
export function instanteDoOffsetEscala(dataCivil: string, offsetMillis: number): number | null {
  parseDataCivilBr(dataCivil);
  if (!Number.isFinite(offsetMillis) || offsetMillis < 0 || offsetMillis > 48 * 3_600_000) {
    return null;
  }
  const base = Date.parse(`${dataCivil}T00:00:00.000Z`);
  if (!Number.isFinite(base)) return null;
  return base + offsetMillis;
}

export function validarInputConsultaMeuPonto(input: unknown): InputConsultaMeuPonto {
  if (input == null) return {};
  if (typeof input !== "object") {
    throw new Error("Informe uma data válida para consultar o ponto.");
  }
  const o = input as Record<string, unknown>;
  for (const campo of CAMPOS_IDENTIDADE) {
    if (o[campo] != null && String(o[campo]).trim() !== "") {
      throw new Error("Não foi possível consultar o próprio ponto.");
    }
  }
  if (o["data"] == null || String(o["data"]).trim() === "") return {};
  const data = String(o["data"]).trim();
  parseDataCivilBr(data);
  return { data };
}

export function dataConsultaMeuPonto(
  input: InputConsultaMeuPonto,
  agora: Date = new Date(),
): string {
  const hoje = dataCivilNoFuso(agora);
  const data = input.data ?? hoje;
  parseDataCivilBr(data);
  if (data > hoje) {
    throw new Error("Não é possível consultar o ponto de uma data futura.");
  }
  return data;
}

const MENSAGEM_INELEGIVEL: Record<MotivoInelegibilidadeMeuPonto, string> = {
  sem_email: "Não foi possível identificar o seu e-mail corporativo.",
  sem_mapeamento: "Seu cadastro de ponto não foi encontrado.",
  nao_participa: "Você não participa do controle de ponto.",
  sem_id: "Seu cadastro de ponto está incompleto para consulta.",
};

export function resultadoMeuPontoInelegivel(
  data: string,
  motivo: MotivoInelegibilidadeMeuPonto,
): ResultadoMeuPonto {
  return {
    data,
    elegivel: false,
    motivoInelegibilidade: motivo,
    mensagemInelegibilidade: MENSAGEM_INELEGIVEL[motivo],
    situacao: "inelegivel",
    primeiraEntradaIso: null,
    ultimaBatidaIso: null,
    previstoSaidaIso: null,
    previsaoDisponivel: false,
    previstoEntradaIso: null,
    saidaRealIso: null,
    saidaRealDisponivel: false,
    motivoSaidaReal: null,
    motivoPrevisao: null,
    codigoPrevisao: null,
    tempoRestanteMs: null,
    horasTrabalhadasMs: null,
    horasParciais: false,
    horasDefinitivas: false,
    jornadaNoturna: false,
    jornadaPrevistaMs: null,
    folga: false,
    feriado: false,
    batidas: [],
    avisos: [],
    erro: null,
  };
}

function isoDeMillis(ms: number | null): string | null {
  if (ms == null || !Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function millisDeIso(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function statusNormalizado(status: string | null): string {
  return (status ?? "").trim().toUpperCase();
}

function statusAprovado(status: string | null): boolean {
  return statusNormalizado(status) === "APPROVED";
}

function statusPendente(status: string | null): boolean {
  return statusNormalizado(status) === "PENDING";
}

function statusDescartadoDoCalculo(status: string | null): boolean {
  const s = statusNormalizado(status);
  return s === "REJECTED" || s === "REPROVED" || s === "CANCELLED";
}

const DATA_CIVIL = /^\d{4}-\d{2}-\d{2}$/;
const DATA_ISO_COM_FUSO = /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * `date` da API só entra como dia de referência quando não há dateIn e o valor é seguro:
 * data civil YYYY-MM-DD ou instante ISO com fuso explícito, convertido em America/Sao_Paulo.
 */
export function dataCivilSeguraDoCampoDate(date: string | null): string | null {
  if (!date) return null;
  const t = date.trim();
  if (DATA_CIVIL.test(t)) {
    try {
      parseDataCivilBr(t);
      return t;
    } catch {
      return null;
    }
  }
  if (!DATA_ISO_COM_FUSO.test(t)) return null;
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return null;
  return dataCivilNoFuso(new Date(ms));
}

export type ReferenciaDiaBatida =
  | { determinado: true; dataCivil: string; origem: "dateIn" | "date" }
  | { determinado: false };

/** Dia civil da jornada: dateIn em America/Sao_Paulo. A saída nunca define o dia. */
export function diaReferenciaBatida(batida: BatidaConsultaPonto): ReferenciaDiaBatida {
  if (batida.entradaIso) {
    const ms = millisDeIso(batida.entradaIso);
    if (ms == null) return { determinado: false };
    return { determinado: true, dataCivil: dataCivilNoFuso(new Date(ms)), origem: "dateIn" };
  }
  const doDate = dataCivilSeguraDoCampoDate(batida.date);
  if (doDate) return { determinado: true, dataCivil: doDate, origem: "date" };
  return { determinado: false };
}

type PeriodoClassificado = {
  indice: number;
  entradaMs: number | null;
  saidaMs: number | null;
  status: string | null;
  inconsistente: boolean;
  aberto: boolean;
  contaHoras: boolean;
};

function chaveDuplicata(b: BatidaConsultaPonto): string {
  return `${b.entradaIso ?? ""}|${b.saidaIso ?? ""}|${b.status ?? ""}`;
}

export function batidaPertenceAoDia(
  batida: BatidaConsultaPonto,
  dataCivil: string,
): boolean {
  const ref = diaReferenciaBatida(batida);
  return ref.determinado && ref.dataCivil === dataCivil;
}

export function previsaoEscalaHistoricaIndisponivel(): PrevisaoSaida {
  return {
    disponivel: false,
    previstoSaidaIso: null,
    previstoSaidaMs: null,
    previstoEntradaIso: null,
    previstoEntradaMs: null,
    jornadaNoturna: false,
    jornadaPrevistaMs: null,
    folga: false,
    feriado: false,
    motivo: MOTIVO_ESCALA_HISTORICA_INDISPONIVEL,
    codigo: CODIGO_ESCALA_HISTORICA_INDISPONIVEL,
  };
}

export function jornadaPrevistaDoTurno(turno: TurnoEscalaTangerino): number | null {
  let total = 0;
  let pares = 0;
  const inicios = [
    turno.startShift1,
    turno.startShift2,
    turno.startShift3,
    turno.startShift4,
    turno.startShift5,
    turno.startShift6,
  ];
  const fins = [
    turno.endShift1,
    turno.endShift2,
    turno.endShift3,
    turno.endShift4,
    turno.endShift5,
    turno.endShift6,
  ];
  for (let i = 0; i < inicios.length; i++) {
    const inicio = inicios[i];
    const fim = fins[i];
    if (inicio == null || fim == null || !Number.isFinite(inicio) || !Number.isFinite(fim)) continue;
    let duracao = fim - inicio;
    if (duracao < 0) duracao += 48 * 3_600_000;
    if (duracao <= 0) continue;
    total += duracao;
    pares += 1;
  }
  return pares > 0 ? total : null;
}

function fimUltimoTurno(turno: TurnoEscalaTangerino): number | null {
  const fins = [
    turno.endShift6,
    turno.endShift5,
    turno.endShift4,
    turno.endShift3,
    turno.endShift2,
    turno.endShift1,
  ];
  for (const fim of fins) {
    if (fim != null) return fim;
  }
  return null;
}

function inicioPrimeiroTurno(turno: TurnoEscalaTangerino): number | null {
  const inicios = [
    turno.startShift1,
    turno.startShift2,
    turno.startShift3,
    turno.startShift4,
    turno.startShift5,
    turno.startShift6,
  ];
  for (const inicio of inicios) {
    if (inicio != null) return inicio;
  }
  return null;
}

export function dataCivilFeriado(bruto: string | null): string | null {
  if (!bruto) return null;
  const t = bruto.trim();
  const prefixo = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  if (prefixo?.[1]) {
    try {
      parseDataCivilBr(prefixo[1]);
      return prefixo[1];
    } catch {
      return null;
    }
  }
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return null;
  return dataCivilNoFuso(new Date(ms));
}

export type ResultadoFeriado = {
  conhecido: boolean;
  feriado: boolean;
  motivo: string | null;
};

export function avaliarFeriadoDoDia(args: {
  dataCivil: string;
  ignoreHoliday: boolean | null;
  calendarios: CalendarioFeriadoTangerino[] | null;
  falhaCalendario: boolean;
}): ResultadoFeriado {
  if (args.ignoreHoliday === true) {
    return { conhecido: true, feriado: false, motivo: null };
  }
  if (args.ignoreHoliday !== false) {
    return {
      conhecido: false,
      feriado: false,
      motivo: "A escala não informa se feriados alteram o expediente.",
    };
  }
  if (args.falhaCalendario || args.calendarios == null) {
    return {
      conhecido: false,
      feriado: false,
      motivo: "Não foi possível consultar o calendário de feriados.",
    };
  }
  const doAno = args.calendarios.filter(
    (c) => c.year == null || c.year === Number(args.dataCivil.slice(0, 4)),
  );
  if (doAno.length === 0) {
    return { conhecido: true, feriado: false, motivo: null };
  }

  const marcas = doAno.map((cal) => {
    let ilegivel = false;
    let encontrado = false;
    for (const feriado of cal.holidays) {
      const data = dataCivilFeriado(feriado.date);
      if (!data) {
        ilegivel = true;
        continue;
      }
      if (data === args.dataCivil) encontrado = true;
    }
    return { ilegivel, encontrado };
  });

  if (marcas.some((m) => m.ilegivel)) {
    return {
      conhecido: false,
      feriado: false,
      motivo: "O calendário de feriados trouxe uma data que não pôde ser interpretada.",
    };
  }

  const positivos = marcas.filter((m) => m.encontrado).length;
  if (positivos === 0) return { conhecido: true, feriado: false, motivo: null };
  if (positivos === marcas.length) return { conhecido: true, feriado: true, motivo: null };
  return {
    conhecido: false,
    feriado: false,
    motivo: "Há mais de um calendário de feriados e a data não é uniforme entre eles.",
  };
}

export type PrevisaoSaida = {
  disponivel: boolean;
  previstoSaidaIso: string | null;
  previstoSaidaMs: number | null;
  previstoEntradaIso: string | null;
  previstoEntradaMs: number | null;
  jornadaNoturna: boolean;
  jornadaPrevistaMs: number | null;
  folga: boolean;
  feriado: boolean;
  motivo: string | null;
  codigo: CodigoPrevisaoMeuPonto;
};

export function calcularPrevisaoSaida(args: {
  dataCivil: string;
  escala: EscalaTangerino | null;
  calendarios: CalendarioFeriadoTangerino[] | null;
  falhaEscala: boolean;
  falhaCalendario: boolean;
}): PrevisaoSaida {
  const indisponivel = (motivo: string): PrevisaoSaida => ({
    disponivel: false,
    previstoSaidaIso: null,
    previstoSaidaMs: null,
    previstoEntradaIso: null,
    previstoEntradaMs: null,
    jornadaNoturna: false,
    jornadaPrevistaMs: null,
    folga: false,
    feriado: false,
    motivo,
    codigo: null,
  });

  if (args.falhaEscala) return indisponivel("Não foi possível consultar a escala de trabalho.");
  if (!args.escala) return indisponivel("A escala de trabalho não está disponível.");
  if (args.escala.inactive === true) {
    return indisponivel("A escala de trabalho retornada está inativa.");
  }
  if (!args.escala.timetable.length) {
    return indisponivel("A escala não possui horários para calcular a saída prevista.");
  }

  const feriado = avaliarFeriadoDoDia({
    dataCivil: args.dataCivil,
    ignoreHoliday: args.escala.ignoreHoliday,
    calendarios: args.calendarios,
    falhaCalendario: args.falhaCalendario,
  });
  if (!feriado.conhecido) return indisponivel(feriado.motivo ?? "Não foi possível avaliar feriados.");
  if (feriado.feriado) {
    return {
      disponivel: true,
      previstoSaidaIso: null,
      previstoSaidaMs: null,
      previstoEntradaIso: null,
      previstoEntradaMs: null,
      jornadaNoturna: false,
      jornadaPrevistaMs: null,
      folga: true,
      feriado: true,
      motivo: "Feriado sem expediente previsto nesta escala.",
      codigo: null,
    };
  }

  const dia = diaSemanaTangerino(args.dataCivil);
  const turnos = args.escala.timetable.filter((t) => t.day === dia);
  if (turnos.length === 0) {
    return {
      disponivel: true,
      previstoSaidaIso: null,
      previstoSaidaMs: null,
      previstoEntradaIso: null,
      previstoEntradaMs: null,
      jornadaNoturna: false,
      jornadaPrevistaMs: null,
      folga: true,
      feriado: false,
      motivo: "Não há turno previsto para este dia.",
      codigo: null,
    };
  }
  if (turnos.length > 1) {
    return indisponivel("A escala trouxe mais de um horário para o mesmo dia.");
  }
  const turno = turnos[0]!;
  const fimOffset = fimUltimoTurno(turno);
  const inicioOffset = inicioPrimeiroTurno(turno);
  if (fimOffset == null) {
    return indisponivel("A escala não informa o encerramento do último turno.");
  }
  const fimMs = instanteDoOffsetEscala(args.dataCivil, fimOffset);
  const inicioMs =
    inicioOffset == null ? null : instanteDoOffsetEscala(args.dataCivil, inicioOffset);
  if (fimMs == null) {
    return indisponivel("O horário de encerramento da escala não pôde ser convertido.");
  }
  const jornadaNoturna =
    (inicioMs != null && fimMs <= inicioMs) ||
    dataCivilNoFuso(new Date(fimMs)) !== args.dataCivil;
  return {
    disponivel: true,
    previstoSaidaIso: new Date(fimMs).toISOString(),
    previstoSaidaMs: fimMs,
    previstoEntradaIso: inicioMs == null ? null : new Date(inicioMs).toISOString(),
    previstoEntradaMs: inicioMs,
    jornadaNoturna,
    jornadaPrevistaMs: jornadaPrevistaDoTurno(turno),
    folga: false,
    feriado: false,
    motivo: null,
    codigo: null,
  };
}

export const MOTIVO_SAIDA_REAL_HISTORICA =
  "A saída real não é calculada para datas passadas, porque a escala histórica não está disponível.";

export const MOTIVO_SAIDA_REAL_INDISPONIVEL =
  "Não há escala, entrada prevista, saída prevista ou primeira entrada confiável para calcular a saída real.";

export type SaidaReal = {
  disponivel: boolean;
  saidaRealIso: string | null;
  saidaRealMs: number | null;
  motivo: string | null;
};

/**
 * Saída real = saída prevista + (primeira entrada real - entrada prevista).
 * O atraso soma à saída prevista; a antecipação reduz o horário. A saída prevista original não muda.
 */
export function calcularSaidaReal(args: {
  dataCivil: string;
  agora?: Date;
  primeiraEntradaIso: string | null;
  previstoEntradaMs: number | null;
  previstoSaidaMs: number | null;
  previsaoDisponivel: boolean;
  codigoPrevisao: CodigoPrevisaoMeuPonto;
}): SaidaReal {
  const indisponivel = (motivo: string): SaidaReal => ({
    disponivel: false,
    saidaRealIso: null,
    saidaRealMs: null,
    motivo,
  });
  const agora = args.agora ?? new Date();
  if (
    args.codigoPrevisao === CODIGO_ESCALA_HISTORICA_INDISPONIVEL ||
    args.dataCivil < dataCivilNoFuso(agora)
  ) {
    return indisponivel(MOTIVO_SAIDA_REAL_HISTORICA);
  }
  if (
    !args.previsaoDisponivel ||
    args.previstoEntradaMs == null ||
    args.previstoSaidaMs == null ||
    !Number.isFinite(args.previstoEntradaMs) ||
    !Number.isFinite(args.previstoSaidaMs)
  ) {
    return indisponivel(MOTIVO_SAIDA_REAL_INDISPONIVEL);
  }
  const primeiraMs = millisDeIso(args.primeiraEntradaIso);
  if (primeiraMs == null) return indisponivel(MOTIVO_SAIDA_REAL_INDISPONIVEL);
  const saidaRealMs = args.previstoSaidaMs + (primeiraMs - args.previstoEntradaMs);
  if (!Number.isFinite(saidaRealMs)) return indisponivel(MOTIVO_SAIDA_REAL_INDISPONIVEL);
  return {
    disponivel: true,
    saidaRealIso: new Date(saidaRealMs).toISOString(),
    saidaRealMs,
    motivo: null,
  };
}

export function tempoRestanteAteSaida(
  previstoSaidaMs: number | null,
  agoraMs: number,
  expedienteEncerrado: boolean,
): number | null {
  if (previstoSaidaMs == null || expedienteEncerrado) return expedienteEncerrado ? 0 : null;
  return Math.max(0, previstoSaidaMs - agoraMs);
}

export function classificarMeuPonto(args: {
  dataCivil: string;
  batidas: Array<BatidaConsultaPonto & { ajuste?: boolean | null }>;
  previsao: PrevisaoSaida;
  agora?: Date;
}): Omit<
  ResultadoMeuPonto,
  | "elegivel"
  | "motivoInelegibilidade"
  | "mensagemInelegibilidade"
  | "erro"
> {
  const agora = args.agora ?? new Date();
  const agoraMs = agora.getTime();
  const avisos: string[] = [];
  const semReferencia = args.batidas.filter((b) => !diaReferenciaBatida(b).determinado);
  const doDia = [
    ...args.batidas.filter((b) => batidaPertenceAoDia(b, args.dataCivil)),
    ...semReferencia,
  ];

  const vistas = new Map<string, number>();
  let inconsistente = false;
  for (const b of doDia) {
    const chave = chaveDuplicata(b);
    vistas.set(chave, (vistas.get(chave) ?? 0) + 1);
  }
  if ([...vistas.values()].some((n) => n > 1)) {
    inconsistente = true;
    avisos.push("Há batidas duplicadas neste dia.");
  }
  if (semReferencia.length > 0) {
    inconsistente = true;
    avisos.push("Há batida sem dia de referência confiável.");
  }

  const periodos: PeriodoClassificado[] = doDia.map((b, indice) => {
    const entradaMs = millisDeIso(b.entradaIso);
    const saidaMs = millisDeIso(b.saidaIso);
    let ruim = false;
    const ref = diaReferenciaBatida(b);
    const dataSegura = dataCivilSeguraDoCampoDate(b.date);
    if (!ref.determinado) {
      ruim = true;
    }
    if (ref.determinado && ref.origem === "dateIn" && dataSegura && dataSegura !== ref.dataCivil) {
      ruim = true;
      avisos.push("A data de referência da batida não confere com o dia da entrada.");
    }
    if (entradaMs == null) {
      ruim = true;
      avisos.push("Há período sem horário de entrada.");
    }
    if (entradaMs != null && saidaMs != null && saidaMs < entradaMs) {
      ruim = true;
      avisos.push("Há período com saída anterior à entrada.");
    }
    if (statusPendente(b.status)) {
      avisos.push("Há marcação pendente de aprovação.");
    }
    if (statusDescartadoDoCalculo(b.status)) {
      avisos.push("Há marcação rejeitada ou cancelada.");
    }
    if (b.status && !statusAprovado(b.status) && !statusPendente(b.status) && !statusDescartadoDoCalculo(b.status)) {
      ruim = true;
      avisos.push("Há marcação com status não reconhecido.");
    }
    if (b.ajuste === true) {
      avisos.push("Há ajuste manual nas marcações do dia.");
    }
    return {
      indice,
      entradaMs,
      saidaMs,
      status: b.status,
      inconsistente: ruim,
      aberto: entradaMs != null && saidaMs == null,
      contaHoras:
        statusAprovado(b.status) &&
        entradaMs != null &&
        saidaMs != null &&
        saidaMs >= entradaMs &&
        !ruim,
    };
  });

  const aprovadosOrdenados = periodos
    .filter((p) => statusAprovado(p.status) && p.entradaMs != null && !p.inconsistente)
    .sort((a, b) => (a.entradaMs ?? 0) - (b.entradaMs ?? 0) || a.indice - b.indice);

  for (let i = 1; i < aprovadosOrdenados.length; i++) {
    const ant = aprovadosOrdenados[i - 1]!;
    const atual = aprovadosOrdenados[i]!;
    const fimAnterior = ant.saidaMs ?? Number.POSITIVE_INFINITY;
    if (atual.entradaMs != null && atual.entradaMs < fimAnterior) {
      inconsistente = true;
      avisos.push("Há períodos sobrepostos neste dia.");
      break;
    }
  }

  if (periodos.some((p) => p.inconsistente)) inconsistente = true;

  const tiposEntrada = new Map<number, TipoMarcacaoMeuPonto>();
  const tiposSaida = new Map<number, TipoMarcacaoMeuPonto>();
  aprovadosOrdenados.forEach((p, ordem) => {
    tiposEntrada.set(p.indice, ordem === 0 ? "entrada" : "retorno");
    if (p.aberto) {
      tiposSaida.set(p.indice, "aberto");
      return;
    }
    const posterior = aprovadosOrdenados[ordem + 1];
    if (posterior) {
      tiposSaida.set(p.indice, "saida_intervalo");
      return;
    }
    const previsto = args.previsao.previstoSaidaMs;
    const aindaNoExpediente =
      args.previsao.disponivel &&
      !args.previsao.folga &&
      previsto != null &&
      p.saidaMs != null &&
      agoraMs < previsto &&
      p.saidaMs + 60_000 < previsto;
    if (aindaNoExpediente) {
      tiposSaida.set(p.indice, "saida_intervalo");
    } else if (args.previsao.disponivel && !args.previsao.folga) {
      tiposSaida.set(p.indice, "saida_final");
    } else {
      tiposSaida.set(p.indice, "saida_registrada");
    }
  });

  for (const p of periodos) {
    if (!tiposEntrada.has(p.indice) && p.entradaMs != null) {
      tiposEntrada.set(p.indice, statusAprovado(p.status) ? "inconsistente" : "ignorada");
    }
    if (!tiposSaida.has(p.indice) && p.saidaMs != null) {
      tiposSaida.set(p.indice, statusAprovado(p.status) ? "inconsistente" : "ignorada");
    }
  }

  const batidas: BatidaMeuPonto[] = doDia
    .map((b, indice) => ({
      id: b.id,
      nome: b.nome,
      status: b.status,
      date: b.date,
      entradaIso: b.entradaIso,
      saidaIso: b.saidaIso,
      ajuste: b.ajuste ?? null,
      tipoEntrada: tiposEntrada.get(indice) ?? (b.entradaIso ? "inconsistente" : null),
      tipoSaida: tiposSaida.get(indice) ?? (b.saidaIso ? "inconsistente" : b.entradaIso ? "aberto" : null),
    }))
    .sort((a, b) => {
      const am = millisDeIso(a.entradaIso) ?? millisDeIso(a.saidaIso) ?? 0;
      const bm = millisDeIso(b.entradaIso) ?? millisDeIso(b.saidaIso) ?? 0;
      return am - bm;
    });

  const primeira = aprovadosOrdenados[0];
  const ultimoAprovado = aprovadosOrdenados[aprovadosOrdenados.length - 1];
  const aberto = aprovadosOrdenados.some((p) => p.aberto);
  const ultimaSaidaTipo = ultimoAprovado ? tiposSaida.get(ultimoAprovado.indice) : null;

  let horas = 0;
  let horasParciais = false;
  for (const p of aprovadosOrdenados) {
    if (p.contaHoras && p.entradaMs != null && p.saidaMs != null) {
      horas += p.saidaMs - p.entradaMs;
    } else if (p.aberto && p.entradaMs != null && dataCivilNoFuso(agora) === args.dataCivil) {
      horas += Math.max(0, agoraMs - p.entradaMs);
      horasParciais = true;
    } else if (p.aberto) {
      horasParciais = true;
      avisos.push("Há período aberto em dia já encerrado; o total não inclui esse intervalo.");
    }
  }

  const pendenteOuDescartado = doDia.some(
    (b) => statusPendente(b.status) || statusDescartadoDoCalculo(b.status) || b.ajuste === true,
  );
  const horasDefinitivas =
    !inconsistente && !horasParciais && !pendenteOuDescartado && !aberto && aprovadosOrdenados.length > 0;

  let situacao: SituacaoMeuPonto;
  if (inconsistente) situacao = "inconsistente";
  else if (doDia.length === 0) {
    situacao = args.previsao.disponivel && !args.previsao.folga ? "nao_iniciado" : "sem_batidas";
  } else if (aberto) situacao = "em_andamento";
  else if (ultimaSaidaTipo === "saida_intervalo") situacao = "em_intervalo";
  else if (ultimaSaidaTipo === "saida_final") situacao = "encerrado";
  else if (ultimoAprovado) situacao = "saida_registrada";
  else situacao = "inconsistente";

  if (
    !args.previsao.disponivel &&
    args.previsao.motivo &&
    args.previsao.codigo !== CODIGO_ESCALA_HISTORICA_INDISPONIVEL
  ) {
    avisos.push(args.previsao.motivo);
  }
  if (args.previsao.jornadaNoturna) avisos.push("A escala deste dia atravessa a meia-noite.");

  const expedienteEncerrado = situacao === "encerrado";
  const ultimaBatidaMs = (() => {
    const marcas = batidas.flatMap((b) => [millisDeIso(b.saidaIso), millisDeIso(b.entradaIso)]);
    const validas = marcas.filter((n): n is number => n != null);
    return validas.length ? Math.max(...validas) : null;
  })();
  const primeiraEntradaIso = primeira?.entradaMs != null ? isoDeMillis(primeira.entradaMs) : null;
  const previsaoDisponivel =
    args.previsao.disponivel && !args.previsao.folga && args.previsao.previstoSaidaIso != null;
  const saidaReal = calcularSaidaReal({
    dataCivil: args.dataCivil,
    agora,
    primeiraEntradaIso,
    previstoEntradaMs: args.previsao.previstoEntradaMs,
    previstoSaidaMs: args.previsao.previstoSaidaMs,
    previsaoDisponivel,
    codigoPrevisao: args.previsao.codigo,
  });

  return {
    data: args.dataCivil,
    situacao,
    primeiraEntradaIso,
    ultimaBatidaIso: isoDeMillis(ultimaBatidaMs),
    previstoSaidaIso: args.previsao.previstoSaidaIso,
    previsaoDisponivel,
    previstoEntradaIso: args.previsao.previstoEntradaIso,
    saidaRealIso: saidaReal.saidaRealIso,
    saidaRealDisponivel: saidaReal.disponivel,
    motivoSaidaReal: saidaReal.motivo,
    motivoPrevisao: args.previsao.motivo,
    codigoPrevisao: args.previsao.codigo,
    tempoRestanteMs: saidaReal.disponivel
      ? tempoRestanteAteSaida(saidaReal.saidaRealMs, agoraMs, expedienteEncerrado || args.previsao.folga)
      : expedienteEncerrado || args.previsao.folga
        ? 0
        : null,
    horasTrabalhadasMs: aprovadosOrdenados.length || horasParciais ? horas : doDia.length ? horas : null,
    horasParciais,
    horasDefinitivas,
    jornadaNoturna: args.previsao.jornadaNoturna,
    jornadaPrevistaMs: args.previsao.jornadaPrevistaMs,
    folga: args.previsao.folga,
    feriado: args.previsao.feriado,
    batidas,
    avisos: [...new Set(avisos)],
  };
}

export function garantirRespostaMeuPontoSegura<T>(
  valor: T,
  idsProibidos: readonly string[] = [],
): T {
  if (respostaContemCampoTangerino(valor) || respostaContemIdsTangerino(valor, idsProibidos)) {
    console.error("[ponto-proprio] resposta bloqueada: vazamento Tangerino detectado");
    throw new Error("Não foi possível consultar o próprio ponto. Tente novamente.");
  }
  const json = JSON.stringify(valor);
  if (/"employeeId"\s*:|"employee_id"\s*:|"currentWorkSchedule"\s*:|"workScheduleId"\s*:/.test(json)) {
    console.error("[ponto-proprio] resposta bloqueada: identificador sensível detectado");
    throw new Error("Não foi possível consultar o próprio ponto. Tente novamente.");
  }
  return valor;
}
