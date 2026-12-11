/**
 * Aplicação e reversão do mapeamento definitivo via service_role.
 * Separado do staging: nunca chama gravar_carga_ponto_staging.
 * Snapshots com tangerino_id ficam só no banco — não são devolvidos ao cliente.
 */
import { podeReverterCargaPonto, type ModoCargaPonto, type StatusCargaPonto } from "./ponto-mapeamento.rules";
import {
  erroAmigavelPontoApply,
  montarResultadoAplicacao,
  montarResultadoReversao,
  type ResultadoAplicacaoCargaPonto,
  type ResultadoReversaoCargaPonto,
} from "./ponto-mapeamento-apply.rules";

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function adminClient(): Promise<AdminClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const MSG_FALHA_OPERACAO =
  "Não foi possível concluir a operação no mapeamento definitivo. Tente novamente.";

/** Confirma status persistido após a RPC — nunca presume sucesso. */
function statusConfirmadoOuFalhar(
  depois: { status?: string | null } | null | undefined,
  esperado: "aplicada" | "revertida",
): StatusCargaPonto {
  if (!depois || depois.status == null || depois.status === "") {
    throw new Error(MSG_FALHA_OPERACAO);
  }
  if (depois.status !== esperado) {
    throw new Error(
      esperado === "aplicada"
        ? "Não foi possível concluir a aplicação da carga."
        : "Não foi possível concluir a reversão da carga.",
    );
  }
  return depois.status as StatusCargaPonto;
}

/** Existência de coluna jsonb sem materializar o conteúdo no Node. */
async function snapshotExiste(
  admin: AdminClient,
  cargaId: string,
  coluna: "snapshot_antes" | "snapshot_depois",
): Promise<boolean> {
  const { count, error } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id", { count: "exact", head: true })
    .eq("id", cargaId)
    .not(coluna, "is", null);
  if (error) throw erroAmigavelPontoApply(error);
  return (count ?? 0) > 0;
}

export async function aplicarCargaPontoNoBanco(cargaId: string): Promise<ResultadoAplicacaoCargaPonto> {
  const admin = await adminClient();

  const { data: carga, error } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id, status, modo")
    .eq("id", cargaId)
    .maybeSingle();

  if (error) throw erroAmigavelPontoApply(error);
  if (!carga) throw new Error("Carga não encontrada.");

  if ((carga.status as string) !== "pronta") {
    throw new Error("A carga precisa estar pronta para ser aplicada.");
  }

  const modo = carga.modo as ModoCargaPonto;
  if (modo === "substituicao_total") {
    const { count, error: errCount } = await admin
      .from("ponto_mapeamento")
      .select("email_corporativo", { count: "exact", head: true });
    if (errCount) throw erroAmigavelPontoApply(errCount);
    if ((count ?? 0) > 0) {
      throw new Error("Substituição total só é permitida com o mapeamento definitivo vazio.");
    }
  }

  // RPC: advisory lock, integridade, snapshots, upsert atômico.
  const { data: rpcOut, error: errRpc } = await admin.rpc("aplicar_carga_ponto_mapeamento", {
    _carga_id: cargaId,
  });
  if (errRpc) {
    const code =
      errRpc && typeof errRpc === "object" && "code" in errRpc
        ? String((errRpc as { code?: unknown }).code ?? "")
        : "";
    console.error("[ponto-apply] rpc falhou", code ? { code } : undefined);
    throw erroAmigavelPontoApply(errRpc);
  }

  const rpcObj =
    rpcOut && typeof rpcOut === "object" && !Array.isArray(rpcOut)
      ? (rpcOut as { status?: unknown; modo?: unknown })
      : null;
  if (rpcObj?.status === "aplicada") {
    const modoRpc =
      rpcObj.modo === "incremental" || rpcObj.modo === "substituicao_total"
        ? (rpcObj.modo as ModoCargaPonto)
        : modo;
    return montarResultadoAplicacao({ cargaId, status: "aplicada", modo: modoRpc });
  }

  // Confirmação pós-RPC (builds antigos RETURNS void): releitura curta cobre lag de réplica.
  let depois: { status?: string | null; modo?: string | null } | null = null;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (tentativa > 0) {
      await new Promise((r) => setTimeout(r, 250 * tentativa));
    }
    const { data, error: errDepois } = await admin
      .from("ponto_mapeamento_cargas")
      .select("status, modo")
      .eq("id", cargaId)
      .maybeSingle();
    if (errDepois) throw erroAmigavelPontoApply(errDepois);
    depois = data;
    if (depois?.status === "aplicada") break;
  }

  if (!depois) throw new Error(MSG_FALHA_OPERACAO);

  const status = statusConfirmadoOuFalhar(depois, "aplicada");
  return montarResultadoAplicacao({
    cargaId,
    status,
    modo: (depois.modo as ModoCargaPonto) ?? modo,
  });
}

export async function reverterCargaPontoNoBanco(cargaId: string): Promise<ResultadoReversaoCargaPonto> {
  const admin = await adminClient();

  // Metadados sem JSON de snapshot — existência checada à parte (head/count).
  const { data: carga, error } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id, status")
    .eq("id", cargaId)
    .maybeSingle();

  if (error) throw erroAmigavelPontoApply(error);
  if (!carga) throw new Error("Carga não encontrada.");

  const temSnapshotAntes = await snapshotExiste(admin, cargaId, "snapshot_antes");
  const temSnapshotDepois = await snapshotExiste(admin, cargaId, "snapshot_depois");

  const { data: ultima, error: errUltima } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id")
    .eq("status", "aplicada")
    .order("aplicada_em", { ascending: false, nullsFirst: false })
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (errUltima) throw erroAmigavelPontoApply(errUltima);

  const regra = podeReverterCargaPonto({
    status: carga.status as StatusCargaPonto,
    cargaId,
    cargasAplicadasPosteriores: ultima?.id && ultima.id !== cargaId ? [ultima.id as string] : [],
    temSnapshotAntes,
  });
  if (!regra.permitido) {
    throw new Error(regra.motivo ?? "Não é possível reverter esta carga.");
  }
  if (!temSnapshotDepois) {
    throw new Error("Carga sem snapshots; reversão indisponível.");
  }

  // RPC: advisory lock, última aplicada, compara snapshot_depois com estado atual, restaura snapshot_antes.
  const { error: errRpc } = await admin.rpc("reverter_carga_ponto_mapeamento", { _carga_id: cargaId });
  if (errRpc) throw erroAmigavelPontoApply(errRpc);

  const { data: depois, error: errDepois } = await admin
    .from("ponto_mapeamento_cargas")
    .select("status")
    .eq("id", cargaId)
    .maybeSingle();

  if (errDepois) throw erroAmigavelPontoApply(errDepois);
  if (!depois) throw new Error(MSG_FALHA_OPERACAO);

  const status = statusConfirmadoOuFalhar(depois, "revertida");
  return montarResultadoReversao({
    cargaId,
    status,
  });
}
