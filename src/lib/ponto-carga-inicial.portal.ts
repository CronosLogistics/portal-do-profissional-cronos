/**
 * Cliente HTTP do CLI para as server functions de mapeamento de ponto.
 * Autentica via Microsoft Entra (broker Lovable + loopback).
 * CSRF: envia Origin/Referer da origem do Portal hospedado (sem relaxar o middleware global).
 * SERVICE_ROLE nunca é lido aqui — as RPCs rodam no Lovable Cloud com supabaseAdmin lá.
 */
import { fromCrossJSON, toJSONAsync } from "seroval";
import { createDefaultSerovalPlugins } from "@tanstack/router-core/ssr/client";
import {
  CAMPO_ARQUIVO_FORMDATA_PONTO,
  type PreviewImportacaoPonto,
} from "./ponto-mapeamento-importacao.rules";
import { CAMPO_MODO_FORMDATA_PONTO } from "./ponto-mapeamento-staging.rules";
import type { ResultadoAplicacaoCargaPonto } from "./ponto-mapeamento-apply.rules";
import type {
  DetalheCargaPonto,
  ResultadoGravacaoStagingPonto,
} from "./ponto-mapeamento-staging.rules";
import {
  PONTO_CARGA_SERVER_FN_BASE,
  PONTO_CARGA_SERVER_FN_MODULO_DEV,
  resolverIdServerFnPontoCarga,
  type ModoIdsServerFnPonto,
  type PontoCargaServerFnExport,
} from "./ponto-carga-inicial.ids";
import type { EstadoMapeamentoPonto, PontoCargaPortalClient } from "./ponto-carga-inicial.cli";
import { redigirParaLog } from "./ponto-carga-inicial.cli";
import { autenticarViaEntraLoopback } from "./ponto-carga-inicial.oauth";

export type ConfigPortalCargaPonto = {
  /** Base das server functions. */
  portalUrl: string;
  /** Base do broker `/~oauth/initiate` (Portal hospedado Lovable Cloud). */
  authUrl: string;
  /** Hospedado → "estavel" (generateFunctionId). */
  modoIds?: ModoIdsServerFnPonto;
  fetchImpl?: typeof fetch;
  /** Somente testes — nunca usar no script real. */
  accessTokenInicial?: string;
  /** Injeta OAuth (testes). */
  autenticarOAuth?: () => Promise<{ access_token: string }>;
};

const X_TSS_SERIALIZED = "x-tss-serialized";

let serovalPlugins: ReturnType<typeof createDefaultSerovalPlugins> | undefined;

/** Plugins seroval sem AsyncLocalStorage do Start (CLI Node). */
function pluginsSeroval() {
  serovalPlugins ??= createDefaultSerovalPlugins();
  return serovalPlugins;
}

/** Resposta TSS: `{ result, error, context }` — igual ao createServerFn no browser. */
function desembrulharResultadoServerFn(deserializado: unknown): unknown {
  if (deserializado instanceof Error) throw deserializado;
  if (
    deserializado &&
    typeof deserializado === "object" &&
    ("result" in deserializado || "error" in deserializado)
  ) {
    const envelope = deserializado as { result?: unknown; error?: unknown };
    if (envelope.error != null) {
      if (envelope.error instanceof Error) throw envelope.error;
      throw new Error(
        typeof envelope.error === "object" &&
          envelope.error &&
          "message" in envelope.error
          ? String((envelope.error as { message: unknown }).message)
          : String(envelope.error),
      );
    }
    return envelope.result;
  }
  return deserializado;
}

function origemPortal(portalUrl: string): string {
  return new URL(portalUrl).origin;
}

function headersCsrfEAuth(portalUrl: string, accessToken: string): Headers {
  const origin = origemPortal(portalUrl);
  const h = new Headers();
  h.set("Authorization", `Bearer ${accessToken}`);
  h.set("Origin", origin);
  h.set("Referer", `${origin}/`);
  h.set("x-tsr-serverFn", "true");
  return h;
}

