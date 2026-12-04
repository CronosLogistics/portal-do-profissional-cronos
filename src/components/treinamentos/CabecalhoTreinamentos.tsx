import { Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useCurrentUser } from "@/hooks/useAuth";
import { useAvisosNaoLidosTreinamento } from "@/hooks/useTreinamentosColaborador";
import { usePerfilTreinamento } from "@/hooks/useTreinamentosPerfil";
import { abasVisiveis, secaoPorId, type AbaTreinamentoTo, type SecaoTreinamentoId } from "@/lib/treinamentos-navegacao";
import { cn } from "@/lib/utils";

type AbaDaSecao = { id: string; to: AbaTreinamentoTo; label: string };

/** Topo de cada seção do módulo, como no protótipo: título, subtítulo, ações da seção e abas. */
export function CabecalhoTreinamentos({ secao, acoes }: { secao: SecaoTreinamentoId; acoes?: ReactNode }) {
  const { pathname } = useLocation();
  const me = useCurrentUser();
  const avisosNaoLidos = useAvisosNaoLidosTreinamento(me.data?.id);
  const definicao = secaoPorId(secao);
  const perfil = usePerfilTreinamento(me.data?.id).data;
  const abas: readonly AbaDaSecao[] = abasVisiveis(secao, perfil);
  // Vale a aba de rota mais específica: "/meus/historico" ativa só "Histórico", e "/meus" só "Pendências".
  const ativa = [...abas].filter((aba) => pathname === aba.to || pathname.startsWith(`${aba.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];

  return (
    <header className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold">{definicao.menu}</h1>
          <p className="text-sm text-muted-foreground">{definicao.subtitulo}</p>
        </div>
        {acoes ? <div className="flex flex-wrap items-center gap-2.5">{acoes}</div> : null}
      </div>
      {abas.length ? (
        <nav aria-label={`Abas de ${definicao.menu}`} className="flex gap-1 overflow-x-auto border-b border-border">
          {abas.map((aba) => {
            const emUso = ativa?.id === aba.id;
            return (
              <Link
                key={aba.id}
                to={aba.to}
                aria-current={emUso ? "page" : undefined}
                className={cn(
                  "-mb-px whitespace-nowrap border-b-[3px] px-3.5 py-3 text-sm transition-colors",
                  emUso ? "border-primary font-bold text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {aba.label}
                {aba.id === "avisos" && secao === "meus" && avisosNaoLidos > 0 ? (
                  <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                    {avisosNaoLidos}
                    <span className="sr-only"> não lidos</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}
