import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FeriasLiderados, MinhasFerias } from "./saldo-ferias.rules";

export type { FeriasLiderados, MinhasFerias };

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
    // Temporariamente restrita a administradores até a liberação geral: sem a permissão, a aba não aparece.
    const { data: perms, error: permsError } = await context.supabase.rpc("minhas_permissoes");
    if (permsError) throw permsError;
    if (!((perms as string[] | null) ?? []).includes("admin.usuarios")) return { temLiderados: false, liderados: [], erro: null };
    const { feriasDosLiderados } = await import("./ferias-liderados.server");
    return feriasDosLiderados(context.userId);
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
