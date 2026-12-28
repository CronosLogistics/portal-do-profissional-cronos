import { CAMPOS_LEITURA, normalizarTicket, resumirTicket, type ItemTicket, type OpcoesTickets, type PessoaTicket, type Ticket, type ResumoTicket } from "./tickets.rules";

const GATEWAY = "https://connector-gateway.lovable.dev/microsoft_sharepoint";
const SITE = "cronoslogisticscombr.sharepoint.com,fd940450-228b-4ce0-b55c-216ed61efc97,cbcbbfdd-3b8e-40ab-8d8b-a5b6282f198a";
const LISTA_TICKETS = "55222af9-c012-4b03-a3b3-a7b068b00d3f";
const LISTA_USUARIOS = "b9252779-2729-4efc-8f5b-89f94ddec3c1";
const CACHE_ITENS_MS = 15_000;
const CACHE_APOIO_MS = 10 * 60_000;

function cabecalhos(extra: Record<string, string> = {}) {
  const chave = process.env["LOVABLE_API_KEY"], conexao = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  if (!chave || !conexao) throw new Error("Conexão com o SharePoint não configurada.");
  return { Authorization: `Bearer ${chave}`, "X-Connection-Api-Key": conexao, Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly", ...extra };
}

async function falha(res: Response, acao: string): Promise<never> {
  console.error(`Tickets SharePoint ${acao} [${res.status}]: ${(await res.text()).slice(0, 500)}`);
  if (res.status === 403) throw new Error("A conexão do portal não tem permissão na lista de tickets do SharePoint.");
  throw new Error(`Não foi possível ${acao} os tickets no SharePoint (${res.status}). Tente novamente em instantes.`);
}

async function lerTudo<T>(caminho: string): Promise<T[]> {
  let url: string | null = `${GATEWAY}${caminho}`;
  const todos: T[] = [];
  for (let p = 0; url && p < 30; p++) {
    const res: Response = await fetch(url, { headers: cabecalhos(), signal: AbortSignal.timeout(25_000) });
    if (!res.ok) await falha(res, "consultar");
    const corpo = (await res.json()) as { value: T[]; "@odata.nextLink"?: string };
    todos.push(...corpo.value);
    const proximo = corpo["@odata.nextLink"];
    if (proximo) {
      const u = new URL(proximo);
      if (u.hostname !== "graph.microsoft.com" || !u.pathname.startsWith("/v1.0/")) throw new Error("Paginação inesperada do Microsoft.");
      url = `${GATEWAY}${u.pathname.slice("/v1.0".length)}${u.search}`;
    } else url = null;
  }
  if (url) throw new Error("A lista de tickets excedeu o limite de páginas.");
  return todos;
}

// Guardam só valores concluídos, nunca promessas (uma promessa não resolve para outra requisição no servidor).
let cacheItens: { em: number; itens: ItemTicket[] } | null = null;
let cacheApoio: { em: number; pessoas: Map<string, PessoaTicket>; escolhas: Pick<OpcoesTickets, "status" | "mesas" | "categorias" | "categories"> } | null = null;

const selecao = CAMPOS_LEITURA.join(",");
const selecaoQuadro = CAMPOS_LEITURA.filter((campo) => campo !== "Description").join(",");

async function itens(forcar = false): Promise<ItemTicket[]> {
  if (!forcar && cacheItens && Date.now() - cacheItens.em < CACHE_ITENS_MS) return cacheItens.itens;
  const lidos = await lerTudo<ItemTicket>(`/sites/${SITE}/lists/${LISTA_TICKETS}/items?$select=id&$expand=fields($select=${selecaoQuadro})&$top=999`);
  cacheItens = { em: Date.now(), itens: lidos };
  return lidos;
}

type ColunaSp = { name?: string; choice?: { choices?: string[] } };
type UsuarioSp = { id: string; fields?: { Title?: string; EMail?: string } };

async function apoio() {
  if (cacheApoio && Date.now() - cacheApoio.em < CACHE_APOIO_MS) return cacheApoio;
  const [colunas, usuarios] = await Promise.all([
    lerTudo<ColunaSp>(`/sites/${SITE}/lists/${LISTA_TICKETS}/columns?$top=200`),
    lerTudo<UsuarioSp>(`/sites/${SITE}/lists/${LISTA_USUARIOS}/items?$select=id&$expand=fields($select=Title,EMail)&$top=999`),
  ]);
  const escolhasDe = (nome: string) => colunas.find((c) => c.name === nome)?.choice?.choices ?? [];
  const status = escolhasDe("Status");
  if (!status.length) throw new Error("Não foi possível ler os status da lista de tickets.");
  const pessoas = new Map<string, PessoaTicket>();
  for (const u of usuarios) {
    const email = (u.fields?.EMail ?? "").trim().toLowerCase();
    if (!email) continue;
    pessoas.set(String(u.id), { id: String(u.id), nome: (u.fields?.Title ?? email).replace(/\s+-\s+Cronos Logistics$/i, "").trim(), email });
  }
  cacheApoio = { em: Date.now(), pessoas, escolhas: { status, mesas: escolhasDe("MesadeTrabalho"), categorias: escolhasDe("Categoria_x002d_Sub"), categories: escolhasDe("Category_x002d_Sub") } };
  return cacheApoio;
}

/** Pessoas que podem receber um ticket: quem já atende tickets na lista e quem está consultando. */
function pessoasAtribuiveis(lista: ItemTicket[], pessoas: Map<string, PessoaTicket>, emailUsuario: string): PessoaTicket[] {
  const ids = new Set<string>();
  for (const item of lista) {
    const id = item.fields?.["Assignedto0LookupId"];
    if (typeof id === "string" || typeof id === "number") ids.add(String(id));
  }
  const email = emailUsuario.trim().toLowerCase();
  for (const p of pessoas.values()) if (email && p.email === email) ids.add(p.id);
  return [...ids].flatMap((id) => pessoas.get(id) ?? []).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function quadro(emailUsuario: string, forcar = false): Promise<{ tickets: ResumoTicket[]; opcoes: OpcoesTickets; lidoEm: string }> {
  const [lista, base] = await Promise.all([itens(forcar), apoio()]);
  return {
    tickets: lista.map((item) => resumirTicket(normalizarTicket({ ...item, fields: { ...item.fields, Description: "" } }, base.pessoas))),
    opcoes: { ...base.escolhas, pessoas: pessoasAtribuiveis(lista, base.pessoas, emailUsuario) },
    lidoEm: new Date(cacheItens?.em ?? Date.now()).toISOString(),
  };
}

async function lerItem(id: string): Promise<ItemTicket | null> {
  const res = await fetch(`${GATEWAY}/sites/${SITE}/lists/${LISTA_TICKETS}/items/${encodeURIComponent(id)}?$select=id&$expand=fields($select=${selecao})`, { headers: cabecalhos(), signal: AbortSignal.timeout(25_000) });
  if (res.status === 404) return null;
  if (!res.ok) await falha(res, "consultar");
  const item = (await res.json()) as ItemTicket;
  return { id: String(item.id), fields: item.fields ?? {} };
}

/** Lê o ticket direto do SharePoint (sem cache), para comparar a edição com o estado real. */
export async function ticketAtual(id: string, emailUsuario: string): Promise<{ ticket: Ticket; opcoes: OpcoesTickets } | null> {
  const [item, lista, base] = await Promise.all([lerItem(id), itens(), apoio()]);
  if (!item) return null;
  return { ticket: normalizarTicket(item, base.pessoas), opcoes: { ...base.escolhas, pessoas: pessoasAtribuiveis([...lista, item], base.pessoas, emailUsuario) } };
}

/** Grava só os campos alterados e devolve o ticket como ficou no SharePoint. */
export async function gravarTicket(id: string, campos: Record<string, string | number | null>): Promise<Ticket> {
  const res = await fetch(`${GATEWAY}/sites/${SITE}/lists/${LISTA_TICKETS}/items/${encodeURIComponent(id)}/fields`, {
    method: "PATCH",
    headers: cabecalhos({ "Content-Type": "application/json" }),
    body: JSON.stringify(campos),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) await falha(res, "gravar");
  cacheItens = null;
  const [item, base] = await Promise.all([lerItem(id), apoio()]);
  if (!item) throw new Error("O ticket não foi encontrado depois da gravação.");
  return normalizarTicket(item, base.pessoas);
}
