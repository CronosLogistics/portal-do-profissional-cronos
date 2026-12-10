/** Dados cadastrais do perfil lidos da lista Profissionais Brasil (somente campos públicos ao próprio profissional). */
import { normalizarEmail } from "./departamentos.rules";

const SITE = "cronoslogisticscombr.sharepoint.com,dc6d3de3-d3ee-4d0d-b0ba-b86afc2f715c,6caaae7c-2a4d-4322-82a8-354fe45cfde2";
const PROFISSIONAIS = "0e37d734-d94f-4832-9802-d3c2e7daf395";
const USUARIOS = "dcbf95ce-8b48-451e-b14f-eab5d8fa098f";
const GATEWAY = "https://connector-gateway.lovable.dev/azure_graph";

type Campos = { Title?: string; field_1?: string; field_2?: string; field_3?: string; field_4?: string; DATADENASC_x002e_?: string; Cargo0?: string; CARGO?: string; DEPARTAMENTOATUAL?: string; E_x002d_MAILCORPORATIVOLookupId?: number | string };
export type DadosCadastro = { cargo: string | null; departamento: string | null; escritorio: string | null; admissao: string | null; nascimento: string | null; regime: string | null };

let cache: { em: number; rows: { id: string; fields: Campos }[]; usuarios: Map<string, string> } | null = null;

async function ler<T>(path: string): Promise<T[]> {
  const key = process.env["LOVABLE_API_KEY"], graph = process.env["AZURE_GRAPH_API_KEY"];
  if (!key || !graph) throw new Error("Conexão Microsoft indisponível.");
  let url: string | null = `${GATEWAY}/v1.0/sites/${SITE}/${path}`;
  const rows: T[] = [];
  for (let i = 0; url && i < 20; i++) {
    const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${key}`, "X-Connection-Api-Key": graph }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Não foi possível ler o cadastro Microsoft [${res.status}].`);
    const data = (await res.json()) as { value: T[]; "@odata.nextLink"?: string };
    rows.push(...data.value);
    if (data["@odata.nextLink"]) {
      const next = new URL(data["@odata.nextLink"]);
      if (next.hostname !== "graph.microsoft.com" || !next.pathname.startsWith(`/v1.0/sites/${SITE}/`)) throw new Error("Paginação inesperada.");
      url = `${GATEWAY}${next.pathname}${next.search}`;
    } else url = null;
  }
  if (url) throw new Error("Consulta de profissionais incompleta.");
  return rows;
}

/** Datas do SharePoint chegam em UTC à meia-noite de Brasília. */
const dataCivil = (v?: string) => (v ? new Date(v).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : null);

async function carregar(force = false) {
  if (force || !cache || Date.now() - cache.em > 15 * 60_000) {
    const [rows, users] = await Promise.all([
      ler<{ id: string; fields: Campos }>(`lists/${PROFISSIONAIS}/items?$select=id&$expand=fields($select=Title,field_1,field_2,field_3,field_4,DATADENASC_x002e_,Cargo0,CARGO,DEPARTAMENTOATUAL,E_x002d_MAILCORPORATIVOLookupId)&$top=500`),
      ler<{ id: string; fields: { EMail?: string } }>(`lists/${USUARIOS}/items?$select=id&$expand=fields($select=EMail)&$top=500`),
    ]);
    cache = { em: Date.now(), rows, usuarios: new Map(users.map((u) => [u.id, normalizarEmail(u.fields.EMail ?? "")])) };
  }
  if (!cache) throw new Error("Cadastro Microsoft indisponível.");
  return cache;
}

const ativo = (f: Campos) => ["ATIVO", "EFETIVADO/ATIVO"].includes(f.field_1?.trim().toUpperCase() ?? "");

/** Cargo e departamento de todos os ativos, por e-mail corporativo (ignora e-mails duplicados). */
export async function cadastrosAtivos(force = false): Promise<Map<string, { cargo: string | null; departamento: string | null; admissao: string | null }>> {
  const c = await carregar(force);
  const out = new Map<string, { cargo: string | null; departamento: string | null; admissao: string | null }>();
  const dup = new Set<string>();
  for (const r of c.rows) {
    if (!ativo(r.fields)) continue;
    const e = c.usuarios.get(String(r.fields.E_x002d_MAILCORPORATIVOLookupId));
    if (!e) continue;
    if (out.has(e)) dup.add(e);
    out.set(e, { cargo: r.fields.Cargo0?.trim() || r.fields.CARGO?.trim() || null, departamento: r.fields.DEPARTAMENTOATUAL?.trim() || null, admissao: dataCivil(r.fields.field_4) });
  }
  dup.forEach((e) => out.delete(e));
  return out;
}

/** Ativos da lista sem e-mail corporativo (sem conta Microsoft): entram no organograma apenas com nome, cargo e departamento. */
export async function ativosSemEmailCorporativo(): Promise<{ id: string; nome: string; cargo: string | null; departamento: string | null; admissao: string | null }[]> {
  const c = await carregar();
  return c.rows
    .filter((r) => ativo(r.fields) && !r.fields.E_x002d_MAILCORPORATIVOLookupId && r.fields.Title?.trim())
    .map((r) => ({ id: String(r.id), nome: r.fields.Title!.trim(), cargo: r.fields.Cargo0?.trim() || r.fields.CARGO?.trim() || null, departamento: r.fields.DEPARTAMENTOATUAL?.trim() || null, admissao: dataCivil(r.fields.field_4) }));
}

export async function cadastroDoEmail(email: string): Promise<DadosCadastro | null> {
  const cache = await carregar();
  const alvo = normalizarEmail(email);
  const meus = cache.rows.filter((r) => ["ATIVO", "EFETIVADO/ATIVO"].includes(r.fields.field_1?.trim().toUpperCase() ?? "") && cache.usuarios.get(String(r.fields.E_x002d_MAILCORPORATIVOLookupId)) === alvo);
  if (meus.length !== 1) return null;
  const primeiro = meus[0];
  if (!primeiro) return null;
  const f = primeiro.fields;
  return {
    cargo: f.Cargo0?.trim() || f.CARGO?.trim() || null,
    departamento: f.DEPARTAMENTOATUAL?.trim() || null,
    escritorio: f.field_3?.trim() || null,
    admissao: dataCivil(f.field_4),
    nascimento: dataCivil(f.DATADENASC_x002e_),
    regime: f.field_2?.trim() || null,
  };
}

/** IDs (lista Profissionais Brasil) das linhas ativas cujo e-mail corporativo é o informado. */
export async function idsProfissionalDoEmail(email: string): Promise<string[]> {
  const cache = await carregar();
  const alvo = normalizarEmail(email);
  return cache.rows
    .filter((r) => ["ATIVO", "EFETIVADO/ATIVO"].includes(r.fields.field_1?.trim().toUpperCase() ?? "") && cache.usuarios.get(String(r.fields.E_x002d_MAILCORPORATIVOLookupId)) === alvo)
    .map((r) => String(r.id));
}
