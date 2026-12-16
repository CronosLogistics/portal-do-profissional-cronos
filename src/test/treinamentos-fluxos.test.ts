import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chamadaAprovacaoCadastro,
  chamadaAtualizarAgendamento,
  chamadaConfirmacaoVideo,
  chamadaPresenca,
  mensagemFalhaFluxo,
  urlDoFluxo,
} from "@/lib/treinamentos-fluxos.rules";

const URL_FLUXO =
  "https://default3a0de4f0296243dcb440ed77fd59bd.cd.environment.api.powerplatform.com:443/powerautomate/automations/direct/cu/19/workflows/fd91a61a478949d5ad0845d0263929cf/triggers/manual/paths/invoke?api-version=1";

describe("urlDoFluxo", () => {
  it("aceita o gatilho do Power Platform", () => {
    expect(urlDoFluxo(URL_FLUXO)?.hostname).toBe("default3a0de4f0296243dcb440ed77fd59bd.cd.environment.api.powerplatform.com");
  });

  it("recusa outros destinos para o token não sair do Power Platform", () => {
    expect(urlDoFluxo(undefined)).toBeNull();
    expect(urlDoFluxo("")).toBeNull();
    expect(urlDoFluxo(URL_FLUXO.replace("https:", "http:"))).toBeNull();
    expect(urlDoFluxo("https://evil.example.com/triggers/manual/paths/invoke")).toBeNull();
    expect(urlDoFluxo("https://x.environment.api.powerplatform.com.evil.com/triggers/manual/paths/invoke")).toBeNull();
    expect(urlDoFluxo("https://user:pw@x.environment.api.powerplatform.com/triggers/manual/paths/invoke")).toBeNull();
    expect(urlDoFluxo("https://x.environment.api.powerplatform.com/outra/rota")).toBeNull();
  });
});

describe("corpos das chamadas", () => {
  it("aprovação do cadastro leva o ID do item e quem decidiu no cabeçalho", () => {
    expect(chamadaAprovacaoCadastro("123", " GP@CronosLogistics.com.br ")).toEqual({
      fluxo: "aprovacaoCadastro",
      corpo: { entity: { ID: 123 } },
      cabecalhos: { "x-ms-user-email": "gp@cronoslogistics.com.br" },
    });
  });

  it("atualizar agendamento leva só o ID da lista 02", () => {
    expect(chamadaAtualizarAgendamento("87")).toEqual({ fluxo: "atualizarAgendamento", corpo: { entity: { ID: 87 } } });
  });

  it("recusa IDs provisórios do portal", () => {
    expect(() => chamadaAtualizarAgendamento("agd-123")).toThrow("O agendamento ainda não existe no SharePoint.");
    expect(() => chamadaPresenca({ acao: "assinar", anexoId: "", email: "a@cronoslogistics.com.br" })).toThrow();
  });

  it("vídeo aula responde Sim ou Não e o título é opcional", () => {
    expect(chamadaConfirmacaoVideo({ email: "Fulano@cronoslogistics.com.br", agendamentoId: "87", assistiu: true, treinamento: " Título " }).corpo).toEqual({
      email: "fulano@cronoslogistics.com.br",
      agendamentoId: 87,
      resposta: "Sim",
      treinamento: "Título",
    });
    expect(chamadaConfirmacaoVideo({ email: "fulano@cronoslogistics.com.br", agendamentoId: "87", assistiu: false }).corpo).toEqual({
      email: "fulano@cronoslogistics.com.br",
      agendamentoId: 87,
      resposta: "Não",
    });
  });

  it("presença: enviar e concluir levam participaram e faltaram; assinar e finalizar não", () => {
    expect(chamadaPresenca({ acao: "enviar_assinatura", anexoId: "151", email: "resp@cronoslogistics.com.br", participaram: ["1188", "1189"], faltaram: ["1190"] }).corpo).toEqual({
      acao: "enviar_assinatura",
      anexoId: 151,
      email: "resp@cronoslogistics.com.br",
      participaram: [1188, 1189],
      faltaram: [1190],
    });
    expect(chamadaPresenca({ acao: "assinar", anexoId: "151", email: "part@cronoslogistics.com.br" }).corpo).toEqual({ acao: "assinar", anexoId: 151, email: "part@cronoslogistics.com.br" });
    expect(chamadaPresenca({ acao: "finalizar", anexoId: "151", email: "gp@cronoslogistics.com.br" }).corpo).toEqual({ acao: "finalizar", anexoId: 151, email: "gp@cronoslogistics.com.br" });
  });

  it("a mesma pessoa não pode estar em participaram e faltaram", () => {
    expect(() => chamadaPresenca({ acao: "concluir_conferencia", anexoId: "151", email: "resp@cronoslogistics.com.br", participaram: ["1"], faltaram: ["1"] })).toThrow();
  });

  it("mensagens de falha orientam a pessoa", () => {
    expect(mensagemFalhaFluxo("presencaTurma", 401)).toContain("Avise a TI");
    expect(mensagemFalhaFluxo("presencaTurma", null)).toContain("não respondeu");
    expect(mensagemFalhaFluxo("presencaTurma", 500)).toContain("(500)");
  });
});

