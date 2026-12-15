import { supabase } from "@/integrations/supabase/client";
import { criarIdCliente } from "@/lib/client-id";

/** Avisos lidos e gravados pelo navegador; o banco aplica permissões, limpeza do HTML e regras de status. */
export type AvisoRecebido = {
  id: string;
  titulo: string;
  mensagem: string;
  perfil_nome: string;
  publicar_em: string;
  expira_em: string | null;
  editado_em: string | null;
  lido: boolean;
  tipo: TipoAviso;
  exige_confirmacao: boolean;
  importante?: boolean;
  confirmado_em?: string | null;
};

export type TipoAviso = "comum" | "insider" | "compilado" | "mural" | "questionario" | "mencao";

/** Destino ao abrir um item do feed unificado de notificações. */
export function destinoNotificacao(a: { id: string; tipo: TipoAviso; mensagem?: string }): { to: "/mural"; search: { post: string } } | { to: "/formularios-internos"; search: { pesquisa: string } } | { to: "/avisos"; search: { aviso: string } } {
  if (a.tipo === "mencao") {
    // Mention rows carry their target as "aviso:<id>" or "mural:<id>"; opening marks the mention read.
    void import("@/lib/mencoes").then((m) => m.marcarMencaoLida(a.id));
    const [alvo, id = ""] = (a.mensagem ?? "").split(":");
    return alvo === "mural" ? { to: "/mural", search: { post: id } } : { to: "/avisos", search: { aviso: id } };
  }
  if (a.tipo === "mural") return { to: "/mural", search: { post: a.id } };
  if (a.tipo === "questionario") return { to: "/formularios-internos", search: { pesquisa: a.id } };
  return { to: "/avisos", search: { aviso: a.id } };
}

export type DestinatarioAviso = { tipo: "pessoa" | "departamento"; id: string; nome: string };

export type AvisoEnviado = {
  departamentos_ids: string[];
  usuarios_ids?: string[];
  destinatarios?: DestinatarioAviso[];
  id: string;
  titulo: string;
  mensagem: string;
  perfil_id: string;
  perfil_nome: string;
  autor_id: string;
  autor_nome: string;
  publicar_em: string;
  expira_em: string | null;
  editado_em: string | null;
  arquivado_em: string | null;
  lidos: number;
  ativos: number;
  tipo: TipoAviso;
  exige_confirmacao: boolean;
  importante?: boolean;
  confirmado_em?: string | null;
};

export const avisosKey = ["avisos"] as const;
export const POR_PAGINA = 20;

function amigavel(message?: string) {
  const m = message ?? "";
  if (m.includes("row-level security") || m.includes("permission")) return new Error("Você não tem permissão para esta ação.");
  if (m.includes("titulo_check")) return new Error("O título deve ter entre 1 e 120 caracteres.");
  return new Error(m || "Não foi possível concluir a operação.");
}

export async function listarAvisos(soNaoLidos: boolean, limite = POR_PAGINA, deslocamento = 0, obrigatorios = false, avisoId?: string, priorizar = false, importantes = false): Promise<AvisoRecebido[]> {
  const { data, error } = await supabase.rpc("listar_notificacoes_importantes", { _so_nao_lidos: soNaoLidos, _limite: limite, _deslocamento: deslocamento, _so_obrigatorios: obrigatorios, ...(avisoId ? { _aviso_id: avisoId } : {}), _priorizar: priorizar, _so_importantes: importantes });
  if (error) throw amigavel(error.message);
  return (data ?? []) as AvisoRecebido[];
}

export async function contarNaoLidos(): Promise<number> {
  const { data, error } = await supabase.rpc("contar_notificacoes");
  if (error) throw amigavel(error.message);
  return Number(data ?? 0);
}

export async function contarImportantes(): Promise<number> {
  const { data, error } = await supabase.rpc("contar_avisos_importantes");
  if (error) throw amigavel(error.message);
  return Number(data ?? 0);
}

export async function marcarLido(avisoId: string) {
  const { error } = await supabase.from("avisos_leituras").insert({ aviso_id: avisoId });
  if (error && error.code !== "23505") throw amigavel(error.message);
}

