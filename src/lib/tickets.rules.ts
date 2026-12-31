/** Regras puras do Kanban de tickets (lista "Listagem de Tickets" do site de TI no SharePoint). */
import sanitizeHtml from "sanitize-html";

export const ORIGEM_SHAREPOINT = "https://cronoslogisticscombr.sharepoint.com";
export const LINK_LISTA_TICKETS = `${ORIGEM_SHAREPOINT}/sites/ITTeamGroup/Lists/Tquetes`;

/** Nomes internos das colunas que o portal grava. A Descrição nunca entra aqui. */
export const CAMPO_TICKET = {
  assunto: "Title",
  status: "Status",
  atribuido: "Assignedto0LookupId",
  solucao: "Solu_x00e7__x00e3_o",
  motivoCancelamento: "MotivoCancelamento",
  mesa: "MesadeTrabalho",
  categoria: "Categoria_x002d_Sub",
  category: "Category_x002d_Sub",
} as const;

export const CAMPOS_LEITURA = ["Title", "Description", "Status", "Assignedto0LookupId", "AuthorLookupId", "Solu_x00e7__x00e3_o", "MotivoCancelamento", "MesadeTrabalho", "Categoria_x002d_Sub", "Category_x002d_Sub", "Assunto", "Priori", "TipodeTicket", "SetordoSolicitante_", "Created", "Modified", "SLAEsperado", "Situa_x00e7__x00e3_o_x0020_do_x0"] as const;

export type PessoaTicket = { id: string; nome: string; email: string };
export type OpcoesTickets = { status: string[]; mesas: string[]; categorias: string[]; categories: string[]; pessoas: PessoaTicket[] };

/** Agrupamento apenas para consulta; a edição mantém as mesas oficiais do SharePoint. */
export const MESAS_TI = [
  "TI - Aquisições e Trocas de Equipamentos",
  "TI - Chamados de ausência",
  "TI - Chamados EUA",
  "TI - CHAMADOS RH",
  "TI - Incidentes e Problemas",
] as const;

export function mesaParaFiltro(mesa: string): string {
  return (MESAS_TI as readonly string[]).includes(mesa) ? "TI" : mesa;
}

export function mesasDoFiltro(mesas: string[]): string[] {
  return [...new Set(mesas.map(mesaParaFiltro))];
}

export type Ticket = {
  id: string;
  numero: string;
  assunto: string;
  descricaoHtml: string;
  status: string;
  atribuidoId: string | null;
  atribuidoNome: string;
  autorNome: string;
  solucao: string;
  motivoCancelamento: string;
  mesa: string;
  categoria: string;
  category: string;
  prioridade: string;
  tipo: string;
  setor: string;
  criadoEm: string;
  modificadoEm: string;
  sla: string;
  situacaoSla: string;
  link: string;
};

export type EdicaoTicket = Partial<{
  assunto: string;
  status: string;
  atribuidoId: string | null;
  solucao: string;
  motivoCancelamento: string;
  mesa: string;
  categoria: string;
  category: string;
}>;

/** O quadro não precisa do HTML extenso; ele é consultado ao abrir o cartão. */
export type ResumoTicket = Omit<Ticket, "descricaoHtml">;

export function resumirTicket(ticket: Ticket): ResumoTicket {
  const { descricaoHtml: _descricaoHtml, ...resumo } = ticket;
  return resumo;
}

export type ItemTicket = { id: string; fields?: Record<string, unknown> };
export type ContextoTickets = { admin: boolean; departamento: string | null; userId?: string | null; email?: string | null };

