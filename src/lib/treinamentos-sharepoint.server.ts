import type { Json } from "@/integrations/supabase/types";
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { chamadaDoPedido, type PedidoFluxo } from "./treinamentos-fluxos.rules";
import { chamarFluxo } from "./treinamentos-fluxos.server";
import {
  agendamentoDoItem,
  anexoDoItem,
  avaliacaoDoItem,
  camposDaAvaliacao,
  camposDaPresenca,
  camposDoAgendamento,
  camposDoTreinamento,
  camposPadraoNovoTreinamento,
  CAMPOS_PADRAO_NOVO_AGENDAMENTO,
  chaveAvaliacao,
  comIdsDefinitivos,
  complementoDoAgendamento,
  diferencaDeCampos,
  ehIdSharePoint,
  idTurma,
  instrutoresInternosDe,
  linksDeReuniao,
  montarTurmas,
  nomeSemSufixo,
  pontuacaoDoItem,
  presencaDoItem,
  semVazios,
  treinamentoDoItem,
  type CamposSp,
  type ComplementoAgendamento,
  type ComplementoCadastro,
  type ItemSp,
  type PessoaSp,
  type ResolucaoSp,
} from "./treinamentos-sharepoint.rules";
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  AvisoTreinamento,
  CodigoTurma,
  PresencaHistorico,
  DepartamentoOpcao,
  SalaOpcao,
  ProfissionalRef,
  RegistroAuditoriaManual,
  TipoAviso,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

/**
 * Fonte real de Treinamentos: listas do SharePoint (01, 02, Presença - Histórico, 06, Confirmações de Vídeo Aula,
 * Pontuação semestral) e, no banco do portal, as turmas, os avisos e os complementos que as listas não guardam.
 * Só é chamada por funções de servidor que já autenticaram e autorizaram a pessoa.
 */

const SITE = "cronoslogisticscombr.sharepoint.com,dc6d3de3-d3ee-4d0d-b0ba-b86afc2f715c,6caaae7c-2a4d-4322-82a8-354fe45cfde2";
const LEITURA = "https://connector-gateway.lovable.dev/azure_graph/v1.0";
const GRAVACAO = "https://connector-gateway.lovable.dev/microsoft_sharepoint";
const LISTAS = {
  treinamentos: "338f09f0-7aa4-46b2-96cc-7b5273ec402f",
  agendamentos: "6735becd-120c-4c36-bf50-b87c93bd2ddb",
  presencas: "cf99c2bc-d02e-4592-ab6f-5e2a3865ecce",
  avaliacoes: "a930a5c3-f2b1-4728-bab2-4acab8436d7a",
  pontuacoes: "887d02b2-e357-41bb-acf2-2b9b4f70eb41",
  salas: "3deb8fe4-f361-4b8b-a631-9b9d67417de4",
  usuarios: "dcbf95ce-8b48-451e-b14f-eab5d8fa098f",
  profissionais: "0e37d734-d94f-4832-9802-d3c2e7daf395",
  anexos: "e1f03eae-fb54-40ee-bf5a-d09835cd32ce",
  departamentos: "d51e41a8-32ca-41b8-bd98-76b9027db451",
} as const;
const CAMPOS_ANEXOS = "Solicita_x00e7__x00e3_odeTreinamLookupId,Turma,Status,PrazoParticipantes";
const VALIDADE_CACHE_MS = 20_000;
const CAMPOS_PRESENCA = "Title,TreinamentoLookupId,ProfissionalLookupId,Presen_x00e7_a,Turma,Contabilizado,Departamento,Marcadopelorespons_x00e1_vel,Respostadoparticipante,Dataehoradaresposta,ValidadopelaGest_x00e3_odePessoa";

