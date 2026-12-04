CREATE TABLE public.treinamentos_turmas (
  agendamento_id text NOT NULL,
  codigo text NOT NULL CHECK (codigo IN ('T1','T2','T3','T4','T5')),
  dados jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agendamento_id, codigo)
);
GRANT ALL ON public.treinamentos_turmas TO service_role;
ALTER TABLE public.treinamentos_turmas ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.treinamentos_complementos (
  lista text NOT NULL CHECK (lista IN ('cadastro','agendamento','presenca')),
  item_id text NOT NULL,
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lista, item_id)
);
GRANT ALL ON public.treinamentos_complementos TO service_role;
ALTER TABLE public.treinamentos_complementos ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.treinamentos_avisos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destinatario_email text NOT NULL,
  tipo text NOT NULL,
  titulo text NOT NULL,
  texto text NOT NULL DEFAULT '',
  link_portal text NOT NULL DEFAULT '',
  enviar_email boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  lido_em timestamptz
);
CREATE INDEX treinamentos_avisos_destinatario_idx ON public.treinamentos_avisos (destinatario_email, criado_em DESC);
GRANT ALL ON public.treinamentos_avisos TO service_role;
ALTER TABLE public.treinamentos_avisos ENABLE ROW LEVEL SECURITY;