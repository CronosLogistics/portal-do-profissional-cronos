import {
  AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow,
  TextRun, VerticalAlign, WidthType,
} from "docx";
import { formatarDataEvento, nomeMes, type ConteudoInsider, type PessoaInsider } from "./insider.rules";
import { urlsAssinadasInsider } from "./insider-client";
import { textoPlano } from "./rich-text";

/** A4 com margens de 1" (DXA): largura útil 9026. */
const LARGURA_UTIL = 9026;
const COLUNA_FOTO = 1200;
const COLUNA_TEXTO = LARGURA_UTIL - COLUNA_FOTO;
const TAMANHO_FOTO = 64; // px no documento
const LARGURA_EVENTO = 560; // px no documento

type ImagemDocx = { data: Uint8Array; type: "png" | "jpg"; largura: number; altura: number };

const semBorda = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;
const bordasCelula = { top: semBorda, bottom: semBorda, left: semBorda, right: semBorda };
const bordasTabela = { ...bordasCelula, insideHorizontal: semBorda, insideVertical: semBorda };

async function carregarBitmap(url: string | undefined): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch {
    return null;
  }
}

async function canvasParaBytes(canvas: HTMLCanvasElement, tipo: "image/png" | "image/jpeg") {
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, tipo, 0.88));
  if (!blob) throw new Error("Falha ao converter imagem.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Recorte quadrado central em círculo (PNG com cantos transparentes), como no jornal. */
async function retrato(bmp: ImageBitmap): Promise<ImagemDocx> {
  const lado = 240;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível.");
  const recorte = Math.min(bmp.width, bmp.height);
  ctx.beginPath();
  ctx.arc(lado / 2, lado / 2, lado / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(bmp, (bmp.width - recorte) / 2, (bmp.height - recorte) / 2, recorte, recorte, 0, 0, lado, lado);
  return { data: await canvasParaBytes(canvas, "image/png"), type: "png", largura: TAMANHO_FOTO, altura: TAMANHO_FOTO };
}

/** Reduz a foto do evento (máx. 1200 px de largura) para manter o arquivo leve. */
async function fotoEvento(bmp: ImageBitmap): Promise<ImagemDocx> {
  const escala = Math.min(1, 1200 / bmp.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível.");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const largura = Math.min(LARGURA_EVENTO, bmp.width);
  return { data: await canvasParaBytes(canvas, "image/jpeg"), type: "jpg", largura, altura: Math.round(largura * bmp.height / bmp.width) };
}

async function prepararImagens(caminhos: string[], urls: Record<string, string>, converter: (b: ImageBitmap) => Promise<ImagemDocx>) {
  const mapa = new Map<string, ImagemDocx>();
  let falhas = 0;
  await Promise.all([...new Set(caminhos.filter(Boolean))].map(async caminho => {
    const bmp = await carregarBitmap(urls[caminho]);
    if (!bmp) { falhas++; return; }
    try { mapa.set(caminho, await converter(bmp)); } catch { falhas++; } finally { bmp.close(); }
  }));
  return { mapa, falhas };
}

function imagemRun(img: ImagemDocx, nome: string) {
  return new ImageRun({
    type: img.type,
    data: img.data,
    transformation: { width: img.largura, height: img.altura },
    altText: { title: nome, description: nome, name: nome },
  });
}

function titulo(texto: string) {
  return new Paragraph({ text: texto, heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 } });
}
function subtitulo(texto: string) {
  return new Paragraph({ text: texto, heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 } });
}
function corpo(html: string) {
  const plano = textoPlano(html);
  if (!plano) return [];
  return [new Paragraph({ children: [new TextRun(plano)], spacing: { after: 120 } })];
}
function iniciais(nome: string) {
  return nome.split(/\s+/).filter(Boolean).slice(0, 2).map(n => n[0] ?? "").join("").toUpperCase();
}
function detalhePessoa(p: PessoaInsider, mesAno: string) {
  const mesNome = nomeMes(mesAno).split(" de ")[0];
  return [
    p.anos ? `${p.anos} ${p.anos === 1 ? "ano" : "anos"}` : null,
    [p.departamento, p.escritorio].filter(Boolean).join(" · ") || null,
    `${String(p.dia).padStart(2, "0")} de ${mesNome}`,
  ].filter(Boolean).join(" · ");
}

/** Uma linha por pessoa: foto redonda (ou iniciais) à esquerda, nome e detalhes à direita. */
function tabelaPessoas(pessoas: PessoaInsider[], mesAno: string, fotos: Map<string, ImagemDocx>) {
  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [COLUNA_FOTO, COLUNA_TEXTO],
    borders: bordasTabela,
    rows: pessoas.map(p => {
      const foto = p.foto ? fotos.get(p.foto) : undefined;
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: COLUNA_FOTO, type: WidthType.DXA },
            borders: bordasCelula,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 60, left: 0, right: 120 },
            children: [new Paragraph({
              alignment: AlignmentType.CENTER,
              children: foto ? [imagemRun(foto, p.nome)] : [new TextRun({ text: iniciais(p.nome), bold: true, color: "AC145A", size: 28 })],
            })],
          }),
          new TableCell({
            width: { size: COLUNA_TEXTO, type: WidthType.DXA },
            borders: bordasCelula,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 60, left: 120, right: 120 },
            children: [
              new Paragraph({ children: [new TextRun({ text: p.nome, bold: true })] }),
              new Paragraph({ children: [new TextRun({ text: detalhePessoa(p, mesAno), color: "666666", size: 20 })] }),
            ],
          }),
        ],
      });
    }),
  });
}

