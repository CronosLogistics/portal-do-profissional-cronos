import { createHash } from "node:crypto";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import * as XLSX from "xlsx";
import { CAMPO_ARQUIVO_FORMDATA_PONTO } from "@/lib/ponto-mapeamento-importacao.rules";
import {
  calcularHashSha256Planilha,
  CAMPO_MODO_FORMDATA_PONTO,
  erroAmigavelPontoStaging,
  montarLinhasRpcStaging,
  montarRelatorioRpcStaging,
  parseRelatorioSalvo,
  respostaContemCampoTangerino,
  respostaContemIdsTangerino,
  sanitizarLinhaConsultaStaging,
  sanitizarNomeArquivoPlanilha,
} from "@/lib/ponto-mapeamento-staging.rules";
import type { RelatorioDryRunPonto } from "@/lib/ponto-mapeamento.rules";

vi.mock("@tanstack/react-start", () => {
  const cadeia = {
    middleware: () => cadeia,
    inputValidator: (fn: (v: unknown) => unknown) => ({
      ...cadeia,
      handler: (h: unknown) => {
        (h as { __validator?: unknown }).__validator = fn;
        return h;
      },
      middleware: () => ({
        handler: (h: unknown) => {
          (h as { __validator?: unknown }).__validator = fn;
          return h;
        },
      }),
    }),
    handler: (fn: unknown) => fn,
  };
  return { createServerFn: () => cadeia };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const gravarStagingPontoNoBanco = vi.fn();
const listarCargasPontoNoBanco = vi.fn();
const obterCargaPontoNoBanco = vi.fn();
const marcarCargaPontoProntaNoBanco = vi.fn();
const cancelarCargaPontoNoBanco = vi.fn();

vi.mock("@/lib/ponto-mapeamento-staging.server", () => ({
  gravarStagingPontoNoBanco: (...a: unknown[]) => gravarStagingPontoNoBanco(...a),
  listarCargasPontoNoBanco: (...a: unknown[]) => listarCargasPontoNoBanco(...a),
  obterCargaPontoNoBanco: (...a: unknown[]) => obterCargaPontoNoBanco(...a),
  marcarCargaPontoProntaNoBanco: (...a: unknown[]) => marcarCargaPontoProntaNoBanco(...a),
  cancelarCargaPontoNoBanco: (...a: unknown[]) => cancelarCargaPontoNoBanco(...a),
}));

import {
  cancelarCargaImportacaoPonto,
  gravarStagingImportacaoPonto,
  listarCargasImportacaoPonto,
  marcarCargaImportacaoPontoPronta,
  obterCargaImportacaoPonto,
  validarImportacaoPonto,
} from "@/lib/ponto-mapeamento.functions";
import * as usersFunctions from "@/lib/users.functions";

function planilhaXlsxFake(linhas: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Mapeamento");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function linhaOk(email: string, item: string, participa: "Sim" | "Não", id: string | null): Record<string, unknown> {
  return {
    Colaborador: email.split("@")[0],
    "E-mail corporativo (SharePoint/Portal)": email,
    "ID interno (SharePoint)": item,
    "Participa do controle de ponto?": participa,
    "ID Tangerino": id,
    Departamento: "TESTE",
    Regime: participa === "Sim" ? "CLT" : "PJ",
    "Papel na hierarquia": "Colaborador",
  };
}

function formArquivo(file: File, modo = "substituicao_total"): FormData {
  const fd = new FormData();
  fd.set(CAMPO_ARQUIVO_FORMDATA_PONTO, file);
  fd.set(CAMPO_MODO_FORMDATA_PONTO, modo);
  fd.set("criado_por", "cliente-forjado");
  return fd;
}

function contextoAdmin(permitido: boolean, userId = "admin-sessao-1") {
  return {
    userId,
    supabase: {
      rpc: vi.fn(async (nome: string) => {
        if (nome === "has_role") return { data: permitido, error: null };
        return { data: null, error: { message: "rpc inesperada" } };
      }),
      from: vi.fn(() => {
        throw new Error("Acesso direto a tabelas pelo cliente autenticado é proibido neste fluxo.");
      }),
    },
  };
}

type Handler = (args: { data?: unknown; context: ReturnType<typeof contextoAdmin> }) => Promise<unknown>;

afterEach(() => {
  vi.restoreAllMocks();
  gravarStagingPontoNoBanco.mockReset();
  listarCargasPontoNoBanco.mockReset();
  obterCargaPontoNoBanco.mockReset();
  marcarCargaPontoProntaNoBanco.mockReset();
  cancelarCargaPontoNoBanco.mockReset();
});

describe("regras puras de staging", () => {
  it("calcula SHA-256 hex de 64 chars no servidor", () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const hash = calcularHashSha256Planilha(bytes);
    expect(hash).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("respostaContemCampoTangerino detecta tangerino_id e tangerinoId", () => {
    expect(respostaContemCampoTangerino({ tangerino_id: "x" })).toBe(true);
    expect(respostaContemCampoTangerino({ tangerinoId: "y" })).toBe(true);
    expect(respostaContemCampoTangerino({ nested: { tangerino_id: "z" } })).toBe(true);
    expect(respostaContemCampoTangerino({ nested: [{ tangerinoId: "w" }] })).toBe(true);
    expect(respostaContemCampoTangerino('{"tangerino_id":"abc"}')).toBe(true);
    expect(respostaContemCampoTangerino('{"tangerinoId" : "def"}')).toBe(true);
    expect(respostaContemCampoTangerino('{"meta":{"tangerino_id":"ghi"},"ok":true}')).toBe(true);
    expect(respostaContemCampoTangerino('{"itens":[{"tangerinoId":"jkl"}]}')).toBe(true);
    expect(respostaContemCampoTangerino({ possuiTangerinoId: true, email: "a@c.test" })).toBe(false);
    expect(respostaContemCampoTangerino('{"possuiTangerinoId":true,"email":"a@c.test"}')).toBe(false);
    expect(respostaContemCampoTangerino({ total: 1, linhas: [] })).toBe(false);
    expect(respostaContemCampoTangerino(null)).toBe(false);
  });

  it("respostaContemIdsTangerino detecta valores proibidos em objetos e strings JSON", () => {
    const id = "tg-valor-proibido-321";
    expect(respostaContemIdsTangerino({ mensagens: [`erro ${id}`] }, [id])).toBe(true);
    expect(respostaContemIdsTangerino({ nested: { detalhe: id } }, [id])).toBe(true);
    expect(respostaContemIdsTangerino([{ texto: `x ${id} y` }], [id])).toBe(true);
    expect(respostaContemIdsTangerino(`{"msg":"falha ${id}"}`, [id])).toBe(true);
    expect(respostaContemIdsTangerino(`{"meta":{"aviso":"${id}"}}`, [id])).toBe(true);
    expect(respostaContemIdsTangerino({ possuiTangerinoId: true, email: "a@c.test" }, [id])).toBe(false);
    expect(respostaContemIdsTangerino({ mensagens: ["ok"] }, [id])).toBe(false);
    expect(respostaContemIdsTangerino({ mensagens: [id] }, ["", "  "])).toBe(false);
    expect(respostaContemIdsTangerino(null, [id])).toBe(false);
  });

  it("sanitiza nome de arquivo (caminho, controles e tamanho)", () => {
    expect(sanitizarNomeArquivoPlanilha("C:\\\\temp\\\\relacao.xlsx")).toBe("relacao.xlsx");
    expect(sanitizarNomeArquivoPlanilha("/var/tmp/mapa.csv")).toBe("mapa.csv");
    expect(sanitizarNomeArquivoPlanilha("pasta/sub/arquivo.xlsx")).toBe("arquivo.xlsx");
    expect(sanitizarNomeArquivoPlanilha("ma\u0000pa\u0007.xlsx")).toBe("mapa.xlsx");
    expect(sanitizarNomeArquivoPlanilha("arq\u0081uivo\u009F.xlsx")).toBe("arquivo.xlsx");
    const longo = `${"a".repeat(300)}.xlsx`;
    const limpo = sanitizarNomeArquivoPlanilha(longo);
    expect(limpo.length).toBe(255);
    expect(limpo.startsWith("aaa")).toBe(true);
    expect(sanitizarNomeArquivoPlanilha("   ")).toBe("planilha.xlsx");
    expect(sanitizarNomeArquivoPlanilha("")).toBe("planilha.xlsx");
  });

  it("monta linhas RPC com tangerino só para persistência e relatório sanitizado sem o campo", () => {
    const id = "tg-secreto-staging";
    const bruto: RelatorioDryRunPonto = {
      podeAplicar: true,
      total: 1,
      ok: 1,
      avisos: 0,
      erros: 0,
      participantesComId: 1,
      naoParticipantes: 0,
      emailsAusentesNasRelacoes: [],
      emailsSemCorrespondenciaSharePoint: [],
      emailsValidosSemRelacoesHierarquicas: [],
      tangerinoDuplicados: [id],
      linhas: [
        {
          linhaNumero: 1,
          email: "a@c.test",
          sharepointItemId: "1",
          participaControle: true,
          tangerinoId: id,
          situacao: null,
          nome: "A",
          departamento: null,
          regime: null,
          nivelHierarquico: null,
          gestorDiretoEmail: null,
          resultado: "ok",
          mensagens: [],
          registro: null,
        },
      ],
    };
    const rpcLinhas = montarLinhasRpcStaging(bruto);
    expect(rpcLinhas[0]?.tangerino_id).toBe(id);

    const preview = montarRelatorioRpcStaging({
      podeAplicar: true,
      total: 1,
      ok: 1,
      avisos: 0,
      erros: 0,
      participantes: 1,
      naoParticipantes: 0,
      participantesComId: 1,
      emailsAusentesNasRelacoes: [],
      emailsSemCorrespondenciaSharePoint: [],
      emailsValidosSemRelacoesHierarquicas: [],
      linhas: [
        {
          linhaNumero: 1,
          email: "a@c.test",
          sharepointItemId: "1",
          nome: "A",
          departamento: null,
          regime: null,
          participaControle: true,
          possuiTangerinoId: true,
          resultado: "ok",
          mensagens: [],
        },
      ],
    });
    expect(respostaContemCampoTangerino(preview)).toBe(false);
    expect(JSON.stringify(preview)).not.toContain(id);

    const consulta = sanitizarLinhaConsultaStaging({
      linha_numero: 1,
      email_corporativo: "a@c.test",
      sharepoint_item_id: "1",
      nome: "A",
      departamento: null,
      regime: null,
      nivel_hierarquico: null,
      gestor_direto_email: null,
      participa_controle: true,
      tangerino_id: id,
      situacao_cadastro: null,
      resultado: "ok",
      mensagens: [],
    });
    expect(consulta.possuiTangerinoId).toBe(true);
    expect(JSON.stringify(consulta)).not.toContain(id);
    expect(respostaContemCampoTangerino(consulta)).toBe(false);
  });

  it("não reencaminha mensagens SQL com possível ID Tangerino", () => {
    const err = erroAmigavelPontoStaging({ message: "tangerino_id duplicado: tg-secreto-999" });
    expect(err.message).not.toContain("tg-secreto-999");
    expect(err.message).toMatch(/staging|novamente|integridade|operação/i);
  });

  it("remove IDs Tangerino das mensagens e ignora propriedades inesperadas do relatório", () => {
    const id = "tg-ficticio-mensagens-777";
    const contaminado = {
      podeAplicar: true,
      total: 1,
      ok: 0,
      avisos: 0,
      erros: 1,
      participantes: 1,
      naoParticipantes: 0,
      participantesComId: 1,
      emailsAusentesNasRelacoes: [],
      emailsSemCorrespondenciaSharePoint: [],
      emailsValidosSemRelacoesHierarquicas: [],
      tangerino_id: id,
      tangerinoId: id,
      tangerinoDuplicados: [id],
      segredoExtra: { tangerino_id: id },
      linhas: [
        {
          linhaNumero: 1,
          email: "a@c.test",
          sharepointItemId: "1",
          nome: null,
          departamento: null,
          regime: null,
          participaControle: true,
          possuiTangerinoId: true,
          resultado: "erro",
          mensagens: [`Duplicado: ${id}`, "E-mail ausente nas relações hierárquicas."],
          tangerinoId: id,
          tangerino_id: id,
        },
      ],
    };

    const parseado = parseRelatorioSalvo(contaminado, [id]);
    expect(parseado).not.toBeNull();
    expect(respostaContemCampoTangerino(parseado)).toBe(false);
    expect(respostaContemIdsTangerino(parseado, [id])).toBe(false);
    expect(JSON.stringify(parseado)).not.toContain(id);
    expect(parseado?.linhas[0]?.mensagens[0]).toBe("Duplicado: [oculto]");
    expect(Object.keys(parseado as object)).not.toContain("tangerinoDuplicados");
    expect(Object.keys(parseado as object)).not.toContain("segredoExtra");

    const montado = montarRelatorioRpcStaging(contaminado as never, [id]);
    expect(JSON.stringify(montado)).not.toContain(id);

    const consulta = sanitizarLinhaConsultaStaging(
      {
        linha_numero: 1,
        email_corporativo: "a@c.test",
        sharepoint_item_id: "1",
        nome: null,
        departamento: null,
        regime: null,
        nivel_hierarquico: null,
        gestor_direto_email: null,
        participa_controle: true,
        tangerino_id: id,
        situacao_cadastro: null,
        resultado: "erro",
        mensagens: [`ID inválido ${id} na planilha`],
      },
      [id],
    );
    expect(consulta.possuiTangerinoId).toBe(true);
    expect(consulta.mensagens.join(" ")).not.toContain(id);
    expect(consulta.mensagens[0]).toContain("[oculto]");
    expect(respostaContemCampoTangerino(consulta)).toBe(false);
  });
});

describe("server functions de staging", () => {
  beforeEach(() => {
    gravarStagingPontoNoBanco.mockResolvedValue({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "dry_run",
      totalLinhas: 2,
      temErros: false,
      preview: {
        podeAplicar: true,
        total: 2,
        ok: 0,
        avisos: 2,
        erros: 0,
        participantes: 1,
        naoParticipantes: 1,
        participantesComId: 1,
        emailsAusentesNasRelacoes: [],
        emailsSemCorrespondenciaSharePoint: [],
        emailsValidosSemRelacoesHierarquicas: [],
        linhas: [],
      },
    });
  });

  it("bloqueia usuário sem autenticação efetiva (has_role falha)", async () => {
    const handler = gravarStagingImportacaoPonto as unknown as Handler;
    const ctx = {
      userId: "anon",
      supabase: {
        rpc: vi.fn(async () => ({ data: null, error: { message: "Unauthorized" } })),
        from: vi.fn(() => {
          throw new Error("Acesso direto a tabelas pelo cliente autenticado é proibido neste fluxo.");
        }),
      },
    };
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await expect(handler({ data: formArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: ctx })).rejects.toThrow(
      /administradores/i,
    );
    expect(gravarStagingPontoNoBanco).not.toHaveBeenCalled();
  });

  it("bloqueia autenticado sem permissão administrativa", async () => {
    const handler = gravarStagingImportacaoPonto as unknown as Handler;
    const ctx = contextoAdmin(false);
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await expect(handler({ data: formArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: ctx })).rejects.toThrow(
      /administradores/i,
    );
    expect(gravarStagingPontoNoBanco).not.toHaveBeenCalled();
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });

  it("admin grava staging com hash SHA-256 e criador da sessão", async () => {
    const requireAdminSpy = vi.spyOn(usersFunctions, "requireAdmin");
    const handler = gravarStagingImportacaoPonto as unknown as Handler;
    const idSecreto = "tg-admin-staging-secret";
    const buf = planilhaXlsxFake([
      linhaOk("clt@cronos.test", "1", "Sim", idSecreto),
      linhaOk("pj@cronos.test", "2", "Não", null),
    ]);
    const hashEsperado = createHash("sha256").update(buf).digest("hex");
    const ctx = contextoAdmin(true, "user-admin-real");
    const out = (await handler({ data: formArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: ctx })) as {
      cargaId: string;
      preview: unknown;
    };

    expect(requireAdminSpy).toHaveBeenCalled();
    expect(gravarStagingPontoNoBanco).toHaveBeenCalledTimes(1);
    const args = gravarStagingPontoNoBanco.mock.calls[0]?.[0] as {
      arquivoHash: string;
      criadoPor: string;
      modo: string;
      preview: unknown;
    };
    expect(args.arquivoHash).toBe(hashEsperado);
    expect(args.criadoPor).toBe("user-admin-real");
    expect(args.criadoPor).not.toBe("cliente-forjado");
    expect(args.modo).toBe("substituicao_total");
    expect(JSON.stringify(out)).not.toContain(idSecreto);
    expect(respostaContemCampoTangerino(out)).toBe(false);
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });

  it("rejeita arquivo acima de 5 MB antes de gravar", async () => {
    const handler = gravarStagingImportacaoPonto as unknown as Handler;
    const file = new File([new Uint8Array([1])], "grande.xlsx");
    Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
    await expect(handler({ data: formArquivo(file), context: contextoAdmin(true) })).rejects.toThrow(/5 MB/i);
    expect(gravarStagingPontoNoBanco).not.toHaveBeenCalled();
  });

  it("propaga falha amigável na gravação do staging", async () => {
    gravarStagingPontoNoBanco.mockRejectedValueOnce({ message: "Já existe carga aberta para este arquivo" });
    const handler = gravarStagingImportacaoPonto as unknown as Handler;
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await expect(handler({ data: formArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: contextoAdmin(true) })).rejects.toThrow(
      /carga aberta/i,
    );
  });

  it("consulta exige admin e sanitiza ausência de tangerino_id", async () => {
    const handler = obterCargaImportacaoPonto as unknown as Handler & {
      __validator?: (v: unknown) => { cargaId: string };
    };
    // Sem validator chain no mock simples: chamamos handler com data já validada
    obterCargaPontoNoBanco.mockResolvedValue({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "dry_run",
      modo: "substituicao_total",
      arquivoNome: "m.xlsx",
      criadoEm: new Date().toISOString(),
      criadoPor: "admin",
      totalLinhas: 1,
      ok: 1,
      avisos: 0,
      erros: 0,
      temErros: false,
      participantes: 1,
      naoParticipantes: 0,
      participantesComId: 1,
      relatorio: null,
      linhas: [
        {
          linhaNumero: 1,
          email: "a@c.test",
          sharepointItemId: "1",
          nome: null,
          departamento: null,
          regime: null,
          nivelHierarquico: null,
          gestorDiretoEmail: null,
          participaControle: true,
          possuiTangerinoId: true,
          situacaoCadastro: null,
          resultado: "ok",
          mensagens: [],
        },
      ],
    });

    await expect(
      (obterCargaImportacaoPonto as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(false),
      }),
    ).rejects.toThrow(/administradores/i);
    expect(obterCargaPontoNoBanco).not.toHaveBeenCalled();

    const detalhe = await (obterCargaImportacaoPonto as unknown as Handler)({
      data: { cargaId: "11111111-1111-4111-8111-111111111111" },
      context: contextoAdmin(true),
    });
    expect(obterCargaPontoNoBanco).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
    expect(respostaContemCampoTangerino(detalhe)).toBe(false);
  });

  it("listar cargas não usa from no contexto do usuário", async () => {
    listarCargasPontoNoBanco.mockResolvedValue([]);
    const ctx = contextoAdmin(true);
    await (listarCargasImportacaoPonto as unknown as Handler)({ context: ctx });
    expect(listarCargasPontoNoBanco).toHaveBeenCalled();
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });

  it("não marca como pronta quando há erros (servidor)", async () => {
    marcarCargaPontoProntaNoBanco.mockRejectedValueOnce(
      new Error("A carga possui linhas com erro e não pode ser marcada como pronta."),
    );
    await expect(
      (marcarCargaImportacaoPontoPronta as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(true),
      }),
    ).rejects.toThrow(/linhas com erro/i);
  });

  it("bloqueia marcar como pronta sem permissão administrativa", async () => {
    await expect(
      (marcarCargaImportacaoPontoPronta as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(false),
      }),
    ).rejects.toThrow(/administradores/i);
    expect(marcarCargaPontoProntaNoBanco).not.toHaveBeenCalled();
  });

  it("bloqueia cancelar sem permissão administrativa", async () => {
    await expect(
      (cancelarCargaImportacaoPonto as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(false),
      }),
    ).rejects.toThrow(/administradores/i);
    expect(cancelarCargaPontoNoBanco).not.toHaveBeenCalled();
  });

  it("cancela carga via RPC encapsulada", async () => {
    cancelarCargaPontoNoBanco.mockResolvedValue({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "cancelada",
    });
    const out = await (cancelarCargaImportacaoPonto as unknown as Handler)({
      data: { cargaId: "11111111-1111-4111-8111-111111111111" },
      context: contextoAdmin(true),
    });
    expect(out).toEqual({ cargaId: "11111111-1111-4111-8111-111111111111", status: "cancelada" });
    expect(cancelarCargaPontoNoBanco).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
  });

  it("pré-visualização existente continua sem gravar", async () => {
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    const preview = await (validarImportacaoPonto as unknown as Handler)({
      data: formArquivo(new File([new Uint8Array(buf)], "m.xlsx")),
      context: contextoAdmin(true),
    });
    expect(gravarStagingPontoNoBanco).not.toHaveBeenCalled();
    expect((preview as { total: number }).total).toBe(1);
  });
});

describe("proteção de acesso direto", () => {
  it("módulo staging.server não é reexportado pelas functions públicas", async () => {
    const mod = await import("@/lib/ponto-mapeamento.functions");
    expect("gravarStagingPontoNoBanco" in mod).toBe(false);
    expect("supabaseAdmin" in mod).toBe(false);
  });
});
