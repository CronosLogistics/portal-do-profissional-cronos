import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatarDataBr, type FeriasLiderados } from "@/lib/saldo-ferias.rules";

const dias = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "dia" : "dias"}`;

export function FeriasDosLiderados({ dados }: { dados: FeriasLiderados }) {
  if (dados.erro) return <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">{dados.erro}</p>;
  return <section aria-labelledby="ferias-liderados">
    <h2 id="ferias-liderados" className="mb-2 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Saldo de férias da equipe</h2>
    <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
      Dias que cada liderado ainda tem para tirar, conforme o Controle de Saldos da Gestão de Pessoas. O que já está programado não entra no saldo.
      “Férias disponíveis agora” são dias de períodos já concluídos; “Em aquisição” são os dias acumulados no período que ainda não completou 12 meses, conforme a coluna Dias Acumulados do Controle de Saldos (até 30).
    </p>
    <div className="overflow-x-auto rounded-lg border border-border bg-card"><Table>
      <TableHeader><TableRow>
        <TableHead className="whitespace-nowrap">Data de admissão</TableHead>
        <TableHead className="whitespace-nowrap">Profissional</TableHead>
        <TableHead className="whitespace-nowrap">Férias disponíveis agora</TableHead>
        <TableHead className="whitespace-nowrap">Já programado</TableHead>
        <TableHead className="whitespace-nowrap">Em aquisição</TableHead>
        <TableHead className="whitespace-nowrap">Períodos</TableHead>
      </TableRow></TableHeader>
      <TableBody>{dados.liderados.map((l) => <TableRow key={l.id}>
        <TableCell className="whitespace-nowrap text-muted-foreground">{formatarDataBr(l.admissao)}</TableCell>
        <TableCell className="whitespace-nowrap font-semibold text-foreground">{l.nome}</TableCell>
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
      </TableRow>)}</TableBody>
    </Table></div>
  </section>;
}