async function lerLista(lista: string, campos?: string): Promise<ItemSp[]> {
  const chave = process.env["LOVABLE_API_KEY"], conexao = process.env["AZURE_GRAPH_API_KEY"];
  if (!chave || !conexao) throw new Error("Conexão com o Microsoft não configurada.");
  let url: string | null = `${LEITURA}/sites/${SITE}/lists/${lista}/items?$select=id&$expand=fields${campos ? `($select=${campos})` : ""}&$top=999`;
  const itens: ItemSp[] = [];
  for (let pagina = 0; url && pagina < 30; pagina++) {
    const resposta: Response = await fetch(url, { headers: { Authorization: `Bearer ${chave}`, "X-Connection-Api-Key": conexao }, signal: AbortSignal.timeout(25_000) });
    if (!resposta.ok) {
      console.error(`Treinamentos SharePoint leitura [${resposta.status}]: ${await resposta.text()}`);
      throw new Error(`Não foi possível consultar os treinamentos no SharePoint (${resposta.status}).`);
    }
    const corpo = (await resposta.json()) as { value: { id: string; fields?: Record<string, unknown> }[]; "@odata.nextLink"?: string };
    for (const item of corpo.value) itens.push({ id: String(item.id), fields: item.fields ?? {} });
    const proxima = corpo["@odata.nextLink"];
    if (!proxima) { url = null; continue; }
    const destino = new URL(proxima);
    if (destino.hostname !== "graph.microsoft.com" || destino.protocol !== "https:") throw new Error("Paginação inesperada do Microsoft.");
    url = `${LEITURA}${destino.pathname.replace(/^\/v1\.0/, "")}${destino.search}`;
  }
  if (url) throw new Error("A consulta de treinamentos excedeu o limite de páginas.");
  return itens;
}

async function lerItem(lista: string, id: string): Promise<ItemSp | null> {
  if (!ehIdSharePoint(id)) return null;
  const chave = process.env["LOVABLE_API_KEY"], conexao = process.env["AZURE_GRAPH_API_KEY"];
  if (!chave || !conexao) throw new Error("Conexão com o Microsoft não configurada.");
  const url = `${LEITURA}/sites/${SITE}/lists/${lista}/items/${encodeURIComponent(id)}?$select=id&$expand=fields`;
  const resposta = await fetch(url, { headers: { Authorization: `Bearer ${chave}`, "X-Connection-Api-Key": conexao }, signal: AbortSignal.timeout(25_000) });
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    console.error(`Treinamentos SharePoint leitura item [${resposta.status}]: ${await resposta.text()}`);
    throw new Error(`Não foi possível consultar o treinamento no SharePoint (${resposta.status}).`);
  }
  const item = (await resposta.json()) as { id: string; fields?: Record<string, unknown> };
  return { id: String(item.id), fields: item.fields ?? {} };
}

async function gravarSp(lista: string, caminho: string, metodo: "POST" | "PATCH", corpo: unknown): Promise<Record<string, unknown>> {
  const chave = process.env["LOVABLE_API_KEY"], conexao = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  if (!chave || !conexao) throw new Error("Conexão com o SharePoint não configurada.");
  const resposta = await fetch(`${GRAVACAO}/sites/${SITE}/lists/${lista}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${chave}`, "X-Connection-Api-Key": conexao, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(25_000),
  });
  if (!resposta.ok) {
    console.error(`Treinamentos SharePoint gravação [${resposta.status}] ${metodo} ${caminho}: ${await resposta.text()}`);
    throw new Error(`Não foi possível gravar no SharePoint (${resposta.status}). Tente novamente em instantes.`);
  }
  return resposta.status === 204 ? {} : ((await resposta.json()) as Record<string, unknown>);
}

function idDoItemCriado(corpo: Record<string, unknown>): string {
  const campos = corpo["fields"] && typeof corpo["fields"] === "object" ? (corpo["fields"] as Record<string, unknown>) : undefined;
  for (const candidato of [corpo["id"], corpo["Id"], campos?.["id"], campos?.["ID"]]) {
    if (typeof candidato === "number" && Number.isInteger(candidato) && candidato > 0) return String(candidato);
    if (typeof candidato === "string" && /^\d+$/.test(candidato.trim())) return candidato.trim();
  }
  return "";
}

const criarItem = async (lista: string, campos: CamposSp): Promise<string> => {
  const id = idDoItemCriado(await gravarSp(lista, "/items", "POST", { fields: campos }));
  if (!id) throw new Error("O SharePoint não confirmou a gravação.");
  return id;
};
const atualizarItem = async (lista: string, id: string, campos: CamposSp): Promise<void> => {
  if (Object.keys(campos).length === 0) return;
  await gravarSp(lista, `/items/${encodeURIComponent(id)}/fields`, "PATCH", campos);
};

