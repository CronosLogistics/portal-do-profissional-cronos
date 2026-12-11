/**
 * Leitura server-side do escopo de consulta de ponto.
 * departamento_relacoes + ponto_mapeamento via service_role; sem expor tangerino_id.
 */
import { normalizarEmail } from "./departamentos.rules";
import {
  garantirRespostaConsultaPontoSegura,
  garantirRespostaEscopoPontoSegura,
  MAX_PAGINAS_CONSULTA_BATIDAS,
  montarEscopoConsultaPonto,
  projetarBatidaConsultaPonto,
  resolverTangerinoIdNoEscopo,
  validarInputConsultaBatidasPonto,
  type InputConsultaBatidasPonto,
  type RelacaoEmailPonto,
  type ResultadoConsultaBatidasPonto,
  type ResultadoEscopoConsultaPonto,
} from "./ponto-consulta.rules";
import type { RegistroPontoMapeamento } from "./ponto-mapeamento.rules";
import type { BatidaTangerino } from "./tangerino.rules";
import { erroAmigavelTangerino } from "./tangerino.rules";

export type EscopoConsultaPontoServidor = ResultadoEscopoConsultaPonto & {
  erro: string | null;
};

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function adminClient(): Promise<AdminClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function emailDoUsuario(userId: string, admin: AdminClient): Promise<string> {
  const { data, error } = await admin
    .from("profiles")
    .select("email,is_active")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.email || data.is_active !== true) {
    throw new Error("Profissional não disponível.");
  }
  return normalizarEmail(data.email);
}

async function carregarRelacoesDoGestor(
  emailGestor: string,
  admin: AdminClient,
): Promise<RelacaoEmailPonto[]> {
  const { data, error } = await admin
    .from("departamento_relacoes")
    .select("lider_email,liderado_email")
    .eq("lider_email", emailGestor);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    lider_email: String(r.lider_email ?? ""),
    liderado_email: String(r.liderado_email ?? ""),
  }));
}

async function carregarMapeamentoPorEmails(
  emails: string[],
  admin: AdminClient,
): Promise<RegistroPontoMapeamento[]> {
  if (!emails.length) return [];
  const { data, error } = await admin
    .from("ponto_mapeamento")
    .select("email_corporativo,sharepoint_item_id,participa_controle,tangerino_id,situacao")
    .in("email_corporativo", emails);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    email_corporativo: String(r.email_corporativo ?? ""),
    sharepoint_item_id: String(r.sharepoint_item_id ?? ""),
    participa_controle: r.participa_controle === true,
    tangerino_id: r.tangerino_id == null || String(r.tangerino_id).trim() === ""
      ? null
      : String(r.tangerino_id),
    situacao: r.situacao == null || String(r.situacao).trim() === "" ? null : String(r.situacao),
  }));
}

async function nomesPorEmails(
  emails: string[],
  admin: AdminClient,
): Promise<Map<string, string | null>> {
  const mapa = new Map<string, string | null>();
  if (!emails.length) return mapa;
  const { data, error } = await admin
    .from("profiles")
    .select("email,full_name,is_active")
    .in("email", emails)
    .eq("is_active", true);
  if (error) throw error;
  for (const p of data ?? []) {
    const email = normalizarEmail(String(p.email ?? ""));
    if (!email) continue;
    const nome = String(p.full_name ?? "")
      .replace(/\s*-\s*Cronos Logistics$/i, "")
      .trim();
    mapa.set(email, nome || null);
  }
  return mapa;
}

/** Lista escopo do gestor autenticado (e-mail do profile), sem tangerino_id. */
export async function listarEscopoConsultaPontoNoBanco(
  userId: string,
  deps?: { admin?: AdminClient },
): Promise<EscopoConsultaPontoServidor> {
  try {
    const admin = deps?.admin ?? (await adminClient());
    const emailGestor = await emailDoUsuario(userId, admin);
    const relacoes = await carregarRelacoesDoGestor(emailGestor, admin);
    const emails = [
      ...new Set(relacoes.map((r) => normalizarEmail(r.liderado_email)).filter(Boolean)),
    ];
    const [mapeamento, nomes] = await Promise.all([
      carregarMapeamentoPorEmails(emails, admin),
      nomesPorEmails(emails, admin),
    ]);
    const escopo = montarEscopoConsultaPonto({
      emailGestor,
      relacoes,
      mapeamento,
      nomesPorEmail: nomes,
    });
    return garantirRespostaEscopoPontoSegura({ ...escopo, erro: null });
  } catch (e) {
    if (e instanceof Error && e.message === "Profissional não disponível.") throw e;
    console.error("[ponto-consulta] falha ao montar escopo");
    return {
      temLiderados: false,
      profissionais: [],
      consultaveis: 0,
      erro: "Não foi possível carregar o escopo de ponto. Tente novamente.",
    };
  }
}

