import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { caminhosImagensInsider, conteudoInsiderSchema, mesSchema } from "./insider.rules";

export const atualizarPessoasEdicaoInsider = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), revisao: z.number().int().positive(), titulo: z.string().trim().min(1).max(120), conteudo: conteudoInsiderSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const { atualizarPessoasEdicao } = await import("./insider-atualizacao.server");
    return atualizarPessoasEdicao(context, data);
  });

export const prepararEdicaoInsider = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ mes: mesSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const perm = await context.supabase.rpc("pode_gerir_insider");
    if (perm.error || perm.data !== true) throw new Error("Somente administradores e Gestão de Pessoas preparam o Insider.");
    const { prepararInsider } = await import("./insider.server");
    return prepararInsider(data.mes, "manual");
  });
export const salvarEdicaoInsider = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), revisao: z.number().int().positive(), titulo: z.string().trim().min(1).max(120), conteudo: conteudoInsiderSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const caminhos = caminhosImagensInsider(data.conteudo);
    if (caminhos.some(p => !p.startsWith(`${data.id}/`))) throw new Error("Imagem de outra edição não permitida.");
    const r = await context.supabase.rpc("salvar_edicao_insider", { _id: data.id, _revisao: data.revisao, _titulo: data.titulo, _conteudo: data.conteudo });
    if (r.error) throw new Error(r.error.message);
    return r.data;
  });