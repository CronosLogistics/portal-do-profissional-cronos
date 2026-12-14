/**
 * Server function da consulta do próprio ponto.
 * Não aceita e-mail nem ID do cliente. Não exige ponto.liderados.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  garantirRespostaMeuPontoSegura,
  validarInputConsultaMeuPonto,
  type ResultadoMeuPonto,
} from "./ponto-proprio.rules";
import { erroAmigavelTangerino } from "./tangerino.rules";

export const consultarMeuPonto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => validarInputConsultaMeuPonto(input ?? {}))
  .handler(async ({ data, context }): Promise<ResultadoMeuPonto> => {
    try {
      const { consultarMeuPontoNoServidor } = await import("./ponto-proprio.server");
      return garantirRespostaMeuPontoSegura(
        await consultarMeuPontoNoServidor(context.userId, data),
      );
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message === "Profissional não disponível." ||
          e.message.startsWith("Não foi possível consultar o próprio ponto") ||
          e.message.startsWith("Informe uma data") ||
          e.message.startsWith("Não é possível consultar o ponto") ||
          e.message.startsWith("Informe um período"))
      ) {
        throw e;
      }
      throw erroAmigavelTangerino(e);
    }
  });