/**
 * Resolve o ID Tangerino de um liderado autorizado — uso interno do servidor apenas.
 * Nunca devolver o retorno desta função em DTO de browser.
 */
export async function tangerinoIdDoLideradoAutorizado(
  userId: string,
  emailAlvo: string,
  deps?: { admin?: AdminClient },
): Promise<string | null> {
  const admin = deps?.admin ?? (await adminClient());
  const emailGestor = await emailDoUsuario(userId, admin);
  const relacoes = await carregarRelacoesDoGestor(emailGestor, admin);
  const emails = [
    ...new Set([
      ...relacoes.map((r) => normalizarEmail(r.liderado_email)),
      normalizarEmail(emailAlvo),
    ].filter(Boolean)),
  ];
  const mapeamento = await carregarMapeamentoPorEmails(emails, admin);
  return resolverTangerinoIdNoEscopo({
    emailGestor,
    emailAlvo,
    relacoes,
    mapeamento,
  });
}

type ConsultarBatidasDeps = {
  admin?: AdminClient;
  consultarBatidas?: typeof import("./tangerino.server").consultarBatidasTangerino;
};

/**
 * Consulta batidas de um liderado no escopo do gestor.
 * Resolve tangerino_id só no servidor e devolve DTO sem IDs Tangerino.
 */
export async function consultarBatidasDoLideradoNoServidor(
  userId: string,
  input: InputConsultaBatidasPonto,
  deps?: ConsultarBatidasDeps,
): Promise<ResultadoConsultaBatidasPonto> {
  const { email, dataInicio, dataFim } = validarInputConsultaBatidasPonto(input);
  const base = { email, dataInicio, dataFim, batidas: [], truncado: false as boolean };

  try {
    const admin = deps?.admin ?? (await adminClient());
    const emailGestor = await emailDoUsuario(userId, admin);
    const relacoes = await carregarRelacoesDoGestor(emailGestor, admin);
    const emails = [
      ...new Set([
        ...relacoes.map((r) => normalizarEmail(r.liderado_email)),
        email,
      ].filter(Boolean)),
    ];
    const mapeamento = await carregarMapeamentoPorEmails(emails, admin);
    const tangerinoId = resolverTangerinoIdNoEscopo({
      emailGestor,
      emailAlvo: email,
      relacoes,
      mapeamento,
    });

    if (!tangerinoId) {
      return garantirRespostaConsultaPontoSegura({
        ...base,
        erro: "Não foi possível consultar o ponto deste profissional.",
      });
    }

    const consultar =
      deps?.consultarBatidas ??
      (await import("./tangerino.server")).consultarBatidasTangerino;

    const brutas: BatidaTangerino[] = [];
    let truncado = false;
    for (let page = 0; page < MAX_PAGINAS_CONSULTA_BATIDAS; page++) {
      const pagina = await consultar(
        { employeeId: tangerinoId, dataInicio, dataFim, page, size: 100 },
      );
      brutas.push(...pagina.content);
      if (pagina.last === true) break;
      if (pagina.content.length === 0) break;
      if (page === MAX_PAGINAS_CONSULTA_BATIDAS - 1) {
        truncado = pagina.last !== true;
        break;
      }
    }

    const batidas = brutas.map(projetarBatidaConsultaPonto);
    return garantirRespostaConsultaPontoSegura(
      { ...base, batidas, truncado, erro: null },
      [tangerinoId],
    );
  } catch (e) {
    if (
      e instanceof Error &&
      (e.message === "Profissional não disponível." ||
        e.message.startsWith("A data inicial") ||
        e.message.startsWith("O período") ||
        e.message.startsWith("Informe um período") ||
        e.message.startsWith("Não foi possível consultar o ponto deste"))
    ) {
      throw e;
    }
    const amigavel = erroAmigavelTangerino(e);
    console.error("[ponto-consulta] falha ao consultar batidas");
    return garantirRespostaConsultaPontoSegura({
      ...base,
      erro: amigavel.message,
    });
  }
}
