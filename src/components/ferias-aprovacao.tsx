import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { aprovarSolicitacaoFerias, recusarSolicitacaoFerias } from "@/lib/ferias-solicitacoes.functions";
import { chavesSolicitacoesFerias } from "@/lib/ferias-solicitacoes-query";
import { MOTIVO_RECUSA_MAX, motivoRecusaValido, textoEspera, type PendenciaFerias } from "@/lib/ferias-solicitacoes.rules";
import { formatarDataBr } from "@/lib/saldo-ferias.rules";

/** Lista de pedidos de férias que aguardam o gestor, com aprovação (abre o Outlook) e recusa justificada. */
export function SolicitacoesParaAprovar({ itens }: { itens: PendenciaFerias[] }) {
  const qc = useQueryClient();
  const aprovar = useServerFn(aprovarSolicitacaoFerias);
  const recusar = useServerFn(recusarSolicitacaoFerias);
  const [recusando, setRecusando] = useState<PendenciaFerias | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const atualizar = () => Promise.all(chavesSolicitacoesFerias.map((queryKey) => qc.invalidateQueries({ queryKey })));

  const aprovacao = useMutation({
    mutationFn: (id: string) => aprovar({ data: { id } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erro); await atualizar(); return; }
      await atualizar();
      toast.success("Férias aprovadas. Abrindo o Outlook para avisar a Gestão de Pessoas.");
      window.location.href = r.mailto;
    },
    onError: () => toast.error("Não foi possível aprovar agora. Tente novamente."),
  });

  const recusa = useMutation({
    mutationFn: (v: { id: string; motivoRecusa: string }) => recusar({ data: v }),
    onSuccess: async (r) => {
      if (!r.ok) { setErro(r.erro); return; }
      setRecusando(null); setMotivo(""); setErro(null);
      await atualizar();
      toast.success("Solicitação recusada. O colaborador foi avisado no portal.");
    },
    onError: () => setErro("Não foi possível recusar agora. Tente novamente."),
  });

  function fechar() { if (!recusa.isPending) { setRecusando(null); setMotivo(""); setErro(null); } }

  if (!itens.length) return <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma solicitação de férias aguardando sua aprovação.</p>;

  return <>
    <ul className="divide-y divide-border">
      {itens.map((p) => <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-foreground">{p.colaboradorNome}</p>
          <p className="text-muted-foreground">
            {formatarDataBr(p.inicio)} a {formatarDataBr(p.termino)} · {p.dias} {p.dias === 1 ? "dia" : "dias"}{p.abono ? " · com abono pecuniário" : ""}
          </p>
          {p.observacoes && <p className="mt-1 text-muted-foreground">Observação: {p.observacoes}</p>}
          <p className="mt-1 text-xs text-muted-foreground">{textoEspera("pendente_gestor", p.diasEspera)}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" disabled={aprovacao.isPending} onClick={() => aprovacao.mutate(p.id)}>
            <Check aria-hidden="true" /> Aprovar Férias
          </Button>
          <Button size="sm" variant="outline" disabled={aprovacao.isPending} onClick={() => { setRecusando(p); setMotivo(""); setErro(null); }}>
            <X aria-hidden="true" /> Recusar
          </Button>
        </div>
      </li>)}
    </ul>

    <Dialog open={!!recusando} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Recusar solicitação de férias</DialogTitle>
          <DialogDescription>
            {recusando ? `${recusando.colaboradorNome}: ${formatarDataBr(recusando.inicio)} a ${formatarDataBr(recusando.termino)}. ` : ""}
            A justificativa será enviada como aviso ao colaborador.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (recusando && motivoRecusaValido(motivo)) recusa.mutate({ id: recusando.id, motivoRecusa: motivo.trim() }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="motivo-recusa-ferias">Justificativa da recusa *</Label>
            <Textarea id="motivo-recusa-ferias" rows={4} required maxLength={MOTIVO_RECUSA_MAX} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Explique o motivo e, se possível, sugira outro período." />
          </div>
          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={fechar} disabled={recusa.isPending}>Cancelar</Button>
            <Button type="submit" disabled={!motivoRecusaValido(motivo) || recusa.isPending}>{recusa.isPending ? "Recusando…" : "Confirmar recusa"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