const norm = (v: string | null | undefined) => (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
const SETORES_COM_ACESSO = ["ADMINISTRATIVO", "TECNOLOGIA", "TI"];
/** Contas nominais autorizadas fora dos setores exatos (Gabrielle Rossato). */
export const IDS_COM_ACESSO_TICKETS = ["37894b67-ce27-4d09-a31c-5ac4190a8ae6"] as const;
export const EMAILS_COM_ACESSO_TICKETS = ["gabrielle.rossato@cronoslogistics.com.br"] as const;

/** Só Administrativo, Tecnologia/TI, administradores do sistema e contas nominais autorizadas abrem o Kanban. */
export function podeAcessarTickets(ctx: ContextoTickets): boolean {
  if (ctx.admin || SETORES_COM_ACESSO.includes(norm(ctx.departamento))) return true;
  if (ctx.userId && (IDS_COM_ACESSO_TICKETS as readonly string[]).includes(ctx.userId)) return true;
  const email = (ctx.email ?? "").trim().toLowerCase();
  return email.length > 0 && (EMAILS_COM_ACESSO_TICKETS as readonly string[]).includes(email);
}

export const statusCancelado = (status: string) => norm(status) === "CANCELADO";
export const statusConcluido = (status: string) => norm(status) === "CONCLUIDO";
export const statusEncerrado = (status: string) => statusCancelado(status) || statusConcluido(status);

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** Texto simples a partir do HTML que o SharePoint guarda nos campos de texto formatado. */
export function htmlParaTexto(html: string): string {
  const comQuebras = html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<\/(div|li|h[1-6])>/gi, "\n");
  const semTags = sanitizeHtml(comQuebras, { allowedTags: [], allowedAttributes: {} });
  return semTags
    .replace(/&nbsp;|\u00a0/g, " ").replace(/&#58;/g, ":").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** HTML seguro para gravar no campo de texto formatado, preservando as quebras de linha. */
export function textoParaHtml(valor: string): string {
  const escapado = valor.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  if (!escapado) return "";
  return escapado.split(/\n{2,}/).map((p) => `<p>${p.replaceAll("\n", "<br>")}</p>`).join("");
}

export type CampoDescricao = { rotulo: string; valor: string };
export type DescricaoEstruturada = {
  campos: CampoDescricao[];
  linkFalha: { href: string; texto: string } | null;
  texto: string;
};

const ROTULO_DESCRICAO = /^([^:]{2,40}):\s*(.*)$/;

function linkDaCentral(html: string): { href: string; texto: string } | null {
  const re = /<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const texto = htmlParaTexto(m[2] ?? "");
    if (/central de falhas/i.test(texto) || /central de falhas/i.test(m[1] ?? "")) {
      return { href: m[1]!, texto: "Ver o erro completo na Central de Falhas" };
    }
  }
  return null;
}

/** Separa a descrição de erro (rótulo: valor) do texto livre, sem alterar o HTML original. */
export function estruturarDescricao(html: string): DescricaoEstruturada {
  const linkFalha = linkDaCentral(html);
  const texto = htmlParaTexto(html.replace(/<a\s[^>]*>[\s\S]*?<\/a>/gi, " "));
  if (/<table/i.test(html)) return { campos: [], linkFalha, texto: htmlParaTexto(html) };
  const campos: CampoDescricao[] = [];
  for (const linha of texto.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const m = linha.match(ROTULO_DESCRICAO);
    if (m?.[1] && m[2] !== undefined) {
      const rotulo = m[1].trim();
      let valor = m[2].trim();
      if (rotulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase() === "ITEM") valor = valor.replace(/^item\s+/i, "");
      campos.push({ rotulo, valor });
    } else if (campos.length) {
      campos[campos.length - 1]!.valor = `${campos[campos.length - 1]!.valor} ${linha}`.trim();
    } else {
      return { campos: [], linkFalha, texto: htmlParaTexto(html) };
    }
  }
  if (campos.length < 2) return { campos: [], linkFalha, texto: htmlParaTexto(html) };
  return { campos, linkFalha, texto };
}

/** Descrição só para leitura: marcação permitida e links relativos apontando para o SharePoint. */
export function limparDescricao(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "div", "br", "b", "strong", "i", "em", "u", "ul", "ol", "li", "a", "span", "table", "thead", "tbody", "tr", "td", "th", "h1", "h2", "h3", "h4", "blockquote", "pre"],
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["https", "http", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs["href"] ?? "";
        const destino = href.startsWith("/") && !href.startsWith("//") ? `${ORIGEM_SHAREPOINT}${href}` : href;
        return { tagName, attribs: { href: destino, target: "_blank", rel: "noopener noreferrer" } };
      },
    },
  });
}

