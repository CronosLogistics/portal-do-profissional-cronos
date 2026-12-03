type Vinculo = {
  usuario_id: string;
  perfis: { departamento_sp_id: string | null; nivel_departamento: string | null } | null;
};
type Pessoa = { id: string; full_name: string | null; is_active: boolean | null };
type Relacao = { departamento_id: string; lider_id: string };

/** Resolve o gestor do perfil consultado, nunca pelo nível de quem está consultando. */
export function selecionarPessoaGestora<T extends Pessoa>(userId: string, relacoes: Relacao[], vinculos: Vinculo[], pessoas: T[]): T | null {
  const nivel = (id: string, departamento: string) => vinculos.find(v =>
    v.usuario_id === id && v.perfis?.departamento_sp_id === departamento,
  )?.perfis?.nivel_departamento;
  const candidatos = relacoes.flatMap(relacao => {
    const pessoa = pessoas.find(p => p.id === relacao.lider_id && p.id !== userId && p.is_active && p.full_name?.trim());
    if (!pessoa) return [];
    const nivelProfissional = nivel(userId, relacao.departamento_id);
    const ordem = nivelProfissional === "coordenador" || nivelProfissional === "lider"
      ? ["lider"]
      : nivelProfissional === "supervisor" ? ["coordenador", "lider"] : ["coordenador", "supervisor", "lider"];
    const prioridade = ordem.indexOf(nivel(relacao.lider_id, relacao.departamento_id) ?? "");
    return prioridade < 0 ? [] : [{ pessoa, prioridade }];
  });
  return candidatos.sort((a, b) => a.prioridade - b.prioridade)[0]?.pessoa ?? null;
}

export function selecionarGestorPerfil(userId: string, relacoes: Relacao[], vinculos: Vinculo[], pessoas: Pessoa[]): string | null {
  const nome = selecionarPessoaGestora(userId, relacoes, vinculos, pessoas)?.full_name;
  return nome ? nome.replace(/\s*-\s*Cronos Logistics$/i, "").trim() : null;
}
type RelacaoLiderado = Relacao & { liderado_id: string };
/** Níveis que acompanham as férias da equipe; o Líder Direto fica de fora. */
export const NIVEIS_FERIAS_LIDERADOS = ["coordenador", "supervisor"] as const;

/** Inverso de selecionarPessoaGestora: pessoas ativas cujo gestor do perfil é `gestorId`, quando ele ocupa um dos níveis no setor. */
export function lideradosDoGestor<T extends Pessoa>(gestorId: string, relacoes: RelacaoLiderado[], vinculos: Vinculo[], pessoas: T[], niveis: readonly string[] = NIVEIS_FERIAS_LIDERADOS): T[] {
  const nivelGestor = (departamento: string) => vinculos.find(v =>
    v.usuario_id === gestorId && v.perfis?.departamento_sp_id === departamento,
  )?.perfis?.nivel_departamento ?? "";
  return pessoas.filter(p => {
    if (p.id === gestorId || !p.is_active) return false;
    const proprias = relacoes.filter(r => r.liderado_id === p.id);
    if (!proprias.some(r => r.lider_id === gestorId && niveis.includes(nivelGestor(r.departamento_id)))) return false;
    return selecionarPessoaGestora(p.id, proprias, vinculos, pessoas)?.id === gestorId;
  });
}
