import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { listarEscopoConsultaPonto } from "@/lib/ponto-consulta.functions";
import { consultarMeuPonto } from "@/lib/ponto-proprio.functions";
import { temCargoLiderancaPonto } from "@/lib/ponto-proprio-acesso";

type PerfilVinculoPonto = {
  nivel_departamento: string | null;
  ativo: boolean;
  departamento_sp_id: string | null;
  sistema: boolean;
};

async function cargoLiderancaPontoDoUsuario(usuarioId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("usuario_perfis")
    .select("perfis(nivel_departamento, ativo, departamento_sp_id, sistema)")
    .eq("usuario_id", usuarioId);
  if (error) throw new Error("Não foi possível verificar o cargo de liderança.");
  const vinculos = (data ?? []).flatMap((row) => {
    const perfil = row.perfis as PerfilVinculoPonto | PerfilVinculoPonto[] | null;
    const lista = Array.isArray(perfil) ? perfil : perfil ? [perfil] : [];
    return lista.map((item) => ({
      nivel: item.nivel_departamento,
      ativo: item.ativo === true,
      departamentoId: item.departamento_sp_id,
      sistema: item.sistema === true,
    }));
  });
  return temCargoLiderancaPonto(vinculos);
}

export function cargoLiderancaPontoQuery(usuarioId: string | undefined) {
  return queryOptions({
    queryKey: ["ponto-cargo-lideranca", usuarioId ?? "anon"],
    queryFn: () => cargoLiderancaPontoDoUsuario(usuarioId!),
    enabled: !!usuarioId,
    staleTime: 5 * 60_000,
  });
}

export const escopoPontoQuery = queryOptions({
  queryKey: ["ponto-escopo-consulta"],
  queryFn: () => listarEscopoConsultaPonto(),
  staleTime: 60_000,
});

export function meuPontoQuery(data?: string) {
  return queryOptions({
    queryKey: ["ponto-proprio", data ?? "hoje"],
    queryFn: () => consultarMeuPonto({ data: data ? { data } : {} }),
    staleTime: 30_000,
  });
}
