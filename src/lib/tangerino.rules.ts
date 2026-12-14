/**
 * Regras puras da integração Tangerino: datas BR → millis, parse de batidas, erros amigáveis.
 * Não faz fetch nem lê process.env.
 */

export const MAX_DIAS_CONSULTA_PONTO = 62;

const DATA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;

export type PeriodoMillisTangerino = {
  startDateInMillis: number;
  endDateInMillis: number;
};

export type BatidaTangerino = {
  id: string | null;
  employeeId: string | null;
  employeeName: string | null;
  status: string | null;
  dateInMillis: number | null;
  dateOutMillis: number | null;
  date: string | null;
  /** Presente quando a API informa ajuste/edição. Ausente não significa batida original. */
  ajuste?: boolean | null;
};

export type PaginaBatidasTangerino = {
  content: BatidaTangerino[];
  page: number;
  size: number;
  totalElements: number | null;
  totalPages: number | null;
  last: boolean | null;
};

/** Mensagens amigáveis sem repassar token, corpo bruto ou detalhes internos. */
export function erroAmigavelTangerino(erro: unknown): Error {
  const bruto =
    erro && typeof erro === "object" && "message" in erro
      ? String((erro as { message: unknown }).message)
      : erro instanceof Error
        ? erro.message
        : "";
  const m = bruto.toLowerCase();

  if (m.includes("não configurada") || m.includes("nao configurada") || m.includes("inválida") || m.includes("invalida")) {
    return new Error(bruto.includes("inválida") || bruto.includes("invalida")
      ? "Configuração Tangerino inválida."
      : "Integração Tangerino não configurada.");
  }
  if (m.includes("período") || m.includes("periodo") || m.includes("data") || m.includes("intervalo")) {
    if (m.includes("62") || m.includes("longo") || m.includes("máximo") || m.includes("maximo")) {
      return new Error("O período de consulta de ponto não pode exceder 62 dias.");
    }
    if (m.includes("invertid") || m.includes("início") || m.includes("inicio") || m.includes("posterior")) {
      return new Error("A data inicial não pode ser posterior à data final.");
    }
    return new Error("Informe um período de datas válido para consultar o ponto.");
  }
  if (m.includes("abort") || m.includes("timeout") || m.includes("timed out")) {
    return new Error("A consulta ao Tangerino excedeu o tempo limite. Tente novamente.");
  }
  if (m.includes("401") || m.includes("403") || m.includes("não autoriz") || m.includes("nao autoriz") || m.includes("forbidden")) {
    return new Error("Não foi possível autenticar na API Tangerino.");
  }
  if (m.includes("404")) {
    return new Error("Recurso Tangerino não encontrado.");
  }
  if (m.includes("429") || m.includes("too many")) {
    return new Error("A API Tangerino está temporariamente indisponível. Tente novamente.");
  }
  if (m.includes("5") && (m.includes("status") || m.includes("http") || /\b5\d\d\b/.test(m))) {
    return new Error("A API Tangerino está temporariamente indisponível. Tente novamente.");
  }
  if (m.includes("resposta") || m.includes("payload") || m.includes("json") || m.includes("content")) {
    return new Error("A resposta da API Tangerino está em formato inesperado.");
  }

  console.error("[tangerino] falha operacional");
  return new Error("Não foi possível consultar o Tangerino. Tente novamente.");
}

export function parseDataCivilBr(data: string): { ano: number; mes: number; dia: number } {
  const m = DATA_CIVIL.exec(data.trim());
  if (!m) throw new Error("Informe um período de datas válido para consultar o ponto.");
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  // Validação civil básica (mês/dia) sem depender de locale.
  const probe = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    probe.getUTCFullYear() !== ano ||
    probe.getUTCMonth() !== mes - 1 ||
    probe.getUTCDate() !== dia
  ) {
    throw new Error("Informe um período de datas válido para consultar o ponto.");
  }
  return { ano, mes, dia };
}

/**
 * Converte datas civis (YYYY-MM-DD) em millis no fuso America/Sao_Paulo (offset fixo -03:00,
 * alinhado ao padrão já usado no portal para limites de dia).
 */
