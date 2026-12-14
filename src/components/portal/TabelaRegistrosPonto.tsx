import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { BatidaConsultaPonto } from "@/lib/ponto-consulta.rules";
import {
  ordenarBatidasPonto,
  paginarBatidasPonto,
  proximaOrdenacaoPonto,
  type ColunaTabelaPonto,
  type OrdenacaoTabelaPonto,
} from "@/lib/ponto-consulta-tabela.rules";

const COLUNAS: { id: ColunaTabelaPonto; rotulo: string }[] = [
  { id: "data", rotulo: "Data" },
  { id: "entrada", rotulo: "Entrada" },
  { id: "saida", rotulo: "Saída" },
  { id: "status", rotulo: "Status" },
  { id: "nome", rotulo: "Nome" },
];

function formatarDataCivil(data: string | null): string {
  if (!data) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return data.split("-").reverse().join("/");
  return data;
}

function formatarHoraIso(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rotuloStatus(status: string | null): string {
  if (!status) return "—";
  const mapa: Record<string, string> = {
    APPROVED: "Aprovado",
    PENDING: "Pendente",
    REJECTED: "Rejeitado",
    REPROVED: "Reprovado",
    CANCELLED: "Cancelado",
  };
  return mapa[status] ?? status;
}

export function TabelaRegistrosPonto({ batidas }: { batidas: BatidaConsultaPonto[] }) {
  const [ordenacao, setOrdenacao] = useState<OrdenacaoTabelaPonto | null>(null);
  const [pagina, setPagina] = useState(1);
  const ordenadas = useMemo(() => ordenarBatidasPonto(batidas, ordenacao), [batidas, ordenacao]);
  const paginaAtual = paginarBatidasPonto(ordenadas, pagina);

  useEffect(() => {
    setPagina(1);
  }, [batidas, ordenacao]);

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            {COLUNAS.map((coluna) => {
              const ativa = ordenacao?.coluna === coluna.id;
              const direcao = ativa ? ordenacao.direcao : null;
              return (
                <TableHead
                  key={coluna.id}
                  aria-sort={
                    direcao === "crescente"
                      ? "ascending"
                      : direcao === "decrescente"
                        ? "descending"
                        : "none"
                  }
                >
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                    onClick={() => setOrdenacao((atual) => proximaOrdenacaoPonto(atual, coluna.id))}
                    aria-label={`Ordenar ${coluna.rotulo} ${
                      direcao === "crescente" ? "decrescente" : "crescente"
                    }`}
                  >
                    {coluna.rotulo}
                    {direcao === "crescente" ? (
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : direcao === "decrescente" ? (
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginaAtual.itens.map((b, i) => (
            <TableRow key={b.id ?? `${b.date}-${b.entradaIso}-${i}`}>
              <TableCell className="whitespace-nowrap">{formatarDataCivil(b.date)}</TableCell>
              <TableCell className="whitespace-nowrap">{formatarHoraIso(b.entradaIso)}</TableCell>
              <TableCell className="whitespace-nowrap">{formatarHoraIso(b.saidaIso)}</TableCell>
              <TableCell className="whitespace-nowrap">{rotuloStatus(b.status)}</TableCell>
              <TableCell className="min-w-40">{b.nome ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <nav
        aria-label="Paginação dos registros de ponto"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-sm text-muted-foreground">
          Página {paginaAtual.pagina} de {paginaAtual.totalPaginas}
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={paginaAtual.pagina <= 1}
            onClick={() => setPagina((atual) => Math.max(1, atual - 1))}
          >
            Anterior
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={paginaAtual.pagina >= paginaAtual.totalPaginas}
            onClick={() => setPagina((atual) => atual + 1)}
          >
            Próxima
          </Button>
        </div>
      </nav>
    </div>
  );
}
