import { describe, expect, it } from "vitest";
import type { BatidaConsultaPonto } from "@/lib/ponto-consulta.rules";
import {
  ordenarBatidasPonto,
  paginarBatidasPonto,
  proximaOrdenacaoPonto,
} from "@/lib/ponto-consulta-tabela.rules";

function batida(
  over: Partial<BatidaConsultaPonto> & Pick<BatidaConsultaPonto, "date">,
): BatidaConsultaPonto {
  return {
    id: over.id ?? over.date,
    nome: over.nome ?? "Ana",
    status: over.status ?? "APPROVED",
    date: over.date,
    entradaIso: over.entradaIso ?? null,
    saidaIso: over.saidaIso ?? null,
  };
}

const registros = [
  batida({
    id: "1",
    date: "2026-12-10",
    entradaIso: "2026-12-10T10:31:00.000Z",
    saidaIso: "2026-12-10T15:00:00.000Z",
    status: "PENDING",
    nome: "Bruno",
  }),
  batida({
    id: "2",
    date: "2026-12-14",
    entradaIso: "2026-12-14T10:01:00.000Z",
    saidaIso: null,
    status: "APPROVED",
    nome: "Ana",
  }),
  batida({
    id: "3",
    date: "2026-12-11",
    entradaIso: "2026-12-11T16:30:00.000Z",
    saidaIso: "2026-12-11T20:37:00.000Z",
    status: "APPROVED",
    nome: "Carla",
  }),
];

describe("ponto-consulta-tabela.rules", () => {
  it("alterna crescente e decrescente na mesma coluna", () => {
    expect(proximaOrdenacaoPonto(null, "data")).toEqual({ coluna: "data", direcao: "crescente" });
    expect(proximaOrdenacaoPonto({ coluna: "data", direcao: "crescente" }, "data")).toEqual({
      coluna: "data",
      direcao: "decrescente",
    });
    expect(proximaOrdenacaoPonto({ coluna: "data", direcao: "decrescente" }, "nome")).toEqual({
      coluna: "nome",
      direcao: "crescente",
    });
  });

  it("ordena data, horário, status e nome nos dois sentidos", () => {
    expect(
      ordenarBatidasPonto(registros, { coluna: "data", direcao: "crescente" }).map((b) => b.id),
    ).toEqual(["1", "3", "2"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "data", direcao: "decrescente" }).map((b) => b.id),
    ).toEqual(["2", "3", "1"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "entrada", direcao: "crescente" }).map((b) => b.id),
    ).toEqual(["2", "1", "3"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "entrada", direcao: "decrescente" }).map((b) => b.id),
    ).toEqual(["3", "1", "2"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "saida", direcao: "crescente" }).map((b) => b.id),
    ).toEqual(["1", "3", "2"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "saida", direcao: "decrescente" }).map((b) => b.id),
    ).toEqual(["3", "1", "2"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "status", direcao: "crescente" }).map((b) => b.status),
    ).toEqual(["APPROVED", "APPROVED", "PENDING"]);
    expect(
      ordenarBatidasPonto(registros, { coluna: "nome", direcao: "decrescente" }).map((b) => b.nome),
    ).toEqual(["Carla", "Bruno", "Ana"]);
  });

  it("pagina os registros e mantém a última página dentro do total", () => {
    const muitos = Array.from({ length: 19 }, (_, i) =>
      batida({ id: String(i + 1), date: "2026-12-14" }),
    );
    const primeira = paginarBatidasPonto(muitos, 1);
    expect(primeira.itens).toHaveLength(10);
    expect(primeira.totalPaginas).toBe(2);
    const segunda = paginarBatidasPonto(muitos, 2);
    expect(segunda.itens).toHaveLength(9);
    expect(paginarBatidasPonto(muitos, 9).pagina).toBe(2);
  });
});
