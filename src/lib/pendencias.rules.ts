/** Regras puras das pendências (Análise de NC da Qualidade). */
export type ItemAnaliseNC = {
  id: string;
  fields: Record<string, unknown> & {
    NCLookupId?: string;
    Respons_x00e1_velLookupId?: string;
    Created?: string;
    Data_Fechamento?: string | null;
    Situa_x00e7__x00e3_odaAn_x00e1_l?: string;
    StatusAn_x00e1_liseMaior?: string;
  };
};

export type PendenciaNC = {
  id: string;
  nc: string;
  ncLookupId: string;
  status: "No prazo" | "A vencer" | "Vencido";
  diasSemResposta: number;
  responsavel: string;
  link: string;
};

/** Ficha do Controle de NC (RQ-00-02) exibida na expansão da linha de pendência. */
export type DetalheNC = {
  id: string;
  numero: string;
  referenciasInternas: string;
  responsavelPreenchimento: string;
  origem: string;
  departamentoResponsavel: string;
  profissionalResponsavel: string;
  profissionalForaDoQuadro: string;
  cliente: string;
  reclamacaoCliente: string;
  tipoFornecedor: string;
  nomeFornecedor: string;
  detalhamento: string;
  acoesImediatas: string;
  valorLoss: string;
  ajusteFinanceiro: string;
};

/** Campos projetados da lista Controle de NC para a ficha sob demanda. */
export const CAMPOS_DETALHE_NC = [
  "Title",
  "field_4",
  "AuthorLookupId",
  "field_8",
  "field_10",
  "COLABORADORRESPONS_x00c1_VEL_NEWLookupId",
  "Colaborador_x0020_n_x00e3_o_x002",
  "field_14",
  "field_17",
  "field_19",
  "field_18",
  "field_20",
  "field_23",
  "field_27",
  "field_29",
  "field_35",
] as const;

