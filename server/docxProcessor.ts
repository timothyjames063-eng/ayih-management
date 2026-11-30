import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

export function extractDocxTemplateInfo(buffer: Buffer): {
  variables: string[];
  plainText: string;
} {
  const zip = new PizZip(buffer);
  const xmlFiles = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/.test(name) ||
      /^word\/footer\d*\.xml$/.test(name)
  );

  const combinedTextParts: string[] = [];
  for (const name of xmlFiles) {
    const content = zip.files[name]?.asText() || '';
    const stripped = content
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    combinedTextParts.push(stripped);
  }

  const plainText = combinedTextParts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const found = new Set<string>();

  // Match {{var}}, {var}, or [VAR]
  const doubleBrace = /\{\{\s*([a-zA-Z0-9_À-ÿ.-]+)\s*\}\}/g;
  const singleBrace = /\{\s*([a-zA-Z0-9_À-ÿ.-]+)\s*\}/g;
  const bracketRe = /\[\s*([A-Z0-9_À-Ÿ.-]{2,40})\s*\]/g;

  for (const m of plainText.matchAll(doubleBrace)) {
    found.add(m[1].trim());
  }
  for (const m of plainText.matchAll(singleBrace)) {
    found.add(m[1].trim());
  }
  for (const m of plainText.matchAll(bracketRe)) {
    found.add(m[1].trim());
  }

  return {
    variables: Array.from(found),
    plainText,
  };
}

export function renderDocxWithVariables(
  templateBuffer: Buffer,
  values: Record<string, string>
): { docxBuffer: Buffer; mergedText: string } {
  // Normalize case variations so {{nom}}, {{NOM}}, {nom} all resolve cleanly
  const expandedValues: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    expandedValues[k] = v;
    expandedValues[k.toLowerCase()] = v;
    expandedValues[k.toUpperCase()] = v;
  }

  // Try {{...}} first, then {...}
  let zip = new PizZip(templateBuffer);
  let docText = zip.files['word/document.xml']?.asText() || '';
  const usesDouble = docText.includes('{{');

  // Pre-replace [VAR] in XML text nodes safely
  if (docText.includes('[')) {
    for (const fileName of Object.keys(zip.files)) {
      if (fileName.startsWith('word/') && fileName.endsWith('.xml')) {
        let xml = zip.files[fileName].asText();
        for (const [k, v] of Object.entries(expandedValues)) {
          const escapedVal = v
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          xml = xml.split(`[${k}]`).join(escapedVal);
        }
        zip.file(fileName, xml);
      }
    }
  }

  try {
    const doc = new Docxtemplater(zip, {
      delimiters: usesDouble ? { start: '{{', end: '}}' } : { start: '{', end: '}' },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
    });
    doc.render(expandedValues);
    const outBuffer = doc.getZip().generate({ type: 'nodebuffer' }) as Buffer;
    const info = extractDocxTemplateInfo(outBuffer);
    return { docxBuffer: outBuffer, mergedText: info.plainText };
  } catch {
    // Fallback string replacement in XML if Word template had non-standard tags
    const fallbackZip = new PizZip(templateBuffer);
    for (const fileName of Object.keys(fallbackZip.files)) {
      if (fileName.startsWith('word/') && fileName.endsWith('.xml')) {
        let xml = fallbackZip.files[fileName].asText();
        for (const [k, v] of Object.entries(expandedValues)) {
          const escapedVal = v
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          xml = xml
            .split(`{{${k}}}`)
            .join(escapedVal)
            .split(`{${k}}`)
            .join(escapedVal)
            .split(`[${k}]`)
            .join(escapedVal);
        }
        fallbackZip.file(fileName, xml);
      }
    }
    const outBuffer = fallbackZip.generate({ type: 'nodebuffer' }) as Buffer;
    const info = extractDocxTemplateInfo(outBuffer);
    return { docxBuffer: outBuffer, mergedText: info.plainText };
  }
}