export function normalizarTicket(item: ItemTicket, pessoas: Map<string, PessoaTicket>): Ticket {
  const f = item.fields ?? {};
  const atribuidoId = texto(f["Assignedto0LookupId"]) || null;
  return {
    id: String(item.id),
    numero: texto(f["Assunto"]) || `#${item.id}`,
    assunto: texto(f["Title"]) || "(sem assunto)",
    descricaoHtml: limparDescricao(texto(f["Description"])),
    status: texto(f["Status"]),
    atribuidoId,
    atribuidoNome: atribuidoId ? (pessoas.get(atribuidoId)?.nome ?? "") : "",
    autorNome: pessoas.get(texto(f["AuthorLookupId"]))?.nome ?? "",
    solucao: htmlParaTexto(texto(f["Solu_x00e7__x00e3_o"])),
    motivoCancelamento: texto(f["MotivoCancelamento"]),
    mesa: texto(f["MesadeTrabalho"]),
    categoria: texto(f["Categoria_x002d_Sub"]),
    category: texto(f["Category_x002d_Sub"]),
    prioridade: texto(f["Priori"]),
    tipo: texto(f["TipodeTicket"]),
    setor: texto(f["SetordoSolicitante_"]),
    criadoEm: texto(f["Created"]),
    modificadoEm: texto(f["Modified"]),
    sla: texto(f["SLAEsperado"]),
    situacaoSla: texto(f["Situa_x00e7__x00e3_o_x0020_do_x0"]),
    link: `${LINK_LISTA_TICKETS}/DispForm.aspx?ID=${encodeURIComponent(String(item.id))}`,
  };
}

/** Colunas do quadro: os status oficiais da lista, mais qualquer status em uso que não esteja nas opções. */
export function colunasDoQuadro(statusOficiais: string[], tickets: Pick<Ticket, "status">[]): string[] {
  const colunas = [...statusOficiais];
  for (const t of tickets) if (t.status && !colunas.includes(t.status)) colunas.push(t.status);
  return colunas;
}

export type NivelPrioridade = "alta" | "media" | "baixa";

/** Nível da prioridade vinda do SharePoint (ex.: "Alto/ High"). */
export function nivelPrioridade(prioridade: string): NivelPrioridade | null {
  const v = norm(prioridade);
  if (/\b(ALTO|ALTA|HIGH|URGENTE|URGENT|CRITICO|CRITICA|CRITICAL)\b/.test(v)) return "alta";
  if (/\b(MEDIO|MEDIA|MEDIUM|NORMAL|MODERADO|MODERADA)\b/.test(v)) return "media";
  if (/\b(BAIXO|BAIXA|LOW)\b/.test(v)) return "baixa";
  return null;
}

export type PeriodoTickets = "todos" | "dia" | "semana";

const formatoDiaBrasil = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

/** Dia civil de Brasília (AAAA-MM-DD) de um instante; vazio quando a data é inválida. */
export function diaBrasil(instante: string | Date): string {
  const d = typeof instante === "string" ? new Date(instante) : instante;
  if (instante === "" || Number.isNaN(d.getTime())) return "";
  const partes = Object.fromEntries(formatoDiaBrasil.formatToParts(d).map((p) => [p.type, p.value]));
  return `${partes["year"]}-${partes["month"]}-${partes["day"]}`;
}

