/**
 * Persistência de staging de ponto via service_role (somente servidor).
 * O cliente nunca importa este módulo nem acessa as tabelas diretamente.
 */
import type { PreviewImportacaoPonto } from "./ponto-mapeamento-importacao.rules";
import type { ModoCargaPonto } from "./ponto-mapeamento.rules";
import {
  coletarIdsTangerinoRelatorio,
  erroAmigavelPontoStaging,
  montarLinhasRpcStaging,
  montarRelatorioRpcStaging,
  montarResumoCargaPonto,
  parseRelatorioSalvo,
  sanitizarLinhaConsultaStaging,
  sanitizarNomeArquivoPlanilha,
  type DetalheCargaPonto,
  type ResumoCargaPonto,
  type ResultadoGravacaoStagingPonto,
} from "./ponto-mapeamento-staging.rules";
import type { RelatorioDryRunPonto } from "./ponto-mapeamento.rules";

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function adminClient(): Promise<AdminClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function gravarStagingPontoNoBanco(args: {
  arquivoNome: string;
  arquivoHash: string;
  modo: ModoCargaPonto;
  criadoPor: string;
  relatorioBruto: RelatorioDryRunPonto;
  preview: PreviewImportacaoPonto;
}): Promise<ResultadoGravacaoStagingPonto> {
  const admin = await adminClient();
  const idsProibidos = coletarIdsTangerinoRelatorio(args.relatorioBruto);
  const relatorio = montarRelatorioRpcStaging(args.preview, idsProibidos);
  const linhas = montarLinhasRpcStaging(args.relatorioBruto);

  const arquivoNome = sanitizarNomeArquivoPlanilha(args.arquivoNome);
  const { data, error } = await admin.rpc("gravar_carga_ponto_staging", {
    _arquivo_nome: arquivoNome,
    _arquivo_hash: args.arquivoHash,
    _modo: args.modo,
    _criado_por: args.criadoPor,
    _relatorio: relatorio,
    _linhas: linhas,
  });

  if (error) throw erroAmigavelPontoStaging(error);

  const r = data as { carga_id?: string; status?: string; total_linhas?: number; tem_erros?: boolean } | null;
  if (!r?.carga_id) throw erroAmigavelPontoStaging(new Error("resposta vazia"));

  return {
    cargaId: r.carga_id,
    status: "dry_run",
    totalLinhas: Number(r.total_linhas ?? linhas.length),
    temErros: Boolean(r.tem_erros),
    preview: relatorio,
  };
}

export async function listarCargasPontoNoBanco(limite = 50): Promise<ResumoCargaPonto[]> {
  const admin = await adminClient();
  const { data: cargas, error } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id, status, modo, arquivo_nome, criado_em, criado_por, relatorio")
    .order("criado_em", { ascending: false })
    .limit(Math.min(100, Math.max(1, limite)));

  if (error) throw erroAmigavelPontoStaging(error);

  const ids = (cargas ?? []).map((c) => c.id as string);
  // Contagem exacta por carga (head+count), sem puxar linhas (limite do PostgREST).
  const contagens = new Map<string, number>();
  await Promise.all(
    ids.map(async (id) => {
      const { count, error: errCount } = await admin
        .from("ponto_mapeamento_carga_linhas")
        .select("linha_numero", { count: "exact", head: true })
        .eq("carga_id", id);
      if (errCount) throw erroAmigavelPontoStaging(errCount);
      contagens.set(id, count ?? 0);
    }),
  );

  return (cargas ?? []).map((c) =>
    montarResumoCargaPonto({
      id: c.id as string,
      status: c.status as string,
      modo: c.modo as string,
      arquivo_nome: c.arquivo_nome as string,
      criado_em: c.criado_em as string,
      criado_por: (c.criado_por as string | null) ?? null,
      relatorio: c.relatorio,
      totalLinhas: contagens.get(c.id as string) ?? 0,
    }),
  );
}

