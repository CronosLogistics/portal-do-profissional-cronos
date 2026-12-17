/** Leitura e escrita das solicitações de férias; autorização feita pelas funções de servidor antes de chamar aqui. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  diasDeEspera,
  STATUS_SOLICITACAO,
  type AcompanhamentoFerias,
  type MinhaSolicitacaoFerias,
  type PendenciaFerias,
  type StatusSolicitacao,
} from "./ferias-solicitacoes.rules";

type Linha = Database["public"]["Tables"]["solicitacoes_ferias"]["Row"];
type Cliente = SupabaseClient<Database>;

const SEM_SUFIXO = /\s*-\s*Cronos Logistics$/i;
const limparNome = (n: string | null | undefined) => (n ?? "").replace(SEM_SUFIXO, "").trim();
const statusValido = (s: string): StatusSolicitacao => ((STATUS_SOLICITACAO as readonly string[]).includes(s) ? (s as StatusSolicitacao) : "pendente_gestor");

export function paraMinhaSolicitacao(l: Linha): MinhaSolicitacaoFerias {
  return {
    id: l.id, periodoId: l.periodo_id, anoDireito: l.ano_direito, inicio: l.inicio, termino: l.termino, dias: l.dias,
    abono: l.abono, observacoes: l.observacoes, status: statusValido(l.status), gestorNome: l.gestor_nome,
    motivoRecusa: l.motivo_recusa, criadaEm: l.created_at, respondidaEm: l.respondido_em,
  };
}

/** Solicitações do próprio profissional (RLS limita ao dono). */
export async function solicitacoesDoUsuario(supabase: Cliente, userId: string): Promise<MinhaSolicitacaoFerias[]> {
  const { data, error } = await supabase.from("solicitacoes_ferias").select("*").eq("usuario_id", userId).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []).map(paraMinhaSolicitacao);
}

async function nomesDe(ids: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (!ids.length) return mapa;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("profiles").select("id,full_name").in("id", ids);
  if (error) throw error;
  for (const p of data ?? []) mapa.set(p.id, limparNome(p.full_name));
  return mapa;
}

async function setoresDe(ids: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (!ids.length) return mapa;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: vinc, error } = await supabaseAdmin.from("profissional_departamento").select("usuario_id,departamento_id").in("usuario_id", ids);
  if (error) throw error;
  const deptIds = [...new Set((vinc ?? []).map((v) => v.departamento_id).filter((d): d is string => !!d))];
  if (!deptIds.length) return mapa;
  const { data: depts, error: erroDepts } = await supabaseAdmin.from("departamentos_portal").select("id,nome").in("id", deptIds);
  if (erroDepts) throw erroDepts;
  const nomes = new Map((depts ?? []).map((d) => [d.id, d.nome]));
  for (const v of vinc ?? []) {
    const nome = v.departamento_id ? nomes.get(v.departamento_id) : null;
    if (nome) mapa.set(v.usuario_id, nome);
  }
  return mapa;
}

/** Pedidos aguardando a decisão do gestor logado; administradores só veem os seus próprios aqui. */
export async function pendenciasDoGestor(supabase: Cliente, gestorId: string, agora = new Date()): Promise<PendenciaFerias[]> {
  const { data, error } = await supabase.from("solicitacoes_ferias").select("*").eq("gestor_id", gestorId).eq("status", "pendente_gestor").order("created_at", { ascending: true });
  if (error) throw error;
  const linhas = data ?? [];
  const nomes = await nomesDe([...new Set(linhas.map((l) => l.usuario_id))]);
  return linhas.map((l) => ({
    id: l.id, colaboradorNome: nomes.get(l.usuario_id) || "Profissional", inicio: l.inicio, termino: l.termino, dias: l.dias,
    abono: l.abono, observacoes: l.observacoes, criadaEm: l.created_at, diasEspera: diasDeEspera(l.created_at, null, agora),
  }));
}

/** Todas as solicitações enriquecidas; chamar só depois de confirmar administrador ou Gestão de Pessoas. */
export async function acompanhamentoCompleto(agora = new Date()): Promise<AcompanhamentoFerias[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("solicitacoes_ferias").select("*").order("created_at", { ascending: false }).limit(1000);
  if (error) throw error;
  const linhas = data ?? [];
  const ids = [...new Set(linhas.map((l) => l.usuario_id))];
  const [nomes, setores] = await Promise.all([nomesDe(ids), setoresDe(ids)]);
  return linhas.map((l) => {
    const status = statusValido(l.status);
    return {
      id: l.id, colaborador: nomes.get(l.usuario_id) || "Profissional", setor: setores.get(l.usuario_id) ?? null,
      gestor: l.gestor_nome ? limparNome(l.gestor_nome) : null, inicio: l.inicio, termino: l.termino, dias: l.dias,
      criadaEm: l.created_at, respondidaEm: l.respondido_em, status,
      diasEspera: diasDeEspera(l.created_at, status === "pendente_gestor" ? null : l.respondido_em, agora),
    };
  });
}

/** Departamento do colaborador, para o texto do e-mail à Gestão de Pessoas. */
export async function dadosColaborador(usuarioId: string): Promise<{ nome: string; setor: string | null }> {
  const [nomes, setores] = await Promise.all([nomesDe([usuarioId]), setoresDe([usuarioId])]);
  return { nome: nomes.get(usuarioId) || "Profissional", setor: setores.get(usuarioId) ?? null };
}
