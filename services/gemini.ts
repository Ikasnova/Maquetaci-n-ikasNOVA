import { LayoutStyle, LayoutLanguage } from "../types";

/**
 * Reads a Server-Sent Events (SSE) stream from a fetch Response,
 * parsing complete event blocks separated by \n\n and forwarding text deltas to onChunk.
 */
async function readSSEStream(response: Response, onChunk: (chunk: string) => void): Promise<void> {
  if (!response.ok) {
    let errorMsg = `Error en el servidor (${response.status})`;
    try {
      const errJson = await response.json();
      errorMsg = errJson.error || errJson.message || errorMsg;
    } catch {
      try {
        const errText = await response.text();
        if (errText) errorMsg = errText;
      } catch {
        // use default errorMsg
      }
    }
    throw new Error(errorMsg);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("No se pudo obtener el flujo de datos del servidor.");
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE event frames are separated by double newlines (\n\n or \r\n\r\n)
      let match: RegExpMatchArray | null;
      while ((match = buffer.match(/\r?\n\r?\n/)) && match.index !== undefined) {
        const rawEvent = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);

        const lines = rawEvent.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.slice(5).trim();
          if (!dataStr) continue;

          if (dataStr === '[DONE]') {
            return;
          }

          try {
            const parsed = JSON.parse(dataStr);
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (parsed.text) {
              onChunk(parsed.text);
            }
          } catch (e: any) {
            if (e.message && !e.message.includes('JSON')) {
              throw e;
            }
            console.warn("Unparseable SSE data chunk:", dataStr);
          }
        }
      }
    }

    // Flush any remaining trailing event in buffer if stream closed without final double newline
    if (buffer.trim()) {
      const lines = buffer.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr && dataStr !== '[DONE]') {
          try {
            const parsed = JSON.parse(dataStr);
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.text) onChunk(parsed.text);
          } catch (e: any) {
            if (e.message && !e.message.includes('JSON')) throw e;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export const transformToV7Stream = async (
  text: string,
  style: LayoutStyle,
  language: LayoutLanguage,
  urls: string[],
  onChunk: (chunk: string) => void
): Promise<void> => {
  const response = await fetch('/api/gemini/transform', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text, style, language, urls }),
  });

  await readSSEStream(response, onChunk);
};

export const refineV7Stream = async (
  currentHtml: string,
  instruction: string,
  language: LayoutLanguage,
  onChunk: (chunk: string) => void
): Promise<void> => {
  const response = await fetch('/api/gemini/refine', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ currentHtml, instruction, language }),
  });

  await readSSEStream(response, onChunk);
};

export const translateHtmlStream = async (
  html: string,
  language: LayoutLanguage,
  onChunk: (chunk: string) => void
): Promise<void> => {
  const response = await fetch('/api/gemini/translate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ html, language }),
  });

  await readSSEStream(response, onChunk);
};

const PRESERVED_ACRONYMS_AND_PROPER_NOUNS = new Set([
  'LOMLOE', 'LOMCE', 'LOGSE', 'ESO', 'FP', 'Bachillerato', 'SdA', 'TIC', 'TAC', 'TEP',
  'DUA', 'STEAM', 'STEM', 'IA', 'AI', 'PDF', 'HTML', 'CSS', 'URL', 'LMS', 'eXeLearning',
  'Moodle', 'ikasNOVA', 'ikasONDA', 'Navarra', 'España', 'Europa', 'Google', 'Drive',
  'Docs', 'Sheets', 'Podcast', 'ON AIR',
  'Euskaltzaindia', 'Itzuli', 'Digigunea', 'IkasLab', 'IVAP', 'EIZIE', 'Elhuyar',
  'Euskalterm', 'EEH', 'EGLU', 'IDU', 'ADI', 'IVL', 'AA', 'EA', 'EB', 'IE',
  'DBH', 'LH', 'Euskadi'
]);

const ROMAN_NUMERAL_REGEX = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/i;

/**
 * Ensures titles (h1, h2, h3, h4, h5, h6) have only the first word capitalized (Sentence Case),
 * except where orthography requires capitals (proper nouns, acronyms, or after colons/periods),
 * and removes text-transform uppercase from headings.
 */
