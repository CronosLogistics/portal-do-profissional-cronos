import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import * as importacaoRules from "@/lib/ponto-mapeamento-importacao.rules";
import {
  CAMPO_ARQUIVO_FORMDATA_PONTO,
  LIMITE_BYTES_PLANILHA_PONTO,
  extrairArquivoFormDataPonto,
  gerarPreviewImportacaoPonto,
  previewContemIdTangerino,
  sanitizarPreviewImportacaoPonto,
  validarMetadadosArquivoPonto,
} from "@/lib/ponto-mapeamento-importacao.rules";
import * as planilhaRules from "@/lib/ponto-mapeamento-planilha.rules";
import type { RelatorioDryRunPonto } from "@/lib/ponto-mapeamento.rules";
import * as usersFunctions from "@/lib/users.functions";

vi.mock("@tanstack/react-start", () => {
  const cadeia = {
    middleware: () => cadeia,
    inputValidator: () => cadeia,
    handler: (fn: unknown) => fn,
  };
  return { createServerFn: () => cadeia };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { validarImportacaoPonto } from "@/lib/ponto-mapeamento.functions";

afterEach(() => {
  vi.restoreAllMocks();
});

const PLANILHA_REAL =
  "c:/Users/MariaGerotti-CronosL/Desktop/portal-prof-scripts/relacao-lider-liderados-id.xlsx";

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

function formComArquivo(file: File): FormData {
  const fd = new FormData();
  fd.set(CAMPO_ARQUIVO_FORMDATA_PONTO, file);
  return fd;
}

function contextoAdmin(permitido: boolean) {
  return {
    userId: "admin-test",
    supabase: {
      rpc: vi.fn(async (nome: string) => {
        if (nome === "has_role") return { data: permitido, error: null };
        return { data: null, error: { message: "rpc inesperada" } };
      }),
      from: vi.fn(() => {
        throw new Error("Nenhuma consulta a tabelas é permitida nesta etapa.");
      }),
    },
  };
}

describe("extrairArquivoFormDataPonto e metadados", () => {
  it("extrai File válido do FormData", () => {
    const file = new File([new Uint8Array([1, 2, 3])], "mapa.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    expect(extrairArquivoFormDataPonto(formComArquivo(file))).toBe(file);
  });

  it("rejeita FormData sem arquivo", () => {
    expect(() => extrairArquivoFormDataPonto(new FormData())).toThrow(/arquivo/i);
    expect(() => extrairArquivoFormDataPonto({} as unknown)).toThrow(/formulário/i);
  });

  it("rejeita extensão inválida", () => {
    const file = new File([new Uint8Array([1])], "mapa.pdf");
    expect(() => validarMetadadosArquivoPonto(file)).toThrow(/xlsx|csv/i);
  });

  it("rejeita arquivo acima de 5 MB", () => {
    const file = new File([new Uint8Array([1])], "mapa.xlsx");
    Object.defineProperty(file, "size", { value: LIMITE_BYTES_PLANILHA_PONTO + 1 });
    expect(() => validarMetadadosArquivoPonto(file)).toThrow(/5 MB/i);
  });
});

describe("gerarPreviewImportacaoPonto", () => {
  it("processa upload XLSX válido e sanitiza IDs", async () => {
    const idSecreto = "tg-secreto-nao-vazar-999";
    const buf = planilhaXlsxFake([
      linhaOk("clt@cronos.test", "1", "Sim", idSecreto),
      linhaOk("pj@cronos.test", "2", "Não", null),
    ]);
    const file = new File([new Uint8Array(buf)], "mapeamento.xlsx");
    const preview = await gerarPreviewImportacaoPonto(file);
    expect(preview.total).toBe(2);
    expect(preview.participantes).toBe(1);
    expect(preview.naoParticipantes).toBe(1);
    expect(preview.participantesComId).toBe(1);
    expect(preview.linhas[0]?.possuiTangerinoId).toBe(true);
    expect(preview.linhas[1]?.possuiTangerinoId).toBe(false);
    expect(previewContemIdTangerino(preview, [idSecreto])).toBe(false);
    expect(JSON.stringify(preview)).not.toContain(idSecreto);
  });

  it("rejeita arquivo corrompido com mensagem amigável", async () => {
    const file = new File([Buffer.from("isto-nao-e-xlsx")], "quebrado.xlsx");
    await expect(gerarPreviewImportacaoPonto(file)).rejects.toThrow(/Não foi possível ler a planilha/i);
  });

  it("rejeita bytes reais acima de 5 MB mesmo com file.size dentro do limite e não chama o parser", async () => {
    const parseXlsx = vi.spyOn(planilhaRules, "parseXlsxPonto");
    const parseCsv = vi.spyOn(planilhaRules, "parseCsvPonto");
    const file = new File([new Uint8Array([0x50, 0x4b, 1, 2])], "mapa.xlsx");
    Object.defineProperty(file, "size", { value: 4 });
    vi.spyOn(file, "arrayBuffer").mockResolvedValue(new ArrayBuffer(LIMITE_BYTES_PLANILHA_PONTO + 1));

    await expect(gerarPreviewImportacaoPonto(file)).rejects.toThrow(/5 MB/i);
    expect(parseXlsx).not.toHaveBeenCalled();
    expect(parseCsv).not.toHaveBeenCalled();
  });
});

describe("sanitizarPreviewImportacaoPonto", () => {
  it("não inclui lista de IDs Tangerino do relatório bruto", () => {
    const bruto: RelatorioDryRunPonto = {
      podeAplicar: false,
      total: 1,
      ok: 0,
      avisos: 0,
      erros: 1,
      participantesComId: 0,
      naoParticipantes: 0,
      emailsAusentesNasRelacoes: [],
      emailsSemCorrespondenciaSharePoint: [],
      emailsValidosSemRelacoesHierarquicas: [],
      tangerinoDuplicados: ["id-que-nao-pode-sair"],
      linhas: [
        {
          linhaNumero: 1,
          email: "a@c.test",
          sharepointItemId: "1",
          participaControle: true,
          tangerinoId: "id-que-nao-pode-sair",
          situacao: null,
          nome: null,
          departamento: null,
          regime: null,
          nivelHierarquico: null,
          gestorDiretoEmail: null,
          resultado: "erro",
          mensagens: ["Participante sem ID Tangerino."],
          registro: null,
        },
      ],
    };
    const preview = sanitizarPreviewImportacaoPonto(bruto, { participantes: 1, naoParticipantes: 0 });
    expect(JSON.stringify(preview)).not.toContain("id-que-nao-pode-sair");
    expect(preview.linhas[0]?.possuiTangerinoId).toBe(true);
    expect("tangerinoDuplicados" in preview).toBe(false);
  });
});

describe("validarImportacaoPonto (server function)", () => {
  type HandlerArgs = {
    data: FormData;
    context: ReturnType<typeof contextoAdmin>;
  };
  const handler = validarImportacaoPonto as unknown as (args: HandlerArgs) => Promise<unknown>;

  it("bloqueia usuário sem permissão de administrador e não consulta tabelas", async () => {
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    const fd = formComArquivo(new File([new Uint8Array(buf)], "m.xlsx"));
    await expect(handler({ data: fd, context: contextoAdmin(false) })).rejects.toThrow(/administradores/i);
  });

  it("bloqueia contexto sem autenticação efetiva (has_role indisponível)", async () => {
    const ctx = {
      userId: "anon",
      supabase: {
        rpc: vi.fn(async () => ({ data: null, error: { message: "Unauthorized" } })),
        from: vi.fn(() => {
          throw new Error("Nenhuma consulta a tabelas é permitida nesta etapa.");
        }),
      },
    };
    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await expect(handler({ data: formComArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: ctx })).rejects.toThrow(
      /administradores|Unauthorized|Não foi possível/i,
    );
  });

  it("executa requireAdmin antes de extrair o arquivo; sem permissão não chama parser nem preview", async () => {
    const ordem: string[] = [];
    const extrairOriginal = importacaoRules.extrairArquivoFormDataPonto;
    const previewOriginal = importacaoRules.gerarPreviewImportacaoPonto;

    const requireAdminSpy = vi.spyOn(usersFunctions, "requireAdmin").mockImplementation(async (context) => {
      ordem.push("requireAdmin");
      const { data, error } = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      if (error || data !== true) throw new Error("Acesso restrito a administradores.");
    });
    const extrairSpy = vi.spyOn(importacaoRules, "extrairArquivoFormDataPonto").mockImplementation((data) => {
      ordem.push("extrair");
      return extrairOriginal(data);
    });
    const previewSpy = vi.spyOn(importacaoRules, "gerarPreviewImportacaoPonto").mockImplementation(async (file) => {
      ordem.push("preview");
      return previewOriginal(file);
    });
    const parseXlsxSpy = vi.spyOn(planilhaRules, "parseXlsxPonto");
    const parseCsvSpy = vi.spyOn(planilhaRules, "parseCsvPonto");

    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await expect(
      handler({ data: formComArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: contextoAdmin(false) }),
    ).rejects.toThrow(/administradores/i);

    expect(requireAdminSpy).toHaveBeenCalledTimes(1);
    expect(extrairSpy).not.toHaveBeenCalled();
    expect(previewSpy).not.toHaveBeenCalled();
    expect(parseXlsxSpy).not.toHaveBeenCalled();
    expect(parseCsvSpy).not.toHaveBeenCalled();
    expect(ordem).toEqual(["requireAdmin"]);
  });

  it("com admin, requireAdmin ocorre antes de extrair e processar a planilha", async () => {
    const ordem: string[] = [];
    const extrairOriginal = importacaoRules.extrairArquivoFormDataPonto;
    const previewOriginal = importacaoRules.gerarPreviewImportacaoPonto;

    vi.spyOn(usersFunctions, "requireAdmin").mockImplementation(async (context) => {
      ordem.push("requireAdmin");
      const { data, error } = await context.supabase.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      if (error || data !== true) throw new Error("Acesso restrito a administradores.");
    });
    vi.spyOn(importacaoRules, "extrairArquivoFormDataPonto").mockImplementation((data) => {
      ordem.push("extrair");
      return extrairOriginal(data);
    });
    vi.spyOn(importacaoRules, "gerarPreviewImportacaoPonto").mockImplementation(async (file) => {
      ordem.push("preview");
      return previewOriginal(file);
    });

    const buf = planilhaXlsxFake([linhaOk("a@cronos.test", "1", "Não", null)]);
    await handler({ data: formComArquivo(new File([new Uint8Array(buf)], "m.xlsx")), context: contextoAdmin(true) });
    expect(ordem).toEqual(["requireAdmin", "extrair", "preview"]);
  });

  it("admin autentica, valida FormData e não escreve no banco", async () => {
    const idSecreto = "tg-admin-flow-secret";
    const buf = planilhaXlsxFake([
      linhaOk("clt@cronos.test", "1", "Sim", idSecreto),
      linhaOk("pj@cronos.test", "2", "Não", null),
    ]);
    const ctx = contextoAdmin(true);
    const preview = (await handler({
      data: formComArquivo(new File([new Uint8Array(buf)], "m.xlsx")),
      context: ctx,
    })) as { total: number; participantes: number; naoParticipantes: number };
    expect(ctx.supabase.from).not.toHaveBeenCalled();
    expect(preview.total).toBe(2);
    expect(preview.participantes).toBe(1);
    expect(preview.naoParticipantes).toBe(1);
    expect(JSON.stringify(preview)).not.toContain(idSecreto);
  });
});

describe("planilha real — totais sem vazar IDs", () => {
  it.skipIf(!existsSync(PLANILHA_REAL))("150 / 104 / 46 na prévia sanitizada", async () => {
    const buf = readFileSync(PLANILHA_REAL);
    const file = new File([new Uint8Array(buf)], "relacao-lider-liderados-id.xlsx");
    const preview = await gerarPreviewImportacaoPonto(file);
    expect(preview.total).toBe(150);
    expect(preview.participantes).toBe(104);
    expect(preview.naoParticipantes).toBe(46);
    expect(preview.participantesComId).toBe(104);
    expect(preview.linhas.filter((l) => l.participaControle && l.possuiTangerinoId)).toHaveLength(104);
    expect(preview.linhas.every((l) => typeof l.possuiTangerinoId === "boolean")).toBe(true);
    expect(Object.keys(preview.linhas[0] ?? {})).not.toContain("tangerinoId");
    expect(JSON.stringify(preview)).not.toMatch(/"tangerinoId"\s*:/);
  });
});