function urlServerFn(
  portalUrl: string,
  exportName: PontoCargaServerFnExport,
  modoIds: ModoIdsServerFnPonto,
): string {
  const id = resolverIdServerFnPontoCarga(exportName, modoIds);
  if (!id) throw new Error(`Server function desconhecida: ${exportName}`);
  return new URL(id, new URL(PONTO_CARGA_SERVER_FN_BASE, portalUrl)).href;
}

async function serializarPayload(data: unknown): Promise<string> {
  const json = await toJSONAsync({ data });
  return JSON.stringify(json);
}

/**
 * Em `npm run dev`, o TanStack só registra IDs base64url depois de compilar o módulo.
 * Sem esse GET, /_serverFn/… devolve HTML 500 ("Invalid server function ID").
 */
export async function aquecerServerFnsPontoDev(opts: {
  portalUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const alvo = new URL(PONTO_CARGA_SERVER_FN_MODULO_DEV.split("?")[0]!, opts.portalUrl).href;
  try {
    const res = await fetchImpl(alvo, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok && res.status !== 304) {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (e) {
    const detalhe = e instanceof Error ? e.message : String(e);
    throw new Error(
      `Não foi possível preparar as server functions no Vite local (${detalhe}). ` +
        `Confirme que \`npm run dev\` está em ${opts.portalUrl}.`,
    );
  }
}

async function lerRespostaServerFn(response: Response): Promise<unknown> {
  if (response.status === 403) {
    throw new Error("Forbidden");
  }
  if (response.status === 401) {
    throw new Error("Unauthorized");
  }

  const contentType = response.headers.get("content-type") ?? "";
  const serialized = response.headers.get(X_TSS_SERIALIZED);

  if (serialized && contentType.includes("application/json")) {
    const payload = await response.json();
    const result = fromCrossJSON(payload, { plugins: pluginsSeroval() });
    return desembrulharResultadoServerFn(result);
  }

  if (contentType.includes("application/json")) {
    const payload = await response.json();
    if (!response.ok) {
      const msg =
        typeof payload === "object" && payload && "message" in payload
          ? String((payload as { message: unknown }).message)
          : JSON.stringify(payload);
      throw new Error(msg || `HTTP ${response.status}`);
    }
    return payload;
  }

  const texto = await response.text();
  if (!response.ok) {
    if (/This page didn't load|Invalid server function/i.test(texto)) {
      throw new Error(
        "O Portal não reconheceu o ID da server function. " +
          "No hospedado use IDs estáveis (padrão estavel). Confirme que o build Lovable inclui generateFunctionId de ponto.",
      );
    }
    throw new Error(texto || `HTTP ${response.status}`);
  }
  throw new Error(texto ? `Resposta inesperada: ${texto.slice(0, 200)}` : `HTTP ${response.status} sem corpo`);
}

async function invocar<T>(opts: {
  exportName: PontoCargaServerFnExport;
  method: "GET" | "POST";
  data?: unknown;
  portalUrl: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  modoIds: ModoIdsServerFnPonto;
}): Promise<T> {
  let url = urlServerFn(opts.portalUrl, opts.exportName, opts.modoIds);
  const headers = headersCsrfEAuth(opts.portalUrl, opts.accessToken);

  let body: BodyInit | undefined;

  try {
    if (opts.method === "GET") {
      if (opts.data !== undefined) {
        const encoded = encodeURIComponent(await serializarPayload(opts.data));
        url += (url.includes("?") ? "&" : "?") + `payload=${encoded}`;
      }
    } else if (opts.data instanceof FormData) {
      body = opts.data;
    } else if (opts.data !== undefined) {
      headers.set("content-type", "application/json");
      body = await serializarPayload(opts.data);
    }

    const response = await opts.fetchImpl(url, {
      method: opts.method,
      headers,
      ...(body !== undefined ? { body } : {}),
    });
    return (await lerRespostaServerFn(response)) as T;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/forbidden|403/i.test(msg)) {
      throw new Error(
        "Portal recusou a chamada (CSRF/Forbidden). Confirme que o Portal está no ar e que a URL do --destino coincide com a origem usada.",
      );
    }
    if (/unauthorized|401|invalid token|não autenticado/i.test(msg)) {
      throw new Error("Não autenticado ou sessão inválida.");
    }
    if (/administradores|restrito/i.test(msg)) {
      throw new Error("Acesso restrito a administradores.");
    }
    throw new Error(`Falha HTTP/RPC inesperada: ${redigirParaLog(msg)}`);
  }
}

export function criarClientePortalCargaPonto(config: ConfigPortalCargaPonto): PontoCargaPortalClient {
  const fetchImpl = config.fetchImpl ?? fetch;
  const modoIds: ModoIdsServerFnPonto = config.modoIds ?? "estavel";
  let accessToken: string | null = config.accessTokenInicial ?? null;
  let aquecidoDev = modoIds !== "dev";

  const garantirToken = () => {
    if (!accessToken) throw new Error("Autentique-se antes de chamar o Portal.");
    return accessToken;
  };

  const garantirAquecimentoDev = async () => {
    if (aquecidoDev) return;
    await aquecerServerFnsPontoDev({ portalUrl: config.portalUrl, fetchImpl });
    aquecidoDev = true;
  };

  const baseOpts = () => ({
    portalUrl: config.portalUrl,
    accessToken: garantirToken(),
    fetchImpl,
    modoIds,
  });

  return {
    async autenticarComEntra() {
      const obter =
        config.autenticarOAuth ??
        (() => autenticarViaEntraLoopback({ authUrl: config.authUrl }));
      const tokens = await obter();
      if (!tokens.access_token) {
        throw new Error("Login Microsoft não devolveu sessão Supabase.");
      }
      accessToken = tokens.access_token;
      await garantirAquecimentoDev();
    },

    async validarPlanilha(arquivo) {
      await garantirAquecimentoDev();
      const fd = new FormData();
      fd.set(CAMPO_ARQUIVO_FORMDATA_PONTO, arquivo, arquivo.name);
      return invocar<PreviewImportacaoPonto>({
        exportName: "validarImportacaoPonto",
        method: "POST",
        data: fd,
        ...baseOpts(),
      });
    },

    async consultarEstadoMapeamento() {
      await garantirAquecimentoDev();
      return invocar<EstadoMapeamentoPonto>({
        exportName: "consultarEstadoMapeamentoPonto",
        method: "GET",
        ...baseOpts(),
      });
    },

    async obterCarga(cargaId) {
      await garantirAquecimentoDev();
      return invocar<DetalheCargaPonto>({
        exportName: "obterCargaImportacaoPonto",
        method: "POST",
        data: { cargaId },
        ...baseOpts(),
      });
    },

    async gravarStaging(arquivo, modo) {
      await garantirAquecimentoDev();
      const fd = new FormData();
      fd.set(CAMPO_ARQUIVO_FORMDATA_PONTO, arquivo, arquivo.name);
      fd.set(CAMPO_MODO_FORMDATA_PONTO, modo);
      return invocar<ResultadoGravacaoStagingPonto>({
        exportName: "gravarStagingImportacaoPonto",
        method: "POST",
        data: fd,
        ...baseOpts(),
      });
    },

    async marcarPronta(cargaId) {
      await garantirAquecimentoDev();
      return invocar<{ cargaId: string; status: "pronta" }>({
        exportName: "marcarCargaImportacaoPontoPronta",
        method: "POST",
        data: { cargaId },
        ...baseOpts(),
      });
    },

    async aplicar(cargaId) {
      await garantirAquecimentoDev();
      return invocar<ResultadoAplicacaoCargaPonto>({
        exportName: "aplicarCargaImportacaoPonto",
        method: "POST",
        data: { cargaId },
        ...baseOpts(),
      });
    },

    async cancelar(cargaId) {
      await garantirAquecimentoDev();
      return invocar<{ cargaId: string; status: "cancelada" }>({
        exportName: "cancelarCargaImportacaoPonto",
        method: "POST",
        data: { cargaId },
        ...baseOpts(),
      });
    },
  };
}