export async function marcarTodosLidos() {
  const { error } = await supabase.rpc("marcar_todas_notificacoes_lidas");
  if (error) throw amigavel(error.message);
}

export async function avisosEnviados(): Promise<AvisoEnviado[]> {
  const { data, error } = await supabase.rpc("avisos_enviados_importantes");
  if (error) throw amigavel(error.message);
  return ((data ?? []) as unknown as AvisoEnviado[]).map((a) => ({ ...a, lidos: Number(a.lidos), ativos: Number(a.ativos) }));
}

export async function perfisRemetentes(): Promise<{ id: string; nome: string }[]> {
  const { data, error } = await supabase.rpc("meus_perfis_remetentes");
  if (error) throw amigavel(error.message);
  return data ?? [];
}

export async function departamentosDestinatarios(): Promise<{ id: string; nome: string }[]> {
  const { data, error } = await supabase.rpc("departamentos_destinatarios_avisos");
  if (error) throw amigavel(error.message);
  return data ?? [];
}

export async function destinatariosSelecaoAvisos(busca = ""): Promise<DestinatarioAviso[]> {
  const { data, error } = await supabase.rpc("destinatarios_selecao_avisos", { _busca: busca });
  if (error) throw amigavel(error.message);
  return ((data ?? []) as { tipo: string; id: string; nome: string }[]).map((d) => ({
    tipo: d.tipo === "departamento" ? "departamento" : "pessoa",
    id: d.id,
    nome: d.nome,
  }));
}

export async function resolverDestinatariosAviso(departamentosIds: string[], usuariosIds: string[]): Promise<DestinatarioAviso[]> {
  const { data, error } = await supabase.rpc("resolver_destinatarios_aviso", {
    _departamentos_ids: departamentosIds,
    _usuarios_ids: usuariosIds,
  });
  if (error) throw amigavel(error.message);
  return ((data ?? []) as { tipo: string; id: string; nome: string }[]).map((d) => ({
    tipo: d.tipo === "departamento" ? "departamento" : "pessoa",
    id: d.id,
    nome: d.nome,
  }));
}

export type DadosAviso = {
  perfil_id: string;
  titulo: string;
  mensagem: string;
  publicar_em: string;
  expira_em: string | null;
  tipo?: TipoAviso;
  exige_confirmacao?: boolean;
  importante?: boolean;
  permite_interacao?: boolean;
  departamentos_ids?: string[];
  usuarios_ids?: string[];
};

export async function salvarAviso(dados: DadosAviso, id?: string) {
  const titulo = dados.titulo.trim();
  if (!titulo) throw new Error("Informe o título.");
  if (titulo.length > 120) throw new Error("O título deve ter no máximo 120 caracteres.");
  if (!dados.perfil_id) throw new Error("Escolha o perfil remetente.");
  // Tipo só vale na criação; o banco trava depois e confere a permissão do Insider.
  const { tipo, ...resto } = dados;
  const novoId = id ?? criarIdCliente();
  const { error } = id
    ? await supabase.from("avisos").update({ ...resto, titulo }).eq("id", id)
    : await supabase.from("avisos").insert({ ...resto, titulo, tipo: tipo ?? "comum", id: novoId });
  if (error) throw amigavel(error.message);
  return novoId;
}

export async function arquivarAviso(id: string) {
  const { error } = await supabase.from("avisos").update({ arquivado_em: new Date().toISOString() }).eq("id", id);
  if (error) throw amigavel(error.message);
}

export async function cancelarAviso(id: string) {
  const { error } = await supabase.from("avisos").delete().eq("id", id);
  if (error) throw amigavel(error.message);
}

export type InsiderVigente = { id: string; titulo: string; mensagem: string; perfil_nome: string; publicar_em: string; editado_em: string | null };

/** Edição do Cronos Insider que está no slide 3 (3 dias, horário de Brasília). */
export async function insiderVigente(): Promise<InsiderVigente | null> {
  const { data, error } = await supabase.rpc("insider_vigente");
  if (error) throw amigavel(error.message);
  return (data?.[0] as InsiderVigente | undefined) ?? null;
}

