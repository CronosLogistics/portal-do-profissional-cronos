import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeuPontoPainel } from "@/components/portal/MeuPontoPainel";
import { deveCarregarEscopoPontoLiderados } from "@/lib/ponto-proprio-acesso";
import type { ResultadoMeuPonto } from "@/lib/ponto-proprio.rules";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function resultado(over: Partial<ResultadoMeuPonto> = {}): ResultadoMeuPonto {
  return {
    data: "2026-03-10",
    elegivel: true,
    motivoInelegibilidade: null,
    mensagemInelegibilidade: null,
    situacao: "em_andamento",
    primeiraEntradaIso: "2026-03-10T11:00:00.000Z",
    ultimaBatidaIso: "2026-03-10T11:00:00.000Z",
    previstoSaidaIso: "2026-03-10T21:00:00.000Z",
    previsaoDisponivel: true,
    previstoEntradaIso: "2026-03-10T11:00:00.000Z",
    saidaRealIso: "2026-03-10T21:00:00.000Z",
    saidaRealDisponivel: true,
    motivoSaidaReal: null,
    motivoPrevisao: null,
    codigoPrevisao: null,
    tempoRestanteMs: 3_600_000,
    horasTrabalhadasMs: 3_600_000,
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
        date: "2026-03-10",
        entradaIso: "2026-03-10T11:00:00.000Z",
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

describe("interface Meu ponto", () => {
  it("usuário sem ponto.liderados ou sem cargo de liderança não carrega escopo de liderados", () => {
    expect(deveCarregarEscopoPontoLiderados(false, true)).toBe(false);
    expect(deveCarregarEscopoPontoLiderados(true, false)).toBe(false);
  });

  it("mostra Meu ponto em andamento sem valores fictícios", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MeuPontoPainel resultado={resultado()} carregando={false} erro={null} />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Expediente em andamento")).toBeInTheDocument();
    expect(screen.getByText("Primeira entrada")).toBeInTheDocument();
    expect(screen.getByText("Saída prevista")).toBeInTheDocument();
    expect(screen.getByText("Saída real")).toBeInTheDocument();
    expect(screen.getByText("Calculado pela saída prevista")).toBeInTheDocument();
    expect(screen.getByText("Horas trabalhadas (parcial)")).toBeInTheDocument();
    expect(screen.queryByText("Ponto dos liderados")).not.toBeInTheDocument();
  });

  it("mostra inelegibilidade sem inventar horários", () => {
    render(
      <MeuPontoPainel
        resultado={resultado({
          elegivel: false,
          situacao: "inelegivel",
          mensagemInelegibilidade: "Você não participa do controle de ponto.",
          primeiraEntradaIso: null,
          batidas: [],
        })}
        carregando={false}
        erro={null}
      />,
    );
    expect(screen.getByText("Você não participa do controle de ponto.")).toBeInTheDocument();
    expect(screen.queryByText("08:00")).not.toBeInTheDocument();
  });

  it("mostra escala indisponível quando a previsão não pôde ser calculada", () => {
    render(
      <MeuPontoPainel
        resultado={resultado({
          previsaoDisponivel: false,
          previstoSaidaIso: null,
          motivoPrevisao: "A escala de trabalho não está disponível.",
        })}
        carregando={false}
        erro={null}
      />,
    );
    expect(screen.getByText("Escala indisponível")).toBeInTheDocument();
  });

  it("não apresenta saída prevista confirmada para data passada", () => {
    render(
      <MeuPontoPainel
        resultado={resultado({
          data: "2026-03-09",
          situacao: "saida_registrada",
          previsaoDisponivel: false,
          previstoSaidaIso: null,
          codigoPrevisao: "escala_historica_indisponivel",
          saidaRealIso: null,
          saidaRealDisponivel: false,
          motivoSaidaReal:
            "A saída real não é calculada para datas passadas, porque a escala histórica não está disponível.",
          motivoPrevisao:
            "As batidas históricas estão disponíveis, mas não há informação suficiente para confirmar a escala vigente naquela data.",
          tempoRestanteMs: null,
          horasParciais: false,
          horasDefinitivas: true,
        })}
        carregando={false}
        erro={null}
      />,
    );
    expect(screen.getByText("Sem escala histórica")).toBeInTheDocument();
    expect(
      screen.getByText(
        "As batidas históricas estão disponíveis, mas não há informação suficiente para confirmar a escala vigente naquela data.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("18:00")).not.toBeInTheDocument();
    expect(screen.queryByText("Escala indisponível")).not.toBeInTheDocument();
  });

  it("explica a previsão indisponível quando os calendários de feriado divergem", () => {
    render(
      <MeuPontoPainel
        resultado={resultado({
          previsaoDisponivel: false,
          previstoSaidaIso: null,
          motivoPrevisao: "Há mais de um calendário de feriados e a data não é uniforme entre eles.",
          avisos: ["Há mais de um calendário de feriados e a data não é uniforme entre eles."],
        })}
        carregando={false}
        erro={null}
      />,
    );
    expect(screen.getByText("Escala indisponível")).toBeInTheDocument();
    expect(
      screen.getByText("Há mais de um calendário de feriados e a data não é uniforme entre eles."),
    ).toBeInTheDocument();
  });

  it("usa o relógio atual quando os dados chegam e limpa o timer ao desmontar", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-10T20:00:00.000Z"));
    const { rerender, unmount } = render(
      <MeuPontoPainel resultado={null} carregando erro={null} />,
    );
    vi.setSystemTime(new Date("2026-03-10T20:02:00.000Z"));
    rerender(<MeuPontoPainel resultado={resultado()} carregando={false} erro={null} />);
    expect(screen.getByText("0h 58min")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText("0h 57min")).toBeInTheDocument();

    unmount();
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
    }).not.toThrow();
  });

  it("usuário com permissão continua podendo ver a seção de liderados na página", async () => {
    const fonte = await import("node:fs").then((fs) =>
      fs.readFileSync(`${process.cwd()}/src/routes/_authenticated/ponto.tsx`, "utf8"),
    );
    expect(fonte).toContain("Meu ponto");
    expect(fonte).toContain("Ponto da equipe");
    expect(fonte).not.toContain("isAdmin");
    expect(fonte).toContain("deveCarregarEscopoPontoLiderados");
    expect(fonte).not.toContain('can("ponto.liderados")) throw redirect');
  });
});
