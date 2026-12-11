/**
 * IDs das server functions de mapeamento de ponto.
 * - estavel: generateFunctionId no vite.config (build / preview)
 * - dev: formato base64url do Vite em `npm run dev` (generateFunctionId é ignorado no modo dev)
 * Não altera o CSRF.
 */
export const PONTO_CARGA_SERVER_FN_BASE = "/_serverFn/";

export type ModoIdsServerFnPonto = "dev" | "estavel";

/** Nomes exportados em ponto-mapeamento.functions.ts (sem sufixo do compilador). */
export const PONTO_CARGA_SERVER_FN_EXPORTS = [
  "validarImportacaoPonto",
  "gravarStagingImportacaoPonto",
  "listarCargasImportacaoPonto",
  "obterCargaImportacaoPonto",
  "marcarCargaImportacaoPontoPronta",
  "cancelarCargaImportacaoPonto",
  "aplicarCargaImportacaoPonto",
  "reverterCargaImportacaoPonto",
  "consultarEstadoMapeamentoPonto",
] as const;

export type PontoCargaServerFnExport = (typeof PONTO_CARGA_SERVER_FN_EXPORTS)[number];

function nomeExportBase(exportName: string): string | undefined {
  const base = exportName.replace(/_createServerFn_handler$/, "");
  if (!(PONTO_CARGA_SERVER_FN_EXPORTS as readonly string[]).includes(base)) return undefined;
  return base;
}

/** ID estável (build). Usado por generateFunctionId. */
export function idServerFnPontoCarga(exportName: string): string | undefined {
  const base = nomeExportBase(exportName);
  if (!base) return undefined;
  return `ponto-carga-${base}`;
}

/**
 * Caminho do módulo no Vite (specifier que o encoder de IDs em mode=dev usa).
 * Precisa ser compilado ao menos uma vez antes do CLI chamar /_serverFn/…
 * (senão o Vite responde "Invalid server function ID").
 */
export const PONTO_CARGA_SERVER_FN_MODULO_DEV =
  "/src/lib/ponto-mapeamento.functions.ts?tss-serverfn-split";

/**
 * ID do Vite em modo development (base64url de { file, export }).
 * O compilador TanStack ignora generateFunctionId em mode==='dev'.
 */
export function idServerFnPontoCargaDev(exportName: string): string | undefined {
  const base = nomeExportBase(exportName);
  if (!base) return undefined;
  const payload = {
    file: PONTO_CARGA_SERVER_FN_MODULO_DEV,
    export: `${base}_createServerFn_handler`,
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function resolverIdServerFnPontoCarga(
  exportName: string,
  modo: ModoIdsServerFnPonto,
): string | undefined {
  return modo === "dev" ? idServerFnPontoCargaDev(exportName) : idServerFnPontoCarga(exportName);
}

export function arquivoEhPontoMapeamentoFunctions(filename: string): boolean {
  const norm = filename.replace(/\\/g, "/").replace(/^\.\//, "");
  return (
    norm.endsWith("src/lib/ponto-mapeamento.functions.ts") ||
    norm.endsWith("/ponto-mapeamento.functions.ts") ||
    norm === "ponto-mapeamento.functions.ts"
  );
}