export async function obterCargaPontoNoBanco(cargaId: string): Promise<DetalheCargaPonto> {
  const admin = await adminClient();
  const { data: carga, error } = await admin
    .from("ponto_mapeamento_cargas")
    .select("id, status, modo, arquivo_nome, criado_em, criado_por, relatorio")
    .eq("id", cargaId)
    .maybeSingle();

  if (error) throw erroAmigavelPontoStaging(error);
  if (!carga) throw new Error("Carga não encontrada.");

  const { data: linhas, error: errLinhas } = await admin
    .from("ponto_mapeamento_carga_linhas")
    .select(
      "linha_numero, email_corporativo, sharepoint_item_id, nome, departamento, regime, nivel_hierarquico, gestor_direto_email, participa_controle, tangerino_id, situacao_cadastro, resultado, mensagens",
    )
    .eq("carga_id", cargaId)
    .order("linha_numero", { ascending: true });

  if (errLinhas) throw erroAmigavelPontoStaging(errLinhas);

  const idsProibidos = [
    ...new Set(
      (linhas ?? [])
        .map((l) => String(l.tangerino_id ?? "").trim())
        .filter(Boolean),
    ),
  ];

  const linhasSanitizadas = (linhas ?? []).map((l) =>
    sanitizarLinhaConsultaStaging(
      {
        linha_numero: l.linha_numero as number,
        email_corporativo: l.email_corporativo as string,
        sharepoint_item_id: (l.sharepoint_item_id as string | null) ?? null,
        nome: (l.nome as string | null) ?? null,
        departamento: (l.departamento as string | null) ?? null,
        regime: (l.regime as string | null) ?? null,
        nivel_hierarquico: (l.nivel_hierarquico as string | null) ?? null,
        gestor_direto_email: (l.gestor_direto_email as string | null) ?? null,
        participa_controle: Boolean(l.participa_controle),
        tangerino_id: (l.tangerino_id as string | null) ?? null,
        situacao_cadastro: (l.situacao_cadastro as string | null) ?? null,
        resultado: l.resultado as string,
        mensagens: (l.mensagens as string[] | null) ?? [],
      },
      idsProibidos,
    ),
  );

  const resumo = montarResumoCargaPonto({
    id: carga.id as string,
    status: carga.status as string,
    modo: carga.modo as string,
    arquivo_nome: carga.arquivo_nome as string,
    criado_em: carga.criado_em as string,
    criado_por: (carga.criado_por as string | null) ?? null,
    relatorio: carga.relatorio,
    totalLinhas: linhasSanitizadas.length,
    idsProibidos,
  });

  return {
    ...resumo,
    relatorio: parseRelatorioSalvo(carga.relatorio, idsProibidos),
    linhas: linhasSanitizadas,
  };
}

export async function marcarCargaPontoProntaNoBanco(cargaId: string): Promise<{ cargaId: string; status: "pronta" }> {
  const admin = await adminClient();

  const { count, error: errCount } = await admin
    .from("ponto_mapeamento_carga_linhas")
    .select("linha_numero", { count: "exact", head: true })
    .eq("carga_id", cargaId)
    .eq("resultado", "erro");

  if (errCount) throw erroAmigavelPontoStaging(errCount);
  if ((count ?? 0) > 0) {
    throw new Error("A carga possui linhas com erro e não pode ser marcada como pronta.");
  }

  const { error } = await admin.rpc("marcar_carga_ponto_pronta", { _carga_id: cargaId });
  if (error) throw erroAmigavelPontoStaging(error);
  return { cargaId, status: "pronta" };
}

export async function cancelarCargaPontoNoBanco(cargaId: string): Promise<{ cargaId: string; status: "cancelada" }> {
  const admin = await adminClient();
  const { error } = await admin.rpc("cancelar_carga_ponto", { _carga_id: cargaId });
  if (error) throw erroAmigavelPontoStaging(error);
  return { cargaId, status: "cancelada" };
}
