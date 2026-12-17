import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROTULO_STATUS, STATUS_SOLICITACAO, nivelEspera, textoEspera, type StatusSolicitacao } from "@/lib/ferias-solicitacoes.rules";
import type { AcompanhamentoSolicitacoes } from "@/lib/ferias-solicitacoes.functions";
import { formatarDataBr } from "@/lib/saldo-ferias.rules";

const TODOS = "__todos__";
const dataPedido = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

const COR_STATUS: Record<StatusSolicitacao, string> = {
  pendente_gestor: "bg-secondary/10 text-secondary",
  aprovada_gestor: "bg-primary/10 text-primary",
  recusada_gestor: "bg-destructive/10 text-destructive",
  cancelada: "bg-muted text-muted-foreground",
};

const COR_ESPERA = {
  normal: "text-muted-foreground",
  atencao: "rounded-full bg-accent px-3 py-1 font-semibold text-accent-foreground",
  critico: "rounded-full bg-destructive/10 px-3 py-1 font-semibold text-destructive",
} as const;

export function AcompanhamentoSolicitacoes({ dados }: { dados: AcompanhamentoSolicitacoes }) {
  const [status, setStatus] = useState<string>(TODOS);
  if (dados.erro) return <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">{dados.erro}</p>;
  const itens = status === TODOS ? dados.itens : dados.itens.filter((i) => i.status === status);
  const pendentes = dados.itens.filter((i) => i.status === "pendente_gestor").length;

  return <section aria-labelledby="ferias-acompanhamento">
    <h2 id="ferias-acompanhamento" className="mb-2 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Acompanhamento de solicitações</h2>
    <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
      Pedidos feitos no portal e a resposta da liderança direta. Use o tempo de espera para cobrar os gestores que ainda não responderam:
      amarelo a partir de 2 dias e vermelho acima de 3 dias sem resposta.
    </p>
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger className="w-64" aria-label="Filtrar por status"><SelectValue placeholder="Todos os status" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>Todos os status</SelectItem>
          {STATUS_SOLICITACAO.map((s) => <SelectItem key={s} value={s}>{ROTULO_STATUS[s]}</SelectItem>)}
        </SelectContent>
      </Select>
      <span className="ml-auto text-sm text-muted-foreground">{itens.length} de {dados.itens.length} solicitações · {pendentes} aguardando gestor</span>
    </div>
    {itens.length === 0
      ? <p role="status" className="text-sm text-muted-foreground">Nenhuma solicitação encontrada.</p>
      : <div className="overflow-x-auto rounded-lg border border-border bg-card"><Table>
        <TableHeader><TableRow>
          {["Colaborador", "Setor", "Gestor responsável", "Período", "Dias", "Data do pedido", "Tempo de espera", "Status"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}
        </TableRow></TableHeader>
        <TableBody>{itens.map((i) => <TableRow key={i.id}>
          <TableCell className="whitespace-nowrap font-semibold text-foreground">{i.colaborador}</TableCell>
          <TableCell>{i.setor ?? "-"}</TableCell>
          <TableCell>{i.gestor ?? "-"}</TableCell>
          <TableCell className="whitespace-nowrap">{formatarDataBr(i.inicio)} a {formatarDataBr(i.termino)}</TableCell>
          <TableCell>{i.dias}</TableCell>
          <TableCell className="whitespace-nowrap">{dataPedido(i.criadaEm)}</TableCell>
          <TableCell className="whitespace-nowrap text-sm"><span className={`inline-block ${COR_ESPERA[nivelEspera(i.status, i.diasEspera)]}`}>{textoEspera(i.status, i.diasEspera)}</span></TableCell>
          <TableCell><span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${COR_STATUS[i.status]}`}>{ROTULO_STATUS[i.status]}</span></TableCell>
        </TableRow>)}</TableBody>
      </Table></div>}
  </section>;
}
