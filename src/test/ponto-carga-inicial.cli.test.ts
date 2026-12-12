import { describe, expect, it, vi } from "vitest";
import {
  CONFIRMA_APLICAR_CARGA,
  CONFIRMA_GRAVAR_STAGING,
  CONFIRMA_MARCAR_PRONTA,
  MSG_DESTINO_LOCAL_UNSUPPORTED,
  executarAplicarCargaPonto,
  executarCancelarCargaPonto,
  executarCargaInicialPonto,
  executarConsultarCargaPonto,
  formatarPreviewCarga,
  modoIdsPadrao,
  parseArgsCargaInicial,
  redigirParaLog,
  resolverAuthUrl,
  resolverPortalUrl,
  type IoCargaPonto,
  type PontoCargaPortalClient,
} from "@/lib/ponto-carga-inicial.cli";
import type { PreviewImportacaoPonto } from "@/lib/ponto-mapeamento-importacao.rules";
import {
  arquivoEhPontoMapeamentoFunctions,
  idServerFnPontoCarga,
  idServerFnPontoCargaDev,
} from "@/lib/ponto-carga-inicial.ids";
import {
  aquecerServerFnsPontoDev,
  criarClientePortalCargaPonto,
} from "@/lib/ponto-carga-inicial.portal";
import {
  autenticarViaEntraLoopback,
  extrairTokensOAuth,
  montarUrlBrokerOAuth,
  parseParamsOAuth,
  verificarPortalAlcancavel,
} from "@/lib/ponto-carga-inicial.oauth";

const PORTAL_HOSPEDADO = "https://portaldoprofissionalcronos.com";

const previewOk = (): PreviewImportacaoPonto => ({
  podeAplicar: true,
  total: 150,
  ok: 150,
  avisos: 0,
  erros: 0,
  participantes: 104,
  naoParticipantes: 46,
  participantesComId: 104,
  emailsAusentesNasRelacoes: [],
  emailsSemCorrespondenciaSharePoint: [],
  emailsValidosSemRelacoesHierarquicas: [],
  linhas: [],
});

const previewComErro = (): PreviewImportacaoPonto => ({
  ...previewOk(),
  podeAplicar: false,
  erros: 2,
  ok: 148,
  linhas: [
    {
      linhaNumero: 3,
      email: "x@cronos.test",
      sharepointItemId: "1",
      nome: null,
      departamento: null,
      regime: null,
      participaControle: true,
      possuiTangerinoId: false,
      resultado: "erro",
      mensagens: ["Participante sem ID"],
    },
  ],
});

function ioFake(respostas: string[]): IoCargaPonto & { linhas: string[] } {
  const linhas: string[] = [];
  let i = 0;
  return {
    linhas,
    escrever: (l) => {
      linhas.push(l);
    },
    perguntar: async () => respostas[i++] ?? "",
  };
}

function clientFake(parcial: Partial<PontoCargaPortalClient> = {}): PontoCargaPortalClient {
  return {
    autenticarComEntra: vi.fn(async () => undefined),
    validarPlanilha: vi.fn(async () => previewOk()),
    consultarEstadoMapeamento: vi.fn(async () => ({ vazio: true, total: 0 })),
    obterCarga: vi.fn(async () => ({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "pronta" as const,
      modo: "substituicao_total" as const,
      arquivoNome: "mapa.xlsx",
      criadoEm: "2026-01-01T00:00:00Z",
      criadoPor: null,
      totalLinhas: 146,
      ok: 146,
      avisos: 0,
      erros: 0,
      temErros: false,
      participantes: 100,
      naoParticipantes: 46,
      participantesComId: 100,
      relatorio: null,
      linhas: [],
    })),
    gravarStaging: vi.fn(async () => ({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "dry_run" as const,
      totalLinhas: 150,
      temErros: false,
      preview: previewOk(),
    })),
    marcarPronta: vi.fn(async () => ({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "pronta" as const,
    })),
    aplicar: vi.fn(async () => ({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "aplicada" as const,
      modo: "substituicao_total" as const,
    })),
    cancelar: vi.fn(async () => ({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "cancelada" as const,
    })),
    ...parcial,
  };
}