async function banco() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Complementos = { cadastro: Map<string, ComplementoCadastro>; agendamento: Map<string, ComplementoAgendamento>; presenca: Map<string, RegistroAuditoriaManual[]> };
type Estado = {
  em: number;
  dados: DadosTreinamentos & { avaliacoes: readonly AvaliacaoTreinamento[] };
  diretorio: ProfissionalRef[];
  usuarios: Map<string, PessoaSp>;
  idPorEmail: Map<string, number>;
  idSalaPorNome: Map<string, number>;
  idsSala: Set<number>;
  departamentos: DepartamentoOpcao[];
  salas: SalaOpcao[];
  complementos: Complementos;
};
/** Só o estado já carregado fica em memória; a promessa da leitura nunca é compartilhada entre requisições. */
let cache: Estado | null = null;

async function lerBanco(): Promise<{ turmas: TurmaPresenca[]; complementos: Complementos }> {
  const admin = await banco();
  const [turmas, complementos] = await Promise.all([
    admin.from("treinamentos_turmas").select("agendamento_id,codigo,dados"),
    admin.from("treinamentos_complementos").select("lista,item_id,dados"),
  ]);
  if (turmas.error || complementos.error) {
    console.error("Treinamentos banco:", turmas.error?.message ?? complementos.error?.message);
    throw new Error("Não foi possível consultar as turmas no portal.");
  }
  const mapas: Complementos = { cadastro: new Map(), agendamento: new Map(), presenca: new Map() };
  for (const linha of complementos.data) {
    const bruto = linha.dados ?? {};
    const dados = (typeof bruto === "string" ? JSON.parse(bruto) : bruto) as Record<string, unknown>;
    const itemId = String(linha.item_id);
    if (linha.lista === "cadastro") mapas.cadastro.set(itemId, dados as ComplementoCadastro);
    else if (linha.lista === "agendamento") mapas.agendamento.set(itemId, dados as ComplementoAgendamento);
    else if (linha.lista === "presenca") mapas.presenca.set(itemId, Array.isArray(dados["auditoria"]) ? (dados["auditoria"] as RegistroAuditoriaManual[]) : []);
  }
  return {
    turmas: turmas.data.map((linha) => ({ ...(linha.dados as unknown as TurmaPresenca), agendamentoId: linha.agendamento_id, codigoTurma: linha.codigo as CodigoTurma, id: idTurma(linha.agendamento_id, linha.codigo as CodigoTurma) })),
    complementos: mapas,
  };
}

