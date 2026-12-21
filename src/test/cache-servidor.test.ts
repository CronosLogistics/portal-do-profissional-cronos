import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheCompartilhado } from "@/lib/cache-servidor";

describe("cache compartilhado do servidor", () => {
  afterEach(() => vi.useRealTimers());

  it("reaproveita o resultado dentro do prazo e recarrega depois", async () => {
    vi.useFakeTimers();
    const carregar = vi.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b");
    const ler = cacheCompartilhado(1000, carregar);
    expect(await ler()).toBe("a");
    expect(await ler()).toBe("a");
    vi.advanceTimersByTime(1001);
    expect(await ler()).toBe("b");
    expect(carregar).toHaveBeenCalledTimes(2);
  });

  it("não compartilha a leitura em andamento entre chamadas simultâneas", async () => {
    const concluir: Array<(v: string) => void> = [];
    const carregar = vi.fn(() => new Promise<string>((r) => { concluir.push(r); }));
    const ler = cacheCompartilhado(1000, carregar);
    const chamadas = [ler(), ler(), ler()];
    expect(carregar).toHaveBeenCalledTimes(3);
    concluir.forEach((r, i) => r(`x${i}`));
    expect(await Promise.all(chamadas)).toEqual(["x0", "x1", "x2"]);
    expect(await ler()).toBe("x2");
    expect(carregar).toHaveBeenCalledTimes(3);
  });

  it("não guarda falhas nem resultados recusados", async () => {
    const carregar = vi.fn()
      .mockRejectedValueOnce(new Error("falhou"))
      .mockResolvedValueOnce({ erros: 1 })
      .mockResolvedValueOnce({ erros: 0 });
    const ler = cacheCompartilhado(60_000, carregar, (v: { erros: number }) => v.erros === 0);
    await expect(ler()).rejects.toThrow("falhou");
    expect(await ler()).toEqual({ erros: 1 });
    expect(await ler()).toEqual({ erros: 0 });
    expect(await ler()).toEqual({ erros: 0 });
    expect(carregar).toHaveBeenCalledTimes(3);
  });
});