/** Texto da ficha: remove HTML e preserva quebras de linha dos campos longos. */
export function textoNc(v: unknown): string {
  return String(v ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Campo vazio, nulo ou só com traço não entra na ficha. Zero numérico permanece. */
export function campoNcPreenchido(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  const t = textoNc(v);
  return t !== "" && t !== "-";
}

const reaisNc = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Valor do loss em BRL quando for só número; senão mantém o texto informado (ex.: USD). */
export function formatarValorLossNc(valorLoss: unknown, valorBrl?: unknown): string {
  if (typeof valorLoss === "number" && Number.isFinite(valorLoss)) return reaisNc(valorLoss);
  const texto = textoNc(valorLoss);
  if (texto) {
    const compacto = texto.replace(/\s/g, "");
    if (/^-?\d+([.,]\d+)?$/.test(compacto) || /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(compacto)) {
      const n = Number(compacto.replace(/\./g, "").replace(",", "."));
      if (Number.isFinite(n)) return reaisNc(n);
    }
    return texto;
  }
  if (typeof valorBrl === "number" && Number.isFinite(valorBrl)) return reaisNc(valorBrl);
  const brlTexto = textoNc(valorBrl);
  return campoNcPreenchido(brlTexto) ? brlTexto : "";
}

const nomePessoaNc = (v: unknown, usuarios: Map<string, { email: string; nome: string }>): string => {
  const ids = Array.isArray(v) ? v : [v];
  return ids.flatMap((item) => {
    if (item && typeof item === "object") {
      const o = item as { LookupValue?: unknown; LookupId?: unknown; Title?: unknown };
      const rotulo = textoNc(o.LookupValue ?? o.Title);
      if (rotulo) return [rotulo.replace(/\s*-\s*Cronos Logistics$/i, "").trim()];
      item = o.LookupId;
    }
    const nome = usuarios.get(String(item ?? ""))?.nome ?? "";
    return nome ? [nome] : [];
  }).join(", ");
};

/** Monta a ficha a partir dos campos do Controle de NC e da lista de usuários do site. */
export function montarDetalheNC(
  item: ItemAnaliseNC,
  usuarios: Map<string, { email: string; nome: string }>,
): DetalheNC {
  const f = item.fields;
  return {
    id: item.id,
    numero: textoNc(f["Title"]),
    referenciasInternas: textoNc(f["field_4"]),
    responsavelPreenchimento: nomePessoaNc(f["AuthorLookupId"] ?? f["Author"], usuarios),
    origem: textoNc(f["field_8"]),
    departamentoResponsavel: textoNc(f["field_10"]),
    profissionalResponsavel: nomePessoaNc(f["COLABORADORRESPONS_x00c1_VEL_NEWLookupId"] ?? f["COLABORADORRESPONS_x00c1_VEL_NEW"], usuarios),
    profissionalForaDoQuadro: textoNc(f["Colaborador_x0020_n_x00e3_o_x002"]),
    cliente: textoNc(f["field_14"]),
    reclamacaoCliente: textoNc(f["field_17"]),
    tipoFornecedor: textoNc(f["field_19"]),
    nomeFornecedor: textoNc(f["field_18"]),
    detalhamento: textoNc(f["field_20"]),
    acoesImediatas: textoNc(f["field_23"]),
    valorLoss: formatarValorLossNc(f["field_27"], f["field_29"]),
    ajusteFinanceiro: textoNc(f["field_35"]),
  };
}

/** IDs do Controle de NC ligados às pendências visíveis (próprias ou da equipe). */
export function lookupIdsNc(pendencias: readonly Pick<PendenciaNC, "ncLookupId">[]): Set<string> {
  return new Set(pendencias.map((p) => p.ncLookupId).filter((id) => !!id));
}

export const LINK_ANALISE_NC = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/Plano%20de%20ao/EditForm.aspx?ID=";

/** Igual à fórmula do SharePoint: TRUNCAR(HOJE()-Criado), calculado agora (a coluna calculada fica desatualizada). */
export const LINK_ANALISE_NC_MAIOR = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/PLANO%20DE%20AO1/EditForm.aspx?ID=";

/** Regras de cada lista: campo de situação, link e prazo (igual às colunas calculadas do SharePoint). */
export const LISTA_NC = {
  analise: { situacao: "Situa_x00e7__x00e3_odaAn_x00e1_l", link: LINK_ANALISE_NC, status: (d: number): PendenciaNC["status"] => (d >= 1 ? "Vencido" : "No prazo") },
  maior: { situacao: "StatusAn_x00e1_liseMaior", link: LINK_ANALISE_NC_MAIOR, status: (d: number): PendenciaNC["status"] => (d >= 8 ? "Vencido" : d === 7 ? "A vencer" : "No prazo") },
  sm: { situacao: "Etapa", link: "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/ANLISE%20DE%20SM/EditForm.aspx?ID=", status: (d: number): PendenciaNC["status"] => (d >= 1 ? "Vencido" : "No prazo") },
} as const;
export type TipoListaNC = keyof typeof LISTA_NC;

export function diasSemResposta(criado: string, agora: Date): number {
  return Math.max(0, Math.trunc((agora.getTime() - new Date(criado).getTime()) / 86_400_000));
}

export function statusPorTempo(dias: number): PendenciaNC["status"] {
  return dias >= 1 ? "Vencido" : "No prazo";
}

/** Abertas (sem fechamento, não canceladas) em que o e-mail do perfil é o Responsável. */
export function pendenciasDoUsuario(
  itens: ItemAnaliseNC[],
  email: string,
  usuarios: Map<string, { email: string; nome: string }>,
  ncs: Map<string, string>,
  agora: Date,
  tipo: TipoListaNC = "analise",
): PendenciaNC[] {
  const cfg = LISTA_NC[tipo];
  const alvo = email.trim().toLowerCase();
  return itens
    .filter((i) => {
      const f = i.fields;
      if (f.Data_Fechamento || !f.Created) return false;
      const sit = String(f[cfg.situacao] ?? "");
      if (/^(cancelad|finalizad)/i.test(sit)) return false;
      const resp = f.Respons_x00e1_velLookupId ? usuarios.get(String(f.Respons_x00e1_velLookupId)) : undefined;
      return !!resp && resp.email.trim().toLowerCase() === alvo;
    })
    .map((i) => {
      const dias = diasSemResposta(i.fields.Created!, agora);
      return {
        id: i.id,
        nc: ncs.get(String(i.fields.NCLookupId ?? "")) ?? "-",
        ncLookupId: String(i.fields.NCLookupId ?? ""),
        status: cfg.status(dias),
        diasSemResposta: dias,
        responsavel: usuarios.get(String(i.fields.Respons_x00e1_velLookupId))?.nome ?? "",
        link: cfg.link + encodeURIComponent(i.id),
      };
    })
    .sort((a, b) => b.diasSemResposta - a.diasSemResposta);
}

export const LINK_PLANO_ACAO = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/PLANO%20DE%20AO2/EditForm.aspx?ID=";

/** Status do plano de ação pelo Prazo: Vencido após o prazo, A vencer faltando ≤ 2 dias, senão No prazo. */
export function statusPlanoAcao(prazo: string, agora: Date): { status: PendenciaNC["status"]; diasAtraso: number } {
  const dif = Math.floor((agora.getTime() - new Date(prazo).getTime()) / 86_400_000);
  if (agora.getTime() > new Date(prazo).getTime()) return { status: "Vencido", diasAtraso: Math.max(0, dif) };
  return { status: -dif - 1 <= 2 ? "A vencer" : "No prazo", diasAtraso: 0 };
}

/** Ações abertas em que o e-mail do perfil é o Responsável ou o Gestor responsável. */
export function planosDoUsuario(
  itens: ItemAnaliseNC[],
  email: string,
  usuarios: Map<string, { email: string; nome: string }>,
  ncs: Map<string, string>,
  agora: Date,
  link: string = LINK_PLANO_ACAO,
): PendenciaNC[] {
  const alvo = email.trim().toLowerCase();
  const eh = (id: unknown) => !!id && usuarios.get(String(id))?.email.trim().toLowerCase() === alvo;
  return itens
    .filter((i) => {
      const f = i.fields;
      if (String(f["Essaa_x00e7__x00e3_oest_x00e1_fi"] ?? "") === "Sim") return false;
      if (f["Conclu_x00ed_do_x003f_"] === true) return false;
      if (/^(conclu|cancel)/i.test(String(f["Status"] ?? ""))) return false;
      return eh(f.Respons_x00e1_velLookupId) || eh(f["GestorRespons_x00e1_velLookupId"]);
    })
    .map((i) => {
      const prazo = i.fields["Prazo"] ? String(i.fields["Prazo"]) : null;
      const s = prazo ? statusPlanoAcao(prazo, agora) : { status: "No prazo" as const, diasAtraso: 0 };
      return {
        id: i.id,
        nc: ncs.get(String(i.fields.NCLookupId ?? "")) ?? "-",
        ncLookupId: String(i.fields.NCLookupId ?? ""),
        status: s.status,
        diasSemResposta: s.diasAtraso,
        responsavel: usuarios.get(String(i.fields.Respons_x00e1_velLookupId))?.nome ?? "",
        link: link + encodeURIComponent(i.id),
      };
    })
    .sort((a, b) => b.diasSemResposta - a.diasSemResposta);
}

export const LINK_PLANO_ACAO_SM = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/PLANO%20DE%20AO%20SM/EditForm.aspx?ID=";
export const LINK_NPS = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/Indicador%20de%20Satisfao%20de%20Clientes%20NPS/EditForm.aspx?ID=";

export type PendenciaNPS = { id: string; cliente: string; processo: string; nota: number | null; status: string; link: string };

export type PendenciaRevisao = {
  id: string;
  documento: string;
  descricao: string;
  revisao: string;
  statusAnalise: string;
  statusRevisao: string;
  diasAtrasoAnalise: number;
  diasAtrasoDocumento: number;
  responsavel: string;
  link: string;
};

export type DocumentoControlado = { codigo: string; descricao: string };

/** Texto do SharePoint sem marcações (a descrição pode vir com <br>). */
export const textoSimples = (v: unknown) => String(v ?? "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();

/** Revisões abertas do responsável; mesmos limites das fórmulas do SharePoint. Código e descrição vêm do Controle (RQ-00-01). */
export function revisoesDoUsuario(itens: ItemAnaliseNC[], email: string, usuarios: Map<string, { email: string; nome: string }>, agora: Date, documentos: Map<string, DocumentoControlado> = new Map()): PendenciaRevisao[] {
  const alvo = email.trim().toLowerCase();
  if (!alvo) return [];
  return itens.flatMap((i): PendenciaRevisao[] => {
    const f = i.fields;
    const responsavel = usuarios.get(String(f["Respons_x00e1_velpelaRevis_x00e3LookupId"] ?? ""));
    if (!responsavel?.email || responsavel.email.trim().toLowerCase() !== alvo) return [];
    const statusRevisao = String(f["StatusparaRevisarDocumento"] ?? "");
    if (/^(finalizad|cancelad)/i.test(statusRevisao) || f["DatadeConclus_x00e3_o"]) return [];
    const resposta = String(f["DataRespostadaAn_x00e1_lise"] ?? "");
    const statusSalvo = String(f["Status_x0020_Envio_x0020_da_x002"] ?? "");
    const respondida = /^conclu/i.test(statusSalvo);
    const necessitaRevisao = String(f["Odocumentonecessitarevis_x00e3_o"] ?? "").toLowerCase() === "sim";
    if (respondida && !(necessitaRevisao && /^pendente$/i.test(statusRevisao))) return [];
    const criado = new Date(String(f.Created ?? "")).getTime();
    const decorrido = (agora.getTime() - criado) / 86_400_000;
    const statusAnalise = respondida ? statusSalvo : Number.isFinite(decorrido) ? (decorrido < 1 ? "A vencer" : decorrido <= 2 ? "No prazo" : "Vencido") : statusSalvo || "-";
    const hoje = new Date(agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) + "T00:00:00-03:00").getTime();
    const dias = (inicio: number, limite: number) => Number.isFinite(inicio) ? Math.max(0, Math.trunc((hoje - inicio) / 86_400_000 - limite)) : 0;
    const doc = documentos.get(String(f["DocumentoLookupId"] ?? ""));
    return [{
      id: i.id,
      documento: doc?.codigo || String(f["Title"] ?? "-"),
      descricao: doc?.descricao || "-",
      revisao: String(f["NdaRevis_x00e3_o"] ?? "-"),
      statusAnalise,
      statusRevisao: statusRevisao || "-",
      diasAtrasoAnalise: respondida ? 0 : dias(criado, 2),
      diasAtrasoDocumento: respondida && necessitaRevisao && /^pendente$/i.test(statusRevisao) ? dias(new Date(resposta).getTime(), 7) : 0,
      responsavel: responsavel.nome,
      link: "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/Reviso%20de%20Documentos/EditForm.aspx?ID=" + encodeURIComponent(i.id),
    }];
  }).sort((a, b) => Math.max(b.diasAtrasoAnalise, b.diasAtrasoDocumento) - Math.max(a.diasAtrasoAnalise, a.diasAtrasoDocumento));
}

/** NPS não finalizados em que o e-mail do perfil é o Responsável pelo NPS (gestor). */
export function npsDoUsuario(itens: ItemAnaliseNC[], email: string, usuarios: Map<string, { email: string; nome: string }>): PendenciaNPS[] {
  const alvo = email.trim().toLowerCase();
  return itens
    .filter((i) => {
      const f = i.fields;
      if (String(f["Status"] ?? "") === "Finalizado") return false;
      const g = f["Respons_x00e1_velpeloNPS_x0028_gLookupId"];
      return !!g && usuarios.get(String(g))?.email.trim().toLowerCase() === alvo;
    })
    .map((i) => ({
      id: i.id,
      cliente: String(i.fields["Title"] ?? ""),
      processo: String(i.fields["Processo"] ?? ""),
      nota: typeof i.fields["Nota"] === "number" ? (i.fields["Nota"] as number) : null,
      status: String(i.fields["Status"] ?? ""),
      link: LINK_NPS + encodeURIComponent(i.id),
    }));
}

export const LINK_LOSS = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/ControleDeLoss/EditForm.aspx?ID=";
export const LINK_NC_CONTROLE = "https://cronoslogisticscombr.sharepoint.com/sites/qualityteamgroup/Lists/RQ0002%20%20Controle%20de%20NC%20%20v2/DispForm.aspx?ID=";

/** Todas as colunas da lista CONTROLE DE LOSS, na ordem do SharePoint. */
export type PendenciaLoss = {
  id: string;
  nc: string;
  linkNc: string | null;
  responsavel: string;
  lossInformado: string;
  valorLossBRL: number | null;
  acaoReversao: string;
  formaReversao: string;
  valorRevertidoBRL: number | null;
  observacao: string;
  enviarQualidade: boolean;
  evidenciaDeAcordo: string;
  motivoRecusa: string;
  status: string;
  dataAbertura: string | null;
  dataFinalizacao: string | null;
  resultadoReversao: string;
  valorRevertido: string;
  valorRestante: string;
  anexos: boolean;
  link: string;
};

/** Só o status Pendente vira pendência; Em validação, Finalizada e Cancelada ficam fora. */
export const lossPendente = (status: unknown) => String(status ?? "").trim().toLowerCase() === "pendente";

/** Registros de loss com status Pendente em que o e-mail do perfil é o Responsável. */
export function lossDoUsuario(itens: ItemAnaliseNC[], email: string, usuarios: Map<string, { email: string; nome: string }>): PendenciaLoss[] {
  const alvo = email.trim().toLowerCase();
  if (!alvo) return [];
  const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const data = (v: unknown) => (typeof v === "string" && v ? v : null);
  return itens.flatMap((i): PendenciaLoss[] => {
    const f = i.fields;
    if (!lossPendente(f["StatusLoss"])) return [];
    const responsavel = usuarios.get(String(f["ResponsavelLookupId"] ?? ""));
    if (!responsavel?.email || responsavel.email.trim().toLowerCase() !== alvo) return [];
    const ncId = String(f.NCLookupId ?? "");
    return [{
      id: i.id,
      nc: textoSimples(f["Title"]) || "-",
      linkNc: ncId ? LINK_NC_CONTROLE + encodeURIComponent(ncId) : null,
      responsavel: responsavel.nome,
      lossInformado: textoSimples(f["LossInformado"]),
      valorLossBRL: numero(f["ValorLossBRL"]),
      acaoReversao: textoSimples(f["AcaoReversao"]),
      formaReversao: textoSimples(f["FormaReversao"]),
      valorRevertidoBRL: numero(f["ValorRevertidoBRL"]),
      observacao: textoSimples(f["Observacao"]),
      enviarQualidade: f["EnviarQualidade"] === true,
      evidenciaDeAcordo: textoSimples(f["EvidenciaDeAcordo"]),
      motivoRecusa: textoSimples(f["MotivoRecusa"]),
      status: textoSimples(f["StatusLoss"]),
      dataAbertura: data(f["DataAbertura"]),
      dataFinalizacao: data(f["DataFinalizacao"]),
      resultadoReversao: textoSimples(f["ResultadoReversao"]),
      valorRevertido: textoSimples(f["ValorRevertido"]),
      valorRestante: textoSimples(f["ValorRestante"]),
      anexos: f["Attachments"] === true,
      link: LINK_LOSS + encodeURIComponent(i.id),
    }];
  }).sort((a, b) => (a.dataAbertura ?? "").localeCompare(b.dataAbertura ?? ""));
}
