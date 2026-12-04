import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { limparTextoFormatado, textoParaEditor } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

/** Link que abre em outra aba (formulários e vídeos externos). */
export function External({ href, children, ...props }: ComponentPropsWithoutRef<"a">) {
  return (
    <a {...props} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export function TextoRico({ html, className }: { html: string; className?: string }) {
  if (!html) return null;
  return (
    <div
      className={cn("aviso-html break-words text-muted-foreground", className)}
      dangerouslySetInnerHTML={{ __html: limparTextoFormatado(textoParaEditor(html)) }}
    />
  );
}

const TONS = {
  neutro: "bg-muted text-muted-foreground",
  marca: "bg-primary/10 text-secondary",
  alerta: "bg-amber-100 text-amber-900",
  sucesso: "bg-emerald-100 text-emerald-800",
  erro: "bg-rose-100 text-rose-800",
  info: "bg-sky-100 text-sky-900",
} as const;

export type TomSelo = keyof typeof TONS;

/** Selo de status em formato de pílula. */
export function Selo({ tom = "neutro", children, className }: { tom?: TomSelo; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold", TONS[tom], className)}>{children}</span>;
}

/** Cabeçalho de seção: rótulo em caixa alta e título com trecho em destaque. */
export function TituloSecao({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="uppercase-tracked text-primary">{rotulo}</p>
      <h2 className="font-display text-xl font-bold md:text-2xl">{children}</h2>
    </div>
  );
}

/** Cartão de estado vazio, de carregamento ou de erro dentro das telas do módulo. */
export function Aviso({ tom = "neutro", titulo, children }: { tom?: "neutro" | "sucesso" | "alerta" | "marca" | "erro"; titulo?: string; children?: ReactNode }) {
  const cores = {
    neutro: "border-border bg-card",
    sucesso: "border-emerald-200 bg-emerald-50 text-emerald-900",
    alerta: "border-amber-200 bg-amber-50 text-amber-900",
    marca: "border-primary/30 bg-primary/10",
    erro: "border-rose-200 bg-rose-50 text-rose-900",
  } as const;
  return (
    <section className={cn("space-y-1.5 rounded-lg border px-5 py-4", cores[tom])}>
      {titulo ? <h2 className="font-display text-lg font-bold">{titulo}</h2> : null}
      {children ? <div className="text-sm">{children}</div> : null}
    </section>
  );
}
