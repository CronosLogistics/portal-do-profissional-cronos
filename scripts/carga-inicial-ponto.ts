/**
 * Carga inicial one-shot do mapeamento de ponto via server functions do Portal hospedado.
 *
 * O processo e o Excel ficam na máquina do operador; OAuth Entra + RPCs vão ao Lovable Cloud
 * (SERVICE_ROLE só no servidor hospedado — não há chave para Vite local).
 *
 * Validação (sem gravar):
 *   npm run ponto:carga-inicial -- --destino producao --portal-url https://portaldoprofissionalcronos.com --arquivo ./relacao.xlsx --somente-validar
 */
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  executarAplicarCargaPonto,
  executarCancelarCargaPonto,
  executarCargaInicialPonto,
  executarConsultarCargaPonto,
  modoIdsPadrao,
  parseArgsCargaInicial,
  resolverAuthUrl,
  resolverPortalUrl,
  validarUuidCargaCli,
  type DestinoCargaPonto,
} from "../src/lib/ponto-carga-inicial.cli";
import { criarIoTerminal } from "../src/lib/ponto-carga-inicial.io";
import { criarClientePortalCargaPonto } from "../src/lib/ponto-carga-inicial.portal";

/** Carrega só chaves permitidas do .env — nunca SERVICE_ROLE nem senha/tokens. */
async function carregarEnvPermitido(caminho = resolve(".env")): Promise<void> {
  const permitidas = new Set([
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "PORTAL_URL_PRODUCAO",
    "PORTAL_URL_AUTH",
  ]);
  let texto: string;
  try {
    texto = await readFile(caminho, "utf8");
  } catch {
    return;
  }
  for (const linha of texto.split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i <= 0) continue;
    const chave = t.slice(0, i).trim();
    if (!permitidas.has(chave)) continue;
    if (process.env[chave]) continue;
    let valor = t.slice(i + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    process.env[chave] = valor;
  }
}

function ajuda(): string {
  return `Carga inicial do mapeamento de ponto (CLI)

Obrigatório:
  --destino producao           Único destino: Portal hospedado (Lovable Cloud)
  --arquivo <caminho.xlsx>
  --portal-url <url>           Ou variável PORTAL_URL_PRODUCAO

Opcional:
  --auth-url <url>             Broker Entra (padrão = --portal-url)
  --somente-validar            Valida sem gravar (recomendado antes de qualquer carga)
  --cancelar-carga <uuid>      Cancela carga dry_run/pronta (libera reenvio do mesmo arquivo)
  --consultar-carga <uuid>     Mostra status da carga e se ponto_mapeamento já tem linhas
  --aplicar-carga <uuid>       Reaplica carga já pronta (sem novo staging)
  --server-fn-ids estavel      Padrão; IDs generateFunctionId do build hospedado

Arquitetura:
  CLI + Excel locais; login Microsoft Entra e server functions no Portal público.
  SERVICE_ROLE permanece só no servidor Lovable — não use Vite local para esta carga.
  Destino "local" foi descontinuado (Cloud não expoe SERVICE_ROLE para uso externo).

Autenticação:
  Abre o navegador em /~oauth/initiate no Portal hospedado.
  Não peça nem armazene senha corporativa; JWT só em memória.

Variáveis:
  PORTAL_URL_PRODUCAO          URL pública do Portal (ex. https://portaldoprofissionalcronos.com)
  PORTAL_URL_AUTH              Opcional; se omitida, usa a mesma URL do Portal
`;
}

async function main() {
  await carregarEnvPermitido();
  const args = parseArgsCargaInicial(process.argv.slice(2));
  if (args.ajuda) {
    process.stdout.write(ajuda());
    return;
  }
  if (!args.destino) {
    throw new Error("Informe --destino producao (único destino suportado).");
  }

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.stderr.write(
      "Aviso: SUPABASE_SERVICE_ROLE_KEY está no ambiente do shell, mas este script não a lê nem a usa.\n",
    );
  }

  const destino = args.destino as DestinoCargaPonto;
  const env = process.env as Record<string, string | undefined>;
  const portalUrl = resolverPortalUrl({
    destino,
    portalUrlArg: args.portalUrl,
    env,
  });
  const authUrl = resolverAuthUrl({
    destino,
    portalUrl,
    authUrlArg: args.authUrl,
    env,
  });

  const io = criarIoTerminal();
  const modoIds = modoIdsPadrao(destino, args.serverFnIds);
  if (modoIds === "dev") {
    throw new Error(
      "IDs 'dev' são do Vite local e não se aplicam ao Portal hospedado. Use o padrão (estavel).",
    );
  }
  io.escrever(`Modo de IDs das server functions: ${modoIds}`);

  const client = criarClientePortalCargaPonto({
    portalUrl,
    authUrl,
    modoIds,
  });

  if (args.cancelarCarga) {
    const cargaId = validarUuidCargaCli(args.cancelarCarga);
    await executarCancelarCargaPonto({
      destino,
      portalUrl,
      authUrl,
      cargaId,
      client,
      io,
    });
    return;
  }

  if (args.consultarCarga) {
    const cargaId = validarUuidCargaCli(args.consultarCarga);
    await executarConsultarCargaPonto({
      destino,
      portalUrl,
      authUrl,
      cargaId,
      client,
      io,
    });
    return;
  }

  if (args.aplicarCarga) {
    const cargaId = validarUuidCargaCli(args.aplicarCarga);
    await executarAplicarCargaPonto({
      destino,
      portalUrl,
      authUrl,
      cargaId,
      client,
      io,
    });
    return;
  }

  if (!args.arquivo) {
    throw new Error("Informe --arquivo com o caminho da planilha.");
  }

  const arquivoPath = resolve(args.arquivo);
  const bytes = await readFile(arquivoPath);
  const arquivo = new File([bytes], basename(arquivoPath), {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  await executarCargaInicialPonto({
    destino,
    portalUrl,
    authUrl,
    arquivoPath,
    arquivo,
    somenteValidar: args.somenteValidar,
    client,
    io,
  });
}

main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e);
  process.stderr.write(`${msg}\n`);
  process.exitCode = 1;
});