describe("parseArgsCargaInicial", () => {
  it("exige destino producao e reconhece somente-validar", () => {
    const a = parseArgsCargaInicial([
      "--destino",
      "producao",
      "--arquivo",
      "x.xlsx",
      "--somente-validar",
    ]);
    expect(a.destino).toBe("producao");
    expect(a.arquivo).toBe("x.xlsx");
    expect(a.somenteValidar).toBe(true);
  });

  it("reconhece --cancelar-carga", () => {
    const a = parseArgsCargaInicial([
      "--destino",
      "producao",
      "--cancelar-carga",
      "785a6939-9bf5-4307-a843-336cb3a15994",
    ]);
    expect(a.cancelarCarga).toBe("785a6939-9bf5-4307-a843-336cb3a15994");
  });

  it("reconhece --consultar-carga e --aplicar-carga", () => {
    expect(
      parseArgsCargaInicial([
        "--destino",
        "producao",
        "--consultar-carga",
        "3c28f103-32c9-48b5-9c4a-4f8280588359",
      ]).consultarCarga,
    ).toBe("3c28f103-32c9-48b5-9c4a-4f8280588359");
    expect(
      parseArgsCargaInicial([
        "--destino",
        "producao",
        "--aplicar-carga",
        "3c28f103-32c9-48b5-9c4a-4f8280588359",
      ]).aplicarCarga,
    ).toBe("3c28f103-32c9-48b5-9c4a-4f8280588359");
  });

  it("rejeita destino local (Lovable sem SERVICE_ROLE externa)", () => {
    expect(() => parseArgsCargaInicial(["--destino", "local", "--arquivo", "x.xlsx"])).toThrow(
      /SERVICE_ROLE|local não é suportado/i,
    );
    expect(MSG_DESTINO_LOCAL_UNSUPPORTED).toMatch(/Lovable Cloud/);
  });

  it("rejeita --email (senha/e-mail removidos)", () => {
    expect(() => parseArgsCargaInicial(["--destino", "producao", "--email", "a@b.c"])).toThrow(
      /Microsoft Entra/i,
    );
  });
});

describe("resolverPortalUrl / resolverAuthUrl", () => {
  it("produção exige URL explícita https hospedada", () => {
    expect(() => resolverPortalUrl({ destino: "producao", env: {} })).toThrow(/PORTAL_URL_PRODUCAO/);
    expect(
      resolverPortalUrl({
        destino: "producao",
        portalUrlArg: PORTAL_HOSPEDADO,
      }),
    ).toBe(PORTAL_HOSPEDADO);
  });

  it("rejeita destino local e localhost", () => {
    expect(() => resolverPortalUrl({ destino: "local", env: {} })).toThrow(/local não é suportado/i);
    expect(() =>
      resolverPortalUrl({
        destino: "producao",
        portalUrlArg: "http://localhost:8080",
      }),
    ).toThrow(/não pode ser localhost|https/i);
  });

  it("auth URL padrão = portal; rejeita localhost", () => {
    expect(
      resolverAuthUrl({
        destino: "producao",
        portalUrl: PORTAL_HOSPEDADO,
      }),
    ).toBe(PORTAL_HOSPEDADO);
    expect(
      resolverAuthUrl({
        destino: "producao",
        portalUrl: PORTAL_HOSPEDADO,
        authUrlArg: "https://auth.example.com",
      }),
    ).toBe("https://auth.example.com");
    expect(() =>
      resolverAuthUrl({
        destino: "producao",
        portalUrl: PORTAL_HOSPEDADO,
        authUrlArg: "http://localhost:8080",
      }),
    ).toThrow(/não pode ser localhost/i);
  });
});

describe("redigirParaLog", () => {
  it("não revela tokens nem IDs longos numéricos (Tangerino)", () => {
    const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def";
    const texto = redigirParaLog(
      { access_token: token, tangerino_id: "123456789", msg: `Bearer ${token} id=987654321` },
      token,
    );
    expect(texto).not.toContain(token);
    expect(texto).not.toContain("123456789");
    expect(texto).toMatch(/redigido/i);
  });
});

