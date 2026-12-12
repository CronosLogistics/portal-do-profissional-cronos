/**
 * Orquestração pura da carga inicial de mapeamento de ponto (CLI).
 * Sem I/O de banco e sem SERVICE_ROLE — só confirmações, relatórios e chamadas injetáveis.
 *
 * Arquitetura (Lovable Cloud): o processo roda na máquina do operador; OAuth Entra e
 * server functions apontam sempre ao Portal hospedado (SERVICE_ROLE só no servidor Lovable).
 * Destino `local`/Vite não é suportado — Cloud não expoe SERVICE_ROLE para uso externo.
 */
import type { PreviewImportacaoPonto } from "./ponto-mapeamento-importacao.rules";
import type { ResultadoAplicacaoCargaPonto } from "./ponto-mapeamento-apply.rules";
import type {
  DetalheCargaPonto,
  ResultadoGravacaoStagingPonto,
} from "./ponto-mapeamento-staging.rules";

/** Único destino suportado: Portal hospedado (Lovable Cloud). */
export type DestinoCargaPonto = "producao";

export type EstadoMapeamentoPonto = {
  vazio: boolean;
  total: number;
};

export type PontoCargaPortalClient = {
  /** Login Microsoft Entra via broker do Portal (navegador); sem senha no terminal. */
  autenticarComEntra(): Promise<void>;
  validarPlanilha(arquivo: File): Promise<PreviewImportacaoPonto>;
  consultarEstadoMapeamento(): Promise<EstadoMapeamentoPonto>;
  /** Metadados da carga (sem valores Tangerino). */
  obterCarga(cargaId: string): Promise<DetalheCargaPonto>;
  gravarStaging(arquivo: File, modo: "substituicao_total"): Promise<ResultadoGravacaoStagingPonto>;
  marcarPronta(cargaId: string): Promise<{ cargaId: string; status: "pronta" }>;
  aplicar(cargaId: string): Promise<ResultadoAplicacaoCargaPonto>;
  /** Cancela carga dry_run/pronta (libera reenvio do mesmo arquivo). */
  cancelar(cargaId: string): Promise<{ cargaId: string; status: "cancelada" }>;
};

const UUID_CARGA =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validarUuidCargaCli(cargaId: string): string {
  const id = cargaId.trim();
  if (!UUID_CARGA.test(id)) throw new Error("Informe um UUID de carga válido.");
  return id;
}

export type IoCargaPonto = {
  escrever: (linha: string) => void;
  perguntar: (prompt: string) => Promise<string>;
};

export type OpcoesCargaInicialPonto = {
  destino: DestinoCargaPonto;
  /** Base das server functions (= Portal hospedado). */
  portalUrl: string;
  /** Base do broker `/~oauth/initiate` (mesmo host do Portal, em geral). */
  authUrl: string;
  arquivoPath: string;
  arquivo: File;
  somenteValidar: boolean;
  client: PontoCargaPortalClient;
  io: IoCargaPonto;
};

export const CONFIRMA_GRAVAR_STAGING = "GRAVAR-STAGING";
export const CONFIRMA_MARCAR_PRONTA = "MARCAR-PRONTA";
export const CONFIRMA_APLICAR_CARGA = "APLICAR-CARGA";

export const MSG_DESTINO_LOCAL_UNSUPPORTED =
  "Destino local não é suportado: o Lovable Cloud não disponibiliza SUPABASE_SERVICE_ROLE_KEY " +
  "nem senha do banco para o Vite local. O CLI roda na sua máquina, mas Entra e as server functions " +
  "devem usar o Portal hospedado (--destino producao --portal-url https://…). " +
  "SERVICE_ROLE permanece só no servidor Lovable.";

const CHAVES_SENSIVEIS =
  /tangerino|password|senha|access_token|refresh_token|service_role|secret/i;

/** Remove valores sensíveis de textos/objetos antes de logar. */
export function redigirParaLog(valor: unknown, senhaOperador?: string): string {
  let texto: string;
  try {
    texto = typeof valor === "string" ? valor : JSON.stringify(valor, replacerSeguro);
  } catch {
    texto = String(valor);
  }
  if (senhaOperador && senhaOperador.length > 0) {
    texto = texto.split(senhaOperador).join("[redigido]");
  }
  // IDs Tangerino tendem a ser sequências longas só de dígitos; não imprimir.
  texto = texto.replace(/\b\d{6,}\b/g, "[id-redigido]");
  return texto;
}

