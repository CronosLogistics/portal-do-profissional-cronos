/** Saldos de férias de todos os profissionais ativos; só para contas nominais de GP e administradores. */
import { podeVerSaldosEmpresa, setoresDosSaldos, type FeriasEmpresa, type SaldoEmpresa } from "./saldo-ferias-empresa.rules";

const SEM_ACESSO: FeriasEmpresa = { permitido: false, profissionais: [], setores: [], erro: null };

function nomeExibicao(fullName: string | null | undefined): string {
  return (fullName ?? "").replace(/\s*-\s*Cronos Logistics$/i, "").trim() || "Profissional";
}

export async function feriasDaEmpresa(opts: {
  userId: string;
  email: string | null;
  admin: boolean;
}): Promise<FeriasEmpresa> {
  if (!podeVerSaldosEmpresa(opts)) return SEM_ACESSO;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: perfis, error } = await supabaseAdmin
      .from("profiles")
      .select("id,full_name,email,is_active")
      .eq("is_active", true)
      .limit(2000);
    if (error) throw error;
    const pessoas = (perfis ?? [])
      .filter((p): p is typeof p & { email: string } => typeof p.email === "string" && p.email.trim().length > 0)
      .map((p) => ({ id: p.id, nome: nomeExibicao(p.full_name), email: p.email }));

    const [
      { idsProfissionalDoEmail, cadastroDoEmail },
      { itensSaldoFerias },
      { agendamentosFerias },
      { periodosDoProfissional, regimeDoProfissional, aplicaRegrasFerias, resumoSaldo, feriasProgramadas },
    ] = await Promise.all([
      import("./perfil.server"),
      import("./saldo-ferias.server"),
      import("./ferias.server"),
      import("./saldo-ferias.rules"),
    ]);
    const [itens, agendamentos] = await Promise.all([itensSaldoFerias(), agendamentosFerias()]);
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

    const profissionais = await Promise.all(pessoas.map(async (p): Promise<SaldoEmpresa> => {
      const [ids, cadastro] = await Promise.all([
        idsProfissionalDoEmail(p.email),
        cadastroDoEmail(p.email).catch(() => null),
      ]);
      const periodos = periodosDoProfissional(itens, ids);
      return {
        id: p.id,
        nome: p.nome,
        admissao: cadastro?.admissao ?? null,
        departamento: cadastro?.departamento ?? null,
        programados: feriasProgramadas(agendamentos, ids, hoje),
        ...resumoSaldo(periodos, hoje, aplicaRegrasFerias(regimeDoProfissional(cadastro?.regime, periodos))),
      };
    }));

    const ordenados = profissionais.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return {
      permitido: true,
      profissionais: ordenados,
      setores: setoresDosSaldos(ordenados),
      erro: null,
    };
  } catch (e) {
    console.error("Férias da empresa (GP):", e);
    return {
      permitido: true,
      profissionais: [],
      setores: [],
      erro: "Não foi possível consultar os saldos de férias da empresa no SharePoint. Tente novamente.",
    };
  }
}
