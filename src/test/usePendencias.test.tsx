import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { consultar } = vi.hoisted(() => ({ consultar: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: consultar }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/pendencias.functions", () => ({ minhasPendencias: vi.fn() }));
vi.mock("@/lib/pendencias-pessoas.functions", () => ({ minhasPendenciasPessoas: vi.fn() }));
vi.mock("@/lib/ferias-solicitacoes-query", () => ({ pendenciasFeriasQuery: { queryKey: ["ferias-pendencias-gestor"] } }));

import { useTotalPendencias } from "@/hooks/usePendencias";
import { LISTAS_PESSOAS } from "@/lib/pendencias-pessoas.rules";

function verificar(qualidade: unknown, pessoas: unknown, ferias: unknown, esperado: number) {
  consultar.mockImplementation(({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "pendencias" ? qualidade : queryKey[0] === "pendencias-pessoas" ? pessoas : ferias,
    isLoading: false, isFetched: true, isError: false,
  }));
  const { result, unmount } = renderHook(() => useTotalPendencias("profissional"));
  expect(result.current.total).toBe(esperado);
  unmount();
}

describe("Contador pessoal com dados incompletos", () => {
  beforeEach(() => vi.clearAllMocks());
  it("não lança erro antes de receber dados", () => verificar(undefined, undefined, undefined, 0));
  it("aceita listas ausentes em respostas antigas", () => verificar({ proprias: {} }, {}, [], 0));
  it.each(["analiseNC", "analiseNCMaior", "planoAcao", "analiseSM", "planoAcaoSM", "nps", "revisoes", "loss"])(
    "conta %s mesmo sem as outras listas", campo => verificar({ proprias: { [campo]: [{}] } }, {}, undefined, 1),
  );
  it("aceita listas nulas", () => verificar({ proprias: { analiseNC: null } }, { listas: null }, null, 0));
  it("soma apenas itens próprios, de pessoas e férias", () => {
    const tipo = Object.keys(LISTAS_PESSOAS)[0]!;
    verificar({ proprias: { analiseNC: [{}], loss: [{}, {}] }, liderados: { analiseNC: [{}, {}, {}] } }, { listas: { [tipo]: [{}] }, liderados: { [tipo]: [{}, {}] } }, [{}], 5);
  });
});