function replacerSeguro(chave: string, valor: unknown): unknown {
  if (CHAVES_SENSIVEIS.test(chave)) return "[redigido]";
  return valor;
}

export function urlEhLocalhost(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return /localhost|127\.0\.0\.1/i.test(url);
  }
}

/** Portal e auth devem ser HTTPS públicos (nunca Vite local). */
export function exigirUrlPortalHospedado(url: string, rotulo: string): string {
  const norm = normalizarUrlBase(url);
  if (urlEhLocalhost(norm)) {
    throw new Error(
      `${rotulo} não pode ser localhost: use a URL pública do Portal no Lovable Cloud ` +
        `(ex.: https://portaldoprofissionalcronos.com).`,
    );
  }
  if (!norm.startsWith("https://")) {
    throw new Error(`${rotulo} deve usar https:// (Portal hospedado).`);
  }
  return norm;
}

export function resolverPortalUrl(args: {
  destino: DestinoCargaPonto | "local" | string;
  portalUrlArg?: string;
  env?: Record<string, string | undefined>;
}): string {
  if (args.destino === "local") {
    throw new Error(MSG_DESTINO_LOCAL_UNSUPPORTED);
  }
  if (args.destino !== "producao") {
    throw new Error('Use --destino producao (único destino suportado).');
  }
  const env = args.env ?? {};
  const raw = args.portalUrlArg?.trim() || env["PORTAL_URL_PRODUCAO"]?.trim() || "";
  if (!raw) {
    throw new Error(
      "Destino produção exige --portal-url ou a variável PORTAL_URL_PRODUCAO (nunca há padrão).",
    );
  }
  return exigirUrlPortalHospedado(raw, "A URL do Portal");
}

/**
 * URL do broker Entra (`/~oauth/initiate`) no Portal hospedado.
 * Em produção coincide com portalUrl, salvo --auth-url explícito.
 */
export function resolverAuthUrl(args: {
  destino: DestinoCargaPonto | "local" | string;
  portalUrl: string;
  authUrlArg?: string;
  env?: Record<string, string | undefined>;
}): string {
  if (args.destino === "local") {
    throw new Error(MSG_DESTINO_LOCAL_UNSUPPORTED);
  }
  const env = args.env ?? {};
  const raw =
    args.authUrlArg?.trim() ||
    env["PORTAL_URL_AUTH"]?.trim() ||
    args.portalUrl;
  return exigirUrlPortalHospedado(raw, "A URL de autenticação Entra");
}

export function normalizarUrlBase(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("A URL do Portal deve usar http ou https.");
  }
  return u.origin + (u.pathname.replace(/\/$/, "") || "");
}

