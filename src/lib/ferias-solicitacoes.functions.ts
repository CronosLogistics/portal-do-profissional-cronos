import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MOTIVO_RECUSA_MAX, MOTIVO_RECUSA_MIN } from "./ferias-solicitacoes.rules";
import type { AcompanhamentoFerias, MinhaSolicitacaoFerias, PendenciaFerias } from "./ferias-solicitacoes.rules";

export type { AcompanhamentoFerias, MinhaSolicitacaoFerias, PendenciaFerias };

const pedidoSchema = z.object({
  periodoId: z.string().min(1).max(50),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dias: z.number().int().min(1).max(60),
  abono: z.boolean(),
  observacoes: z.string().max(500),
});

export type ResultadoSolicitacaoFerias =
  | { ok: true; fluxo: "gestor"; gestorNome: string }
  | { ok: true; fluxo: "direto"; mailto: string }
  | { ok: false; motivos: string[] };

async function exigirProfissionalAtivo(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.from("profiles").select("is_active,full_name").eq("id", userId).maybeSingle();
  if (error || data?.is_active !== true) throw new Error("Profissional não disponível.");
  return data;
}

/**
 * Revalida o pedido no servidor (período, saldo, feriados e DSR), identifica o gestor direto pela hierarquia
 * sincronizada e registra a solicitação como pendente do gestor. Nada é enviado à Gestão de Pessoas ainda.
 */
export const solicitarFerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pedidoSchema.parse(d))
  .handler(async ({ context, data }): Promise<ResultadoSolicitacaoFerias> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const [{ dadosFeriasDoUsuario }, { motivosPedidoInvalido, dataTermino }, { contatoGestorDoUsuario }] = await Promise.all([
      import("./minhas-ferias.server"), import("./saldo-ferias.rules"), import("./gestor-perfil.server"),
    ]);
    const dados = await dadosFeriasDoUsuario(context.supabase, context.userId);
    if (dados.erro) return { ok: false, motivos: [dados.erro] };
    const periodo = dados.periodos.find((p) => p.id === data.periodoId);
    if (!periodo) return { ok: false, motivos: ["Período aquisitivo não encontrado."] };
    const motivos = motivosPedidoInvalido(periodo, data, dados);
    if (motivos.length) return { ok: false, motivos };
    const termino = dataTermino(data.inicio, data.dias);
    const anoDireito = Number.parseInt(periodo.anoDireito, 10);
    if (!termino || !Number.isFinite(anoDireito)) return { ok: false, motivos: ["Não foi possível calcular o período solicitado."] };

    // Líderes, coordenadores e supervisores têm autonomia: o rascunho vai direto à Gestão de Pessoas, sem registro nem aprovação.
    if (dados.solicitaDiretoGP) {
      const { emailSolicitacao } = await import("./saldo-ferias.rules");
      const { mailto } = emailSolicitacao({
        nome: dados.nome, departamento: dados.departamento, gestor: dados.gestor,
        anoDireito: periodo.anoDireito, inicio: data.inicio, dias: data.dias, saldo: periodo.diasRestantes,
        abono: data.abono && /clt/i.test(periodo.regime), observacoes: data.observacoes,
      });
      return { ok: true, fluxo: "direto", mailto };
    }

    const gestor = await contatoGestorDoUsuario(context.userId);
    if (!gestor) return { ok: false, motivos: ["Não identificamos seu gestor direto no portal. Procure a Gestão de Pessoas para registrar o pedido."] };

    const { data: pendente, error: erroPendente } = await context.supabase.from("solicitacoes_ferias").select("id")
      .eq("usuario_id", context.userId).eq("periodo_id", data.periodoId).eq("status", "pendente_gestor").limit(1);
    if (erroPendente) throw erroPendente;
    if (pendente?.length) return { ok: false, motivos: ["Você já tem uma solicitação deste período aguardando aprovação do gestor."] };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("solicitacoes_ferias").insert({
      usuario_id: context.userId, gestor_id: gestor.id, gestor_nome: gestor.nome, gestor_email: gestor.email,
      periodo_id: data.periodoId, ano_direito: anoDireito, inicio: data.inicio, dias: data.dias, termino,
      abono: data.abono && /clt/i.test(periodo.regime), observacoes: data.observacoes.trim() || null, status: "pendente_gestor",
    });
    if (error) throw error;
    return { ok: true, fluxo: "gestor", gestorNome: gestor.nome };
  });

/** Solicitações do próprio profissional, da mais recente para a mais antiga. */
export const minhasSolicitacoesFerias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MinhaSolicitacaoFerias[]> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const { solicitacoesDoUsuario } = await import("./ferias-solicitacoes.server");
    return solicitacoesDoUsuario(context.supabase, context.userId);
  });