export const fixHeadingsSentenceCase = (html: string): string => {
  if (!html) return html;

  // 1. Remove text-transform: uppercase from all heading tags
  let processed = html.replace(/(<h[1-6][^>]*?)text-transform:\s*uppercase;?/gi, '$1');

  // 2. Process each heading element
  processed = processed.replace(/(<h[1-6][^>]*>)([\s\S]*?)(<\/h[1-6]>)/gi, (_match, openTag, content, closeTag) => {
    // Split by HTML tags to only transform actual text nodes
    const parts = content.split(/(<[^>]+>)/g);
    let isFirstWordOfHeading = true;
    let nextWordMustBeCapital = false;

    const transformedParts = parts.map((part: string) => {
      // Keep HTML tags unchanged
      if (part.startsWith('<') && part.endsWith('>')) {
        return part;
      }
      if (!part.trim()) return part;

      // Extract tokens (words vs whitespace/punctuation)
      const tokens = part.split(/([a-zA-ZáéíóúÁÉÍÓÚñÑüÜ0-9_]+)/g);

      // Check if heading text looks like Title Case or ALL CAPS
      const letterWords = tokens.filter(t => /[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/.test(t) && !/^\d+$/.test(t));
      if (letterWords.length === 0) return part;

      const capitalizedWords = letterWords.filter(w => /^[A-ZÁÉÍÓÚÑ]/.test(w));
      const isTitleCaseOrAllCaps = letterWords.length > 1 && (capitalizedWords.length / letterWords.length >= 0.5);

      const newTokens = tokens.map(token => {
        // If not a word, check if it contains sentence punctuation
        if (!/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/.test(token) || /^\d+$/.test(token)) {
          if (token.includes(':') || token.includes('.') || token.includes('?') || token.includes('!')) {
            nextWordMustBeCapital = true;
          }
          return token;
        }

        // Check against preserved list of proper nouns and acronyms (case-insensitive check)
        for (const preserved of PRESERVED_ACRONYMS_AND_PROPER_NOUNS) {
          if (token.toLowerCase() === preserved.toLowerCase()) {
            isFirstWordOfHeading = false;
            nextWordMustBeCapital = false;
            return preserved;
          }
        }

        // Check if Roman numeral (I, II, III, IV, etc.)
        if (ROMAN_NUMERAL_REGEX.test(token)) {
          isFirstWordOfHeading = false;
          nextWordMustBeCapital = false;
          return token.toUpperCase();
        }

        // Check if it's an acronym in all caps (3 or more uppercase letters, e.g. UNESCO, INTEF)
        if (token.length >= 3 && token === token.toUpperCase()) {
          isFirstWordOfHeading = false;
          nextWordMustBeCapital = false;
          return token;
        }

        // If it's the very first word of the heading or directly after : or .
        if (isFirstWordOfHeading || nextWordMustBeCapital) {
          isFirstWordOfHeading = false;
          nextWordMustBeCapital = false;
          const lower = token.toLowerCase();
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        }

        // For other words: if Title Case or ALL CAPS was detected, convert to lowercase
        if (isTitleCaseOrAllCaps) {
          return token.toLowerCase();
        }

        // Even in mixed case, ensure common Spanish/Basque connecting words are lowercase in titles
        const lowerToken = token.toLowerCase();
        const connectingWords = [
          'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas', 'y', 'e', 'o', 'u', 'en', 'a', 'con', 'por', 'para', 'sobre', 'sin', 'al',
          'eta', 'edo', 'baina', 'ere'
        ];
        if (connectingWords.includes(lowerToken)) {
          return lowerToken;
        }

        return token;
      });

      return newTokens.join('');
    });

    return `${openTag}${transformedParts.join('')}${closeTag}`;
  });

  return processed;
};

/**
 * Ensures all lists (ul, ol) and bullet enumerations have a styled dot (bullet point)
 * in front of each item matching the style's palette (red for ikasONDA, blue/teal for ikasNOVA).
 */
export const ensureStyledListBullets = (html: string): string => {
  if (!html) return html;

  // Determine bullet color based on document style
  const isRed = html.includes('#dc2626') || html.includes('#b91c1c') || html.includes('ikasONDA');
  const bulletColor = isRed ? '#dc2626' : '#6080a3';

  // 1. Process <ul> and <ol> containers to ensure clean spacing and no duplicate browser markers
  let processed = html.replace(/<ul([^>]*)>/gi, (match, attrs) => {
    if (attrs.includes('list-style')) {
      return match.replace(/list-style:\s*[^;]+;?/gi, 'list-style: none;');
    }
    if (attrs.includes('style="')) {
      return match.replace(/style="/, 'style="list-style: none; padding-left: 4px; margin: 12px 0; ');
    }
    return `<ul style="list-style: none; padding-left: 4px; margin: 12px 0;"${attrs}>`;
  });

  // 2. Process <li> items to guarantee a styled colored bullet dot (&bull;) in front
  processed = processed.replace(/(<li[^>]*>)([\s\S]*?)(<\/li>)/gi, (_match, openTag, content, closeTag) => {
    const trimmed = content.trim();

    // Check if item already has a bullet, dot or custom indicator in front
    const alreadyHasBullet = 
      trimmed.startsWith('&bull;') || 
      trimmed.startsWith('&#8226;') || 
      trimmed.startsWith('•') ||
      trimmed.startsWith('●') ||
      trimmed.startsWith('▪') ||
      trimmed.startsWith('▫') ||
      trimmed.includes('&bull;') ||
      trimmed.includes('&#8226;') ||
      trimmed.includes('•') ||
      /<span[^>]*class="[^"]*bullet[^"]*"[^>]*>/i.test(trimmed) ||
      /<span[^>]*style="[^"]*(width:\s*\d+px;\s*height:\s*\d+px|border-radius:\s*50%)[^"]*"[^>]*>/i.test(trimmed);

    if (alreadyHasBullet) {
      let updatedOpenTag = openTag;
      if (!updatedOpenTag.includes('list-style')) {
        if (updatedOpenTag.includes('style="')) {
          updatedOpenTag = updatedOpenTag.replace(/style="/, 'style="list-style: none; margin-bottom: 8px; line-height: 1.55; ');
        } else {
          updatedOpenTag = updatedOpenTag.replace('<li', '<li style="list-style: none; margin-bottom: 8px; line-height: 1.55;"');
        }
      }
      return `${updatedOpenTag}${content}${closeTag}`;
    }

    // Clean leading dashes, asterisks or bullets if present
    let cleanContent = trimmed;
    if (cleanContent.startsWith('- ') || cleanContent.startsWith('* ') || cleanContent.startsWith('– ') || cleanContent.startsWith('— ')) {
      cleanContent = cleanContent.substring(2).trim();
    }

    // Bullet dot: styled colored circle (&bull;)
    const bulletSpan = `<span style="color: ${bulletColor}; font-weight: bold; font-size: 16px; margin-right: 8px; line-height: 1; vertical-align: middle; display: inline-block;">&bull;</span>`;

    let updatedOpenTag = openTag;
    if (updatedOpenTag.includes('style="')) {
      if (!updatedOpenTag.includes('list-style')) {
        updatedOpenTag = updatedOpenTag.replace(/style="/, 'style="list-style: none; margin-bottom: 8px; line-height: 1.55; ');
      }
    } else {
      updatedOpenTag = updatedOpenTag.replace('<li', '<li style="list-style: none; margin-bottom: 8px; line-height: 1.55;"');
    }

    return `${updatedOpenTag}${bulletSpan}${cleanContent}${closeTag}`;
  });

  // 3. In paragraphs that act as bullet list items (starting with "- " or "• ")
  processed = processed.replace(/(<p[^>]*>)\s*[-*–—•]\s+([^<]+)(<\/p>)/gi, (_match, openTag, text, closeTag) => {
    const bulletSpan = `<span style="color: ${bulletColor}; font-weight: bold; font-size: 16px; margin-right: 8px; line-height: 1; vertical-align: middle; display: inline-block;">&bull;</span>`;
    return `${openTag}${bulletSpan}${text}${closeTag}`;
  });

  return processed;
};

export const stripMarkdownStreamPreview = (html: string): string => {
  if (!html) return '';
  let preview = html
    .replace(/^```html\s*/i, '')
    .replace(/^```\s*/, '')
    .replace(/```\s*$/, '');
  
  // If preview has leading non-tag commentary, skip to the first '<'
  const firstTag = preview.indexOf('<');
  if (firstTag > 0) {
    const pre = preview.substring(0, firstTag);
    if (!pre.includes('>')) {
      preview = preview.substring(firstTag);
    }
  }
  return preview;
};

export const cleanMarkdownHtml = (html: string): string => {
  if (!html) return '';
  let cleaned = html.trim();
  
  // Remove markdown wrappers if any
  cleaned = cleaned.replace(/^```html\s*/i, '');
  cleaned = cleaned.replace(/^```\s*/, '');
  cleaned = cleaned.replace(/```\s*$/, '');
  
  // Remove starting commentary lines if they exist before the first '<'
  const firstTagIndex = cleaned.indexOf('<');
  if (firstTagIndex > 0) {
    const preamble = cleaned.substring(0, firstTagIndex);
    if (!preamble.includes('>')) {
      cleaned = cleaned.substring(firstTagIndex);
    }
  }

  // Remove trailing markdown or commentary after the last ">"
  const lastTagIndex = cleaned.lastIndexOf('>');
  if (lastTagIndex !== -1 && lastTagIndex < cleaned.length - 1) {
    const trailing = cleaned.substring(lastTagIndex + 1).trim();
    if (trailing === '```' || trailing === '`' || !trailing.includes('<')) {
      cleaned = cleaned.substring(0, lastTagIndex + 1);
    }
  }

  // Enforce sentence case in all headings and clean uppercase transforms
  cleaned = fixHeadingsSentenceCase(cleaned);

  // Ensure all lists and enumerations have a styled bullet dot in front matching style
  cleaned = ensureStyledListBullets(cleaned);

  return cleaned.trim();
};