const diaUtc = (dia: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  const d = new Date(`${dia}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dia ? null : d;
};

export function somarDias(dia: string, quantidade: number): string {
  const d = diaUtc(dia);
  if (!d) return dia;
  d.setUTCDate(d.getUTCDate() + quantidade);
  return d.toISOString().slice(0, 10);
}

/** Intervalo inclusivo do filtro: o próprio dia ou a semana de segunda a domingo que o contém. */
export function intervaloDoPeriodo(periodo: PeriodoTickets, dia: string): { inicio: string; fim: string } | null {
  const d = diaUtc(dia);
  if (periodo === "todos" || !d) return null;
  if (periodo === "dia") return { inicio: dia, fim: dia };
  const inicio = somarDias(dia, -((d.getUTCDay() + 6) % 7));
  return { inicio, fim: somarDias(inicio, 6) };
}

/** O ticket foi aberto dentro do intervalo, considerando o dia de Brasília. */
export function abertoNoIntervalo(criadoEm: string, intervalo: { inicio: string; fim: string } | null): boolean {
  if (!intervalo) return true;
  const dia = diaBrasil(criadoEm);
  return dia !== "" && dia >= intervalo.inicio && dia <= intervalo.fim;
}

/** O que falta preencher para o ticket poder ficar no status de destino. */
export function pendenciaParaStatus(status: string, dados: { solucao: string; motivoCancelamento: string }): string | null {
  if (statusConcluido(status) && !dados.solucao.trim()) return "Preencha a Solução / Sugestão para concluir o ticket.";
  if (statusCancelado(status) && !dados.motivoCancelamento.trim()) return "Informe o Motivo do Cancelamento para cancelar o ticket.";
  return null;
}

type ValorCampo = string | number | null;

/**
 * Compara a edição com o estado atual do SharePoint e devolve só os campos alterados.
 * Valores fora das opções da lista são recusados; a Descrição nunca é gravada.
 */
export function camposParaGravar(atual: Ticket, edicao: EdicaoTicket, opcoes: OpcoesTickets): Record<string, ValorCampo> {
  const campos: Record<string, ValorCampo> = {};
  const escolha = (valor: string | undefined, anterior: string, lista: string[], campo: string, rotulo: string, obrigatorio = false) => {
    if (valor === undefined) return;
    const v = valor.trim();
    if (v === anterior) return;
    if (!v) {
      if (obrigatorio) throw new Error(`${rotulo} é obrigatório.`);
      campos[campo] = null;
      return;
    }
    if (!lista.includes(v)) throw new Error(`${rotulo} inválido: "${v}" não existe na lista do SharePoint.`);
    campos[campo] = v;
  };

  if (edicao.assunto !== undefined) {
    const assunto = edicao.assunto.trim();
    if (!assunto) throw new Error("O Assunto é obrigatório.");
    if (assunto.length > 255) throw new Error("O Assunto aceita até 255 caracteres.");
    if (assunto !== atual.assunto) campos[CAMPO_TICKET.assunto] = assunto;
  }
  escolha(edicao.status, atual.status, opcoes.status, CAMPO_TICKET.status, "Status", true);
  escolha(edicao.mesa, atual.mesa, opcoes.mesas, CAMPO_TICKET.mesa, "Mesa de trabalho");
  escolha(edicao.categoria, atual.categoria, opcoes.categorias, CAMPO_TICKET.categoria, "Categoria");
  escolha(edicao.category, atual.category, opcoes.categories, CAMPO_TICKET.category, "Category");

  if (edicao.atribuidoId !== undefined) {
    const id = edicao.atribuidoId?.trim() || null;
    if (id !== atual.atribuidoId) {
      if (id === null) campos[CAMPO_TICKET.atribuido] = null;
      else {
        if (!/^\d+$/.test(id) || !opcoes.pessoas.some((p) => p.id === id)) throw new Error("Responsável inválido para este ticket.");
        campos[CAMPO_TICKET.atribuido] = Number(id);
      }
    }
  }
  const solucao = edicao.solucao !== undefined ? edicao.solucao.trim() : atual.solucao;
  if (solucao.length > 20_000) throw new Error("A Solução / Sugestão está longa demais.");
  if (solucao !== atual.solucao) campos[CAMPO_TICKET.solucao] = textoParaHtml(solucao);
  const motivo = edicao.motivoCancelamento !== undefined ? edicao.motivoCancelamento.trim() : atual.motivoCancelamento;
  if (motivo.length > 5_000) throw new Error("O Motivo do Cancelamento está longo demais.");
  if (motivo !== atual.motivoCancelamento) campos[CAMPO_TICKET.motivoCancelamento] = motivo || null;

  const statusFinal = typeof campos[CAMPO_TICKET.status] === "string" ? String(campos[CAMPO_TICKET.status]) : atual.status;
  if (statusFinal !== atual.status) {
    const pendencia = pendenciaParaStatus(statusFinal, { solucao, motivoCancelamento: motivo });
    if (pendencia) throw new Error(pendencia);
  }
  return campos;
}
