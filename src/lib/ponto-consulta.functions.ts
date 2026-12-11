/**
 * Server functions de consulta de ponto (escopo do gestor + batidas).
 * Sem UI nesta etapa; sem expor tangerino_id / employeeId.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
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
 * Qualquer perfil ativo; a visibilidade vem só de departamento_relacoes.
 */
export const listarEscopoConsultaPonto = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EscopoConsultaPontoServidor> => {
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
    try {
      const { consultarBatidasDoLideradoNoServidor } = await import("./ponto-consulta.server");
      return garantirRespostaConsultaPontoSegura(
        await consultarBatidasDoLideradoNoServidor(context.userId, data),
      );
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.startsWith("Não foi possível consultar o ponto") ||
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