export function parseArgsCargaInicial(argv: string[]): {
  destino?: DestinoCargaPonto | "local";
  portalUrl?: string;
  authUrl?: string;
  arquivo?: string;
  somenteValidar: boolean;
  /** Se definido, só cancela essa carga (dry_run/pronta) e encerra. */
  cancelarCarga?: string;
  /** Consulta status da carga + estado de ponto_mapeamento. */
  consultarCarga?: string;
  /** Reaplica carga já pronta (sem novo staging). */
  aplicarCarga?: string;
  /** Omitido → sempre estavel (Portal hospedado). */
  serverFnIds?: "dev" | "estavel";
  ajuda: boolean;
} {
  const out: ReturnType<typeof parseArgsCargaInicial> = {
    somenteValidar: false,
    ajuda: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (a === "--help" || a === "-h") out.ajuda = true;
    else if (a === "--somente-validar" || a === "--dry-run") out.somenteValidar = true;
    else if (a === "--cancelar-carga") out.cancelarCarga = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--cancelar-carga=")) {
      out.cancelarCarga = a.slice("--cancelar-carga=".length).trim();
    } else if (a === "--consultar-carga") out.consultarCarga = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--consultar-carga=")) {
      out.consultarCarga = a.slice("--consultar-carga=".length).trim();
    } else if (a === "--aplicar-carga") out.aplicarCarga = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--aplicar-carga=")) {
      out.aplicarCarga = a.slice("--aplicar-carga=".length).trim();
    } else if (a === "--destino") {
      const v = String(argv[++i] ?? "").trim().toLowerCase();
      if (v === "local") {
        throw new Error(MSG_DESTINO_LOCAL_UNSUPPORTED);
      }
      if (v !== "producao") {
        throw new Error("Use --destino producao (único destino suportado; local foi descontinuado).");
      }
      out.destino = v;
    } else if (a.startsWith("--destino=")) {
      const v = a.slice("--destino=".length).trim().toLowerCase();
      if (v === "local") {
        throw new Error(MSG_DESTINO_LOCAL_UNSUPPORTED);
      }
      if (v !== "producao") {
        throw new Error("Use --destino producao (único destino suportado; local foi descontinuado).");
      }
      out.destino = v;
    } else if (a === "--portal-url") out.portalUrl = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--portal-url=")) out.portalUrl = a.slice("--portal-url=".length).trim();
    else if (a === "--auth-url") out.authUrl = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--auth-url=")) out.authUrl = a.slice("--auth-url=".length).trim();
    else if (a === "--arquivo") out.arquivo = String(argv[++i] ?? "").trim();
    else if (a.startsWith("--arquivo=")) out.arquivo = a.slice("--arquivo=".length).trim();
    else if (a === "--email" || a.startsWith("--email=")) {
      throw new Error(
        "Login por e-mail/senha foi removido. A autenticação usa Microsoft Entra no navegador.",
      );
    } else if (a === "--server-fn-ids") {
      const v = String(argv[++i] ?? "").trim().toLowerCase();
      if (v !== "dev" && v !== "estavel") {
        throw new Error("Use --server-fn-ids estavel (padrão no Portal hospedado).");
      }
      out.serverFnIds = v;
    } else if (a.startsWith("--server-fn-ids=")) {
      const v = a.slice("--server-fn-ids=".length).trim().toLowerCase();
      if (v !== "dev" && v !== "estavel") {
        throw new Error("Use --server-fn-ids estavel (padrão no Portal hospedado).");
      }
      out.serverFnIds = v;
    }
  }
  return out;
}

/** IDs estáveis (`generateFunctionId`) no build hospedado. */
export function modoIdsPadrao(
  _destino: DestinoCargaPonto,
  override?: "dev" | "estavel",
): "dev" | "estavel" {
  if (override) return override;
  return "estavel";
}

export function formatarPreviewCarga(preview: PreviewImportacaoPonto): string {
  if (
    preview == null ||
    typeof preview !== "object" ||
    typeof preview.total !== "number" ||
    !Array.isArray(preview.linhas)
  ) {
    throw new Error(
      "Resposta de validação inválida do Portal (esperado preview da planilha).",
    );
  }
  const ausentes = preview.emailsAusentesNasRelacoes ?? [];
  const linhas = [
    `Total: ${preview.total}`,
    `OK: ${preview.ok} | Avisos: ${preview.avisos} | Erros: ${preview.erros}`,
    `Participantes: ${preview.participantes} | Não participantes: ${preview.naoParticipantes}`,
    `Participantes com ID Tangerino (flag): ${preview.participantesComId}`,
    `Pode aplicar (sem erros bloqueantes): ${preview.podeAplicar ? "sim" : "não"}`,
  ];
  if (ausentes.length) {
    linhas.push(`Avisos hierarquia (amostra): ${ausentes.slice(0, 5).join(", ")}`);
  }
  const problematicas = preview.linhas.filter((l) => l.resultado === "erro").slice(0, 10);
  for (const l of problematicas) {
    linhas.push(`Linha ${l.linhaNumero} (${l.email}): ${l.mensagens.join("; ")}`);
  }
  return linhas.join("\n");
}

export async function exigirConfirmacao(
  io: IoCargaPonto,
  esperado: string,
  contexto: string,
): Promise<void> {
  io.escrever(contexto);
  io.escrever(`Digite exatamente ${esperado} para continuar (ou Enter para cancelar).`);
  const resposta = (await io.perguntar("> ")).trim();
  if (resposta !== esperado) {
    throw new Error("Operação cancelada pelo operador.");
  }
}

