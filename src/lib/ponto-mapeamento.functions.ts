import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin } from "@/lib/users.functions";
import {
  CAMPO_ARQUIVO_FORMDATA_PONTO,
  extrairArquivoFormDataPonto,
  gerarPreviewImportacaoPonto,
  processarArquivoImportacaoPonto,
  type PreviewImportacaoPonto,
} from "@/lib/ponto-mapeamento-importacao.rules";
import {
  erroAmigavelPontoApply,
  garantirRespostaApplySegura,
  validarUuidCargaPonto,
  type ResultadoAplicacaoCargaPonto,
  type ResultadoReversaoCargaPonto,
} from "@/lib/ponto-mapeamento-apply.rules";
import {
  calcularHashSha256Planilha,
  erroAmigavelPontoStaging,
  extrairModoFormDataPonto,
  respostaContemCampoTangerino,
  sanitizarNomeArquivoPlanilha,
  type DetalheCargaPonto,
  type ResumoCargaPonto,
  type ResultadoGravacaoStagingPonto,
} from "@/lib/ponto-mapeamento-staging.rules";

type RpcCtx = {
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  userId: string;
};

function garantirRespostaSegura<T>(valor: T): T {
  if (respostaContemCampoTangerino(valor)) {
    console.error("[ponto-staging] resposta bloqueada: campo tangerino detectado");
    throw new Error("Não foi possível concluir a operação de staging. Tente novamente.");
  }
  return valor;
}

/**
 * Contagem somente-leitura de ponto_mapeamento (admin).
 * Usado pelo CLI de carga inicial antes de substituicao_total — não contorna a proteção do apply.
 */
export const consultarEstadoMapeamentoPonto = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ vazio: boolean; total: number }> => {
    await requireAdmin(context as unknown as RpcCtx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error } = await supabaseAdmin
      .from("ponto_mapeamento")
      .select("email_corporativo", { count: "exact", head: true });
    if (error) {
      console.error("[ponto-mapeamento] falha ao contar mapeamento");
      throw new Error("Não foi possível consultar o estado do mapeamento de ponto.");
    }
    const total = count ?? 0;
    return { vazio: total === 0, total };
  });

/**
 * Pré-visualiza a planilha de mapeamento de ponto (FormData, campo "arquivo").
 * Somente administradores. Não grava no banco e não devolve IDs Tangerino.
 */
export const validarImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => data)
  .handler(async ({ data, context }): Promise<PreviewImportacaoPonto> => {
    await requireAdmin(context as unknown as RpcCtx);
    const file = extrairArquivoFormDataPonto(data);
    try {
      return garantirRespostaSegura(await gerarPreviewImportacaoPonto(file));
    } catch (e) {
      if (e instanceof Error) throw e;
      console.error("[ponto-importacao] falha ao validar planilha");
      throw new Error("Não foi possível validar a planilha. Tente novamente.");
    }
  });

/**
 * Grava staging via RPC gravar_carga_ponto_staging.
 * FormData: arquivo + modo. criador = context.userId; hash SHA-256 no servidor.
 */
export const gravarStagingImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => data)
  .handler(async ({ data, context }): Promise<ResultadoGravacaoStagingPonto> => {
    await requireAdmin(context as unknown as RpcCtx);
    if (!(data instanceof FormData)) {
      throw new Error("Envie o arquivo da planilha pelo formulário.");
    }
    const file = extrairArquivoFormDataPonto(data);
    const modo = extrairModoFormDataPonto(data);
    // Descarta qualquer tentativa de forjar criador pelo cliente.
    data.delete("criado_por");
    data.delete("_criado_por");

    try {
      const processado = await processarArquivoImportacaoPonto(file);
      const arquivoHash = calcularHashSha256Planilha(processado.bytes);
      const { gravarStagingPontoNoBanco } = await import("@/lib/ponto-mapeamento-staging.server");
      const resultado = await gravarStagingPontoNoBanco({
        arquivoNome: sanitizarNomeArquivoPlanilha(processado.arquivoNome),
        arquivoHash,
        modo,
        criadoPor: context.userId,
        relatorioBruto: processado.relatorio,
        preview: processado.preview,
      });
      return garantirRespostaSegura(resultado);
    } catch (e) {
      if (e instanceof Error && !e.message.includes("supabase") && !e.message.includes("SQL")) {
        // Erros amigáveis já lançados pelas regras/servidor.
        if (
          e.message.startsWith("Já existe") ||
          e.message.startsWith("A carga") ||
          e.message.startsWith("Não foi possível") ||
          e.message.startsWith("Envie") ||
          e.message.startsWith("Selecione") ||
          e.message.startsWith("Use um") ||
          e.message.startsWith("O arquivo") ||
          e.message.startsWith("Modo") ||
          e.message.startsWith("Carga") ||
          e.message.startsWith("Acesso")
        ) {
          throw e;
        }
      }
      throw erroAmigavelPontoStaging(e);
    }
  });

