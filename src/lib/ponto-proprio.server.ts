/**
 * Consulta server-side do próprio ponto.
 * Identidade só pelo userId da sessão. tangerino_id nunca sai deste módulo.
 */
import { normalizarEmail } from "./departamentos.rules";
import { MAX_PAGINAS_CONSULTA_BATIDAS, projetarBatidaConsultaPonto } from "./ponto-consulta.rules";
import {
  bordasDiaCivilNoFuso,
  calcularPrevisaoSaida,
  classificarMeuPonto,
  dataCivilNoFuso,
  dataConsultaMeuPonto,
  garantirRespostaMeuPontoSegura,
  previsaoEscalaHistoricaIndisponivel,
  resultadoMeuPontoInelegivel,
  somarDiasCivis,
  validarInputConsultaMeuPonto,
  type InputConsultaMeuPonto,
  type ResultadoMeuPonto,
} from "./ponto-proprio.rules";
import type { RegistroPontoMapeamento } from "./ponto-mapeamento.rules";
import type { PrevisaoSaida } from "./ponto-proprio.rules";
import { erroAmigavelTangerino, type BatidaTangerino, type CalendarioFeriadoTangerino, type EscalaTangerino } from "./tangerino.rules";

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

type ConsultarMeuPontoDeps = {
  admin?: AdminClient;
  agora?: Date;
  consultarBatidas?: typeof import("./tangerino.server").consultarBatidasTangerino;
  consultarColaborador?: typeof import("./tangerino.server").consultarColaboradorTangerino;
  consultarEscala?: typeof import("./tangerino.server").consultarEscalaDoColaboradorTangerino;
  consultarFeriados?: typeof import("./tangerino.server").consultarCalendariosFeriadoTangerino;
};

async function adminClient(): Promise<AdminClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function perfilAtivoDoUsuario(
  userId: string,
  admin: AdminClient,
): Promise<{ email: string | null; ativo: boolean }> {
  const { data, error } = await admin
    .from("profiles")
    .select("email,is_active")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    email: data?.email ? normalizarEmail(String(data.email)) : null,
    ativo: data?.is_active === true,
  };
}

async function mapeamentoDoEmail(
  email: string,
  admin: AdminClient,
): Promise<RegistroPontoMapeamento | null> {
  const { data, error } = await admin
    .from("ponto_mapeamento")
    .select("email_corporativo,sharepoint_item_id,participa_controle,tangerino_id,situacao")
    .eq("email_corporativo", email)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    email_corporativo: String(data.email_corporativo ?? ""),
    sharepoint_item_id: String(data.sharepoint_item_id ?? ""),
    participa_controle: data.participa_controle === true,
    tangerino_id:
      data.tangerino_id == null || String(data.tangerino_id).trim() === ""
        ? null
        : String(data.tangerino_id),
    situacao: data.situacao == null || String(data.situacao).trim() === "" ? null : String(data.situacao),
  };
}

function resultadoErro(data: string, erro: string): ResultadoMeuPonto {
  return {
    ...resultadoMeuPontoInelegivel(data, "sem_mapeamento"),
    elegivel: true,
    motivoInelegibilidade: null,
    mensagemInelegibilidade: null,
    situacao: "erro",
    erro,
  };
}