async function autenticarCliAdmin(opcoes: {
  destino: DestinoCargaPonto;
  portalUrl: string;
  authUrl: string;
  client: PontoCargaPortalClient;
  io: IoCargaPonto;
  acao: string;
}): Promise<void> {
  const { io, client } = opcoes;
  io.escrever(`Destino: ${opcoes.destino} (Portal hospedado Lovable Cloud)`);
  io.escrever(`Portal (server functions): ${opcoes.portalUrl}`);
  io.escrever(`Auth Entra (broker Lovable): ${opcoes.authUrl}`);
  io.escrever(opcoes.acao);
  io.escrever("Abrindo navegador para login Microsoft Entra…");
  try {
    await client.autenticarComEntra();
  } catch (e) {
    throw new Error(
      `Falha de autenticação ou permissão administrativa: ${redigirParaLog(e instanceof Error ? e.message : e)}`,
    );
  }
  io.escrever("Sessão Microsoft obtida (token só em memória).");
}

/** Cancela carga aberta (dry_run/pronta) para liberar reenvio do mesmo arquivo. */
export async function executarCancelarCargaPonto(opcoes: {
  destino: DestinoCargaPonto;
  portalUrl: string;
  authUrl: string;
  cargaId: string;
  client: PontoCargaPortalClient;
  io: IoCargaPonto;
}): Promise<{ cargaId: string; status: "cancelada" }> {
  const cargaId = validarUuidCargaCli(opcoes.cargaId);
  await autenticarCliAdmin({
    ...opcoes,
    acao: `Cancelando carga aberta: ${cargaId}`,
  });
  const r = await opcoes.client.cancelar(cargaId);
  opcoes.io.escrever(`Carga ${r.cargaId} → status=${r.status}. Pode reenviar o arquivo.`);
  return r;
}

/** Consulta status da carga e se ponto_mapeamento já tem linhas. */
export async function executarConsultarCargaPonto(opcoes: {
  destino: DestinoCargaPonto;
  portalUrl: string;
  authUrl: string;
  cargaId: string;
  client: PontoCargaPortalClient;
  io: IoCargaPonto;
}): Promise<{ carga: DetalheCargaPonto; estado: EstadoMapeamentoPonto }> {
  const cargaId = validarUuidCargaCli(opcoes.cargaId);
  await autenticarCliAdmin({
    ...opcoes,
    acao: `Consultando carga: ${cargaId}`,
  });
  const [carga, estado] = await Promise.all([
    opcoes.client.obterCarga(cargaId),
    opcoes.client.consultarEstadoMapeamento(),
  ]);
  opcoes.io.escrever(
    redigirParaLog({
      cargaId: carga.cargaId,
      status: carga.status,
      modo: carga.modo,
      arquivo: carga.arquivoNome,
      totalLinhas: carga.totalLinhas,
      ponto_mapeamento_total: estado.total,
      ponto_mapeamento_vazia: estado.vazio,
    }),
  );
  if (carga.status === "aplicada" && !estado.vazio) {
    opcoes.io.escrever("A carga já está aplicada e o mapeamento definitivo não está vazio.");
  } else if (carga.status === "pronta") {
    opcoes.io.escrever("Carga ainda pronta: use --aplicar-carga para tentar de novo.");
  }
  return { carga, estado };
}

/** Reaplica carga com status pronta (confirmação APLICAR-CARGA). */
export async function executarAplicarCargaPonto(opcoes: {
  destino: DestinoCargaPonto;
  portalUrl: string;
  authUrl: string;
  cargaId: string;
  client: PontoCargaPortalClient;
  io: IoCargaPonto;
}): Promise<ResultadoAplicacaoCargaPonto> {
  const cargaId = validarUuidCargaCli(opcoes.cargaId);
  await autenticarCliAdmin({
    ...opcoes,
    acao: `Reaplicando carga pronta: ${cargaId}`,
  });
  const carga = await opcoes.client.obterCarga(cargaId);
  opcoes.io.escrever(redigirParaLog({ cargaId: carga.cargaId, status: carga.status, modo: carga.modo }));
  if (carga.status === "aplicada") {
    opcoes.io.escrever("Carga já aplicada; nada a fazer.");
    return { cargaId: carga.cargaId, status: "aplicada", modo: carga.modo };
  }
  if (carga.status !== "pronta") {
    throw new Error(`A carga precisa estar pronta para ser aplicada (status=${carga.status}).`);
  }
  await exigirConfirmacao(
    opcoes.io,
    CONFIRMA_APLICAR_CARGA,
    `Aplicar carga ${cargaId} em ponto_mapeamento no Portal ${opcoes.portalUrl}.`,
  );
  const aplicada = await opcoes.client.aplicar(cargaId);
  opcoes.io.escrever(redigirParaLog(aplicada));
  opcoes.io.escrever("Carga aplicada com sucesso.");
  return aplicada;
}

