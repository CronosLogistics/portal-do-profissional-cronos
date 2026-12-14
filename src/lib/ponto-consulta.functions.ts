/**
 * Server functions de consulta de ponto (escopo do gestor + batidas).
 * Exigem autenticação, admin na liberação temporária e ponto.liderados antes das consultas.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { exigirAdminPonto, exigirPermissaoPontoLiderados, MENSAGEM_ACESSO_PONTO_LIDERADOS } from "./ponto-consulta-acesso";
import {
  garantirRespostaConsultaPontoSegura,
  garantirRespostaEscopoPontoSegura,
  validarInputConsultaBatidasPonto,
  type ResultadoConsultaBatidasPonto,
} from "./ponto-consulta.rules";
import type { EscopoConsultaPontoServidor } from "./ponto-consulta.server";
import { erroAmigavelTangerino } from "./tangerino.rules";

/**
 * Escopo hierárquico do gestor autenticado ∩ mapeamento de ponto.
 * A identidade vem só do profile; a permissão é obrigatória.
 */
export const listarEscopoConsultaPonto = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EscopoConsultaPontoServidor> => {
    await exigirAdminPonto(context);
    await exigirPermissaoPontoLiderados(context.supabase);
    const { listarEscopoConsultaPontoNoBanco } = await import("./ponto-consulta.server");
    return garantirRespostaEscopoPontoSegura(
      await listarEscopoConsultaPontoNoBanco(context.userId),
    );
  });

/**
 * Batidas de um liderado no período (datas civis YYYY-MM-DD).
 * Escopo revalidado no servidor; ID Tangerino nunca vai ao browser.
 */
export const consultarBatidasLideradoPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => validarInputConsultaBatidasPonto(input))
  .handler(async ({ data, context }): Promise<ResultadoConsultaBatidasPonto> => {
    await exigirAdminPonto(context);
    try {
      await exigirPermissaoPontoLiderados(context.supabase);
      const { consultarBatidasDoLideradoNoServidor } = await import("./ponto-consulta.server");
      return garantirRespostaConsultaPontoSegura(
        await consultarBatidasDoLideradoNoServidor(context.userId, data),
      );
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message === MENSAGEM_ACESSO_PONTO_LIDERADOS ||
          e.message.startsWith("Não foi possível consultar o ponto") ||
          e.message.startsWith("Informe um período") ||
          e.message.startsWith("A data inicial") ||
          e.message.startsWith("O período") ||
          e.message === "Profissional não disponível.")
      ) {
        throw e;
      }
      throw erroAmigavelTangerino(e);
    }
  });
