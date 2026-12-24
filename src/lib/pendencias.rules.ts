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
  status: "No prazo" | "A vencer" | "Vencido";
  diasSemResposta: number;
  responsavel: string;
  link: string;
};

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