/**
 * Fluxo completo: validar (sem gravar) → opcionalmente staging → pronta → apply,
 * com confirmações independentes e checagem de tabela vazia antes do staging.
 * Com --somente-validar encerra após o preview, sem gravação.
 */
export async function executarCargaInicialPonto(opcoes: OpcoesCargaInicialPonto): Promise<{
  preview: PreviewImportacaoPonto;
  cargaId?: string;
  aplicada?: boolean;
}> {
  const { io, client } = opcoes;
  io.escrever(`Destino: ${opcoes.destino} (Portal hospedado Lovable Cloud)`);
  io.escrever(`Portal (server functions): ${opcoes.portalUrl}`);
  io.escrever(`Auth Entra (broker Lovable): ${opcoes.authUrl}`);
  io.escrever(`Arquivo: ${opcoes.arquivoPath}`);
  io.escrever("Abrindo navegador para login Microsoft Entra…");

  try {
    await client.autenticarComEntra();
  } catch (e) {
    throw new Error(
      `Falha de autenticação ou permissão administrativa: ${redigirParaLog(e instanceof Error ? e.message : e)}`,
    );
  }
  io.escrever("Sessão Microsoft obtida (token só em memória).");

  io.escrever("Validando planilha (sem gravar)…");
  let preview: PreviewImportacaoPonto;
  try {
    preview = await client.validarPlanilha(opcoes.arquivo);
  } catch (e) {
    throw new Error(
      `Falha na validação: ${redigirParaLog(e instanceof Error ? e.message : e)}`,
    );
  }

  io.escrever(formatarPreviewCarga(preview));

  if (preview.erros > 0 || !preview.podeAplicar) {
    throw new Error("Validação bloqueada: existem erros na planilha. Nada foi gravado.");
  }

  if (opcoes.somenteValidar) {
    io.escrever("Somente validação concluída. Nenhuma gravação foi feita.");
    return { preview };
  }

  io.escrever(`Atenção: as próximas etapas gravam no Portal hospedado ${opcoes.portalUrl}`);
  await exigirConfirmacao(
    io,
    CONFIRMA_GRAVAR_STAGING,
    "Antes do staging: a tabela ponto_mapeamento precisa estar vazia para substituicao_total.",
  );

  const estado = await client.consultarEstadoMapeamento();
  io.escrever(`ponto_mapeamento: total=${estado.total}, vazia=${estado.vazio ? "sim" : "não"}`);
  if (!estado.vazio) {
    throw new Error(
      "Bloqueado: ponto_mapeamento não está vazia. substituicao_total não será iniciada (proteção do backend preservada).",
    );
  }

  io.escrever("Gravando staging (dry_run)…");
  const staging = await client.gravarStaging(opcoes.arquivo, "substituicao_total");
  io.escrever(
    redigirParaLog({
      cargaId: staging.cargaId,
      status: staging.status,
      totalLinhas: staging.totalLinhas,
      temErros: staging.temErros,
    }),
  );

  if (staging.temErros) {
    throw new Error("Staging gravado com erros; não seguirá para pronta/aplicar.");
  }

  await exigirConfirmacao(io, CONFIRMA_MARCAR_PRONTA, `Marcar carga ${staging.cargaId} como pronta.`);
  await client.marcarPronta(staging.cargaId);
  io.escrever("Carga marcada como pronta.");

  await exigirConfirmacao(
    io,
    CONFIRMA_APLICAR_CARGA,
    `Aplicar carga ${staging.cargaId} em ponto_mapeamento no Portal ${opcoes.portalUrl}.`,
  );
  const aplicada = await client.aplicar(staging.cargaId);
  io.escrever(redigirParaLog(aplicada));
  io.escrever("Carga aplicada com sucesso.");
  return { preview, cargaId: staging.cargaId, aplicada: true };
}
