import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TabelaRegistrosPonto } from "@/components/portal/TabelaRegistrosPonto";
import type { BatidaConsultaPonto } from "@/lib/ponto-consulta.rules";

afterEach(() => cleanup());

function registros(): BatidaConsultaPonto[] {
  return Array.from({ length: 19 }, (_, i) => {
    const dia = 19 - i;
    return {
      id: String(i + 1),
      nome: `Pessoa ${String(i + 1).padStart(2, "0")}`,
      status: i === 0 ? "PENDING" : "APPROVED",
      date: `2026-12-${String(dia).padStart(2, "0")}`,
      entradaIso: `2026-12-${String(dia).padStart(2, "0")}T${String(10 + (i % 3)).padStart(2, "0")}:00:00.000Z`,
      saidaIso: i === 0 ? null : `2026-12-${String(dia).padStart(2, "0")}T15:00:00.000Z`,
    };
  });
}

function linhas(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

describe("tabela de registros de ponto", () => {
  it("mostra 10 registros por página e avança para o restante", () => {
    render(<TabelaRegistrosPonto batidas={registros()} />);

    expect(linhas()).toHaveLength(10);
    expect(screen.getByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(linhas()[0]!).getByText("Pessoa 01")).toBeInTheDocument();
    expect(screen.queryByText("Pessoa 11")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));

    expect(linhas()).toHaveLength(9);
    expect(screen.getByText("Página 2 de 2")).toBeInTheDocument();
    expect(screen.getByText("Pessoa 11")).toBeInTheDocument();
    expect(screen.queryByText("Pessoa 01")).not.toBeInTheDocument();
  });

  it("alterna a ordenação de cada coluna e volta à primeira página", () => {
    render(<TabelaRegistrosPonto batidas={registros()} />);
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(screen.getByText("Página 2 de 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Data crescente" }));
    expect(screen.getByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(linhas()[0]!).getByText("01/12/2026")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Data/ })).toHaveAttribute("aria-sort", "ascending");

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Data decrescente" }));
    expect(within(linhas()[0]!).getByText("19/12/2026")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Data/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Entrada crescente" }));
    expect(within(linhas()[0]!).getByText("07:00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Saída crescente" }));
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(screen.getByText("Página 2 de 2")).toBeInTheDocument();
    expect(within(linhas()[8]!).getByText("Pessoa 01")).toBeInTheDocument();
    expect(within(linhas()[8]!).getByText("—")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Status crescente" }));
    expect(within(linhas()[0]!).getByText("Aprovado")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ordenar Nome crescente" }));
    expect(within(linhas()[0]!).getByText("Pessoa 01")).toBeInTheDocument();
  });
});
