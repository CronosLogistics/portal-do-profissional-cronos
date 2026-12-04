/**
 * As telas de Treinamentos leem as listas do SharePoint. Troque para `true` só para sinalizar um ambiente que
 * esteja usando o cenário de demonstração de `treinamentos-fonte-mock.ts`.
 */
export const TREINAMENTOS_EM_DEMONSTRACAO = false;

export function AvisoDemonstracao() {
  if (!TREINAMENTOS_EM_DEMONSTRACAO) return null;
  return (
    <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
      Módulo em implantação: pendências, agenda, histórico, catálogo, avaliações, cadastros, agendamentos e listas de participantes usam dados de demonstração até a conexão com o SharePoint.
    </p>
  );
}
