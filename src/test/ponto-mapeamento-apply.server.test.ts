// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  selects: [] as string[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: mocks.rpc,
    from: (...args: unknown[]) => mocks.from(...args),
  },
}));

import { aplicarCargaPontoNoBanco, reverterCargaPontoNoBanco } from "@/lib/ponto-mapeamento-apply.server";

const CARGA = "11111111-1111-4111-8111-111111111111";

type Thenable<T> = PromiseLike<T> & {
  select: (...a: unknown[]) => Thenable<T>;
  eq: (...a: unknown[]) => Thenable<T>;
  not: (...a: unknown[]) => Thenable<T>;
  order: (...a: unknown[]) => Thenable<T>;
  limit: (...a: unknown[]) => Thenable<T>;
  maybeSingle: () => Promise<T>;
};

function thenable<T>(result: T): Thenable<T> {
  const self = {
    select: (cols?: unknown) => {
      if (typeof cols === "string") mocks.selects.push(cols);
      return self;
    },
    eq: () => self,
    not: () => self,
    order: () => self,
    limit: () => self,
    maybeSingle: async () => result,
    then: (resolve: (v: T) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  } as Thenable<T>;
  return self;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.selects.length = 0;
});

describe("aplicarCargaPontoNoBanco — confirmação de status", () => {
  it("falha com mensagem genérica se o registro sumir após a RPC", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "pronta", modo: "incremental" }, error: null });
      }
      return thenable({ data: null, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(aplicarCargaPontoNoBanco(CARGA)).rejects.toThrow(/não foi possível concluir a operação/i);
  });

  it("falha se o status persistido vier nulo após a RPC", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "pronta", modo: "incremental" }, error: null });
      }
      return thenable({ data: { status: null, modo: "incremental" }, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(aplicarCargaPontoNoBanco(CARGA)).rejects.toThrow(/não foi possível concluir a operação/i);
  });

  it("falha se o status persistido não for aplicada", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "pronta", modo: "incremental" }, error: null });
      }
      return thenable({ data: { status: "pronta", modo: "incremental" }, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(aplicarCargaPontoNoBanco(CARGA)).rejects.toThrow(/aplicação da carga/i);
  });

  it("confirma status aplicada sem fallback e sem tangerino/snapshot na resposta", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "pronta", modo: "incremental" }, error: null });
      }
      return thenable({ data: { status: "aplicada", modo: "incremental" }, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    const out = await aplicarCargaPontoNoBanco(CARGA);
    expect(out).toEqual({ cargaId: CARGA, status: "aplicada", modo: "incremental" });
    expect(JSON.stringify(out)).not.toMatch(/tangerino|snapshot/i);
  });

  it("aceita confirmação jsonb da RPC sem releitura", async () => {
    mocks.from.mockImplementation(() =>
      thenable({ data: { id: CARGA, status: "pronta", modo: "substituicao_total" }, error: null }),
    );
    mocks.rpc.mockResolvedValue({
      data: { status: "aplicada", modo: "substituicao_total", carga_id: CARGA, total_linhas: 146 },
      error: null,
    });

    const out = await aplicarCargaPontoNoBanco(CARGA);
    expect(out).toEqual({ cargaId: CARGA, status: "aplicada", modo: "substituicao_total" });
    // Pré-RPC: carga + contagem (substituicao_total); sem confirmação posterior.
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
});

describe("reverterCargaPontoNoBanco — snapshots e status", () => {
  it("consulta existência de snapshots sem materializar JSON", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "aplicada" }, error: null });
      }
      if (passo === 2 || passo === 3) {
        return thenable({ count: 1, error: null });
      }
      if (passo === 4) {
        return thenable({ data: { id: CARGA }, error: null });
      }
      return thenable({ data: { status: "revertida" }, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    const out = await reverterCargaPontoNoBanco(CARGA);
    expect(out).toEqual({ cargaId: CARGA, status: "revertida" });
    expect(mocks.selects.some((s) => /snapshot_antes|snapshot_depois/.test(s))).toBe(false);
    expect(JSON.stringify(out)).not.toMatch(/tangerino|snapshot/i);
  });

  it("bloqueia reversão quando snapshot está ausente", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "aplicada" }, error: null });
      }
      if (passo === 2 || passo === 3) {
        return thenable({ count: 0, error: null });
      }
      return thenable({ data: { id: CARGA }, error: null });
    });

    await expect(reverterCargaPontoNoBanco(CARGA)).rejects.toThrow(/snapshot/i);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("falha se o status persistido vier nulo após a RPC de reversão", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "aplicada" }, error: null });
      }
      if (passo === 2 || passo === 3) {
        return thenable({ count: 1, error: null });
      }
      if (passo === 4) {
        return thenable({ data: { id: CARGA }, error: null });
      }
      return thenable({ data: { status: null }, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(reverterCargaPontoNoBanco(CARGA)).rejects.toThrow(/não foi possível concluir a operação/i);
  });

  it("falha se o registro sumir após a RPC de reversão", async () => {
    let passo = 0;
    mocks.from.mockImplementation(() => {
      passo += 1;
      if (passo === 1) {
        return thenable({ data: { id: CARGA, status: "aplicada" }, error: null });
      }
      if (passo === 2 || passo === 3) {
        return thenable({ count: 1, error: null });
      }
      if (passo === 4) {
        return thenable({ data: { id: CARGA }, error: null });
      }
      return thenable({ data: null, error: null });
    });
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await expect(reverterCargaPontoNoBanco(CARGA)).rejects.toThrow(/não foi possível concluir a operação/i);
  });
});
