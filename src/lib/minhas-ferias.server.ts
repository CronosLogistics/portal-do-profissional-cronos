/** Monta os dados de férias do próprio profissional (e-mail do cadastro verificado, nunca do navegador). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { MinhasFerias } from "./saldo-ferias.rules";

/** Cargo de liderança no departamento sincronizado (só o próprio usuário, via RLS). Falha segura: exige aprovação do gestor. */
async function cargoLiderancaDoUsuario(supabase: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("usuario_perfis").select("perfis(nivel_departamento,ativo,departamento_sp_id,sistema)").eq("usuario_id", userId);
  if (error) { console.error("Cargo de liderança para férias:", error); return false; }
  const { solicitaFeriasDiretoGP } = await import("./ferias-solicitacoes.rules");
  return solicitaFeriasDiretoGP((data ?? []).flatMap((row) => {
    const p = row.perfis as { nivel_departamento: string | null; ativo: boolean; departamento_sp_id: string | null; sistema: boolean } | null;
    return p ? [{ nivel: p.nivel_departamento, ativo: p.ativo === true, sistema: p.sistema === true, departamentoId: p.departamento_sp_id }] : [];
  }));
}

export async function dadosFeriasDoUsuario(supabase: SupabaseClient<Database>, userId: string): Promise<MinhasFerias> {
  const { data: perfil, error } = await supabase.from("profiles").select("email,full_name,is_active").eq("id", userId).maybeSingle();
  if (error || perfil?.is_active !== true) throw new Error("Profissional não disponível.");
  const nome = (perfil.full_name ?? "").replace(/\s*-\s*Cronos Logistics$/i, "").trim();
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const vazio: MinhasFerias = {
    nome, departamento: null, gestor: null, periodos: [], carencia: { bloqueado: false, admissao: null, liberaEm: null },
    erro: null, hoje, escritorio: null, aplicaRegras: false, solicitaDiretoGP: false,
  };
  if (!perfil.email) return vazio;
  const email = perfil.email;
  try {
    const [{ idsProfissionalDoEmail, cadastroDoEmail }, { itensSaldoFerias }, { periodosDoProfissional, carenciaFerias, regimeDoProfissional, aplicaRegrasFerias }] = await Promise.all([
      import("./perfil.server"), import("./saldo-ferias.server"), import("./saldo-ferias.rules"),
    ]);
    const [ids, itens, cadastro, gestor] = await Promise.all([
      idsProfissionalDoEmail(email),
      itensSaldoFerias(),
      cadastroDoEmail(email).catch(() => null),
      import("./gestor-perfil.server").then((m) => m.gestorDoUsuario(userId)).catch((e) => { console.error(e); return null; }),
    ]);
    const solicitaDiretoGP = await cargoLiderancaDoUsuario(supabase, userId);
    const periodos = periodosDoProfissional(itens, ids);
    const regime = regimeDoProfissional(cadastro?.regime, periodos);
    const carencia = carenciaFerias(cadastro?.admissao ?? null, hoje, regime);
    return {
      nome, departamento: cadastro?.departamento ?? null, gestor, periodos, carencia, erro: null,
      hoje, escritorio: cadastro?.escritorio ?? null, aplicaRegras: aplicaRegrasFerias(regime), solicitaDiretoGP,
    };
  } catch (e) {
    console.error("Saldo de férias:", e);
    return { ...vazio, erro: "Não foi possível consultar seus saldos de férias no SharePoint. Tente novamente." };
  }
}
