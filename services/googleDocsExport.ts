import { LayoutStyle } from '../types';
import { fixHeadingsSentenceCase, ensureStyledListBullets } from './gemini';

/**
 * Optimizes the generated HTML specifically for Google Docs and Microsoft Word.
 * Google Docs document converter works best with solid background colors,
 * table structures for multi-column layouts, and standard pt/px measurements.
 */
export const prepareHtmlForGoogleDocs = (rawHtml: string, style?: LayoutStyle): string => {
  let docHtml = fixHeadingsSentenceCase(rawHtml);
  docHtml = ensureStyledListBullets(docHtml);

  // 1. Ensure solid background colors for elements with gradients, as Google Docs doesn't render CSS gradients
  docHtml = docHtml.replace(/background:\s*linear-gradient\([^)]+\)/gi, (match) => {
    // If it's a dark blue ikasNOVA gradient
    if (match.includes('#6080a3') || match.includes('#4d6b8a')) {
      return `background-color: #6080a3; background: #6080a3`;
    }
    // If it's ikasONDA red
    if (match.includes('#dc2626') || match.includes('#b91c1c') || match.includes('#ef4444')) {
      return `background-color: #dc2626; background: #dc2626`;
    }
    // If it's a soft highlight / callout
    if (match.includes('#fef2f2') || match.includes('#fff1f2')) {
      return `background-color: #fef2f2; background: #fef2f2`;
    }
    if (match.includes('#f8fafc') || match.includes('#f1f5f9')) {
      return `background-color: #f8fafc; background: #f8fafc`;
    }
    return `background-color: #f1f5f9; ${match}`;
  });

  // 2. Ensure flex wraps inside tech cards or chips render gracefully as inline-blocks
  docHtml = docHtml.replace(/display:\s*flex;/gi, 'display: block; margin-bottom: 8pt;');
  docHtml = docHtml.replace(/flex:\s*1\s+1\s+[^;]+;/gi, 'display: inline-block; vertical-align: top; margin: 4pt 6pt 6pt 0;');

  // 3. Ensure tables have proper border-collapse and padding for Google Docs
  docHtml = docHtml.replace(/<table([^>]*)>/gi, (match, attrs) => {
    if (!attrs.includes('cellpadding')) {
      return `<table cellpadding="8" cellspacing="0"${attrs}>`;
    }
    return match;
  });

  // 4. Ensure radio wave spans have inline-block and min dimensions for Word/Google Docs
  if (style === 'ikasonda' || docHtml.includes('ikasONDA')) {
    docHtml = docHtml.replace(/<span([^>]*height:\s*\d+px[^>]*)><\/span>/gi, (match, attrs) => {
      return `<span${attrs} style="display: inline-block; width: 4px; vertical-align: middle;">&nbsp;</span>`;
    });
  }

  return docHtml;
};

/**
 * Wraps the HTML inside standard Office Word HTML markup which Google Docs
 * recognizes and converts with 100% layout fidelity.
 */