export function periodoConsultaParaMillis(dataInicio: string, dataFim: string): PeriodoMillisTangerino {
  const ini = parseDataCivilBr(dataInicio);
  const fim = parseDataCivilBr(dataFim);

  const startDateInMillis = Date.parse(
    `${pad(ini.ano)}-${pad(ini.mes)}-${pad(ini.dia)}T00:00:00.000-03:00`,
  );
  const endDateInMillis = Date.parse(
    `${pad(fim.ano)}-${pad(fim.mes)}-${pad(fim.dia)}T23:59:59.999-03:00`,
  );

  if (!Number.isFinite(startDateInMillis) || !Number.isFinite(endDateInMillis)) {
    throw new Error("Informe um período de datas válido para consultar o ponto.");
  }
  if (startDateInMillis > endDateInMillis) {
    throw new Error("A data inicial não pode ser posterior à data final.");
  }

  const dias =
    Math.floor((endDateInMillis - startDateInMillis) / 86_400_000) + 1;
  if (dias > MAX_DIAS_CONSULTA_PONTO) {
    throw new Error("O período de consulta de ponto não pode exceder 62 dias.");
  }

  return { startDateInMillis, endDateInMillis };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function textoOuNulo(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" ? null : t;
  }
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

function millisOuNulo(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
    const iso = Date.parse(v);
    return Number.isFinite(iso) ? iso : null;
  }
  return null;
}

function booleanoOuNulo(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  return null;
}

