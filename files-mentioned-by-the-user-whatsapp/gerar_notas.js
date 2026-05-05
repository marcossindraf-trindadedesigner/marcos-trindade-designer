import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const templatePath = path.join(__dirname, "template.jpeg");
const outputPath = path.join(__dirname, "notas_numeradas_001_1000.pdf");

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const IMAGE_WIDTH = 902;
const IMAGE_HEIGHT = 1280;

const BADGE_BOX = {
  left: 640,
  top: 150,
  width: 170,
  height: 52,
};

const VIA_BOX = {
  left: 650,
  top: 208,
  width: 150,
  height: 24,
};

const NUMBER_FONT_SIZE = 24;
const VIA_FONT_SIZE = 12;

function pdfEscape(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function pxToPtX(x) {
  return (x / IMAGE_WIDTH) * PAGE_WIDTH;
}

function pxToPtY(yFromTop) {
  return PAGE_HEIGHT - (yFromTop / IMAGE_HEIGHT) * PAGE_HEIGHT;
}

function centerTextX(text, centerPx, fontSize, charFactor = 0.6) {
  const widthPt = text.length * fontSize * charFactor;
  return pxToPtX(centerPx) - widthPt / 2;
}

function rectFromTop(box) {
  return {
    x: pxToPtX(box.left),
    y: pxToPtY(box.top + box.height),
    w: pxToPtX(box.width),
    h: (box.height / IMAGE_HEIGHT) * PAGE_HEIGHT,
  };
}

function buildContent(numero, via) {
  const numberText = numero.toString().padStart(3, "0");
  const badge = rectFromTop(BADGE_BOX);
  const viaBadge = rectFromTop(VIA_BOX);
  const badgeCenterPx = BADGE_BOX.left + BADGE_BOX.width / 2;
  const numberX = centerTextX(numberText, badgeCenterPx + 28, NUMBER_FONT_SIZE);
  const numberY = badge.y + 14;
  const prefixX = pxToPtX(BADGE_BOX.left + 12);
  const prefixY = badge.y + 16;
  const viaX = centerTextX(`VIA: ${via}`, VIA_BOX.left + VIA_BOX.width / 2, VIA_FONT_SIZE, 0.52);
  const viaY = viaBadge.y + 7;

  return [
    "q",
    `${PAGE_WIDTH.toFixed(2)} 0 0 ${PAGE_HEIGHT.toFixed(2)} 0 0 cm`,
    "/Im1 Do",
    "Q",
    "q",
    "1 0.75 0 rg",
    "0 0 0 RG",
    "1.2 w",
    `${badge.x.toFixed(2)} ${badge.y.toFixed(2)} ${badge.w.toFixed(2)} ${badge.h.toFixed(2)} re`,
    "B",
    "Q",
    "q",
    "1 1 1 rg",
    "0 0 0 RG",
    "1 w",
    `${viaBadge.x.toFixed(2)} ${viaBadge.y.toFixed(2)} ${viaBadge.w.toFixed(2)} ${viaBadge.h.toFixed(2)} re`,
    "B",
    "Q",
    "BT",
    "/F2 11 Tf",
    "0 0 0 rg",
    `1 0 0 1 ${prefixX.toFixed(2)} ${prefixY.toFixed(2)} Tm`,
    `(N${String.fromCharCode(186)}) Tj`,
    "ET",
    "BT",
    "/F1 24 Tf",
    "0 0 0 rg",
    `1 0 0 1 ${numberX.toFixed(2)} ${numberY.toFixed(2)} Tm`,
    `(${pdfEscape(numberText)}) Tj`,
    "ET",
    "BT",
    `/F2 ${VIA_FONT_SIZE} Tf`,
    "0 0 0 rg",
    `1 0 0 1 ${viaX.toFixed(2)} ${viaY.toFixed(2)} Tm`,
    `(VIA: ${pdfEscape(via)}) Tj`,
    "ET",
  ].join("\n");
}

function makeStreamObject(content) {
  const buffer = Buffer.from(content, "latin1");
  return `<< /Length ${buffer.length} >>\nstream\n${content}\nendstream`;
}

function buildPdf() {
  const imageBytes = fs.readFileSync(templatePath);
  const totalPages = 1000 * 2;
  const objects = [];

  const addObject = (content) => {
    objects.push(content);
    return objects.length;
  };

  const catalogId = addObject("");
  const pagesId = addObject("");
  const fontNumberId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>");
  const fontViaId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const imageId = addObject(
    `<< /Type /XObject /Subtype /Image /Width ${IMAGE_WIDTH} /Height ${IMAGE_HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n${imageBytes.toString(
      "binary",
    )}\nendstream`,
  );

  const pageIds = [];

  for (let numero = 1; numero <= 1000; numero += 1) {
    for (const via of ["CLIENTE", "EMPRESA"]) {
      const contentId = addObject(makeStreamObject(buildContent(numero, via)));
      const pageId = addObject(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(
          2,
        )} ${PAGE_HEIGHT.toFixed(
          2,
        )}] /Resources << /XObject << /Im1 ${imageId} 0 R >> /Font << /F1 ${fontNumberId} 0 R /F2 ${fontViaId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      );
      pageIds.push(pageId);
    }
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Count ${totalPages} /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] >>`;

  const chunks = ["%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"];
  const offsets = [0];
  let currentLength = Buffer.byteLength(chunks[0], "binary");

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(currentLength);
    const objectChunk = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(objectChunk);
    currentLength += Buffer.byteLength(objectChunk, "binary");
  }

  const xrefOffset = currentLength;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");

  for (let i = 1; i < offsets.length; i += 1) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }

  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );

  fs.writeFileSync(outputPath, Buffer.from(chunks.join(""), "binary"));
}

buildPdf();
console.log(`PDF gerado em: ${outputPath}`);