export const buildGoogleDocMarkup = (htmlContent: string, title: string = 'Documento maquetado', style?: LayoutStyle): string => {
  const optimizedContent = prepareHtmlForGoogleDocs(htmlContent, style);
  const isIkasonda = style === 'ikasonda' || htmlContent.includes('ikasONDA');

  const primaryColor = isIkasonda ? '#dc2626' : '#6080a3';
  const textColor = isIkasonda ? '#111827' : '#1e293b';

  return `
<!DOCTYPE html>
<html xmlns:o='urn:schemas-microsoft-com:office:office'
      xmlns:w='urn:schemas-microsoft-com:office:word'
      xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <title>${title}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page {
      size: 210mm 297mm; /* Formato A4 */
      margin: 20mm 20mm 20mm 20mm;
    }
    @page Section1 {
      size: 210mm 297mm;
      margin: 20mm 20mm 20mm 20mm;
      mso-header-margin: 36pt;
      mso-footer-margin: 36pt;
      mso-paper-source: 0;
    }
    div.Section1 {
      page: Section1;
    }
    body {
      font-family: 'Roboto Condensed', 'Calibri', 'Arial', sans-serif;
      font-size: 11pt;
      color: ${textColor};
      line-height: 1.55;
      background-color: #ffffff;
      margin: 0;
      padding: 0;
    }
    h1 {
      font-family: 'Roboto Condensed', 'Calibri', 'Arial', sans-serif;
      font-size: 20pt;
      font-weight: 700;
      line-height: 1.3;
      margin-top: 14pt;
      margin-bottom: 8pt;
    }
    h2 {
      font-family: 'Roboto Condensed', 'Calibri', 'Arial', sans-serif;
      font-size: 15pt;
      font-weight: 700;
      color: ${primaryColor};
      margin-top: 14pt;
      margin-bottom: 6pt;
    }
    h3 {
      font-family: 'Roboto Condensed', 'Calibri', 'Arial', sans-serif;
      font-size: 12.5pt;
      font-weight: 700;
      color: ${primaryColor};
      margin-top: 10pt;
      margin-bottom: 4pt;
    }
    p {
      margin-top: 0;
      margin-bottom: 7pt;
      font-size: 11pt;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 12pt 0;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    th {
      font-weight: bold;
      text-align: left;
    }
    td, th {
      padding: 7pt 10pt;
      vertical-align: top;
      font-size: 10.5pt;
    }
    ul, ol {
      margin-top: 4pt;
      margin-bottom: 8pt;
      padding-left: 20pt;
    }
    li {
      margin-bottom: 3pt;
    }
    .badge {
      display: inline-block;
      padding: 3pt 8pt;
      border-radius: 4pt;
      font-size: 9.5pt;
      font-weight: bold;
    }
  </style>
</head>
<body>
  <div class="Section1">
    ${optimizedContent}
  </div>
</body>
</html>
`.trim();
};

/**
 * Downloads the formatted document as a `.doc` file ready to be opened in Google Docs or Microsoft Word.
 */
export const downloadAsGoogleDoc = (htmlContent: string, docTitle: string = 'SdA_Maquetada', style?: LayoutStyle): void => {
  const fullHtml = buildGoogleDocMarkup(htmlContent, docTitle, style);
  
  // Create Blob with Word/Google Docs MIME type
  const blob = new Blob(['\ufeff', fullHtml], {
    type: 'application/msword;charset=utf-8'
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  
  // Clean filename
  const cleanName = docTitle.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 50);
  const styleTag = style ? `_${style}` : '';
  a.download = `${cleanName}${styleTag}.doc`;
  
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * Copies the formatted document directly to the clipboard as rich HTML,
 * allowing the user to simply paste (Ctrl+V / Cmd+V) directly into an open Google Doc.
 */
export const copyRichTextForGoogleDocs = async (htmlContent: string, style?: LayoutStyle): Promise<boolean> => {
  try {
    const optimized = prepareHtmlForGoogleDocs(htmlContent, style);
    
    // Create text alternative
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlContent;
    const plainText = tempDiv.innerText || tempDiv.textContent || '';

    if (navigator.clipboard && window.ClipboardItem) {
      const htmlBlob = new Blob([optimized], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      const clipboardItem = new ClipboardItem({
        'text/html': htmlBlob,
        'text/plain': textBlob
      });
      await navigator.clipboard.write([clipboardItem]);
      return true;
    } else {
      // Fallback
      await navigator.clipboard.writeText(plainText);
      return false;
    }
  } catch (err) {
    console.error("Error copying rich text to clipboard:", err);
    throw err;
  }
};

/**
 * Downloads pure HTML file (for Moodle / eXeLearning / web).
 */
export const downloadHtmlFile = (htmlContent: string, docTitle: string = 'SdA_Maquetada'): void => {
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const cleanName = docTitle.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 50);
  a.download = `${cleanName}_Moodle.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
