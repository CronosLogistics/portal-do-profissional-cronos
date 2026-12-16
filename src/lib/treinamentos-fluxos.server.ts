import { ESCOPO_FLUXOS, FLUXOS, mensagemFalhaFluxo, urlDoFluxo, type ChamadaFluxo } from "./treinamentos-fluxos.rules";

/**
 * Envia as chamadas aos fluxos do Power Automate com um token do Microsoft Entra emitido para o aplicativo do portal
 * (AZURE_TENANT_ID / AZURE_CLIENT_ID / AZURE_CLIENT_SECRET) com o público do serviço de fluxos. Só servidor:
 * o navegador nunca recebe o token nem os endereços dos fluxos.
 */

let token: { valor: string; expira: number } | null = null;

async function tokenDosFluxos(): Promise<string> {
  if (token && Date.now() < token.expira - 120_000) return token.valor;
  const tenant = process.env["AZURE_TENANT_ID"], cliente = process.env["AZURE_CLIENT_ID"], segredo = process.env["AZURE_CLIENT_SECRET"];
  if (!tenant || !cliente || !segredo) throw new Error("A integração com o Power Automate não está configurada no servidor.");
  const resposta = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: cliente, client_secret: segredo, scope: ESCOPO_FLUXOS, grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!resposta.ok) {
    console.error(`Treinamentos fluxos: token do Entra recusado [${resposta.status}]: ${await resposta.text()}`);
    throw new Error("Não foi possível obter o acesso do portal ao Power Automate. Avise a TI.");
  }
  const corpo = (await resposta.json()) as { access_token: string; expires_in: number };
  token = { valor: corpo.access_token, expira: Date.now() + corpo.expires_in * 1000 };
  return token.valor;
}

/** POST com JSON; o fluxo responde 202 assim que recebe e o resultado aparece depois no SharePoint. */
export async function chamarFluxo(chamada: ChamadaFluxo): Promise<void> {
  const { nome, variavel } = FLUXOS[chamada.fluxo];
  const url = urlDoFluxo(process.env[variavel]);
  if (!url) {
    console.error(`Treinamentos fluxos: ${variavel} ausente ou fora do domínio do Power Platform.`);
    throw new Error(`O fluxo "${nome}" não está configurado no servidor.`);
  }
  const enviar = async (bearer: string) =>
    fetch(url, {
      method: "POST",
      headers: { ...chamada.cabecalhos, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
      body: JSON.stringify(chamada.corpo),
      signal: AbortSignal.timeout(30_000),
    });

  let resposta: Response;
  try {
    resposta = await enviar(await tokenDosFluxos());
    if (resposta.status === 401) {
      token = null;
      resposta = await enviar(await tokenDosFluxos());
    }
  } catch (erro) {
    if (erro instanceof Error && erro.name !== "TimeoutError" && erro.name !== "AbortError" && !(erro instanceof TypeError)) throw erro;
    console.error(`Treinamentos fluxos: "${nome}" sem resposta:`, erro);
    throw new Error(mensagemFalhaFluxo(chamada.fluxo, null));
  }
  if (!resposta.ok) {
    console.error(`Treinamentos fluxos: "${nome}" respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 1000)}`);
    throw new Error(mensagemFalhaFluxo(chamada.fluxo, resposta.status));
  }
}
