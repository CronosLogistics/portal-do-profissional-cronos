import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FeriasEmpresa } from "./saldo-ferias-empresa.rules";
import type { FeriasLiderados, MinhasFerias } from "./saldo-ferias.rules";

export type { FeriasEmpresa, FeriasLiderados, MinhasFerias };

/** Saldos de férias do próprio profissional. */
export const minhasFerias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MinhasFerias> => {
    const { dadosFeriasDoUsuario } = await import("./minhas-ferias.server");
    return dadosFeriasDoUsuario(context.supabase, context.userId);
  });

/** Saldos de férias dos liderados diretos de quem consulta (coordenador ou supervisor); o escopo é resolvido no servidor. */
export const feriasLiderados = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeriasLiderados> => {
    const { data: perfil, error } = await context.supabase.from("profiles").select("is_active").eq("id", context.userId).maybeSingle();
    if (error || perfil?.is_active !== true) throw new Error("Profissional não disponível.");
    const { feriasDosLiderados } = await import("./ferias-liderados.server");
    return feriasDosLiderados(context.userId);
  });

/**
 * Saldos de férias de todos os profissionais ativos (visão Gestão de Pessoas).
 * Sem acesso nominal ou de administrador devolve permitido:false sem montar a lista.
 */
export const feriasEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeriasEmpresa> => {
    const { data: perfil, error } = await context.supabase.from("profiles").select("email,is_active").eq("id", context.userId).maybeSingle();
    if (error || perfil?.is_active !== true) throw new Error("Profissional não disponível.");
    const { data: admin, error: erroAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (erroAdmin) throw erroAdmin;
    const { feriasDaEmpresa } = await import("./ferias-empresa.server");
    return feriasDaEmpresa({
      userId: context.userId,
      email: perfil.email ?? null,
      admin: admin === true,
    });
  });

const pedidoSchema = z.object({
  periodoId: z.string().min(1).max(50),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dias: z.number().int().min(1).max(60),
  abono: z.boolean(),
  observacoes: z.string().max(500),
});

export type ResultadoPedidoFerias = { ok: true; mailto: string } | { ok: false; motivos: string[] };

/** Revalida o pedido no servidor (período, saldo, feriados e DSR) antes de montar o e-mail para Gestão de Pessoas. */
export const prepararSolicitacaoFerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pedidoSchema.parse(d))
  .handler(async ({ context, data }): Promise<ResultadoPedidoFerias> => {
    const [{ dadosFeriasDoUsuario }, { motivosPedidoInvalido, emailSolicitacao }] = await Promise.all([
      import("./minhas-ferias.server"), import("./saldo-ferias.rules"),
    ]);
    const dados = await dadosFeriasDoUsuario(context.supabase, context.userId);
    if (dados.erro) return { ok: false, motivos: [dados.erro] };
    const periodo = dados.periodos.find((p) => p.id === data.periodoId);
    if (!periodo) return { ok: false, motivos: ["Período aquisitivo não encontrado."] };
    const motivos = motivosPedidoInvalido(periodo, data, dados);
    if (motivos.length) return { ok: false, motivos };
    const { mailto } = emailSolicitacao({
      nome: dados.nome, departamento: dados.departamento, gestor: dados.gestor,
      anoDireito: periodo.anoDireito, inicio: data.inicio, dias: data.dias, saldo: periodo.diasRestantes,
      abono: data.abono && /clt/i.test(periodo.regime), observacoes: data.observacoes,
    });
    return { ok: true, mailto };
  });
