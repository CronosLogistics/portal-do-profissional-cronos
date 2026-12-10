import { EditorTexto } from "@/components/portal/EditorTexto";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useCurrentUser } from "@/hooks/useAuth";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { avisoPermiteInteracao, avisosKey, departamentosDestinatarios, perfisRemetentes, salvarAviso, type AvisoEnviado } from "@/lib/avisos-client";
import { brasiliaParaUtc, statusAviso, TITULO_MAX, utcParaBrasilia } from "@/lib/avisos-rules";
import { AvisoEtiqueta } from "./AvisoEtiqueta";
import { AvisoHtml } from "./AvisoLeitura";
import { ListaAnexos, type AnexoExibido } from "./AvisoAnexos";
import { anexarPdf, anexosAvisoKey, listarAnexos, removerAnexo } from "@/lib/avisos-anexos";
import { erroAnexo } from "@/lib/avisos-anexos.rules";
import { formatarDataBrasilia } from "@/lib/avisos-rules";

export function AvisoForm({ open, onClose, aviso }: { open: boolean; onClose: () => void; aviso?: AvisoEnviado | null }) {
  const qc = useQueryClient();
  const perfis = useQuery({ queryKey: [...avisosKey, "remetentes"], queryFn: perfisRemetentes, enabled: open });
  const departamentos = useQuery({ queryKey: [...avisosKey, "departamentos"], queryFn: departamentosDestinatarios, enabled: open });
  const [destino, setDestino] = useState<"todos" | "departamentos">("todos");
  const [departamentosIds, setDepartamentosIds] = useState<string[]>([]);
  const [buscaDepartamento, setBuscaDepartamento] = useState("");
  const publicado = aviso ? statusAviso(aviso) !== "Agendado" : false;
  const [perfilId, setPerfilId] = useState("");
  const [titulo, setTitulo] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [, setInicial] = useState("");
  const [quando, setQuando] = useState<"agora" | "agendar">("agora");
  const [agendarEm, setAgendarEm] = useState("");
  const [expiraEm, setExpiraEm] = useState("");
  const [preview, setPreview] = useState(false);
  const [exigeConfirmacao, setExigeConfirmacao] = useState(false);
  const [importante, setImportante] = useState(false);
  const me = useCurrentUser();
  const podeConfirmacao = Boolean(me.data?.can("avisos.confirmacao"));
  const podeInteracao = Boolean(me.data?.can("avisos.interacao"));
  const [permiteInteracao, setPermiteInteracao] = useState(false);
  const [interacaoOriginal, setInteracaoOriginal] = useState(false);
  // Attachments (PDF): saved ones can be removed, new ones are sent right after the notice is saved.
  const podeAnexar = !aviso || aviso.tipo === "comum";
  const anexosSalvos = useQuery({ queryKey: anexosAvisoKey(aviso?.id ?? ""), queryFn: () => listarAnexos(aviso!.id), enabled: open && Boolean(aviso?.id) && podeAnexar });
  const [anexosRemovidos, setAnexosRemovidos] = useState<string[]>([]);
  const [anexosNovos, setAnexosNovos] = useState<{ chave: string; arquivo: File }[]>([]);
  const salvosMantidos = (anexosSalvos.data ?? []).filter((a) => !anexosRemovidos.includes(a.id));
  const anexosExibidos: AnexoExibido[] = [
    ...salvosMantidos.map((a) => ({ chave: a.id, nome: a.nome, tamanho: a.tamanho_bytes, caminho: a.caminho })),
    ...anexosNovos.map((a) => ({ chave: a.chave, nome: a.arquivo.name, tamanho: a.arquivo.size })),
  ];
  const anexar = (arquivos: File[]) => {
    let total = anexosExibidos.length;
    const aceitos: { chave: string; arquivo: File }[] = [];
    for (const arquivo of arquivos) {
      const erro = erroAnexo(arquivo, total);
      if (erro) { toast.error(`${arquivo.name}: ${erro}`); continue; }
      aceitos.push({ chave: `novo-${Date.now()}-${total}`, arquivo });
      total += 1;
    }
    if (aceitos.length) setAnexosNovos((atuais) => [...atuais, ...aceitos]);
  };
  const removerDaLista = (chave: string) => {
    if (chave.startsWith("novo-")) setAnexosNovos((atuais) => atuais.filter((a) => a.chave !== chave));
    else setAnexosRemovidos((ids) => [...ids, chave]);
  };
  useEffect(() => {
    if (!open) return;
    setPermiteInteracao(false); setInteracaoOriginal(false);
    if (aviso?.id) void avisoPermiteInteracao(aviso.id).then((v) => { setPermiteInteracao(v); setInteracaoOriginal(v); });
  }, [open, aviso?.id]);

  useEffect(() => {
    if (!open) return;
    setPreview(false);
    setAnexosRemovidos([]); setAnexosNovos([]);
    setDestino(aviso?.departamentos_ids?.length ? "departamentos" : "todos");
    setDepartamentosIds(aviso?.departamentos_ids ?? []);
    setBuscaDepartamento("");
    setExigeConfirmacao(aviso?.exige_confirmacao ?? false);
    setImportante(aviso?.importante ?? false);
    setPerfilId(aviso?.perfil_id ?? "");
    setTitulo(aviso?.titulo ?? "");
    setMensagem(aviso?.mensagem ?? "");
    setInicial(aviso?.mensagem ?? "");
    setQuando(aviso && statusAviso(aviso) === "Agendado" ? "agendar" : "agora");
    setAgendarEm(aviso ? utcParaBrasilia(aviso.publicar_em) : "");
    setExpiraEm(aviso?.expira_em ? utcParaBrasilia(aviso.expira_em) : "");
  }, [open, aviso]);

  useEffect(() => {
    if (!aviso && !perfilId && perfis.data?.length === 1 && perfis.data[0]) setPerfilId(perfis.data[0].id);
  }, [perfis.data, perfilId, aviso]);

  const salvar = useMutation({
    mutationFn: async () => {
      if (destino === "departamentos" && departamentosIds.length === 0) throw new Error("Selecione pelo menos um departamento.");
      if (quando === "agendar" && !agendarEm && !publicado) throw new Error("Informe a data e hora do agendamento.");
      const publicarEm = publicado && aviso ? aviso.publicar_em : quando === "agora" ? new Date().toISOString() : brasiliaParaUtc(agendarEm);
      const id = await salvarAviso({ perfil_id: perfilId, titulo, mensagem, publicar_em: publicarEm, expira_em: expiraEm ? brasiliaParaUtc(expiraEm) : null, tipo: aviso?.tipo ?? "comum", exige_confirmacao: exigeConfirmacao, importante, ...(permiteInteracao !== interacaoOriginal ? { permite_interacao: permiteInteracao } : {}), departamentos_ids: destino === "todos" ? [] : departamentosIds }, aviso?.id);
      // The notice is already saved here: an attachment failure is reported without asking to save again.
      try {
        for (const a of (anexosSalvos.data ?? []).filter((x) => anexosRemovidos.includes(x.id))) await removerAnexo(a);
        let total = salvosMantidos.length;
        for (const a of anexosNovos) { await anexarPdf(id, a.arquivo, total); total += 1; }
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    },
    onSuccess: async (falhaAnexo) => {
      if (falhaAnexo) toast.warning(`O aviso foi salvo, mas houve um problema nos anexos: ${falhaAnexo} Abra o aviso em Enviados para anexar de novo.`, { duration: 12000 });
      else toast.success(aviso ? "Aviso atualizado." : quando === "agora" ? "Aviso publicado." : "Aviso agendado.");
      await qc.invalidateQueries({ queryKey: avisosKey });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const nomePerfil = perfis.data?.find((p) => p.id === perfilId)?.nome ?? aviso?.perfil_nome ?? "Perfil";
  const remetentes = perfis.data ?? [];
  const remetenteFixo = publicado || (aviso && !remetentes.some((p) => p.id === aviso.perfil_id));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{aviso ? (publicado ? "Corrigir aviso publicado" : "Editar aviso agendado") : "Novo aviso"}</DialogTitle>
        </DialogHeader>
        {preview ? (
          <div className="rounded-lg border p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-accent">{nomePerfil}</p>
            {(exigeConfirmacao || importante) && <AvisoEtiqueta importante={importante} />}
            <h3 className="mt-1 text-xl font-bold">{titulo || "Sem título"}</h3>
            <p className="mb-3 text-sm text-muted-foreground">
              {formatarDataBrasilia(quando === "agendar" && agendarEm ? brasiliaParaUtc(agendarEm) : new Date().toISOString())}
            </p>
            <AvisoHtml html={mensagem} />
            <ListaAnexos anexos={anexosExibidos} />
            <p className="mt-4 text-sm text-muted-foreground">Para: {destino === "todos" ? "Todos os profissionais ativos" : departamentos.data?.filter((d) => departamentosIds.includes(d.id)).map((d) => d.nome).join(", ")}</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {publicado && <p className="rounded-md bg-muted p-3 text-sm">O aviso já foi publicado: a correção recebe a marca “editado” e ninguém é notificado de novo.</p>}
            <div className="grid gap-2">
              <Label>Enviar como</Label>
              {remetenteFixo ? (
                <Input value={nomePerfil} disabled />
              ) : (
                <Select value={perfilId} onValueChange={setPerfilId}>
                  <SelectTrigger><SelectValue placeholder={perfis.isLoading ? "Carregando..." : "Escolha o perfil"} /></SelectTrigger>
                  <SelectContent>{remetentes.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {!perfis.isLoading && !remetentes.length && !aviso && <p className="text-xs text-destructive">Você não faz parte de nenhum perfil que pode publicar avisos.</p>}
            </div>
            {(!aviso || aviso.tipo === "comum") && (podeConfirmacao || exigeConfirmacao || podeInteracao || permiteInteracao) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {(podeConfirmacao || exigeConfirmacao) && (
                  <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
                    <Checkbox checked={exigeConfirmacao} disabled={publicado || !podeConfirmacao} onCheckedChange={(v) => setExigeConfirmacao(v === true)} />
                    <strong>Exigir confirmação de leitura?</strong>
                  </label>
                )}
                {(podeInteracao || permiteInteracao) && (
                  <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
                    <Checkbox checked={permiteInteracao} disabled={!podeInteracao} onCheckedChange={(v) => setPermiteInteracao(v === true)} />
                    <strong>Permitir interação?</strong>
                  </label>
                )}
                {(podeConfirmacao || importante) && (
                  <label className={`flex items-center gap-3 rounded-md border p-3 text-sm ${(podeInteracao || permiteInteracao) ? "sm:col-span-2" : ""}`}>
                    <Checkbox checked={importante} disabled={publicado || !podeConfirmacao} onCheckedChange={(v) => setImportante(v === true)} />
                    <strong>Aviso importante?</strong>
                  </label>
                )}
              </div>
            )}
            {aviso?.tipo === "insider" && <p className="rounded-md bg-muted p-3 text-sm">Edição do <strong>Cronos Insider</strong>. Corrigir o texto atualiza a mesma edição no carrossel.</p>}
            <div className="grid gap-2">
              <div className="flex justify-between"><Label htmlFor="aviso-titulo">Título</Label><span className="text-xs text-muted-foreground">{titulo.length}/{TITULO_MAX}</span></div>
              <Input id="aviso-titulo" value={titulo} maxLength={TITULO_MAX} onChange={(e) => setTitulo(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Mensagem</Label>
              <EditorTexto initial={mensagem} onChange={setMensagem} permitirGif permitirMencao {...(podeAnexar ? { onAnexar: anexar } : {})} />
              <ListaAnexos anexos={anexosExibidos} onRemover={removerDaLista} />
            </div>
            {!publicado && (
              <div className="grid gap-2">
                <Label>Publicação</Label>
                <RadioGroup value={quando} onValueChange={(v) => setQuando(v as "agora" | "agendar")} className="flex gap-6">
                  <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="agora" />Publicar agora</label>
                  <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="agendar" />Agendar</label>
                </RadioGroup>
                {quando === "agendar" && <Input type="datetime-local" value={agendarEm} onChange={(e) => setAgendarEm(e.target.value)} aria-label="Data e hora da publicação" />}
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="aviso-expira">Expira em (opcional, horário de Brasília)</Label>
              <Input id="aviso-expira" type="datetime-local" value={expiraEm} onChange={(e) => setExpiraEm(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Para</Label>
              <RadioGroup value={destino} disabled={publicado || Boolean(aviso && aviso.tipo !== "comum")} onValueChange={(v) => setDestino(v as "todos" | "departamentos")} className="grid gap-2 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="todos" />Todos os profissionais ativos</label>
                <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="departamentos" />Selecionar departamentos</label>
              </RadioGroup>
              {destino === "departamentos" && (
                <div className="grid gap-2 rounded-md border p-3">
                  <Input aria-label="Buscar departamento" placeholder="Buscar departamento" value={buscaDepartamento} onChange={(e) => setBuscaDepartamento(e.target.value)} />
                  {departamentos.isError ? <p role="alert" className="text-sm text-destructive">{departamentos.error.message}</p> : departamentos.isLoading ? <p className="text-sm text-muted-foreground">Carregando departamentos...</p> : (
                    <div className="grid max-h-44 gap-2 overflow-y-auto">
                      {departamentos.data?.filter((d) => d.nome.toLocaleLowerCase("pt-BR").includes(buscaDepartamento.toLocaleLowerCase("pt-BR"))).map((d) => (
                        <label key={d.id} className="flex items-start gap-2 text-sm">
                          <Checkbox className="mt-0.5 shrink-0" checked={departamentosIds.includes(d.id)} disabled={publicado} onCheckedChange={(v) => setDepartamentosIds((ids) => v === true ? [...ids, d.id] : ids.filter((id) => id !== d.id))} />
                          <span className="min-w-0 break-words">{d.nome}</span>
                        </label>
                      ))}
                      {!departamentos.data?.length && <p className="text-sm text-muted-foreground">Nenhum departamento disponível.</p>}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">{departamentosIds.length} departamento(s) selecionado(s)</p>
                </div>
              )}
            </div>
          </div>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setPreview((v) => !v)}>
            {preview ? <><Pencil />Voltar a editar</> : <><Eye />Pré-visualizar</>}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="button" disabled={salvar.isPending || !perfilId || !titulo.trim() || (destino === "departamentos" && (!departamentosIds.length || departamentos.isError || departamentos.isLoading))} onClick={() => salvar.mutate()}>
              {salvar.isPending ? "Salvando..." : aviso ? "Salvar" : quando === "agora" ? "Publicar" : "Agendar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