/** O colaborador cancela o próprio pedido enquanto o gestor ainda não respondeu (regra aplicada no banco). */
export const cancelarSolicitacaoFerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<{ ok: true } | { ok: false; erro: string }> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const { error } = await context.supabase.rpc("cancelar_solicitacao_ferias", { _id: data.id });
    if (error) return { ok: false, erro: error.message };
    return { ok: true };
  });

/** Pedidos dos liderados que aguardam a decisão do gestor logado. */
export const pendenciasAprovacaoFerias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PendenciaFerias[]> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const { pendenciasDoGestor } = await import("./ferias-solicitacoes.server");
    return pendenciasDoGestor(context.supabase, context.userId);
  });

export type ResultadoAprovacaoFerias = { ok: true; mailto: string } | { ok: false; erro: string };

/** Aprova como gestor responsável (ou administrador) e devolve o rascunho de e-mail para a Gestão de Pessoas. */
export const aprovarSolicitacaoFerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<ResultadoAprovacaoFerias> => {
    const aprovador = await exigirProfissionalAtivo(context.supabase, context.userId);
    const { data: s, error } = await context.supabase.rpc("aprovar_solicitacao_ferias", { _id: data.id });
    if (error) return { ok: false, erro: error.message };
    const [{ dadosColaborador }, { emailAprovacaoGestor }] = await Promise.all([import("./ferias-solicitacoes.server"), import("./ferias-solicitacoes.rules")]);
    const colaborador = await dadosColaborador(s.usuario_id);
    const gestor = (s.gestor_nome || aprovador.full_name || "Gestor").replace(/\s*-\s*Cronos Logistics$/i, "").trim();
    const { mailto } = emailAprovacaoGestor({
      colaborador: colaborador.nome, departamento: colaborador.setor, gestor, anoDireito: s.ano_direito,
      inicio: s.inicio, termino: s.termino, dias: s.dias, abono: s.abono, observacoes: s.observacoes,
    });
    return { ok: true, mailto };
  });

/** Recusa com justificativa obrigatória; o banco registra a resposta e avisa o colaborador na mesma transação. */
export const recusarSolicitacaoFerias = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid(),
    motivoRecusa: z.string().trim().min(MOTIVO_RECUSA_MIN, "Informe a justificativa da recusa.").max(MOTIVO_RECUSA_MAX),
  }).parse(d))
  .handler(async ({ context, data }): Promise<{ ok: true } | { ok: false; erro: string }> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const { error } = await context.supabase.rpc("recusar_solicitacao_ferias", { _id: data.id, _motivo: data.motivoRecusa });
    if (error) return { ok: false, erro: error.message };
    return { ok: true };
  });

export type AcompanhamentoSolicitacoes = { permitido: boolean; itens: AcompanhamentoFerias[]; erro: string | null };

export type AcessoSaldosFerias = { liderados: boolean; empresa: boolean; acompanhamento: boolean };

/** Quem vê o submenu de saldos: gestores com equipe ou pendências, e contas autorizadas à visão da empresa/acompanhamento. */
export const acessoSaldosFerias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AcessoSaldosFerias> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const [{ temEquipeFerias }, { pendenciasDoGestor }, { data: perfil }, { data: admin }, { data: acompanhamento }] = await Promise.all([
      import("./ferias-liderados.server"),
      import("./ferias-solicitacoes.server"),
      context.supabase.from("profiles").select("email").eq("id", context.userId).maybeSingle(),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("pode_acompanhar_ferias"),
    ]);
    const { podeVerSaldosEmpresa } = await import("./saldo-ferias-empresa.rules");
    const [equipe, pendencias] = await Promise.all([temEquipeFerias(context.userId), pendenciasDoGestor(context.supabase, context.userId)]);
    return {
      liderados: equipe || pendencias.length > 0,
      empresa: podeVerSaldosEmpresa({ userId: context.userId, email: perfil?.email ?? null, admin: admin === true }),
      acompanhamento: acompanhamento === true,
    };
  });

/** Visão da Gestão de Pessoas e dos administradores; qualquer outra pessoa recebe permitido:false sem dados. */
export const acompanhamentoSolicitacoesAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AcompanhamentoSolicitacoes> => {
    await exigirProfissionalAtivo(context.supabase, context.userId);
    const { data: pode, error } = await context.supabase.rpc("pode_acompanhar_ferias");
    if (error) throw error;
    if (pode !== true) return { permitido: false, itens: [], erro: null };
    try {
      const { acompanhamentoCompleto } = await import("./ferias-solicitacoes.server");
      return { permitido: true, itens: await acompanhamentoCompleto(), erro: null };
    } catch (e) {
      console.error("Acompanhamento de férias:", e);
      return { permitido: true, itens: [], erro: "Não foi possível carregar as solicitações agora. Tente novamente." };
    }
  });