/** Lista cargas de staging (somente administradores). */
export const listarCargasImportacaoPonto = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResumoCargaPonto[]> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { listarCargasPontoNoBanco } = await import("@/lib/ponto-mapeamento-staging.server");
      return garantirRespostaSegura(await listarCargasPontoNoBanco());
    } catch (e) {
      throw erroAmigavelPontoStaging(e);
    }
  });

/** Detalhe sanitizado de uma carga (sem tangerino_id). */
export const obterCargaImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { cargaId?: string }) => {
    const cargaId = String(input?.cargaId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(cargaId)) throw new Error("Carga não encontrada.");
    return { cargaId };
  })
  .handler(async ({ data, context }): Promise<DetalheCargaPonto> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { obterCargaPontoNoBanco } = await import("@/lib/ponto-mapeamento-staging.server");
      return garantirRespostaSegura(await obterCargaPontoNoBanco(data.cargaId));
    } catch (e) {
      if (e instanceof Error && e.message === "Carga não encontrada.") throw e;
      throw erroAmigavelPontoStaging(e);
    }
  });

/** dry_run → pronta, somente sem linhas com erro. */
export const marcarCargaImportacaoPontoPronta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { cargaId?: string }) => {
    const cargaId = String(input?.cargaId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(cargaId)) throw new Error("Carga não encontrada.");
    return { cargaId };
  })
  .handler(async ({ data, context }): Promise<{ cargaId: string; status: "pronta" }> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { marcarCargaPontoProntaNoBanco } = await import("@/lib/ponto-mapeamento-staging.server");
      return await marcarCargaPontoProntaNoBanco(data.cargaId);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("A carga possui linhas com erro")) throw e;
      throw erroAmigavelPontoStaging(e);
    }
  });

/** Cancela carga dry_run ou pronta (histórico preservado). */
export const cancelarCargaImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { cargaId?: string }) => {
    const cargaId = String(input?.cargaId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(cargaId)) throw new Error("Carga não encontrada.");
    return { cargaId };
  })
  .handler(async ({ data, context }): Promise<{ cargaId: string; status: "cancelada" }> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { cancelarCargaPontoNoBanco } = await import("@/lib/ponto-mapeamento-staging.server");
      return await cancelarCargaPontoNoBanco(data.cargaId);
    } catch (e) {
      throw erroAmigavelPontoStaging(e);
    }
  });

/**
 * Aplica carga pronta em ponto_mapeamento (RPC aplicar_carga_ponto_mapeamento).
 * Separado do staging; não devolve snapshots nem tangerino_id.
 */
export const aplicarCargaImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { cargaId?: string }) => ({ cargaId: validarUuidCargaPonto(input?.cargaId) }))
  .handler(async ({ data, context }): Promise<ResultadoAplicacaoCargaPonto> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { aplicarCargaPontoNoBanco } = await import("@/lib/ponto-mapeamento-apply.server");
      return garantirRespostaApplySegura(await aplicarCargaPontoNoBanco(data.cargaId));
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.startsWith("A carga precisa") ||
          e.message.startsWith("Substituição total") ||
          e.message.startsWith("Carga não encontrada") ||
          e.message.startsWith("Acesso") ||
          e.message.startsWith("Não foi possível concluir a aplicação") ||
          e.message.startsWith("A carga não passou"))
      ) {
        throw e;
      }
      throw erroAmigavelPontoApply(e);
    }
  });

/**
 * Reverte somente a última carga aplicada (RPC reverter_carga_ponto_mapeamento).
 * Bloqueia se o estado definitivo divergir do snapshot pós-apply.
 */
export const reverterCargaImportacaoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { cargaId?: string }) => ({ cargaId: validarUuidCargaPonto(input?.cargaId) }))
  .handler(async ({ data, context }): Promise<ResultadoReversaoCargaPonto> => {
    await requireAdmin(context as unknown as RpcCtx);
    try {
      const { reverterCargaPontoNoBanco } = await import("@/lib/ponto-mapeamento-apply.server");
      return garantirRespostaApplySegura(await reverterCargaPontoNoBanco(data.cargaId));
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.startsWith("Só ") ||
          e.message.startsWith("Carga") ||
          e.message.startsWith("O mapeamento") ||
          e.message.startsWith("Acesso") ||
          e.message.startsWith("Não é possível"))
      ) {
        throw e;
      }
      throw erroAmigavelPontoApply(e);
    }
  });

export { CAMPO_ARQUIVO_FORMDATA_PONTO };
