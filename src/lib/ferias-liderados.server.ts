/** Saldos de férias da equipe de um coordenador/supervisor; o escopo vem da hierarquia sincronizada, nunca do navegador. */
import { lideradosDoGestor } from "./perfil-gestor.rules";
import type { FeriasLiderados, SaldoLiderado } from "./saldo-ferias.rules";

const SEM_EQUIPE: FeriasLiderados = { temLiderados: false, liderados: [], erro: null };

async function equipeDoGestor(userId: string): Promise<{ id: string; nome: string; email: string | null }[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: diretos, error: erroDiretos } = await supabaseAdmin.from("departamento_liderados").select("liderado_id").eq("lider_id", userId);
  if (erroDiretos) throw erroDiretos;
  const candidatos = [...new Set((diretos ?? []).map((r) => r.liderado_id))];
  if (!candidatos.length) return [];
  const { data: relacoes, error: erroRel } = await supabaseAdmin.from("departamento_liderados").select("departamento_id,lider_id,liderado_id").in("liderado_id", candidatos);
  if (erroRel) throw erroRel;
  const ids = [...new Set([userId, ...candidatos, ...(relacoes ?? []).map((r) => r.lider_id)])];
  const [{ data: pessoas, error: erroPessoas }, { data: vinculos, error: erroVinc }] = await Promise.all([
    supabaseAdmin.from("profiles").select("id,full_name,is_active,email").in("id", ids),
    supabaseAdmin.from("usuario_perfis").select("usuario_id,perfis(departamento_sp_id,nivel_departamento)").in("usuario_id", ids),
  ]);
  if (erroPessoas) throw erroPessoas;
  if (erroVinc) throw erroVinc;
  return lideradosDoGestor(userId, relacoes ?? [], vinculos ?? [], pessoas ?? []).map((p) => ({
    id: p.id, nome: (p.full_name ?? "").replace(/\s*-\s*Cronos Logistics$/i, "").trim() || "Profissional", email: p.email,
  }));
}

/** Só o escopo da equipe, sem ler o SharePoint: decide se o menu de saldos aparece. */
export async function temEquipeFerias(userId: string): Promise<boolean> {
  try {
    return (await equipeDoGestor(userId)).length > 0;
  } catch (e) {
    console.error("Escopo de férias da equipe:", e);
    return false;
  }
}

export async function feriasDosLiderados(userId: string): Promise<FeriasLiderados> {
  let equipe: Awaited<ReturnType<typeof equipeDoGestor>>;
  try {
    equipe = await equipeDoGestor(userId);
  } catch (e) {
    // Sem a hierarquia a aba não aparece; as abas do próprio profissional continuam funcionando.
    console.error("Equipe para férias dos liderados:", e);
    return SEM_EQUIPE;
  }
  if (!equipe.length) return SEM_EQUIPE;
  try {
    const [{ idsProfissionalDoEmail, cadastroDoEmail }, { itensSaldoFerias }, { agendamentosFerias }, { periodosDoProfissional, regimeDoProfissional, aplicaRegrasFerias, resumoSaldo, feriasProgramadas }] = await Promise.all([
      import("./perfil.server"), import("./saldo-ferias.server"), import("./ferias.server"), import("./saldo-ferias.rules"),
    ]);
    const [itens, agendamentos] = await Promise.all([itensSaldoFerias(), agendamentosFerias()]);
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const liderados = await Promise.all(equipe.map(async (p): Promise<SaldoLiderado> => {
      if (!p.email) return { id: p.id, nome: p.nome, admissao: null, disponiveis: 0, emAquisicao: 0, programados: [], periodos: [] };
      const [ids, cadastro] = await Promise.all([idsProfissionalDoEmail(p.email), cadastroDoEmail(p.email).catch(() => null)]);
      const periodos = periodosDoProfissional(itens, ids);
      return { id: p.id, nome: p.nome, admissao: cadastro?.admissao ?? null, programados: feriasProgramadas(agendamentos, ids, hoje), ...resumoSaldo(periodos, hoje, aplicaRegrasFerias(regimeDoProfissional(cadastro?.regime, periodos))) };
    }));
    return { temLiderados: true, liderados: liderados.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), erro: null };
  } catch (e) {
    console.error("Férias dos liderados:", e);
    return { temLiderados: true, liderados: [], erro: "Não foi possível consultar os saldos de férias da sua equipe no SharePoint. Tente novamente." };
  }
}
