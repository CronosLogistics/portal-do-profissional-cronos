/**
 * Catálogo fixo de permissões do portal. Deve espelhar a lista validada no banco
 * (perfil_permissoes.permissao). Módulo novo com controle = nova permissão aqui e no banco.
 */
export const PERMISSOES = [
  { codigo: "admin.usuarios", nome: "Gerenciar usuários", descricao: "Ver a aba Usuários, adicionar e remover perfis das pessoas e sincronizar com o Microsoft 365." },
  { codigo: "admin.perfis", nome: "Gerenciar perfis", descricao: "Criar, renomear e desativar perfis e marcar as permissões de cada um." },
  { codigo: "avisos.publicar", nome: "Publicar avisos", descricao: "Criar avisos em nome dos perfis de que a pessoa faz parte." },
  { codigo: "avisos.gerenciar", nome: "Gerenciar avisos", descricao: "Não libera avisos de outras pessoas: cada um vê e edita só os próprios avisos, e apenas Administradores veem e editam os de todos." },
  { codigo: "avisos.confirmacao", nome: "Permitir avisos com confirmações de leitura", descricao: "Enviar avisos de leitura obrigatória e acompanhar quem confirmou ou não confirmou ciência." },
  { codigo: "avisos.interacao", nome: "Permitir interação em avisos", descricao: "Criar avisos com comentários, reações e GIFs. Liberada para Administradores, individualmente por pessoa (essas liberações não aparecem nesta tela) ou pela opção \"Permitir interação em avisos\" da lista Departamentos do SharePoint." },
  { codigo: "avisos.insider", nome: "Publicar o Cronos Insider", descricao: "Sozinha não libera a montagem do Cronos Insider: criar, editar e publicar é só para administradores e Gestão de Pessoas." },
  { codigo: "conteudo.editar", nome: "Editar conteúdos", descricao: "Cadastrar benefícios, parceiros, recompensas e textos do portal." },
  { codigo: "documentos.gerenciar", nome: "Gerenciar documentos", descricao: "Incluir, editar e remover links na página Documentos." },
  { codigo: "formularios.gerenciar", nome: "Gerenciar formulários", descricao: "Gerenciar links, criar questionários internos e consultar resultados respeitando o anonimato." },
  { codigo: "pendencias.liderados", nome: "Visualizar pendências dos liderados", descricao: "Consultar pendências dos níveis abaixo na hierarquia do departamento, conforme o SharePoint." },
  { codigo: "ponto.liderados", nome: "Consultar ponto dos liderados", descricao: "Consultar registros de ponto dos liderados da própria hierarquia, conforme o SharePoint. Não concede o controle de ponto de outros departamentos." },
] as const;

/** "acessos.relatorios" is derived (admins, individual grants, Gestão de Pessoas/Qualidade departments), not assignable to profiles. */
export type Permissao = (typeof PERMISSOES)[number]["codigo"] | "acessos.relatorios";

export type PerfilAtribuido = { id: string; nome: string; ativo: boolean; sistema: boolean; permissoes: string[] };

/** Soma as permissões dos perfis ativos; profissional inativo não tem nenhuma; perfil de sistema tem todas. */
export function permissoesEfetivas(usuarioAtivo: boolean, perfis: PerfilAtribuido[]): Permissao[] {
  if (!usuarioAtivo) return [];
  const set = new Set<string>();
  for (const p of perfis) {
    if (!p.ativo) continue;
    if (p.sistema) PERMISSOES.forEach((c) => set.add(c.codigo));
    else p.permissoes.filter((c) => !c.startsWith("admin.")).forEach((c) => set.add(c));
  }
  return PERMISSOES.map((c) => c.codigo).filter((c) => set.has(c));
}

/** Perfil sem membros e sem avisos pode ser excluído; os demais só desativados. */
export function podeExcluirPerfil(p: { sistema: boolean; membros: number; avisos?: number }) {
  return !p.sistema && p.membros === 0 && (p.avisos ?? 0) === 0;
}
