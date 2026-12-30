import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DetalheNC, PendenciaNC } from "@/lib/pendencias.rules";

const { detalhes } = vi.hoisted(() => ({ detalhes: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (opts: unknown) => opts }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/useAuth", () => ({ useCurrentUser: () => ({ data: { id: "u1" } }) }));
vi.mock("@/lib/pendencias.functions", () => ({ minhasPendencias: vi.fn(), detalhesNC: detalhes }));
vi.mock("@/lib/pendencias-pessoas.functions", () => ({ minhasPendenciasPessoas: vi.fn() }));
vi.mock("@/lib/ferias-solicitacoes-query", () => ({ pendenciasFeriasQuery: { queryKey: ["ferias"] } }));
vi.mock("@/components/ferias-aprovacao", () => ({ SolicitacoesParaAprovar: () => null }));

import { ListaNC } from "@/routes/_authenticated/pendencias";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const item = (id: string, nc: string, extra: Partial<PendenciaNC> = {}): PendenciaNC => ({
  id, nc, ncLookupId: id, status: "Vencido", diasSemResposta: Number(id), responsavel: "Ana", link: `https://example.test/${id}`, ...extra,
});

const ficha = (extra: Partial<DetalheNC> = {}): DetalheNC => ({
  id: "2", numero: "200/26", referenciasInternas: "IA123", responsavelPreenchimento: "Bia", origem: "Externa",
  departamentoResponsavel: "Operação - IA", profissionalResponsavel: "Ana", profissionalForaDoQuadro: "",
  cliente: "Cliente X", reclamacaoCliente: "Sim", tipoFornecedor: "Agente", nomeFornecedor: "TRACOSA",
  detalhamento: "Fato ocorrido", acoesImediatas: "Ação imediata", valorLoss: "R$ 10,00", ajusteFinanceiro: "Não",
  ...extra,
});

function renderLista(itens: PendenciaNC[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ListaNC itens={itens} /></QueryClientProvider>);
}

describe("Lista de NCs com ficha expansível", () => {
  it("abre fechada, expande a ficha na própria linha e mantém o link do SharePoint", async () => {
    detalhes.mockResolvedValue(ficha());
    renderLista([item("1", "100/26"), item("2", "200/26")]);
    expect(screen.queryByText("Identificação e Equipe")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Link para o item/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Expandir ficha da NC 200/26" }));
    await waitFor(() => expect(screen.getByText("Identificação e Equipe")).toBeInTheDocument());
    expect(screen.getByText("Cliente, Fornecedor e Impacto")).toBeInTheDocument();
    expect(screen.getByText("Ocorrência e Solução")).toBeInTheDocument();
    expect(screen.getByText("IA123")).toBeInTheDocument();
    expect(screen.queryByText("Profissional que não faz mais parte do quadro")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Link para o item/ })).toHaveLength(2);
    expect(detalhes).toHaveBeenCalledWith({ data: { ncLookupId: "2" } });
  });

  it("reordena as colunas com a linha expandida ou fechada", async () => {
    detalhes.mockResolvedValue(ficha({ numero: "100/26" }));
    renderLista([item("1", "100/26", { diasSemResposta: 1 }), item("2", "200/26", { diasSemResposta: 9 })]);
    const ncs = () => screen.getAllByRole("button", { name: /ficha da NC/ }).map((b) => b.closest("tr")?.textContent ?? "");
    expect(ncs()[0]).toContain("100/26");
    fireEvent.click(screen.getByRole("button", { name: "Ordenar NC crescente" }));
    expect(ncs()[0]).toContain("100/26");
    fireEvent.click(screen.getByRole("button", { name: /Ordenar NC/ }));
    expect(ncs()[0]).toContain("200/26");
    fireEvent.click(screen.getByRole("button", { name: "Expandir ficha da NC 200/26" }));
    await waitFor(() => expect(screen.getByText("Identificação e Equipe")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Ordenar NC/ }));
    expect(ncs()[0]).toContain("100/26");
    expect(screen.getByText("Identificação e Equipe")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Link para o item/ })).toHaveLength(2);
  });
});