export type CompiladoVigente = InsiderVigente & { mes_ano: string };

/** Compilado de elogios no slide 4 (um mês a partir da publicação). */
export async function compiladoVigente(): Promise<CompiladoVigente | null> {
  const { data, error } = await supabase.rpc("compilado_vigente");
  if (error) throw amigavel(error.message);
  return (data?.[0] as CompiladoVigente | undefined) ?? null;
}

/** HTML completo do compilado (fora de avisos.mensagem, para manter tabelas e estilos). */
export async function htmlCompilado(avisoId: string): Promise<string | null> {
  const { data, error } = await supabase.from("compilados_elogios").select("html").eq("aviso_id", avisoId).maybeSingle();
  if (error) throw amigavel(error.message);
  return data?.html ?? null;
}

export const EMOJIS_COMPILADO = ["👍", "❤️", "👏", "🎉", "😮"] as const;
export type EmojiCompilado = (typeof EMOJIS_COMPILADO)[number];

export type ComentarioCompilado = {
  id: string;
  texto: string;
  gif_url?: string | null;
  criado_em: string;
  editado_em: string | null;
  usuario_id: string;
  nome: string;
};

export async function avisoPermiteInteracao(id: string) {
  const { data } = await supabase.from("avisos").select("permite_interacao").eq("id", id).maybeSingle();
  return Boolean(data?.permite_interacao);
}

export type ReacaoResumo = { emoji: string; total: number; meu: boolean };

export type InteracoesCompilado = {
  comentarios: ComentarioCompilado[];
  reacoes: ReacaoResumo[];
  minha_reacao: string | null;
};

export async function interacoesCompilado(avisoId: string): Promise<InteracoesCompilado & { disponivel: boolean }> {
  const { data, error } = await supabase.rpc("interacoes_compilado", { _aviso_id: avisoId });
  if (error) throw amigavel(error.message);
  const disponivel = data !== null;
  const raw = (data ?? {}) as Partial<InteracoesCompilado>;
  return {
    disponivel,
    comentarios: (raw.comentarios as ComentarioCompilado[] | undefined) ?? [],
    reacoes: (raw.reacoes as ReacaoResumo[] | undefined) ?? [],
    minha_reacao: raw.minha_reacao ?? null,
  };
}

export async function comentarCompilado(avisoId: string, texto: string, gifUrl: string | null = null) {
  const { error } = await supabase.from("avisos_comentarios").insert({ aviso_id: avisoId, texto: texto.trim(), gif_url: gifUrl });
  if (error) throw amigavel(error.message);
}

export async function apagarComentarioCompilado(id: string) {
  const { error } = await supabase.from("avisos_comentarios").delete().eq("id", id);
  if (error) throw amigavel(error.message);
}

/** Uma reação por pessoa: troca o emoji ou remove se clicar de novo no mesmo. */
export async function reagirCompilado(avisoId: string, emoji: EmojiCompilado, atual: string | null) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error("Sessão expirada.");
  if (atual === emoji) {
    const { error } = await supabase.from("avisos_reacoes").delete().eq("aviso_id", avisoId).eq("usuario_id", uid);
    if (error) throw amigavel(error.message);
    return;
  }
  const { error } = await supabase.from("avisos_reacoes").upsert(
    { aviso_id: avisoId, usuario_id: uid, emoji },
    { onConflict: "aviso_id,usuario_id" },
  );
  if (error) throw amigavel(error.message);
}

export async function confirmarLeitura(avisoId: string) {
  const { data, error } = await supabase.rpc("confirmar_leitura_aviso", { _aviso_id: avisoId });
  if (error) throw amigavel(error.message);
  return data;
}
export type AcompanhamentoAviso = { titulo: string; pessoas: { id: string; nome: string; confirmado_em: string | null }[] };
export async function acompanharAviso(avisoId: string): Promise<AcompanhamentoAviso> {
  const { data, error } = await supabase.rpc("acompanhamento_aviso", { _aviso_id: avisoId });
  if (error) throw amigavel(error.message);
  return data as unknown as AcompanhamentoAviso;
}