describe("ids e OAuth helpers", () => {
  it("gera id estável de produção e URL do broker Microsoft", () => {
    expect(idServerFnPontoCarga("validarImportacaoPonto_createServerFn_handler")).toBe(
      "ponto-carga-validarImportacaoPonto",
    );
    expect(arquivoEhPontoMapeamentoFunctions("src/lib/ponto-mapeamento.functions.ts")).toBe(true);
    const dev = idServerFnPontoCargaDev("validarImportacaoPonto");
    expect(JSON.parse(Buffer.from(dev!, "base64url").toString("utf8")).export).toBe(
      "validarImportacaoPonto_createServerFn_handler",
    );
    expect(modoIdsPadrao("producao")).toBe("estavel");

    const url = montarUrlBrokerOAuth(
      PORTAL_HOSPEDADO,
      "http://127.0.0.1:9999/iframe-oauth/callback",
      "abc123",
    );
    expect(url).toContain("/~oauth/initiate");
    expect(url).toContain("provider=microsoft");
    expect(url).toContain("state=abc123");
  });

  it("parseia tokens de query/hash e valida state", () => {
    const state = "estado-seguro";
    const deHash = parseParamsOAuth(`#access_token=tok-jwt&refresh_token=r&state=${state}`);
    expect(extrairTokensOAuth(deHash, state).access_token).toBe("tok-jwt");
    expect(() =>
      extrairTokensOAuth(parseParamsOAuth("?access_token=x&state=outro"), state),
    ).toThrow(/State OAuth inválido/);
    expect(() =>
      extrairTokensOAuth(parseParamsOAuth("?error=access_denied&error_description=Negado"), state),
    ).toThrow(/Negado/);
  });

  it("avisa quando a URL de auth está inacessível", async () => {
    await expect(
      verificarPortalAlcancavel("http://127.0.0.1:1", async () => {
        throw new Error("ECONNREFUSED");
      }),
    ).rejects.toThrow(/URL inacessível|~oauth\/initiate|Lovable/i);
  });

  it("loopback captura access_token sem abrir browser real e sem persistir refresh", async () => {
    const fetchOriginal = globalThis.fetch.bind(globalThis);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const href = String(input);
      if (href.startsWith("https://portal-auth.test")) {
        return new Response("ok", { status: 200 });
      }
      return fetchOriginal(input as RequestInfo, init);
    });
    try {
      const tokens = await autenticarViaEntraLoopback({
        authUrl: "https://portal-auth.test",
        timeoutMs: 5000,
        abrirBrowser: async (brokerUrl) => {
          const u = new URL(brokerUrl);
          const redirect = u.searchParams.get("redirect_uri");
          const state = u.searchParams.get("state");
          expect(redirect).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/iframe-oauth\/callback$/);
          expect(u.searchParams.get("provider")).toBe("microsoft");
          await fetchOriginal(
            `${redirect}?access_token=jwt-loopback&refresh_token=nao-deve-voltar&state=${state}`,
          );
        },
      });
      expect(tokens.access_token).toBe("jwt-loopback");
      expect(tokens.refresh_token).toBeUndefined();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("executarCargaInicialPonto", () => {
  const arquivo = new File([new Uint8Array([1, 2, 3])], "relacao.xlsx");
  const base = {
    destino: "producao" as const,
    portalUrl: PORTAL_HOSPEDADO,
    authUrl: PORTAL_HOSPEDADO,
    arquivoPath: "relacao.xlsx",
    arquivo,
  };

  it("valida sem qualquer gravação e sem pedir senha", async () => {
    const client = clientFake();
    const io = ioFake([]);
    const r = await executarCargaInicialPonto({
      ...base,
      somenteValidar: true,
      client,
      io,
    });
    expect(r.preview.total).toBe(150);
    expect(client.autenticarComEntra).toHaveBeenCalledOnce();
    expect(client.gravarStaging).not.toHaveBeenCalled();
    expect(io.linhas.join("\n")).toMatch(/navegador|Microsoft/i);
    expect(io.linhas.join("\n")).not.toMatch(/senha/i);
    expect(io.linhas.join("\n")).toContain("Nenhuma gravação");
  });

  it("bloqueia quando existem erros", async () => {
    const client = clientFake({
      validarPlanilha: vi.fn(async () => previewComErro()),
    });
    await expect(
      executarCargaInicialPonto({
        ...base,
        somenteValidar: false,
        client,
        io: ioFake([]),
      }),
    ).rejects.toThrow(/erros na planilha/i);
    expect(client.gravarStaging).not.toHaveBeenCalled();
  });

  it("bloqueia substituição total quando a tabela não está vazia", async () => {
    const client = clientFake({
      consultarEstadoMapeamento: vi.fn(async () => ({ vazio: false, total: 12 })),
    });
    await expect(
      executarCargaInicialPonto({
        ...base,
        somenteValidar: false,
        client,
        io: ioFake([CONFIRMA_GRAVAR_STAGING]),
      }),
    ).rejects.toThrow(/não está vazia/i);
    expect(client.gravarStaging).not.toHaveBeenCalled();
  });

  it("cancela quando o operador não confirma", async () => {
    const client = clientFake();
    await expect(
      executarCargaInicialPonto({
        ...base,
        somenteValidar: false,
        client,
        io: ioFake(["nao"]),
      }),
    ).rejects.toThrow(/cancelada/i);
    expect(client.gravarStaging).not.toHaveBeenCalled();
  });

  it("falha de autenticação Entra ou falta de permissão administrativa", async () => {
    const client = clientFake({
      autenticarComEntra: vi.fn(async () => {
        throw new Error("Acesso restrito a administradores.");
      }),
    });
    await expect(
      executarCargaInicialPonto({
        ...base,
        somenteValidar: true,
        client,
        io: ioFake([]),
      }),
    ).rejects.toThrow(/autenticação|administrativ/i);
  });

  it("fluxo completo só após as três confirmações", async () => {
    const client = clientFake();
    const io = ioFake([CONFIRMA_GRAVAR_STAGING, CONFIRMA_MARCAR_PRONTA, CONFIRMA_APLICAR_CARGA]);
    const r = await executarCargaInicialPonto({
      ...base,
      somenteValidar: false,
      client,
      io,
    });
    expect(r.aplicada).toBe(true);
    expect(client.autenticarComEntra).toHaveBeenCalledOnce();
    expect(client.gravarStaging).toHaveBeenCalledOnce();
    expect(client.aplicar).toHaveBeenCalledOnce();
  });

  it("formatarPreview não inclui valores de ID Tangerino", () => {
    const texto = formatarPreviewCarga(previewOk());
    expect(texto).not.toMatch(/\b\d{6,}\b/);
  });

  it("cancela carga aberta sem gravar staging/aplicar", async () => {
    const client = clientFake();
    const io = ioFake([]);
    const r = await executarCancelarCargaPonto({
      destino: "producao",
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      cargaId: "785a6939-9bf5-4307-a843-336cb3a15994",
      client,
      io,
    });
    expect(r.status).toBe("cancelada");
    expect(client.cancelar).toHaveBeenCalledWith("785a6939-9bf5-4307-a843-336cb3a15994");
    expect(client.gravarStaging).not.toHaveBeenCalled();
    expect(client.aplicar).not.toHaveBeenCalled();
  });

  it("consulta carga e estado do mapeamento", async () => {
    const client = clientFake({
      consultarEstadoMapeamento: vi.fn(async () => ({ vazio: false, total: 146 })),
      obterCarga: vi.fn(async () => ({
        cargaId: "3c28f103-32c9-48b5-9c4a-4f8280588359",
        status: "aplicada" as const,
        modo: "substituicao_total" as const,
        arquivoNome: "mapa.xlsx",
        criadoEm: "2026-01-01T00:00:00Z",
        criadoPor: null,
        totalLinhas: 146,
        ok: 146,
        avisos: 0,
        erros: 0,
        temErros: false,
        participantes: 100,
        naoParticipantes: 46,
        participantesComId: 100,
        relatorio: null,
        linhas: [],
      })),
    });
    const io = ioFake([]);
    const r = await executarConsultarCargaPonto({
      destino: "producao",
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      cargaId: "3c28f103-32c9-48b5-9c4a-4f8280588359",
      client,
      io,
    });
    expect(r.carga.status).toBe("aplicada");
    expect(r.estado.total).toBe(146);
    expect(client.aplicar).not.toHaveBeenCalled();
  });

  it("reaplica carga pronta com confirmação", async () => {
    const client = clientFake();
    const io = ioFake(["APLICAR-CARGA"]);
    const r = await executarAplicarCargaPonto({
      destino: "producao",
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      cargaId: "3c28f103-32c9-48b5-9c4a-4f8280588359",
      client,
      io,
    });
    expect(r.status).toBe("aplicada");
    expect(client.aplicar).toHaveBeenCalledWith("3c28f103-32c9-48b5-9c4a-4f8280588359");
  });
});

describe("criarClientePortalCargaPonto — Entra + HTTP", () => {
  it("exige autenticação antes das operações", async () => {
    const client = criarClientePortalCargaPonto({
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });
    await expect(client.validarPlanilha(new File([], "a.xlsx"))).rejects.toThrow(/Autentique-se/);
  });

  it("autenticarComEntra envia Bearer e Origin do Portal hospedado", async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error("Forbidden");
    });
    const client = criarClientePortalCargaPonto({
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      modoIds: "estavel",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      autenticarOAuth: async () => ({ access_token: "jwt-entra-teste" }),
    });
    await client.autenticarComEntra();
    await expect(client.validarPlanilha(new File([], "a.xlsx"))).rejects.toThrow(/CSRF|Forbidden/);
    const rpcCall = fetchImpl.mock.calls.find(([u]) => String(u).includes("/_serverFn/"));
    expect(rpcCall).toBeTruthy();
    expect(String(rpcCall?.[0])).toContain("/_serverFn/ponto-carga-validarImportacaoPonto");
    const init = rpcCall?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer jwt-entra-teste");
    expect(headers.get("Origin")).toBe(PORTAL_HOSPEDADO);
  });

  it("aquecerServerFnsPontoDev falha com mensagem clara se o Vite estiver fora", async () => {
    await expect(
      aquecerServerFnsPontoDev({
        portalUrl: "http://127.0.0.1:1",
        fetchImpl: async () => {
          throw new Error("ECONNREFUSED");
        },
      }),
    ).rejects.toThrow(/preparar as server functions|npm run dev/i);
  });

  it("formatarPreviewCarga rejeita envelope TSS sem preview", () => {
    expect(() =>
      formatarPreviewCarga({ result: null, error: null } as unknown as PreviewImportacaoPonto),
    ).toThrow(/Resposta de validação inválida/);
  });

  it("desembrulha envelope TSS { result, error } da server function", async () => {
    const { toCrossJSONAsync } = await import("seroval");
    const preview = previewOk();
    const envelope = await toCrossJSONAsync({
      result: preview,
      error: undefined,
      context: {},
    });
    const client = criarClientePortalCargaPonto({
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      accessTokenInicial: "jwt",
      modoIds: "estavel",
      fetchImpl: async () =>
        new Response(JSON.stringify(envelope), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-tss-serialized": "true",
          },
        }),
    });
    const got = await client.validarPlanilha(new File([new Uint8Array([1])], "a.xlsx"));
    expect(got.total).toBe(150);
    expect(got.podeAplicar).toBe(true);
  });

  it("falha de rede redige IDs longos nos erros", async () => {
    const client = criarClientePortalCargaPonto({
      portalUrl: PORTAL_HOSPEDADO,
      authUrl: PORTAL_HOSPEDADO,
      accessTokenInicial: "jwt",
      fetchImpl: async () => {
        throw new Error("socket hang up detalhe=123456789");
      },
    });
    await expect(client.consultarEstadoMapeamento()).rejects.toThrow(/Falha HTTP\/RPC inesperada/);
    try {
      await client.consultarEstadoMapeamento();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      expect(msg).not.toContain("123456789");
      expect(msg).toContain("[id-redigido]");
    }
  });
});
