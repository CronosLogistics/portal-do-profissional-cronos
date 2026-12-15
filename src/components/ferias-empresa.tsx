import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatarDataBr } from "@/lib/saldo-ferias.rules";
import {
  filtrarSaldosEmpresa,
  paginarSaldosEmpresa,
  SALDOS_EMPRESA_POR_PAGINA,
  type FeriasEmpresa,
} from "@/lib/saldo-ferias-empresa.rules";

const TODOS = "__todos__";
const dias = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "dia" : "dias"}`;

export function FeriasDaEmpresa({ dados }: { dados: FeriasEmpresa }) {
  const [setor, setSetor] = useState(TODOS);
  const [pagina, setPagina] = useState(1);

  useEffect(() => { setPagina(1); }, [setor]);

  if (dados.erro) return <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">{dados.erro}</p>;

  const filtrados = filtrarSaldosEmpresa(dados.profissionais, setor === TODOS ? "" : setor);
  const paginaAtual = paginarSaldosEmpresa(filtrados, pagina);
  const inicio = (paginaAtual.pagina - 1) * SALDOS_EMPRESA_POR_PAGINA;

  return <section aria-labelledby="ferias-empresa">
    <h2 id="ferias-empresa" className="mb-2 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Saldo de férias da empresa</h2>
    <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
      Dias que cada profissional ainda tem para tirar, conforme o Controle de Saldos da Gestão de Pessoas. O que já está programado não entra no saldo.
      “Disponíveis agora” são dias de períodos já concluídos; “Em aquisição” são os dias acumulados no período que ainda não completou 12 meses, conforme a coluna Dias Acumulados do Controle de Saldos (até 30).
    </p>

    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Select value={setor} onValueChange={setSetor}>
        <SelectTrigger className="w-64" aria-label="Filtrar por setor">
          <SelectValue placeholder="Todos os setores" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>Todos os setores</SelectItem>
          {dados.setores.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
        </SelectContent>
      </Select>
      <span className="ml-auto text-sm text-muted-foreground">
        {filtrados.length === 0
          ? "Nenhum profissional"
          : `${inicio + 1}–${Math.min(inicio + SALDOS_EMPRESA_POR_PAGINA, filtrados.length)} de ${filtrados.length}`}
      </span>
    </div>

    <div className="overflow-x-auto rounded-lg border border-border bg-card"><Table>
      <TableHeader><TableRow>
        <TableHead className="whitespace-nowrap">Profissional</TableHead>
        <TableHead className="whitespace-nowrap">Setor</TableHead>
        <TableHead className="whitespace-nowrap">Disponíveis agora</TableHead>
        <TableHead className="whitespace-nowrap">Já programado</TableHead>
        <TableHead className="whitespace-nowrap">Em aquisição</TableHead>
        <TableHead className="whitespace-nowrap">Períodos</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {paginaAtual.itens.length === 0
          ? <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Nenhum profissional encontrado neste setor.</TableCell></TableRow>
          : paginaAtual.itens.map((l) => <TableRow key={l.id}>
            <TableCell className="whitespace-nowrap font-semibold text-foreground">{l.nome}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{l.departamento?.trim() || "Sem setor"}</TableCell>
            <TableCell className={`whitespace-nowrap text-base font-bold ${l.disponiveis > 0 ? "text-primary" : "text-muted-foreground"}`}>{dias(l.disponiveis)}</TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {l.programados.length === 0 ? "-" : <ul className="space-y-1">{l.programados.map((f) => <li key={f.inicio} className="whitespace-nowrap">
                {dias(f.dias)} a partir de {formatarDataBr(f.inicio)}
              </li>)}</ul>}
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{l.emAquisicao > 0 ? dias(l.emAquisicao) : "-"}</TableCell>
            <TableCell className="min-w-64">
              {l.periodos.length === 0
                ? <span className="text-muted-foreground">Sem saldo em aberto</span>
                : <ul className="space-y-1">{l.periodos.map((p) => <li key={p.id} className="text-sm">
                  <strong className="text-foreground">{p.anoDireito || "-"}</strong>: {dias(p.diasRestantes)}{p.liberaEm ? ` de ${p.diasConcedidos}` : ""}
                  <span className="text-muted-foreground">
                    {p.liberaEm ? ` · libera em ${formatarDataBr(p.liberaEm)}` : ` · tirar até ${formatarDataBr(p.limiteGozo)}`}
                    {p.situacao ? ` · ${p.situacao}` : ""}
                  </span>
                </li>)}</ul>}
            </TableCell>
          </TableRow>)}
      </TableBody>
    </Table></div>

    {filtrados.length > SALDOS_EMPRESA_POR_PAGINA && (
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={paginaAtual.pagina <= 1}
          onClick={() => setPagina(paginaAtual.pagina - 1)}
          aria-label="Página anterior"
        >
          <ChevronLeft className="size-4" />Anterior
        </Button>
        <p className="text-xs text-muted-foreground">
          Página {paginaAtual.pagina} de {paginaAtual.totalPaginas}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={paginaAtual.pagina >= paginaAtual.totalPaginas}
          onClick={() => setPagina(paginaAtual.pagina + 1)}
          aria-label="Próxima página"
        >
          Próxima<ChevronRight className="size-4" />
        </Button>
      </div>
    )}
  </section>;
}
