/**
 * Cliente HTTP server-side da API Tangerino/Sólides.
 * Não exportar para o browser; token só via process.env.
 */
import {
  authorizationBasicTangerino,
  carregarConfigTangerino,
  type ConfigTangerino,
} from "./tangerino.config";
import {
  erroAmigavelTangerino,
  parseCalendariosFeriadoTangerino,
  parseColaboradorEscalaTangerino,
  parseEscalaTangerino,
  parsePaginaBatidasTangerino,
  periodoConsultaParaMillis,
  validarEmployeeIdTangerino,
  validarPaginacaoTangerino,
  type CalendarioFeriadoTangerino,
  type ColaboradorEscalaTangerino,
  type EscalaTangerino,
  type PaginaBatidasTangerino,
} from "./tangerino.rules";

export type ConsultaBatidasTangerinoArgs = {
  employeeId: string;
  dataInicio: string;
  dataFim: string;
  page?: number;
  size?: number;
  status?: string;
  /** Quando informado, substitui a conversão padrão das datas civis. */
  startDateInMillis?: number;
  endDateInMillis?: number;
};

type FetchLike = typeof fetch;

function headersAuth(config: ConfigTangerino): HeadersInit {
  return {
    Authorization: authorizationBasicTangerino(config.token),
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

async function lerCorpoSeguro(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

function falhaHttp(status: number, contexto: string): Error {
  console.error(`[tangerino] ${contexto} status=${status}`);
  if (status === 401 || status === 403) {
    return new Error("Não foi possível autenticar na API Tangerino.");
  }
  if (status === 404) {
    return new Error("Recurso Tangerino não encontrado.");
  }
  if (status === 429 || status >= 500) {
    return new Error("A API Tangerino está temporariamente indisponível. Tente novamente.");
  }
  return new Error("Não foi possível consultar o Tangerino. Tente novamente.");
}

async function fetchTangerino(
  url: string,
  config: ConfigTangerino,
  fetchImpl: FetchLike,
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      method: "GET",
      headers: headersAuth(config),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e) {
    throw erroAmigavelTangerino(e);
  }
}

/** GET {employer}/test — valida token e conectividade. */
export async function testarConexaoTangerino(
  opts?: { config?: ConfigTangerino; fetchImpl?: FetchLike },
): Promise<{ ok: true; mensagem: string | null }> {
  const config = opts?.config ?? carregarConfigTangerino();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const url = `${config.employerBaseUrl}/test`;

  const res = await fetchTangerino(url, config, fetchImpl);
  if (!res.ok) {
    await lerCorpoSeguro(res);
    throw falhaHttp(res.status, "test");
  }

  const corpo = await lerCorpoSeguro(res);
  let mensagem: string | null = null;
  if (corpo) {
    try {
      const json = JSON.parse(corpo) as unknown;
      if (typeof json === "string") mensagem = json;
      else if (json && typeof json === "object" && "message" in json) {
        mensagem = String((json as { message: unknown }).message);
      } else {
        mensagem = corpo.slice(0, 200);
      }
    } catch {
      mensagem = corpo.slice(0, 200);
    }
  }
  return { ok: true, mensagem };
}

/** GET punch — uma página de batidas no período (datas civis YYYY-MM-DD). */
export async function consultarBatidasTangerino(
  args: ConsultaBatidasTangerinoArgs,
  opts?: { config?: ConfigTangerino; fetchImpl?: FetchLike },
): Promise<PaginaBatidasTangerino> {
  const config = opts?.config ?? carregarConfigTangerino();
  const fetchImpl = opts?.fetchImpl ?? fetch;

  const employeeId = validarEmployeeIdTangerino(args.employeeId);
  const periodoPadrao = periodoConsultaParaMillis(args.dataInicio, args.dataFim);
  const startDateInMillis = args.startDateInMillis ?? periodoPadrao.startDateInMillis;
  const endDateInMillis = args.endDateInMillis ?? periodoPadrao.endDateInMillis;
  if (
    !Number.isFinite(startDateInMillis) ||
    !Number.isFinite(endDateInMillis) ||
    startDateInMillis > endDateInMillis
  ) {
    throw new Error("Informe um período de datas válido para consultar o ponto.");
  }
  const { page, size } = validarPaginacaoTangerino(args.page, args.size);

  const url = new URL(`${config.punchBaseUrl}/`);
  url.searchParams.set("startDateInMillis", String(startDateInMillis));
  url.searchParams.set("endDateInMillis", String(endDateInMillis));
  url.searchParams.set("employeeId", employeeId);
  url.searchParams.set("page", String(page));
  url.searchParams.set("size", String(size));
  if (args.status?.trim()) {
    url.searchParams.set("status", args.status.trim());
  }

  const res = await fetchTangerino(url.toString(), config, fetchImpl);
  if (!res.ok) {
    await lerCorpoSeguro(res);
    throw falhaHttp(res.status, "punch");
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }

  try {
    return parsePaginaBatidasTangerino(json);
  } catch (e) {
    throw erroAmigavelTangerino(e);
  }
}

async function lerJsonTangerino(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new Error("A resposta da API Tangerino está em formato inesperado.");
  }
}

function idNumericoTangerino(employeeId: string): string {
  const id = validarEmployeeIdTangerino(employeeId);
  if (!/^\d+$/.test(id)) {
    throw new Error("Não foi possível consultar o Tangerino. Tente novamente.");
  }
  return id;
}

/** GET {employer}/employee/find?tangerinoId= — escala atual embutida no cadastro. */
export async function consultarColaboradorTangerino(
  employeeId: string,
  opts?: { config?: ConfigTangerino; fetchImpl?: FetchLike },
): Promise<ColaboradorEscalaTangerino> {
  const config = opts?.config ?? carregarConfigTangerino();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const id = idNumericoTangerino(employeeId);
  const url = new URL(`${config.employerBaseUrl}/employee/find`);
  url.searchParams.set("tangerinoId", id);

  const res = await fetchTangerino(url.toString(), config, fetchImpl);
  if (!res.ok) {
    await lerCorpoSeguro(res);
    throw falhaHttp(res.status, "employee-find");
  }
  try {
    return parseColaboradorEscalaTangerino(await lerJsonTangerino(res));
  } catch (e) {
    throw erroAmigavelTangerino(e);
  }
}

/**
 * GET {employer}/employee-work-schedule/{id}
 * O swagger marca `date` como inteiro opcional, sem unidade. A consulta própria não envia `date`.
 */
export async function consultarEscalaDoColaboradorTangerino(
  employeeId: string,
  opts?: { config?: ConfigTangerino; fetchImpl?: FetchLike },
): Promise<EscalaTangerino> {
  const config = opts?.config ?? carregarConfigTangerino();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const id = idNumericoTangerino(employeeId);
  const url = `${config.employerBaseUrl}/employee-work-schedule/${id}`;

  const res = await fetchTangerino(url, config, fetchImpl);
  if (!res.ok) {
    await lerCorpoSeguro(res);
    throw falhaHttp(res.status, "employee-work-schedule");
  }
  try {
    return parseEscalaTangerino(await lerJsonTangerino(res));
  } catch (e) {
    throw erroAmigavelTangerino(e);
  }
}

/** GET {employer}/holiday-calendar/?year= */
export async function consultarCalendariosFeriadoTangerino(
  year: number,
  opts?: { config?: ConfigTangerino; fetchImpl?: FetchLike },
): Promise<CalendarioFeriadoTangerino[]> {
  const config = opts?.config ?? carregarConfigTangerino();
  const fetchImpl = opts?.fetchImpl ?? fetch;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("Não foi possível consultar o Tangerino. Tente novamente.");
  }
  const url = new URL(`${config.employerBaseUrl}/holiday-calendar/`);
  url.searchParams.set("year", String(year));

  const res = await fetchTangerino(url.toString(), config, fetchImpl);
  if (!res.ok) {
    await lerCorpoSeguro(res);
    throw falhaHttp(res.status, "holiday-calendar");
  }
  try {
    return parseCalendariosFeriadoTangerino(await lerJsonTangerino(res));
  } catch (e) {
    throw erroAmigavelTangerino(e);
  }
}