describe("chamarFluxo", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("AZURE_TENANT_ID", "tenant");
    vi.stubEnv("AZURE_CLIENT_ID", "cliente");
    vi.stubEnv("AZURE_CLIENT_SECRET", "segredo");
    vi.stubEnv("TREINAMENTOS_FLUXO_PRESENCA_TURMA_URL", URL_FLUXO);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const tokenOk = () => new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });

  it("pede o token com o escopo do Power Automate e envia o POST com JSON", async () => {
    fetchMock.mockResolvedValueOnce(tokenOk()).mockResolvedValueOnce(new Response(null, { status: 202 }));
    const { chamarFluxo } = await import("@/lib/treinamentos-fluxos.server");
    await chamarFluxo(chamadaPresenca({ acao: "assinar", anexoId: "151", email: "part@cronoslogistics.com.br" }));

    const [urlToken, initToken] = fetchMock.mock.calls[0]!;
    expect(urlToken).toBe("https://login.microsoftonline.com/tenant/oauth2/v2.0/token");
    expect(String(initToken.body)).toContain("scope=https%3A%2F%2Fservice.flow.microsoft.com%2F%2F.default");
    expect(String(initToken.body)).toContain("grant_type=client_credentials");

    const [urlFluxo, initFluxo] = fetchMock.mock.calls[1]!;
    expect(String(urlFluxo)).toBe(URL_FLUXO.replace(":443", ""));
    expect(initFluxo.method).toBe("POST");
    expect(initFluxo.headers).toMatchObject({ Authorization: "Bearer tok", "Content-Type": "application/json" });
    expect(JSON.parse(initFluxo.body)).toEqual({ acao: "assinar", anexoId: 151, email: "part@cronoslogistics.com.br" });
  });

  it("renova o token uma vez quando o fluxo responde 401", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenOk())
      .mockResolvedValueOnce(new Response("expirado", { status: 401 }))
      .mockResolvedValueOnce(tokenOk())
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    const { chamarFluxo } = await import("@/lib/treinamentos-fluxos.server");
    await chamarFluxo(chamadaPresenca({ acao: "finalizar", anexoId: "151", email: "gp@cronoslogistics.com.br" }));
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("falha com mensagem clara quando o fluxo recusa ou não está configurado", async () => {
    fetchMock.mockResolvedValueOnce(tokenOk()).mockResolvedValueOnce(new Response("erro", { status: 500 }));
    const { chamarFluxo } = await import("@/lib/treinamentos-fluxos.server");
    await expect(chamarFluxo(chamadaPresenca({ acao: "finalizar", anexoId: "151", email: "gp@cronoslogistics.com.br" }))).rejects.toThrow("(500)");
    await expect(chamarFluxo(chamadaAtualizarAgendamento("87"))).rejects.toThrow("não está configurado");
  });
});
