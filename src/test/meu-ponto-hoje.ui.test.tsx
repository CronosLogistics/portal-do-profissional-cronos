import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResultadoMeuPonto } from "@/lib/ponto-proprio.rules";

const consultarMeuPonto = vi.fn();

vi.mock("@/lib/ponto-proprio.functions", () => ({
  consultarMeuPonto: (...args: unknown[]) => consultarMeuPonto(...args),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children?: React.ReactNode;
    className?: string;
    "aria-label"?: string;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { MeuPontoHoje } from "@/components/portal/MeuPontoHoje";

afterEach(() => {
  cleanup();
  consultarMeuPonto.mockReset();
});

function resultado(over: Partial<ResultadoMeuPonto> = {}): ResultadoMeuPonto {
  return {
    data: "2026-12-14",
    elegivel: true,
    motivoInelegibilidade: null,
    mensagemInelegibilidade: null,
    situacao: "em_andamento",
    primeiraEntradaIso: "2026-12-14T10:01:00.000Z",
    ultimaBatidaIso: "2026-12-14T10:01:00.000Z",
    previstoSaidaIso: "2026-12-14T21:00:00.000Z",
    previsaoDisponivel: true,
    previstoEntradaIso: "2026-12-14T10:00:00.000Z",
    saidaRealIso: "2026-12-14T21:01:00.000Z",
    saidaRealDisponivel: true,
    motivoSaidaReal: null,
    motivoPrevisao: null,
    codigoPrevisao: null,
    tempoRestanteMs: 3 * 3_600_000 + 23 * 60_000,
    horasTrabalhadasMs: 4 * 3_600_000,
    horasParciais: true,
    horasDefinitivas: false,
    jornadaNoturna: false,
    jornadaPrevistaMs: 8 * 3_600_000,
    folga: false,
    feriado: false,
    batidas: [
      {
        id: "1",
        nome: "Ana",
        status: "APPROVED",
        date: "2026-12-14",
        entradaIso: "2026-12-14T10:01:00.000Z",
        saidaIso: null,
        ajuste: false,
        tipoEntrada: "entrada",
        tipoSaida: "aberto",
      },
    ],
    avisos: [],
    erro: null,
    ...over,
  };
}

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MeuPontoHoje />
    </QueryClientProvider>,
  );
}

describe("Meu ponto hoje", () => {
  it("mostra o skeleton enquanto carrega", () => {
    consultarMeuPonto.mockReturnValue(new Promise(() => undefined));
    renderCard();
    expect(screen.getByLabelText("Carregando meu ponto hoje")).toBeInTheDocument();
  });

  it("mostra expediente em andamento com tempo restante e progresso", async () => {
    consultarMeuPonto.mockResolvedValue(resultado());
    renderCard();
    expect(await screen.findByText("Expediente em andamento")).toBeInTheDocument();
    expect(screen.getByText("Tempo restante")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow");
    expect(screen.getByText("07:01 · Entrada ✓")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver detalhes do meu ponto" })).toHaveAttribute("href", "/ponto");
  });

  it("mostra ausência de batida e a jornada prevista", async () => {
    consultarMeuPonto.mockResolvedValue(
      resultado({
        situacao: "nao_iniciado",
        primeiraEntradaIso: null,
        ultimaBatidaIso: null,
        batidas: [],
        horasTrabalhadasMs: null,
        horasParciais: false,
      }),
    );
    renderCard();
    expect(await screen.findByText("Nenhuma batida registrada hoje")).toBeInTheDocument();
    expect(screen.getByText("Jornada prevista: 8h 00min")).toBeInTheDocument();
  });

  it("pausa o tempo restante durante o intervalo", async () => {
    consultarMeuPonto.mockResolvedValue(
      resultado({
        situacao: "em_intervalo",
        tempoRestanteMs: 2 * 3_600_000,
        horasParciais: false,
        batidas: [
          {
            id: "1",
            nome: "Ana",
            status: "APPROVED",
            date: "2026-12-14",
            entradaIso: "2026-12-14T10:01:00.000Z",
            saidaIso: "2026-12-14T15:00:00.000Z",
            ajuste: false,
            tipoEntrada: "entrada",
            tipoSaida: "saida_intervalo",
          },
        ],
      }),
    );
    renderCard();
    expect(await screen.findByText("Em intervalo")).toBeInTheDocument();
    expect(screen.getByText("2h 00min")).toBeInTheDocument();
  });

  it("troca o destaque pelo total trabalhado quando o expediente encerra", async () => {
    consultarMeuPonto.mockResolvedValue(
      resultado({
        situacao: "encerrado",
        horasTrabalhadasMs: 8 * 3_600_000,
        horasParciais: false,
        horasDefinitivas: true,
        tempoRestanteMs: 0,
      }),
    );
    renderCard();
    expect(await screen.findByText("Expediente encerrado")).toBeInTheDocument();
    expect(screen.getByText("Total trabalhado hoje")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("avisa batida pendente com link para pendências", async () => {
    consultarMeuPonto.mockResolvedValue(
      resultado({
        batidas: [
          {
            id: "1",
            nome: "Ana",
            status: "PENDING",
            date: "2026-12-14",
            entradaIso: "2026-12-14T10:01:00.000Z",
            saidaIso: null,
            ajuste: false,
            tipoEntrada: "entrada",
            tipoSaida: "aberto",
          },
        ],
      }),
    );
    renderCard();
    expect(await screen.findByRole("link", { name: "Ver em Pendências" })).toHaveAttribute(
      "href",
      "/pendencias",
    );
  });

  it("mantém o erro no card e permite tentar novamente", async () => {
    consultarMeuPonto.mockRejectedValueOnce(new Error("falha"));
    consultarMeuPonto.mockResolvedValueOnce(resultado());
    renderCard();
    expect(await screen.findByText("Não foi possível carregar o ponto de hoje.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => {
      expect(screen.getByText("Expediente em andamento")).toBeInTheDocument();
    });
  });
});