async function carregar(): Promise<Estado> {
  const [usuariosSp, itens01, itens02, itensPresenca, itens06, itensPontos, itensSalas, itensProfissionais, itensAnexos, itensDepartamentos, doBanco] = await Promise.all([
    lerLista(LISTAS.usuarios, "Title,EMail"),
    lerLista(LISTAS.treinamentos),
    lerLista(LISTAS.agendamentos),
    lerLista(LISTAS.presencas, CAMPOS_PRESENCA),
    lerLista(LISTAS.avaliacoes),
    lerLista(LISTAS.pontuacoes, "Title,NomeLookupId,TotaldePontua_x00e7__x00e3_o,Ano,Semestre"),
    lerLista(LISTAS.salas, "Title"),
    lerLista(LISTAS.profissionais, "field_1,field_3,DEPARTAMENTOATUAL,E_x002d_MAILCORPORATIVOLookupId"),
    lerLista(LISTAS.anexos, CAMPOS_ANEXOS),
    lerLista(LISTAS.departamentos, "Title"),
    lerBanco(),
  ]);

  const usuarios = new Map<string, PessoaSp>();
  const idPorEmail = new Map<string, number>();
  const nomes: Record<string, string> = {};
  for (const item of usuariosSp) {
    const email = normalizarEmail(typeof item.fields["EMail"] === "string" ? item.fields["EMail"] : "");
    if (!email) continue;
    const nome = nomeSemSufixo(typeof item.fields["Title"] === "string" ? item.fields["Title"] : "") || email;
    usuarios.set(item.id, { email, nome });
    if (!idPorEmail.has(email)) { idPorEmail.set(email, Number(item.id)); nomes[email] = nome; }
  }

  const salas = new Map<string, string>();
  const idSalaPorNome = new Map<string, number>();
  const idsSala = new Set<number>();
  const listaSalas: SalaOpcao[] = [];
  for (const item of itensSalas) {
    const nome = typeof item.fields["Title"] === "string" ? item.fields["Title"].trim() : "";
    if (!nome) continue;
    const id = Number(item.id);
    salas.set(item.id, nome);
    idSalaPorNome.set(nome.toLowerCase(), id);
    if (Number.isInteger(id) && id > 0) idsSala.add(id);
    listaSalas.push({ id: item.id, nome });
  }
  listaSalas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const diretorio: ProfissionalRef[] = [];
  const vistos = new Set<string>();
  for (const item of itensProfissionais) {
    const situacao = typeof item.fields["field_1"] === "string" ? item.fields["field_1"].trim().toUpperCase() : "";
    if (situacao !== "ATIVO" && situacao !== "EFETIVADO/ATIVO") continue;
    const pessoa = usuarios.get(String(item.fields["E_x002d_MAILCORPORATIVOLookupId"] ?? ""));
    if (!pessoa || vistos.has(pessoa.email)) continue;
    vistos.add(pessoa.email);
    diretorio.push({
      email: pessoa.email,
      nome: pessoa.nome,
      departamento: typeof item.fields["DEPARTAMENTOATUAL"] === "string" ? item.fields["DEPARTAMENTOATUAL"].trim() : "",
      escritorio: typeof item.fields["field_3"] === "string" ? item.fields["field_3"].trim() : "",
    });
  }

  const departamentos = new Map(diretorio.map((p) => [p.email, p.departamento]));
  const treinamentos = itens01.map((item) => treinamentoDoItem(item, usuarios, doBanco.complementos.cadastro.get(item.id)));
  const porId = new Map(treinamentos.map((t) => [t.id, t]));
  const links: Record<string, Partial<Record<CodigoTurma, string>>> = {};
  const agendamentos = itens02.map((item) => {
    links[item.id] = linksDeReuniao(item);
    const treinamentoId = String(item.fields["TreinamentoLookupId"] ?? "");
    return agendamentoDoItem(item, usuarios, porId.get(treinamentoId), salas, doBanco.complementos.agendamento.get(item.id));
  });
  const avaliacoes = itens06.map((item) => avaliacaoDoItem(item, usuarios)).filter((a): a is AvaliacaoTreinamento => a !== null);
  const avaliadas = new Set(avaliacoes.map((a) => chaveAvaliacao(a.Agendamento, a.Turma, a.Participante)));
  const presencas = itensPresenca
    .map((item) => presencaDoItem(item, usuarios, avaliadas, doBanco.complementos.presenca.get(item.id)))
    .filter((p): p is PresencaHistorico => p !== null)
    // Linhas antigas não têm o departamento copiado: vale o atual da Profissionais Brasil.
    .map((p) => (p.departamento ? p : { ...p, departamento: departamentos.get(p.participanteEmail) ?? "" }));

  return {
    em: Date.now(),
    dados: {
      treinamentos,
      agendamentos,
      turmas: montarTurmas({ agendamentos, links, gravadas: doBanco.turmas, diretorio, anexos: itensAnexos.map(anexoDoItem).filter((a) => a !== null) }),
      presencas,
      avaliacoes,
      pontuacoes: itensPontos.map((item) => pontuacaoDoItem(item, usuarios)).filter((p) => p !== null),
      nomes,
    },
    diretorio,
    usuarios,
    idPorEmail,
    idSalaPorNome,
    idsSala,
    salas: listaSalas,
    departamentos: itensDepartamentos
      .map((item) => ({ id: item.id, nome: typeof item.fields["Title"] === "string" ? item.fields["Title"].trim() : "" }))
      .filter((d) => d.nome)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    complementos: doBanco.complementos,
  };
}

async function estado(): Promise<Estado> {
  if (cache && Date.now() - cache.em < VALIDADE_CACHE_MS) return cache;
  const novo = await carregar();
  cache = novo;
  return novo;
}
const invalidar = () => { cache = null; };

const resolucao = (e: Estado): ResolucaoSp => ({
  idUsuario: (email) => e.idPorEmail.get(normalizarEmail(email)),
  idSala: (nome) => {
    const n = Number(nome);
    if (Number.isInteger(n) && e.idsSala.has(n)) return n;
    return e.idSalaPorNome.get(nome.trim().toLowerCase());
  },
});

