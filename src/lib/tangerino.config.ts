/**
 * Credenciais e bases da API Tangerino/Sólides — somente server-side (process.env).
 * Nunca use VITE_* nem persista o token em tabelas.
 */

export const TANGERINO_EMPLOYER_BASE_DEFAULT = "https://employer.tangerino.com.br";
export const TANGERINO_PUNCH_BASE_DEFAULT = "https://api.tangerino.com.br/api/punch";
export const TANGERINO_TIMEOUT_MS_DEFAULT = 20_000;

export type ConfigTangerino = {
  token: string;
  employerBaseUrl: string;
  punchBaseUrl: string;
  timeoutMs: number;
};

/** Remove prefixo "Basic " se o token foi colado completo no .env. */
export function normalizarTokenTangerino(bruto: string): string {
  const t = bruto.trim();
  if (/^basic\s+/i.test(t)) return t.replace(/^basic\s+/i, "").trim();
  return t;
}

function normalizarBaseUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

function exigirHttps(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Configuração Tangerino inválida.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Configuração Tangerino inválida.");
  }
  return normalizarBaseUrl(url);
}

/**
 * Carrega configuração a partir de TANGERINO_*.
 * Falha com mensagem genérica se o token estiver ausente.
 */
export function carregarConfigTangerino(
  env: NodeJS.ProcessEnv = process.env,
): ConfigTangerino {
  const bruto = env["TANGERINO_TOKEN"]?.trim();
  if (!bruto) {
    throw new Error("Integração Tangerino não configurada.");
  }
  const token = normalizarTokenTangerino(bruto);
  if (!token) {
    throw new Error("Integração Tangerino não configurada.");
  }

  const timeoutBruto = env["TANGERINO_TIMEOUT_MS"]?.trim();
  let timeoutMs = TANGERINO_TIMEOUT_MS_DEFAULT;
  if (timeoutBruto) {
    const n = Number(timeoutBruto);
    if (!Number.isFinite(n) || n < 1_000 || n > 120_000) {
      throw new Error("Configuração Tangerino inválida.");
    }
    timeoutMs = Math.floor(n);
  }

  const employerRaw = env["TANGERINO_EMPLOYER_BASE_URL"]?.trim() || TANGERINO_EMPLOYER_BASE_DEFAULT;
  const punchRaw = env["TANGERINO_PUNCH_BASE_URL"]?.trim() || TANGERINO_PUNCH_BASE_DEFAULT;

  return {
    token,
    employerBaseUrl: exigirHttps(employerRaw),
    punchBaseUrl: exigirHttps(punchRaw),
    timeoutMs,
  };
}

/** Valor do header Authorization (sem expor em logs). */
export function authorizationBasicTangerino(token: string): string {
  return `Basic ${normalizarTokenTangerino(token)}`;
}
