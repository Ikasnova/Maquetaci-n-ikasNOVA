// Fallback to extract text from docx via JSZip if mammoth encounters issues
export const extractTextFromDocxWithZip = async (file: File): Promise<string> => {
  if (typeof window !== 'undefined' && window.JSZip) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await window.JSZip.loadAsync(arrayBuffer);
    const documentXmlFile = zip.file('word/document.xml');
    if (documentXmlFile) {
      const xmlContent = await documentXmlFile.async('string');
      // Parse XML nodes to preserve paragraph breaks
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlContent, 'application/xml');
      const paragraphs = xmlDoc.getElementsByTagName('w:p');
      const textLines: string[] = [];
      for (let i = 0; i < paragraphs.length; i++) {
        const p = paragraphs[i];
        const texts = p.getElementsByTagName('w:t');
        let line = '';
        for (let j = 0; j < texts.length; j++) {
          line += texts[j].textContent || '';
        }
        if (line.trim()) {
          textLines.push(line.trim());
        }
      }
      if (textLines.length > 0) {
        return textLines.join('\n\n');
      }
      // Fallback regex if DOM parsing found no text
      return xmlContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }
  return '';
};

export const extractTextFromDoc = async (file: File): Promise<string> => {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const mammothLib = typeof window !== 'undefined' ? (window as any).mammoth : null;
    if (mammothLib && typeof mammothLib.extractRawText === 'function') {
      const result = await mammothLib.extractRawText({ arrayBuffer });
      if (result.value && result.value.trim().length > 0) {
        return result.value.trim();
      }
    }
  } catch (e) {
    console.warn("Mammoth .doc extraction attempt fallback:", e);
  }

  // Fallback: extract readable strings from Word binary stream
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const runs: string[] = [];
    let currentRun = '';

    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b >= 160) {
        currentRun += String.fromCharCode(b);
      } else {
        if (currentRun.trim().length >= 4) {
          runs.push(currentRun.trim());
        }
        currentRun = '';
      }
    }
    if (currentRun.trim().length >= 4) runs.push(currentRun.trim());

    const extracted = runs.join('\n\n').trim();
    if (extracted.length > 20) {
      return extracted;
    }
  } catch (err) {
    console.warn("Binary string parser error:", err);
  }

  throw new Error("No se pudo extraer texto legible del archivo .doc. Te recomendamos guardarlo en formato .docx o copiar y pegar el contenido directamente.");
};

export const extractTextFromDocx = async (file: File): Promise<string> => {
  try {
    const arrayBuffer = await file.arrayBuffer();
    // Try mammoth in browser from global script first
    const mammothLib = typeof window !== 'undefined' ? (window as any).mammoth : null;
    if (mammothLib && typeof mammothLib.extractRawText === 'function') {
      const result = await mammothLib.extractRawText({ arrayBuffer });
      if (result.value && result.value.trim().length > 0) {
        return result.value.trim();
      }
    }
  } catch (err) {
    console.warn("Mammoth extraction warning, attempting JSZip fallback:", err);
  }

  // Fallback to JSZip extraction
  const zipText = await extractTextFromDocxWithZip(file);
  if (zipText) return zipText;

  throw new Error("No se pudo extraer el texto del archivo .docx.");
};

export const extractTextFromPDF = async (file: File): Promise<string> => {
  if (!window.pdfjsLib) throw new Error("Librería PDF.js no cargada.");
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = window.pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  let fullText = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item: any) => item.str).join(' ');
    if (pageText.trim()) {
      fullText += pageText + '\n\n';
    }
  }
  return fullText.trim();
};

export const extractTextFromBlock = async (file: File): Promise<string> => {
  const arrayBuffer = await file.arrayBuffer();
  if (window.JSZip) {
    const zip = await window.JSZip.loadAsync(arrayBuffer);
    let extractedText = `--- eXeLearning IDevice: ${file.name} ---\n`;
    for (const [path, zipEntry] of Object.entries(zip.files)) {
      if (path.endsWith('.xml') || path.endsWith('.html')) {
        const content = await (zipEntry as any).async('string');
        const cleanContent = content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
        extractedText += cleanContent + '\n';
      }
    }
    return extractedText.trim();
  }
  return '';
};