async function gravarComplemento(lista: "cadastro" | "agendamento" | "presenca", itemId: string, dados: unknown): Promise<void> {
  const admin = await banco();
  const { error } = await admin.from("treinamentos_complementos").upsert({ lista, item_id: itemId, dados: dados as NonNullable<Json>, atualizado_em: new Date().toISOString() }, { onConflict: "lista,item_id" });
  if (error) { console.error("Treinamentos complemento:", error.message); throw new Error("Não foi possível gravar no portal."); }
}

async function gravarTurmas(turmas: readonly TurmaPresenca[]): Promise<void> {
  if (turmas.length === 0) return;
  const admin = await banco();
  const { error } = await admin.from("treinamentos_turmas").upsert(
    turmas.map((turma) => ({ agendamento_id: turma.agendamentoId, codigo: turma.codigoTurma, dados: { ...turma, id: idTurma(turma.agendamentoId, turma.codigoTurma) } as unknown as NonNullable<Json>, atualizado_em: new Date().toISOString() })),
    { onConflict: "agendamento_id,codigo" },
  );
  if (error) { console.error("Treinamentos turmas:", error.message); throw new Error("Não foi possível gravar a turma no portal."); }
}

/** Grava só o que mudou em cada presença; as linhas em si são criadas pelo fluxo Registrar Resultado. */
async function gravarPresencas(e: Estado, presencas: readonly PresencaHistorico[]): Promise<void> {
  const pendentes = presencas.filter((p) => ehIdSharePoint(p.id));
  for (let i = 0; i < pendentes.length; i += 4) {
    await Promise.all(pendentes.slice(i, i + 4).map(async (nova) => {
      const atual = e.dados.presencas.find((p) => p.id === nova.id);
      await atualizarItem(LISTAS.presencas, nova.id, atual ? diferencaDeCampos(camposDaPresenca(atual), camposDaPresenca(nova)) : camposDaPresenca(nova));
      if (JSON.stringify(atual?.auditoria ?? []) !== JSON.stringify(nova.auditoria)) await gravarComplemento("presenca", nova.id, { auditoria: nova.auditoria });
    }));
  }
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

export async function dadosTreinamentos(): Promise<DadosTreinamentos & { avaliacoes: readonly AvaliacaoTreinamento[] }> {
  return (await estado()).dados;
}
export async function catalogoTreinamentos(): Promise<readonly TreinamentoCatalogo[]> {
  return (await estado()).dados.treinamentos;
}
export async function treinamentoPorId(id: string): Promise<TreinamentoCatalogo | null> {
  const e = await estado();
  const encontrado = e.dados.treinamentos.find((t) => t.id === id);
  if (encontrado) return encontrado;
  const item = await lerItem(LISTAS.treinamentos, id);
  if (!item) return null;
  const admin = await banco();
  const { data } = await admin.from("treinamentos_complementos").select("dados").eq("lista", "cadastro").eq("item_id", id).maybeSingle();
  const complemento = (data?.dados as ComplementoCadastro | undefined) ?? e.complementos.cadastro.get(id) ?? {};
  return treinamentoDoItem(item, e.usuarios, complemento);
}
export async function diretorioProfissionais(): Promise<readonly ProfissionalRef[]> {
  return (await estado()).diretorio;
}
export async function departamentosAgendamento(): Promise<readonly DepartamentoOpcao[]> {
  return (await estado()).departamentos;
}
export async function salasAgendamento(): Promise<readonly SalaOpcao[]> {
  return (await estado()).salas;
}

// ---------------------------------------------------------------------------
// Gravação
// ---------------------------------------------------------------------------

/**
 * Chama um dos fluxos do Power Automate (aprovação do cadastro, atualizar agendamento, vídeo aula, presença) e
 * descarta o cache: o fluxo responde 202 e muda as listas em segundo plano, então a próxima leitura busca de novo.
 */
export async function acionarFluxo(pedido: PedidoFluxo): Promise<void> {
  try {
    await chamarFluxo(chamadaDoPedido(pedido));
  } finally {
    invalidar();
  }
}

export async function gravarAvaliacao(avaliacao: AvaliacaoTreinamento, presenca: PresencaHistorico): Promise<void> {
  const e = await estado();
  const participante = e.idPorEmail.get(normalizarEmail(avaliacao.Participante));
  if (participante === undefined) throw new Error("Seu usuário ainda não está na lista de pessoas do SharePoint de Gestão de Pessoas.");
  const turma = e.dados.turmas.find((t) => t.id === presenca.turmaId);
  await criarItem(LISTAS.avaliacoes, semVazios(camposDaAvaliacao(avaliacao, participante, turma?.inicioUtc ?? avaliacao.DataResposta)));
  invalidar();
}

/** Cria (ID ainda provisório) ou atualiza o cadastro; devolve o ID do item na lista 01. */
export async function gravarTreinamento(treinamento: TreinamentoCatalogo): Promise<string> {
  const e = await estado();
  const { idUsuario } = resolucao(e);
  const semId = instrutoresInternosDe(treinamento).filter((i) => idUsuario(i.email) === undefined);
  if (semId.length) {
    throw new Error(`${semId.map((i) => i.nome).join(", ")} ainda não ${semId.length === 1 ? "está" : "estão"} na lista de pessoas do SharePoint de Gestão de Pessoas. Peça à GP para incluir antes de cadastrar.`);
  }
  const campos = camposDoTreinamento(treinamento, idUsuario);
  const atual = e.dados.treinamentos.find((t) => t.id === treinamento.id);
  let id = treinamento.id;
  if (atual && ehIdSharePoint(id)) {
    await atualizarItem(LISTAS.treinamentos, id, diferencaDeCampos(camposDoTreinamento(atual, idUsuario), campos));
  } else {
    id = await criarItem(LISTAS.treinamentos, semVazios({ ...camposPadraoNovoTreinamento(treinamento), ...campos }));
  }
  const complemento: ComplementoCadastro = {
    ...(e.complementos.cadastro.get(id) ?? {}),
    ...(atual ? {} : { responsavelEmail: normalizarEmail(treinamento.responsavelEmail), setor: treinamento.setor }),
    ...(treinamento.materialApoioUrl ? { materialApoioUrl: treinamento.materialApoioUrl } : {}),
  };
  if (!atual || e.complementos.cadastro.has(id)) await gravarComplemento("cadastro", id, complemento);
  invalidar();
  return id;
}

/**
 * Cria ou atualiza o agendamento na lista 02 (só os campos que mudaram) e devolve o ID do item. Com `geradas`,
 * as turmas do agendamento são regravadas no portal; as presenças continuam sendo criadas pelo fluxo.
 */
export async function gravarAgendamento(
  agendamento: AgendamentoTreinamento,
  geradas?: { turmas: readonly TurmaPresenca[]; presencas: readonly PresencaHistorico[] },
): Promise<string> {
  const e = await estado();
  const resolver = resolucao(e);
  const titulo = e.dados.treinamentos.find((t) => t.id === agendamento.treinamentoId)?.titulo ?? "Treinamento";
  const novo = camposDoAgendamento(agendamento, titulo, resolver);
  if (agendamento.formato !== "Vídeo aula") {
    for (const turma of agendamento.turmas) {
      if (turma.modalidadeTeams === "online") continue;
      const idSala = turma.salaId && /^\d+$/.test(turma.salaId) ? Number(turma.salaId) : turma.sala ? resolver.idSala(turma.sala) : undefined;
      if (!idSala) throw new Error(`${turma.codigo}: escolha a sala na Lista de Salas.`);
    }
  }
  const atual = e.dados.agendamentos.find((a) => a.id === agendamento.id);
  let id = agendamento.id;
  if (atual && ehIdSharePoint(id)) {
    const mudancas = diferencaDeCampos(camposDoAgendamento(atual, titulo, resolver).campos, novo.campos);
    const mexeEmPessoas = Object.keys(mudancas).some((campo) => campo.endsWith("LookupId") && campo !== "TreinamentoLookupId");
    if (mexeEmPessoas && novo.semCadastro.length) throw new Error(mensagemSemCadastro(novo.semCadastro));
    await atualizarItem(LISTAS.agendamentos, id, mudancas);
  } else {
    if (novo.semCadastro.length) throw new Error(mensagemSemCadastro(novo.semCadastro));
    id = await criarItem(LISTAS.agendamentos, semVazios({ ...CAMPOS_PADRAO_NOVO_AGENDAMENTO, ...novo.campos }));
  }
  await gravarComplemento("agendamento", id, complementoDoAgendamento(agendamento));

  if (geradas) {
    const turmas = comIdsDefinitivos({ turmas: geradas.turmas.map((t) => ({ ...t, agendamentoId: id })), presencas: [] }).turmas;
    const admin = await banco();
    const sobra = await admin.from("treinamentos_turmas").delete().eq("agendamento_id", id).not("codigo", "in", `(${turmas.map((t) => t.codigoTurma).join(",") || "T0"})`);
    if (sobra.error) { console.error("Treinamentos turmas:", sobra.error.message); throw new Error("Não foi possível atualizar as turmas no portal."); }
    await gravarTurmas(turmas);
  }
  invalidar();
  return id;
}

const mensagemSemCadastro = (emails: readonly string[]) =>
  `Ainda não é possível incluir no SharePoint: ${emails.join(", ")}. A pessoa precisa acessar o site de Gestão de Pessoas uma vez ou ser adicionada a ele.`;

/** Marcação do responsável, envio à GP: turma no portal e presenças na lista. */
export async function gravarLista(turma: TurmaPresenca, presencas: readonly PresencaHistorico[]): Promise<void> {
  const e = await estado();
  await gravarPresencas(e, presencas);
  await gravarTurmas([turma]);
  invalidar();
}

/** Finalização pela GP: presenças validadas, turma finalizada e, se for a última, agendamento Finalizado. Os pontos são dos fluxos. */
export async function gravarFinalizacao(entrada: { turma: TurmaPresenca; presencas: readonly PresencaHistorico[]; agendamento: AgendamentoTreinamento | null }): Promise<void> {
  await gravarLista(entrada.turma, entrada.presencas);
  if (entrada.agendamento) await gravarAgendamento(entrada.agendamento);
}

// ---------------------------------------------------------------------------
// Avisos (central de cada pessoa, no banco do portal)
// ---------------------------------------------------------------------------

export async function avisosTreinamento(email?: string): Promise<AvisoTreinamento[]> {
  const admin = await banco();
  let consulta = admin.from("treinamentos_avisos").select("*").order("criado_em", { ascending: false }).limit(500);
  if (email) consulta = consulta.eq("destinatario_email", normalizarEmail(email));
  const { data, error } = await consulta;
  if (error) { console.error("Treinamentos avisos:", error.message); throw new Error("Não foi possível consultar seus avisos."); }
  return data.map((linha) => ({
    id: linha.id,
    destinatarioEmail: linha.destinatario_email,
    tipo: linha.tipo as TipoAviso,
    titulo: linha.titulo,
    texto: linha.texto,
    linkPortal: linha.link_portal,
    lido: linha.lido_em !== null,
    enviarEmail: linha.enviar_email,
    criadoEmUtc: new Date(linha.criado_em).toISOString(),
    ...(linha.lido_em ? { lidoEmUtc: new Date(linha.lido_em).toISOString() } : {}),
  }));
}

export async function gravarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  if (avisos.length === 0) return;
  const admin = await banco();
  const { error } = await admin.from("treinamentos_avisos").insert(
    avisos.map((a) => ({ destinatario_email: normalizarEmail(a.destinatarioEmail), tipo: a.tipo, titulo: a.titulo, texto: a.texto, link_portal: a.linkPortal, enviar_email: a.enviarEmail, criado_em: a.criadoEmUtc })),
  );
  // O aviso é complementar: a ação principal já foi gravada, então a falha fica só no registro do servidor.
  if (error) console.error("Treinamentos avisos (gravação):", error.message);
}

export async function atualizarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  const lidos = avisos.filter((a) => a.lido && a.lidoEmUtc && /^[0-9a-f-]{36}$/i.test(a.id));
  if (lidos.length === 0) return;
  const admin = await banco();
  const porMomento = new Map<string, string[]>();
  for (const aviso of lidos) porMomento.set(aviso.lidoEmUtc!, [...(porMomento.get(aviso.lidoEmUtc!) ?? []), aviso.id]);
  for (const [momento, ids] of porMomento) {
    const { error } = await admin.from("treinamentos_avisos").update({ lido_em: momento }).in("id", ids).is("lido_em", null);
    if (error) { console.error("Treinamentos avisos (leitura):", error.message); throw new Error("Não foi possível marcar os avisos como lidos."); }
  }
}

export async function gravarLembrete(turma: TurmaPresenca, aviso: AvisoTreinamento): Promise<void> {
  await gravarTurmas([turma]);
  await gravarAvisos([aviso]);
  invalidar();
}