/** Gera e dispara o download de um .docx da edição do Cronos Insider (rascunho ou publicada), com fotos das pessoas e eventos.
 * Retorna quantas imagens não puderam ser incluídas. */
export async function exportarInsiderDocx(tituloEdicao: string, mesAno: string, conteudo: ConteudoInsider): Promise<number> {
  const caminhosPessoas = [...conteudo.aniversariantes, ...conteudo.tempoCasa].map(p => p.foto);
  const caminhosEventos = conteudo.eventos.map(e => e.imagem);
  const urls = await urlsAssinadasInsider([...caminhosPessoas, ...caminhosEventos]);
  const [pessoas, eventos] = await Promise.all([
    prepararImagens(caminhosPessoas, urls, retrato),
    prepararImagens(caminhosEventos, urls, fotoEvento),
  ]);

  const filhos: (Paragraph | Table)[] = [
    new Paragraph({
      children: [new TextRun({ text: "Cronos Insider", bold: true, size: 36 })],
      spacing: { after: 80 },
    }),
    new Paragraph({
      children: [new TextRun({ text: `${tituloEdicao} · ${nomeMes(mesAno)}`, italics: true })],
      spacing: { after: 240 },
    }),
  ];

  filhos.push(titulo("Abertura"), ...corpo(conteudo.abertura));
  filhos.push(titulo("Destaques do mês"), ...corpo(conteudo.antesEventos));
  if (conteudo.eventos.length) {
    filhos.push(subtitulo("Eventos"));
    for (const e of conteudo.eventos) {
      filhos.push(new Paragraph({
        children: [new TextRun({ text: e.titulo || "Evento", bold: true })],
        spacing: { before: 160, after: 40 },
      }));
      if (e.data) filhos.push(new Paragraph({ children: [new TextRun({ text: formatarDataEvento(e.data), italics: true })], spacing: { after: 40 } }));
      const img = e.imagem ? eventos.mapa.get(e.imagem) : undefined;
      if (img) filhos.push(new Paragraph({ children: [imagemRun(img, e.titulo || "Evento")], spacing: { before: 80, after: 80 } }));
      filhos.push(...corpo(e.descricao));
    }
  }
  filhos.push(titulo("Aniversariantes"), ...corpo(conteudo.antesAniversarios));
  if (conteudo.aniversariantes.length) filhos.push(tabelaPessoas(conteudo.aniversariantes, mesAno, pessoas.mapa));
  filhos.push(titulo("Tempo de empresa"), ...corpo(conteudo.antesTempoCasa));
  if (conteudo.tempoCasa.length) filhos.push(tabelaPessoas(conteudo.tempoCasa, mesAno, pessoas.mapa));
  filhos.push(titulo("Encerramento"), ...corpo(conteudo.encerramento));

  const doc = new Document({
    // Títulos na paleta Cronos (Vinho e Cherry) em vez do azul padrão do Word.
    styles: {
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { color: "470C1F", bold: true, size: 32, font: "Lato" } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { color: "AC145A", bold: true, size: 26, font: "Lato" } },
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      children: filhos,
    }],
  });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cronos-insider-${mesAno}.docx`;
  a.click();
  URL.revokeObjectURL(url);
  return pessoas.falhas + eventos.falhas;
}