export function normalizarBatidaTangerino(raw: unknown): BatidaTangerino {
  if (!raw || typeof raw !== "object") {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  const o = raw as Record<string, unknown>;
  return {
    id: textoOuNulo(o["id"]),
    employeeId: textoOuNulo(o["employeeId"] ?? o["employee_id"]),
    employeeName: textoOuNulo(o["employeeName"] ?? o["employee_name"]),
    status: textoOuNulo(o["status"]),
    dateInMillis: millisOuNulo(o["dateIn"] ?? o["date_in"] ?? o["dateInFull"] ?? o["date_in_full"]),
    dateOutMillis: millisOuNulo(o["dateOut"] ?? o["date_out"] ?? o["dateOutFull"] ?? o["date_out_full"]),
    date: textoOuNulo(o["date"]),
    ajuste: booleanoOuNulo(o["adjust"] ?? o["ajuste"] ?? o["edited"]),
  };
}

export type TurnoEscalaTangerino = {
  day: number;
  startShift1: number | null;
  endShift1: number | null;
  startShift2: number | null;
  endShift2: number | null;
  startShift3: number | null;
  endShift3: number | null;
  startShift4: number | null;
  endShift4: number | null;
  startShift5: number | null;
  endShift5: number | null;
  startShift6: number | null;
  endShift6: number | null;
};

export type EscalaTangerino = {
  id: string | null;
  name: string | null;
  ignoreHoliday: boolean | null;
  inactive: boolean | null;
  timetable: TurnoEscalaTangerino[];
};

export type ColaboradorEscalaTangerino = {
  id: string | null;
  currentWorkSchedule: EscalaTangerino | null;
};

export type FeriadoTangerino = {
  date: string | null;
  description: string | null;
};

export type CalendarioFeriadoTangerino = {
  id: string | null;
  name: string | null;
  year: number | null;
  holidays: FeriadoTangerino[];
};

function numeroOuNulo(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function parseEscalaTangerino(raw: unknown): EscalaTangerino {
  if (!raw || typeof raw !== "object") {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  const o = raw as Record<string, unknown>;
  const lista = o["workScheduleTimetableList"];
  const timetable: TurnoEscalaTangerino[] = [];
  if (lista != null && !Array.isArray(lista)) {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  for (const item of Array.isArray(lista) ? lista : []) {
    if (!item || typeof item !== "object") {
      throw new Error("A resposta da API Tangerino está em formato inesperado.");
    }
    const t = item as Record<string, unknown>;
    const day = numeroOuNulo(t["day"]);
    if (day == null) continue;
    timetable.push({
      day,
      startShift1: numeroOuNulo(t["startShift1"]),
      endShift1: numeroOuNulo(t["endShift1"]),
      startShift2: numeroOuNulo(t["startShift2"]),
      endShift2: numeroOuNulo(t["endShift2"]),
      startShift3: numeroOuNulo(t["startShift3"]),
      endShift3: numeroOuNulo(t["endShift3"]),
      startShift4: numeroOuNulo(t["startShift4"]),
      endShift4: numeroOuNulo(t["endShift4"]),
      startShift5: numeroOuNulo(t["startShift5"]),
      endShift5: numeroOuNulo(t["endShift5"]),
      startShift6: numeroOuNulo(t["startShift6"]),
      endShift6: numeroOuNulo(t["endShift6"]),
    });
  }
  return {
    id: textoOuNulo(o["id"]),
    name: textoOuNulo(o["name"]),
    ignoreHoliday: booleanoOuNulo(o["ignoreHoliday"]),
    inactive: booleanoOuNulo(o["inactive"]),
    timetable,
  };
}

export function parseColaboradorEscalaTangerino(raw: unknown): ColaboradorEscalaTangerino {
  if (!raw || typeof raw !== "object") {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  const o = raw as Record<string, unknown>;
  const escalaBruta = o["currentWorkSchedule"];
  return {
    id: textoOuNulo(o["id"]),
    currentWorkSchedule:
      escalaBruta && typeof escalaBruta === "object" ? parseEscalaTangerino(escalaBruta) : null,
  };
}

export function parseCalendariosFeriadoTangerino(raw: unknown): CalendarioFeriadoTangerino[] {
  if (!raw || typeof raw !== "object") {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  const o = raw as Record<string, unknown>;
  const lista = Array.isArray(o["list"]) ? o["list"] : Array.isArray(o["item"]) ? o["item"] : null;
  if (!lista) {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  return lista.map((item) => {
    if (!item || typeof item !== "object") {
      throw new Error("A resposta da API Tangerino está em formato inesperado.");
    }
    const c = item as Record<string, unknown>;
    const holidaysRaw = c["holidays"];
    if (holidaysRaw != null && !Array.isArray(holidaysRaw)) {
      throw new Error("A resposta da API Tangerino está em formato inesperado.");
    }
    const holidays: FeriadoTangerino[] = (Array.isArray(holidaysRaw) ? holidaysRaw : []).map((h) => {
      if (!h || typeof h !== "object") {
        throw new Error("A resposta da API Tangerino está em formato inesperado.");
      }
      const f = h as Record<string, unknown>;
      return {
        date: textoOuNulo(f["date"]),
        description: textoOuNulo(f["description"]),
      };
    });
    return {
      id: textoOuNulo(c["id"]),
      name: textoOuNulo(c["name"]),
      year: numeroOuNulo(c["year"]),
      holidays,
    };
  });
}

/**
 * Valida página Spring-like (`content` + metadados) e devolve DTO tipado.
 */
export function parsePaginaBatidasTangerino(raw: unknown): PaginaBatidasTangerino {
  if (!raw || typeof raw !== "object") {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o["content"])) {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }

  const pageObj =
    o["pageable"] && typeof o["pageable"] === "object"
      ? (o["pageable"] as Record<string, unknown>)
      : null;

  const page =
    typeof o["number"] === "number"
      ? o["number"]
      : typeof pageObj?.["pageNumber"] === "number"
        ? pageObj["pageNumber"]
        : 0;
  const size =
    typeof o["size"] === "number"
      ? o["size"]
      : typeof pageObj?.["pageSize"] === "number"
        ? pageObj["pageSize"]
        : o["content"].length;

  return {
    content: o["content"].map(normalizarBatidaTangerino),
    page,
    size,
    totalElements: typeof o["totalElements"] === "number" ? o["totalElements"] : null,
    totalPages: typeof o["totalPages"] === "number" ? o["totalPages"] : null,
    last: typeof o["last"] === "boolean" ? o["last"] : null,
  };
}

export function validarEmployeeIdTangerino(employeeId: unknown): string {
  const id = String(employeeId ?? "").trim();
  // Mensagem genérica: não revelar que o ID Tangerino é o parâmetro.
  if (!id || id.length > 64 || !/^[A-Za-z0-9._\-]+$/.test(id)) {
    throw new Error("Não foi possível consultar o Tangerino. Tente novamente.");
  }
  return id;
}

export function validarPaginacaoTangerino(page?: number, size?: number): { page: number; size: number } {
  const p = page == null ? 0 : Math.floor(page);
  const s = size == null ? 100 : Math.floor(size);
  if (!Number.isFinite(p) || p < 0 || p > 10_000) {
    throw new Error("Não foi possível consultar o Tangerino. Tente novamente.");
  }
  if (!Number.isFinite(s) || s < 1 || s > 200) {
    throw new Error("Não foi possível consultar o Tangerino. Tente novamente.");
  }
  return { page: p, size: s };
}
