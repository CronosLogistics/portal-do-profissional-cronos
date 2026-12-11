/**
 * Regras puras / DTO da aplicação e reversão de carga de ponto.
 * Snapshots e tangerino_id nunca entram na resposta ao cliente.
 */
import type { ModoCargaPonto, StatusCargaPonto } from "./ponto-mapeamento.rules";
import { respostaContemCampoTangerino } from "./ponto-mapeamento-staging.rules";

export type ResultadoAplicacaoCargaPonto = {
  cargaId: string;
  status: "aplicada";
  modo: ModoCargaPonto;
};

export type ResultadoReversaoCargaPonto = {
  cargaId: string;
  status: "revertida";
};

/** UUID v1–v8 com variante RFC 4122; mensagens genéricas (sem vazar o valor). */
const UUID_CARGA_PONTO =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validarUuidCargaPonto(cargaId: unknown): string {
  const id = String(cargaId ?? "").trim();
  if (!UUID_CARGA_PONTO.test(id)) throw new Error("Carga não encontrada.");
  return id;
}

/** Mensagens amigáveis de apply/revert sem repassar SQL nem IDs Tangerino. */
export function erroAmigavelPontoApply(erro: unknown): Error {
  const bruto =
    erro && typeof erro === "object" && "message" in erro
      ? String((erro as { message: unknown }).message)
      : erro instanceof Error
        ? erro.message
        : "";
  const m = bruto.toLowerCase();

  if (m.includes("não encontrada") || m.includes("nao encontrada")) {
    return new Error("Carga não encontrada.");
  }
  if (m.includes("não está pronta") || m.includes("nao esta pronta") || (m.includes("pronta") && m.includes("status"))) {
    return new Error("A carga precisa estar pronta para ser aplicada.");
  }
  if (m.includes("substituicao_total") || m.includes("substituição total") || m.includes("exige ponto_mapeamento vazia")) {
    return new Error("Substituição total só é permitida com o mapeamento definitivo vazio.");
  }
  if (m.includes("resultado=erro") || m.includes("com resultado") || m.includes("integridade") || m.includes("sem linhas")) {
    return new Error("A carga não passou na validação de integridade e não pode ser aplicada.");
  }
  if (m.includes("última carga") || m.includes("ultima carga") || m.includes("depois desta")) {
    return new Error("Só a última carga aplicada pode ser revertida.");
  }
  if (m.includes("snapshot") && (m.includes("difere") || m.includes("bloqueada") || m.includes("atual"))) {
    return new Error("O mapeamento foi alterado após a aplicação; a reversão foi bloqueada.");
  }
  if (m.includes("sem snapshot") || m.includes("reversão indisponível") || m.includes("reversao indisponivel")) {
    return new Error("Carga sem snapshots; reversão indisponível.");
  }
  if (m.includes("só é possível reverter") || m.includes("so e possivel reverter") || m.includes("status aplicada")) {
    return new Error("Só é possível reverter uma carga com status aplicada.");
  }
  if (m.includes("transição") || m.includes("status=")) {
    return new Error("Esta operação não é permitida para o status atual da carga.");
  }
  if (m.includes("duplicate key") || m.includes("unique constraint") || m.includes("23505")) {
    return new Error("Há conflito de unicidade ao gravar o mapeamento definitivo (e-mail, SharePoint ou Tangerino).");
  }
  if (m.includes("check constraint") || m.includes("23514") || m.includes("participa_id")) {
    return new Error("Há inconsistência de participação/ID ao gravar o mapeamento definitivo.");
  }
  if (m.includes("row-level security") || m.includes("rls")) {
    return new Error("A gravação no mapeamento definitivo foi bloqueada por segurança (RLS).");
  }
  if (m.includes("could not find the function") || (m.includes("function") && m.includes("does not exist"))) {
    return new Error("A função de aplicação da carga não está disponível no banco. Publique a migration 0086.");
  }
  if (m.includes("statement timeout") || m.includes("57014") || m.includes("canceling statement")) {
    return new Error("A aplicação excedeu o tempo limite do banco. Tente novamente.");
  }
  if (m.includes("permission denied") || m.includes("42501")) {
    return new Error("Sem permissão no banco para concluir a aplicação da carga.");
  }
  if (m.includes("não foi possível concluir a aplicação")) {
    return new Error("Não foi possível concluir a aplicação da carga.");
  }

  const code =
    erro && typeof erro === "object" && "code" in erro
      ? String((erro as { code: unknown }).code ?? "").trim()
      : "";
  console.error("[ponto-apply] falha operacional", code ? { code } : undefined);
  return new Error(
    code
      ? `Não foi possível concluir a operação no mapeamento definitivo (${code}). Tente novamente.`
      : "Não foi possível concluir a operação no mapeamento definitivo. Tente novamente.",
  );
}

export function garantirRespostaApplySegura<T>(valor: T): T {
  if (respostaContemCampoTangerino(valor)) {
    console.error("[ponto-apply] resposta bloqueada: campo tangerino detectado");
    throw new Error("Não foi possível concluir a operação no mapeamento definitivo. Tente novamente.");
  }
  return valor;
}

export function montarResultadoAplicacao(args: {
  cargaId: string;
  status: StatusCargaPonto | string;
  modo: ModoCargaPonto | string;
}): ResultadoAplicacaoCargaPonto {
  if (args.status !== "aplicada") {
    throw new Error("Não foi possível concluir a aplicação da carga.");
  }
  if (args.modo !== "incremental" && args.modo !== "substituicao_total") {
    throw new Error("Não foi possível concluir a aplicação da carga.");
  }
  return garantirRespostaApplySegura({
    cargaId: args.cargaId,
    status: "aplicada",
    modo: args.modo,
  });
}

export function montarResultadoReversao(args: {
  cargaId: string;
  status: StatusCargaPonto | string;
}): ResultadoReversaoCargaPonto {
  if (args.status !== "revertida") {
    throw new Error("Não foi possível concluir a reversão da carga.");
  }
  return garantirRespostaApplySegura({
    cargaId: args.cargaId,
    status: "revertida",
  });
}
