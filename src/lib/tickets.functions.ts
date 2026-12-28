import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { camposParaGravar, podeAcessarTickets } from "./tickets.rules";

type Ctx = { supabase: { from: (t: "profiles") => any; rpc: (n: string, a?: object) => any }; userId: string };

/** Perfil ativo + administrador ou setor autorizado; devolve o e-mail verificado ou null. */
async function emailAutorizado(ctx: Ctx): Promise<string | null> {
  const { data: eu } = await ctx.supabase.from("profiles").select("email,is_active").eq("id", ctx.userId).maybeSingle();
  if (!eu || eu.is_active === false) return null;
  const [adm, esc] = await Promise.all([ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" }), ctx.supabase.rpc("meu_escopo_departamento")]);
  if (adm.error || esc.error) throw new Error("Não foi possível verificar o acesso aos tickets.");
  const departamento = esc.data && typeof esc.data["departamento"] === "string" ? esc.data["departamento"] : null;
  const email = typeof eu.email === "string" ? eu.email : null;
  return podeAcessarTickets({ admin: adm.data === true, departamento, userId: ctx.userId, email }) ? String(eu.email ?? "") : null;
}

/** Define se o menu mostra o Kanban de tickets. */
export const acessoTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try { return { permitido: (await emailAutorizado(context as unknown as Ctx)) !== null }; }
    catch (e) { console.error("[tickets-acesso]", e); return { permitido: false }; }
  });

/** Tickets e opções lidos do SharePoint; sem acesso = erro. */
export const quadroTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ forcar: z.boolean().optional() }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const email = await emailAutorizado(context as unknown as Ctx);
    if (email === null) throw new Error("Acesso restrito ao Administrativo e à Tecnologia.");
    const { quadro } = await import("./tickets.server");
    return quadro(email, data.forcar === true);
  });

const edicaoSchema = z.object({
  assunto: z.string().max(300).optional(),
  status: z.string().max(100).optional(),
  atribuidoId: z.string().max(20).nullable().optional(),
  solucao: z.string().max(25_000).optional(),
  motivoCancelamento: z.string().max(6_000).optional(),
  mesa: z.string().max(255).optional(),
  categoria: z.string().max(255).optional(),
  category: z.string().max(255).optional(),
});

/** HTML completo apenas do cartão aberto, com a mesma autorização do quadro. */
export const detalheTicket = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().regex(/^\d{1,9}$/) }).parse(d))
  .handler(async ({ context, data }) => {
    const email = await emailAutorizado(context as unknown as Ctx);
    if (email === null) throw new Error("Acesso restrito ao Administrativo e à Tecnologia.");
    const { ticketAtual } = await import("./tickets.server");
    const atual = await ticketAtual(data.id, email);
    if (!atual) throw new Error("Ticket não encontrado no SharePoint.");
    return atual.ticket;
  });

/** Grava no SharePoint só o que mudou no ticket; a Descrição não é aceita. */
export const salvarTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().regex(/^\d{1,9}$/), edicao: edicaoSchema }).parse(d))
  .handler(async ({ context, data }) => {
    const email = await emailAutorizado(context as unknown as Ctx);
    if (email === null) throw new Error("Acesso restrito ao Administrativo e à Tecnologia.");
    const { ticketAtual, gravarTicket } = await import("./tickets.server");
    const atual = await ticketAtual(data.id, email);
    if (!atual) throw new Error("Ticket não encontrado no SharePoint.");
    const edicao = Object.fromEntries(Object.entries(data.edicao).filter(([, v]) => v !== undefined));
    const campos = camposParaGravar(atual.ticket, edicao, atual.opcoes);
    if (Object.keys(campos).length === 0) return { ticket: atual.ticket, alterado: false };
    return { ticket: await gravarTicket(data.id, campos), alterado: true };
  });