export async function consultarMeuPontoNoServidor(
  userId: string,
  input: unknown,
  deps?: ConsultarMeuPontoDeps,
): Promise<ResultadoMeuPonto> {
  const validado: InputConsultaMeuPonto = validarInputConsultaMeuPonto(input);
  const agora = deps?.agora ?? new Date();
  const data = dataConsultaMeuPonto(validado, agora);

  const admin = deps?.admin ?? (await adminClient());
  const perfil = await perfilAtivoDoUsuario(userId, admin);
  if (!perfil.ativo) {
    throw new Error("Profissional não disponível.");
  }
  if (!perfil.email) {
    return garantirRespostaMeuPontoSegura(resultadoMeuPontoInelegivel(data, "sem_email"));
  }

  const mapeamento = await mapeamentoDoEmail(perfil.email, admin);
  if (!mapeamento) {
    return garantirRespostaMeuPontoSegura(resultadoMeuPontoInelegivel(data, "sem_mapeamento"));
  }
  if (!mapeamento.participa_controle) {
    return garantirRespostaMeuPontoSegura(resultadoMeuPontoInelegivel(data, "nao_participa"));
  }
  if (!mapeamento.tangerino_id) {
    return garantirRespostaMeuPontoSegura(resultadoMeuPontoInelegivel(data, "sem_id"));
  }

  const tangerinoId = mapeamento.tangerino_id;
  const tangerino = await import("./tangerino.server");
  const consultarBatidas = deps?.consultarBatidas ?? tangerino.consultarBatidasTangerino;
  const consultarEscala = deps?.consultarEscala ?? tangerino.consultarEscalaDoColaboradorTangerino;
  const consultarColaborador = deps?.consultarColaborador ?? tangerino.consultarColaboradorTangerino;
  const consultarFeriados = deps?.consultarFeriados ?? tangerino.consultarCalendariosFeriadoTangerino;

  const inicioJanela = somarDiasCivis(data, -1);
  const fimJanela = somarDiasCivis(data, 1);
  const bordas = {
    startDateInMillis: bordasDiaCivilNoFuso(inicioJanela).startDateInMillis,
    endDateInMillis: bordasDiaCivilNoFuso(fimJanela).endDateInMillis,
  };

  try {
    const brutas: BatidaTangerino[] = [];
    for (let page = 0; page < MAX_PAGINAS_CONSULTA_BATIDAS; page++) {
      const pagina = await consultarBatidas({
        employeeId: tangerinoId,
        dataInicio: inicioJanela,
        dataFim: fimJanela,
        page,
        size: 100,
        startDateInMillis: bordas.startDateInMillis,
        endDateInMillis: bordas.endDateInMillis,
      });
      brutas.push(...pagina.content);
      if (pagina.last === true) break;
      if (pagina.content.length === 0) break;
    }

    const hoje = dataCivilNoFuso(agora);
    const consultaHistorica = data < hoje;

    let previsao: PrevisaoSaida;
    if (consultaHistorica) {
      previsao = previsaoEscalaHistoricaIndisponivel();
    } else {
      let escala: EscalaTangerino | null = null;
      let falhaEscala = false;
      try {
        escala = await consultarEscala(tangerinoId);
      } catch {
        try {
          const colaborador = await consultarColaborador(tangerinoId);
          escala = colaborador.currentWorkSchedule;
          if (!escala) falhaEscala = true;
        } catch {
          falhaEscala = true;
        }
      }

      let calendarios: CalendarioFeriadoTangerino[] | null = null;
      let falhaCalendario = false;
      if (escala?.ignoreHoliday !== true) {
        try {
          calendarios = await consultarFeriados(Number(data.slice(0, 4)));
        } catch {
          falhaCalendario = true;
        }
      }

      previsao = calcularPrevisaoSaida({
        dataCivil: data,
        escala,
        calendarios,
        falhaEscala,
        falhaCalendario,
      });
    }

    const classificado = classificarMeuPonto({
      dataCivil: data,
      batidas: brutas.map((b) => ({
        ...projetarBatidaConsultaPonto(b),
        ajuste: b.ajuste ?? null,
      })),
      previsao,
      agora,
    });

    return garantirRespostaMeuPontoSegura(
      {
        ...classificado,
        elegivel: true,
        motivoInelegibilidade: null,
        mensagemInelegibilidade: null,
        erro: null,
      },
      [tangerinoId],
    );
  } catch (e) {
    if (e instanceof Error && e.message === "Profissional não disponível.") throw e;
    const amigavel = erroAmigavelTangerino(e);
    console.error("[ponto-proprio] falha ao consultar o próprio ponto");
    return garantirRespostaMeuPontoSegura(resultadoErro(data, amigavel.message), [tangerinoId]);
  }
}
