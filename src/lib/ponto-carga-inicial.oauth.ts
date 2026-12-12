/**
 * OAuth Microsoft Entra via broker Lovable do Portal + loopback local.
 * Não usa cloud-auth-js (browser-only). Não grava tokens em disco.
 * SERVICE_ROLE nunca entra aqui.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const OAUTH_BROKER_PATH = "/~oauth/initiate";
export const OAUTH_CALLBACK_PATHS = ["/oauth/callback", "/iframe-oauth/callback"] as const;
export const OAUTH_CAPTURE_PATH = "/oauth/capture";

export type TokensOAuthSupabase = {
  access_token: string;
  refresh_token?: string;
};

export type OpcoesOAuthLoopback = {
  /**
   * Base URL onde existe `/~oauth/initiate` (Portal hospedado no Lovable).
   * No Vite local essa rota não existe (404) — use a URL publicada.
   */
  authUrl: string;
  /** Timeout aguardando o callback (ms). */
  timeoutMs?: number;
  /** Injeta abertura do browser (testes). */
  abrirBrowser?: (url: string) => Promise<void>;
  /** Porta fixa (testes); 0 = efêmera. */
  porta?: number;
};

export function gerarStateOAuth(): string {
  return randomBytes(16).toString("hex");
}

/** Extrai parâmetros de query ou fragmento (#...). */
export function parseParamsOAuth(entrada: string): URLSearchParams {
  const bruto = entrada.trim();
  if (!bruto) return new URLSearchParams();
  if (bruto.startsWith("?")) return new URLSearchParams(bruto.slice(1));
  if (bruto.startsWith("#")) return new URLSearchParams(bruto.slice(1));
  if (bruto.includes("=") && !bruto.includes("://")) return new URLSearchParams(bruto);
  try {
    const u = new URL(bruto);
    const deQuery = new URLSearchParams(u.search);
    if (deQuery.has("access_token") || deQuery.has("error") || deQuery.has("state")) return deQuery;
    if (u.hash.length > 1) return new URLSearchParams(u.hash.slice(1));
    return deQuery;
  } catch {
    return new URLSearchParams(bruto.replace(/^[#?]/, ""));
  }
}

export function extrairTokensOAuth(
  params: URLSearchParams,
  stateEsperado: string,
): TokensOAuthSupabase {
  const state = params.get("state");
  if (state && state !== stateEsperado) {
    throw new Error("State OAuth inválido. Tente novamente.");
  }
  const erro = params.get("error");
  if (erro) {
    const desc = params.get("error_description") ?? "Falha no login Microsoft.";
    throw new Error(desc);
  }
  const access_token = params.get("access_token");
  if (!access_token) {
    throw new Error(
      "Login Microsoft não devolveu access_token. Confirme o redirect_uri permitido pelo broker Lovable.",
    );
  }
  const refresh_token = params.get("refresh_token") ?? undefined;
  return { access_token, ...(refresh_token !== undefined ? { refresh_token } : {}) };
}

export function montarUrlBrokerOAuth(portalUrl: string, redirectUri: string, state: string): string {
  const base = new URL(OAUTH_BROKER_PATH, portalUrl);
  base.searchParams.set("provider", "microsoft");
  base.searchParams.set("redirect_uri", redirectUri);
  base.searchParams.set("state", state);
  return base.href;
}

export async function abrirBrowserPadrao(url: string): Promise<void> {
  const plat = process.platform;
  if (plat === "win32") {
    // Não usar `cmd /c start`: o `&` da query string vira separador de comando no cmd.
    // rundll32 abre a URL sem reinterpretar metacaracteres.
    await execFileAsync("rundll32", ["url.dll,FileProtocolHandler", url], {
      windowsHide: true,
    });
    return;
  }
  if (plat === "darwin") {
    await execFileAsync("open", [url]);
    return;
  }
  await execFileAsync("xdg-open", [url]);
}

/** Confirma que o Portal responde antes de abrir o login (evita “conexão recusada”). */
export async function verificarPortalAlcancavel(
  portalUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const alvo = new URL("/", portalUrl).href;
  try {
    const res = await fetchImpl(alvo, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    // Qualquer resposta HTTP conta (incluindo 404/302); conexão recusada cai no catch.
    void res;
  } catch {
    throw new Error(
      `URL inacessível: ${portalUrl}. Para OAuth Entra use a URL do Portal hospedado (Lovable), ` +
        `onde existe /~oauth/initiate. No Vite local essa rota não existe.`,
    );
  }
}

function htmlCallbackBridge(): string {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Login Portal Cronos</title></head>
<body>
<p>Concluindo autenticação…</p>
<script>
(function () {
  var q = window.location.search ? window.location.search.slice(1) : "";
  var h = window.location.hash ? window.location.hash.slice(1) : "";
  var raw = h || q;
  if (!raw) {
    document.body.textContent = "Não foi possível ler o retorno do login. Feche e tente de novo.";
    return;
  }
  fetch(${JSON.stringify(OAUTH_CAPTURE_PATH)} + "?" + raw, { credentials: "omit" })
    .then(function (r) { return r.text(); })
    .then(function (t) { document.body.textContent = t || "Pode fechar esta janela e voltar ao terminal."; })
    .catch(function () { document.body.textContent = "Falha ao enviar tokens ao CLI. Feche e tente de novo."; });
})();
</script>
</body></html>`;
}

function responderHtml(res: ServerResponse, status: number, html: string) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(html);
}

function caminhoReq(req: IncomingMessage): string {
  try {
    return new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  } catch {
    return "/";
  }
}

/**
 * Abre o navegador no broker Microsoft do Portal e captura o JWT Supabase no loopback.
 * Tokens ficam só na Promise (memória do processo).
 */
export async function autenticarViaEntraLoopback(
  opcoes: OpcoesOAuthLoopback,
): Promise<TokensOAuthSupabase> {
  const timeoutMs = opcoes.timeoutMs ?? 5 * 60 * 1000;
  const state = gerarStateOAuth();
  const abrir = opcoes.abrirBrowser ?? abrirBrowserPadrao;

  await verificarPortalAlcancavel(opcoes.authUrl);

  let server: Server | undefined;
  let settled = false;

  const encerrar = () => {
    if (server) {
      try {
        server.close();
      } catch {
        /* ignore */
      }
      server = undefined;
    }
  };

  try {
    const tokens = await new Promise<TokensOAuthSupabase>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        encerrar();
        reject(new Error("Tempo esgotado aguardando login Microsoft no navegador."));
      }, timeoutMs);

      const concluirOk = (t: TokensOAuthSupabase) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(t);
      };
      const concluirErro = (e: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      };

      server = createServer((req, res) => {
        const path = caminhoReq(req);
        if (req.method === "GET" && (OAUTH_CALLBACK_PATHS as readonly string[]).includes(path)) {
          // Tokens em query: captura direto. Em hash: HTML bridge → /oauth/capture.
          try {
            const u = new URL(req.url ?? "/", "http://127.0.0.1");
            if (u.searchParams.has("access_token") || u.searchParams.has("error")) {
              const t = extrairTokensOAuth(u.searchParams, state);
              responderHtml(
                res,
                200,
                "<!DOCTYPE html><html><body><p>Login concluído. Pode fechar esta janela e voltar ao terminal.</p></body></html>",
              );
              concluirOk(t);
              return;
            }
          } catch (e) {
            responderHtml(res, 400, "<p>Callback inválido.</p>");
            concluirErro(e instanceof Error ? e : new Error(String(e)));
            return;
          }
          responderHtml(res, 200, htmlCallbackBridge());
          return;
        }

        if (req.method === "GET" && path === OAUTH_CAPTURE_PATH) {
          try {
            const u = new URL(req.url ?? "/", "http://127.0.0.1");
            const t = extrairTokensOAuth(u.searchParams, state);
            res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
            res.end("Login concluído. Pode fechar esta janela e voltar ao terminal.");
            concluirOk(t);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Falha na autenticação.");
            concluirErro(e instanceof Error ? e : new Error(String(e)));
          }
          return;
        }

        res.writeHead(404).end();
      });

      server.on("error", (e) => concluirErro(e instanceof Error ? e : new Error(String(e))));

      server.listen(opcoes.porta ?? 0, "127.0.0.1", () => {
        const addr = server?.address();
        if (!addr || typeof addr === "string") {
          concluirErro(new Error("Não foi possível iniciar o servidor OAuth local."));
          return;
        }
        // Preferir o path alinhado ao desktop Lovable (já conhecido pelo broker).
        const redirectUri = `http://127.0.0.1:${addr.port}/iframe-oauth/callback`;
        const brokerUrl = montarUrlBrokerOAuth(opcoes.authUrl, redirectUri, state);
        void abrir(brokerUrl).catch((e) => {
          concluirErro(
            new Error(
              `Não foi possível abrir o navegador: ${e instanceof Error ? e.message : String(e)}`,
            ),
          );
        });
      });
    });

    encerrar();
    // Descarta refresh: só o access_token segue no processo do CLI.
    return { access_token: tokens.access_token };
  } catch (e) {
    encerrar();
    throw e;
  }
}
