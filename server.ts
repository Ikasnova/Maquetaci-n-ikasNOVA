import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
type LayoutStyle = 'v7-standard' | 'modern-artistic' | 'table-boxes' | 'formal-academic' | 'bento-clean' | 'creative-visual' | 'activity-edu' | 'step-process' | 'editable-form' | 'ikasonda';
type LayoutLanguage = 'es' | 'eu' | 'en';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '50mb' }));

// Helper to initialize GoogleGenAI client with the server-side environment variable
const getAiClient = (): GoogleGenAI => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error('No se ha detectado la clave API de Gemini (GEMINI_API_KEY) en el entorno del servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const BASE_RULES = `
INSTRUCCIONES DE MAQUETACIÓN SdA - V7 (LMS SAFE):
Eres un maquetador experto en contenidos educativos para Moodle/eXeLearning. 
Tu misión es convertir texto en una "Ficha de Situación de Aprendizaje" (SdA) en CASTELLANO.

REGLAS DE ORO:
1. FIDELIDAD ABSOLUTA E INTEGRIDAD (100%): Queda estrictamente PROHIBIDO resumir, parafrasear, omitir, recortar o eliminar cualquier sección, frase, palabra, listado, tabla, nota o detalle del texto original (ya sea pegado directamente o procedente de archivos/URLs). Debes maquetar TODO el texto de entrada de principio a fin, sin omitir absolutamente nada y sin inventar ni añadir material o información de tu cosecha que no esté en el origen.
2. IDIOMA: Solo Castellano.
3. ESTILOS INLINE: Usa ÚNICAMENTE style="..." en cada etiqueta para máxima compatibilidad con LMS.
4. FUENTE: Usa siempre 'Roboto Condensed', sans-serif.
5. COLORES V7: 
   - Primario: #6080a3 (Azul ikasNOVA)
   - Acento: #3ed7ae (Verde agua)
   - Fondo: #f8fafc
   - Texto: #1e293b
   - (Excepción de paleta: El estilo ikasONDA utiliza estrictamente su propia identidad cromática: fondo blanco #ffffff, texto negro #111827 / #000000 y tonos rojos para todos los acentos, cabeceras, bordes y elementos).
6. CAPITALIZACIÓN Y MAYÚSCULAS EN TÍTULOS (REGLA ORTOGRÁFICA ESTRICTA Y OBLIGATORIA):
   - En TODOS los títulos y encabezados (h1, h2, h3, h4, encabezados de bloques, tarjetas, tablas y secciones), pon en MAYÚSCULA ÚNICAMENTE LA PRIMERA PALABRA de la frase/título.
   - NUNCA uses mayúscula al inicio de cada palabra (está TERMINANTEMENTE PROHIBIDO el estilo en inglés 'Title Case' como "Situación De Aprendizaje", "Criterios De Evaluación", "Orientaciones Metodológicas" o "Guía Del Alumnado"). Debe ser siempre "Situación de aprendizaje", "Criterios de evaluación", "Orientaciones metodológicas", "Guía del alumnado".
   - ÚNICAMENTE debes usar mayúsculas en palabras interiores si corresponde estrictamente por normas ortográficas: nombres propios (Navarra, Pirineos, Cervantes, etc.) o siglas/acrónimos reconocidos (LOMLOE, ikasNOVA, ikasONDA, TIC, DUA, STEAM, etc.).
   - PROHIBIDO el uso de "text-transform: uppercase" en títulos o subtítulos. No uses mayúsculas sostenidas completas (ALL CAPS) en los títulos.
7. LISTADOS Y ENUMERACIONES CON PUNTO DELANTE ACORDE A CADA ESTILO (OBLIGATORIO):
   - En TODOS los listados, relaciones de elementos, viñetas, características, objetivos o enumeraciones, DEBE APARECER SIEMPRE UN PUNTO VISIBLE Y ESTILIZADO DELANTE de cada elemento (viñeta / bullet dot).
   - El color del punto debe coincidir con la paleta cromática de cada estilo:
     * Para estilo ikasONDA: El punto o viñeta debe ser siempre en color rojo (#dc2626 o #ef4444).
     * Para estilos ikasNOVA (Estándar V7, Bento, Académico, Tablas, Creativo, Actividad, Proceso, Formulario): El punto o viñeta debe ser de color azul ikasNOVA (#6080a3) o verde agua (#3ed7ae).
   - Estructura limpia y compatible con LMS y Google Docs:
     <ul style="list-style: none; padding-left: 0; margin: 12px 0;">
       <li style="margin-bottom: 8px; display: flex; align-items: baseline; line-height: 1.55;">
         <span style="color: #6080a3; font-weight: bold; font-size: 16px; line-height: 1; margin-right: 8px; display: inline-block;">&bull;</span>
         <span>Texto del elemento...</span>
       </li>
     </ul>
     (En ikasONDA usa color: #dc2626; para el punto &bull;).
   - En enumeraciones numéricas (1., 2., 3...): Debe llevar igualmente el punto estilizado por delante (ej: <span style="color: #6080a3; font-weight: 700; margin-right: 6px;">&bull; 1.</span> o <span style="color: #dc2626; font-weight: 700; margin-right: 6px;">&bull; 1.</span>).
   - NUNCA dejes ítems de lista sin su punto viñeta distintivo por delante.
8. LEGIBILIDAD (CRÍTICO): 
   - Los fondos de tablas, cuadros o recuadros deben ser MUY SUAVES (colores pastel o muy claros).
   - Usa DEGRADADOS (gradients) que vayan del color suave hacia BLANCO o TRANSPARENTE para facilitar la lectura y dar aire al diseño (excepto en estilos que especifiquen colores planos).
   - Evita colores sólidos oscuros de fondo bajo textos largos que dificulten la lectura.
9. RESPONSIVE COMPLIANCE: 
   - Todo el diseño debe ser 100% responsivo y verse excelente tanto en pantallas de escritorio como en dispositivos móviles.
   - Usa anchos relativos o máximos como style="width: 100%; max-width: 1200px; margin: 0 auto; box-sizing: border-box;" para el contenedor principal.
   - En lugar de tablas anchas rígidas o divs de ancho fijo, usa Flexbox con envoltura style="display: flex; flex-wrap: wrap; gap: 16px;" o estilos fluidos para que los elementos se reposicionen en pantallas estrechas.
   - No uses "width: 800px", usa "width: 100%; max-width: 800px;".
10. ESTRICTA CONSISTENCIA Y DETERMINISMO DE FORMATO (REGLA FUNDAMENTAL):
   - Cada estilo seleccionado tiene una plantilla y gramática de maquetación FIJA y RIGUROSA.
   - Si el usuario maqueta múltiples documentos o situaciones de aprendizaje sucesivas bajo el mismo estilo, el formato NO debe cambiar de una a otra: deben compartir exactamente la misma estructura de cabecera, la misma jerarquía de títulos (h1, h2, h3), idénticos tamaños de fuente, idénticos border-radius, idénticos estilos de tarjeta/bloque, idénticos espaciados y el mismo tratamiento sistemático para metadatos, listas y tablas.
   - Trata cada estilo como un patrón de diseño editorial reproducible y estandarizado, sin variaciones caprichosas entre generaciones.

REGLAS DE FORMATO DE SALIDA (CRÍTICO):
- Está TERMINANTEMENTE PROHIBIDO incluir cualquier introducción, saludo, preámbulo, explicación o conclusión (como "Aquí tienes el código...", "Espero que te sirva...", etc.).
- Está TERMINANTEMENTE PROHIBIDO usar bloques de código de markdown (como \`\`\`html o \`\`\`).
- Tu respuesta debe ser ÚNICAMENTE el código HTML puro, empezando directamente con la primera etiqueta HTML (por ejemplo, <div style="...">) y terminando directamente con la última etiqueta HTML (</div>). No escribas nada más.
`;

const STYLE_PROMPTS: Record<LayoutStyle, string> = {
  'v7-standard': `
    ESTILO CANÓNICO: Estándar V7 (Limpio y profesional).
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera Principal: <div style="background: linear-gradient(135deg, #6080a3 0%, #4d6b8a 100%); border-radius: 14px; padding: 24px 28px; color: #ffffff; margin-bottom: 24px; box-shadow: 0 4px 12px rgba(96,128,163,0.15);"> con título h1 blanco (24px-28px, font-weight: 700, solo la primera palabra en mayúscula) y subtítulo en verde agua suave (#d1fae5 o #3ed7ae).
    3. Bloque de Datos Técnicos/Ficha: <div style="display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 24px;"> con tarjetas individuales en <div style="flex: 1 1 200px; background: linear-gradient(to bottom, #f8fafc, #ffffff); border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px;"> con etiqueta (#6080a3, 11px, bold, solo primera palabra en mayúscula) y valor destacado.
    4. Secciones de Contenido: <div style="background: #ffffff; border: 1px solid #e2e8f0; border-left: 5px solid #6080a3; border-radius: 10px; padding: 20px 24px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(0,0,0,0.02);"> con título h2 (#6080a3, 18px-20px, font-weight: 700, margin-bottom: 12px, solo la primera palabra en mayúscula).
    5. Destacados/Avisos: recuadro con <div style="background: linear-gradient(135deg, rgba(62,215,174,0.08), rgba(96,128,163,0.05)); border: 1px solid #3ed7ae; border-radius: 8px; padding: 14px 18px; margin: 16px 0;">.
  `,
  'modern-artistic': `
    ESTILO CANÓNICO: Moderno, artístico e informal.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.65; width: 100%; max-width: 1200px; margin: 0 auto; padding: 24px; box-sizing: border-box;">
    2. Cabecera Artística: <div style="background: linear-gradient(135deg, rgba(96,128,163,0.12) 0%, rgba(62,215,174,0.12) 100%); border: 1px solid rgba(96,128,163,0.2); border-radius: 28px; padding: 30px; margin-bottom: 24px;"> con título h1 (#1e293b, 26px-30px, font-weight: 700, solo primera palabra en mayúscula) y badges redondeados tipo píldora (border-radius: 20px; background: #6080a3; color: #ffffff; padding: 4px 12px; font-size: 12px; display: inline-block;).
    3. Tarjetas de Sección: <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 24px; padding: 24px; margin-bottom: 20px; box-shadow: 0 4px 16px rgba(0,0,0,0.03);"> con títulos h2 acompañados de acento circular o barra suave en #3ed7ae (solo primera palabra en mayúscula).
    4. Cajas de Datos y Actividades: bordes muy redondeados (border-radius: 20px), fondos con sutil degradado linear-gradient(135deg, #f8fafc, #ffffff) y separadores suaves.
  `,
  'table-boxes': `
    ESTILO CANÓNICO: Tablas y cuadros de texto.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box;">
    2. Cabecera de Cuadro: <div style="border: 2px solid #6080a3; border-radius: 8px; overflow: hidden; margin-bottom: 24px;"><div style="background: #6080a3; color: #ffffff; padding: 16px 20px; font-size: 22px; font-weight: 700;">Título de la situación de aprendizaje (solo primera palabra en mayúscula)</div><div style="background: #f8fafc; padding: 14px 18px; display: flex; flex-wrap: wrap; gap: 12px;">[Metadatos]</div></div>
    3. Tablas Estructuradas: <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; border-radius: 8px; overflow: hidden; border: 1px solid #cbd5e1;"> con <thead><tr style="background: #f1f5f9; color: #6080a3; font-weight: 700; text-align: left; border-bottom: 2px solid #cbd5e1;"><th style="padding: 12px 16px; font-size: 13px;"> (encabezados con solo la primera palabra en mayúscula) y <td> con style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; vertical-align: top;".
    4. Cajas de Texto Cuadradas: <div style="border: 1px solid #cbd5e1; border-radius: 8px; margin-bottom: 20px;"><div style="background: #f8fafc; border-bottom: 1px solid #cbd5e1; padding: 10px 16px; font-weight: 700; color: #6080a3;">Título de la sección (solo primera palabra en mayúscula)</div><div style="padding: 16px 20px; background: #ffffff;">[Contenido]</div></div>.
  `,
  'formal-academic': `
    ESTILO CANÓNICO: Formal y académico.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.65; width: 100%; max-width: 1200px; margin: 0 auto; padding: 24px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera Académica: <div style="border-bottom: 3px solid #6080a3; padding-bottom: 16px; margin-bottom: 24px;"><h1 style="color: #1e293b; font-size: 26px; font-weight: 700; margin: 0 0 8px 0; letter-spacing: 0.3px;">Título del documento (solo primera palabra en mayúscula)</h1><div style="color: #6080a3; font-size: 14px; font-weight: 600;">[Metadatos y autoría]</div></div>
    3. Secciones Formales: Cada bloque con <div style="margin-bottom: 24px;"><h2 style="color: #6080a3; font-size: 18px; font-weight: 700; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 12px; letter-spacing: 0.3px;">Título de sección (solo primera palabra en mayúscula)</h2> y contenido con interlineado claro y tabulación limpia.
    4. Tablas y Recuadros: Diseño sobrio con <div style="border: 1px solid #cbd5e1; border-radius: 4px; padding: 16px 20px; background: #fafafa; margin-bottom: 16px;">. Sin elementos decorativos innecesarios.
  `,
  'bento-clean': `
    ESTILO CANÓNICO: Bento grid moderno.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box;">
    2. Bento Header Card: <div style="background: linear-gradient(135deg, #f8fafc 0%, #ffffff 100%); border: 1px solid #e2e8f0; border-radius: 18px; padding: 26px 30px; margin-bottom: 18px; box-shadow: 0 2px 8px rgba(0,0,0,0.03);"> con título h1 (#6080a3, 26px, bold, solo primera palabra en mayúscula) y etiquetas de metadatos tipo chip.
    3. Grid Bento Modular: <div style="display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 18px;"> con tarjetas <div style="flex: 1 1 calc(50% - 16px); min-width: 280px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 22px; box-sizing: border-box; box-shadow: 0 2px 8px rgba(0,0,0,0.02);">.
    4. Tarjetas Bento Anchas (100%): <div style="width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 24px; box-sizing: border-box; margin-bottom: 18px; box-shadow: 0 2px 8px rgba(0,0,0,0.02);"> para secuencias largas, saberes o tablas.
    5. Títulos de Tarjeta Bento: h2 o h3 (#6080a3, 17px-18px, font-weight: 700, margin-bottom: 10px, solo primera palabra en mayúscula) con indicador sutil en verde agua #3ed7ae.
  `,
  'creative-visual': `
    ESTILO CANÓNICO: Visual creativo.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.65; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box;">
    2. Cabecera Creativa con Acento: <div style="background: #ffffff; border: 1px solid #e2e8f0; border-top: 6px solid #3ed7ae; border-radius: 16px; padding: 26px; margin-bottom: 22px; box-shadow: 0 4px 14px rgba(0,0,0,0.04);"> con título h1 (#1e293b, 26px, bold, solo primera palabra en mayúscula) y línea divisoria fina en #6080a3.
    3. Badges e Indicadores: <span style="background: rgba(62,215,174,0.12); color: #0f766e; border: 1px solid #3ed7ae; border-radius: 16px; padding: 4px 12px; font-size: 12px; font-weight: 700; margin-right: 8px; display: inline-block;">.
    4. Tarjetas de Sección Dinámicas: <div style="background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px; margin-bottom: 18px;"> con títulos en #6080a3 (solo primera palabra en mayúscula) acompañados de etiquetas visuales y llamadas de atención en verde agua #3ed7ae.
  `,
  'activity-edu': `
    ESTILO CANÓNICO: Ficha de actividad educativa.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera Ficha de Actividad: <div style="background: #ffffff; border: 2px solid #6080a3; border-radius: 14px; padding: 22px 26px; margin-bottom: 22px; box-shadow: 0 2px 8px rgba(96,128,163,0.08);"><div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;"><span style="background: #6080a3; color: #ffffff; padding: 4px 12px; border-radius: 6px; font-weight: 700; font-size: 11px; letter-spacing: 0.5px;">Actividad / tarea</span><span style="color: #6080a3; font-weight: 600; font-size: 13px;">[Nivel / agrupación / tiempo]</span></div><h1 style="color: #1e293b; font-size: 24px; font-weight: 700; margin: 0;">Título de la actividad (solo primera palabra en mayúscula)</h1></div>
    3. Bloques Pedagógicos Modulares: <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 22px; margin-bottom: 18px;"> con títulos h2 (#6080a3, 17px, font-weight: 700, border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 12px; solo la primera palabra en mayúscula) para: "Objetivos y criterios", "Materiales y recursos", "Desarrollo y paso a paso", "Evaluación y entregables".
    4. Cuadros de Pistas / Notas Clave: <div style="background: #f0fdf9; border-left: 4px solid #3ed7ae; border-radius: 0 8px 8px 0; padding: 12px 16px; margin: 14px 0; color: #065f46; font-size: 14px;"><strong>Pistas y notas clave:</strong> ...</div>.
  `,
  'step-process': `
    ESTILO CANÓNICO: Proceso por pasos (Flujo de trabajo dinámico sin degradados).
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera de Proceso: <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 22px 26px; margin-bottom: 24px;"><h1 style="color: #6080a3; font-size: 24px; font-weight: 700; margin: 0 0 8px 0;">Título del proceso o flujo (solo primera palabra en mayúscula)</h1><p style="margin: 0; color: #64748b; font-size: 14px;">[Descripción general o meta del flujo de trabajo]</p></div>
    3. SIN DEGRADADOS (Colores 100% Planos y Sólidos): Fondos #ffffff o #f8fafc, bordes #cbd5e1 o #e2e8f0.
    4. Tarjetas de Cada Fase/Paso: <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px 22px; margin-bottom: 16px; position: relative;"><div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;"><span style="background: #6080a3; color: #ffffff; width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px;">01</span><h2 style="color: #1e293b; font-size: 18px; font-weight: 700; margin: 0;">Título de la fase (solo primera palabra en mayúscula)</h2></div><div style="color: #334155; font-size: 14px;">[Acciones, recursos necesarios y producto esperado de esta etapa]</div></div>
    5. Conectores entre pasos: Línea divisoria sutil <div style="text-align: center; color: #94a3b8; font-size: 18px; margin: -8px 0 8px 0;">↓</div>.
  `,
  'editable-form': `
    ESTILO CANÓNICO: Ficha formulario rellenables y editables.
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #1e293b; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera Formulario: <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px 24px; margin-bottom: 22px;"><h1 style="color: #6080a3; font-size: 24px; font-weight: 700; margin: 0 0 16px 0;">Título de la ficha o formulario (solo primera palabra en mayúscula)</h1><div style="display: flex; flex-wrap: wrap; gap: 14px;"><div style="flex: 1 1 200px;"><label style="font-weight: 700; font-size: 11px; color: #6080a3; display: block; margin-bottom: 4px;">Autor / Alumno/a</label><input type="text" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-family: 'Roboto Condensed', sans-serif; font-size: 14px; box-sizing: border-box;" value="" placeholder="Nombre..." /></div><div style="flex: 1 1 140px;"><label style="font-weight: 700; font-size: 11px; color: #6080a3; display: block; margin-bottom: 4px;">Fecha / Grupo</label><input type="text" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-family: 'Roboto Condensed', sans-serif; font-size: 14px; box-sizing: border-box;" value="" placeholder="Fecha / Grupo..." /></div></div></div>
    3. Secciones Modulares del Formulario: <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px 24px; margin-bottom: 18px;"><h2 style="color: #6080a3; font-size: 18px; font-weight: 700; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin: 0 0 16px 0;">Nombre de la sección (solo primera palabra en mayúscula)</h2>[Campos del formulario]</div>
    4. Campos de Texto Extenso: <div style="margin-bottom: 14px;"><label style="font-weight: 700; font-size: 11px; color: #6080a3; display: block; margin-bottom: 4px;">[Etiqueta del campo]</label><textarea style="width: 100%; min-height: 80px; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-family: 'Roboto Condensed', sans-serif; font-size: 14px; box-sizing: border-box; resize: vertical;" placeholder="Completa aquí...">[Texto original]</textarea></div>
    5. Listas de Verificación con Checkboxes: <div style="display: flex; align-items: center; margin-bottom: 8px;"><input type="checkbox" style="width: 16px; height: 16px; accent-color: #6080a3; cursor: pointer; margin-right: 10px;" /><span style="font-size: 14px; color: #1e293b;" contenteditable="true">[Ítem editable]</span></div>
  `,
  'ikasonda': `
    ESTILO CANÓNICO: ikasONDA (Radio / Podcast, tutorial, moderno y dinámico).
    CROMÁTICA ESTRICTA (REGLA MANDATORIA DE ESTE ESTILO):
    - FONDO: Fondo principal blanco puro (#ffffff) y tarjetas con fondo blanco (#ffffff). Para recuadros de avisos o apoyos técnicos, usa fondos muy tenues en tonalidad roja sutil (#fef2f2 o #fff5f5).
    - TEXTO: Negro nítido (#111827 o #000000) en todos los textos, párrafos, instrucciones, diálogos y transcripciones para garantizar máxima legibilidad y nitidez visual.
    - TONOS ROJOS PARA EL RESTO: Todos los demás elementos visuales, cabeceras, distintivos ("ON AIR", "Pista 01", "Escaleta"), acentos, barras de onda sonora y bordes deben ser exclusivamente en tonos rojos:
      * Rojo radio / emisión principal: #dc2626 o #b91c1c.
      * Rojo dinámico / acentos vivos: #ef4444 o #f87171.
      * Bordes y líneas técnicas: #fecaca o #dc2626.
      * Fondos de realce o llamada: #fef2f2 o #fff1f2.

    ESTÉTICA RADIO, PODCAST Y TUTORIAL DINÁMICO:
    Conserva siempre esta plantilla estructural exacta:
    1. Contenedor Raíz: <div style="font-family: 'Roboto Condensed', sans-serif; color: #111827; line-height: 1.6; width: 100%; max-width: 1200px; margin: 0 auto; padding: 20px; box-sizing: border-box; background: #ffffff;">
    2. Cabecera Estudio / Podcast: <div style="background: #ffffff; border: 2px solid #dc2626; border-radius: 14px; padding: 22px 26px; margin-bottom: 24px; box-shadow: 0 4px 14px rgba(220,38,38,0.07);">
       - Indicador de Emisión: <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;"><span style="display: inline-flex; align-items: center; gap: 6px; background: #dc2626; color: #ffffff; padding: 4px 12px; border-radius: 9999px; font-weight: 700; font-size: 11px; letter-spacing: 1px;"><span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #ffffff;"></span>ON AIR &bull; ikasONDA</span><span style="color: #b91c1c; font-weight: 700; font-size: 13px; letter-spacing: 0.5px;">Radio y podcast educativo</span></div>
       - Título Principal (h1): <h1 style="color: #111827; font-size: 26px; font-weight: 700; margin: 0 0 12px 0; line-height: 1.25;">Título de la emisión, guion o tutorial (solo primera palabra en mayúscula)</h1>
       - Ecualizador / Onda Sonora Decorativa: <div style="display: flex; align-items: center; gap: 3px; margin-bottom: 14px; height: 16px;"><span style="width: 4px; height: 8px; background: #dc2626; border-radius: 2px;"></span><span style="width: 4px; height: 14px; background: #dc2626; border-radius: 2px;"></span><span style="width: 4px; height: 10px; background: #ef4444; border-radius: 2px;"></span><span style="width: 4px; height: 16px; background: #dc2626; border-radius: 2px;"></span><span style="width: 4px; height: 6px; background: #fca5a5; border-radius: 2px;"></span><span style="width: 4px; height: 13px; background: #dc2626; border-radius: 2px;"></span><span style="width: 4px; height: 15px; background: #b91c1c; border-radius: 2px;"></span><span style="width: 4px; height: 8px; background: #ef4444; border-radius: 2px;"></span><span style="width: 4px; height: 12px; background: #dc2626; border-radius: 2px;"></span></div>
       - Ficha Técnica de Emisión / Metadatos: <div style="display: flex; flex-wrap: wrap; gap: 10px;"><span style="background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 600;">[Episodio o pista]</span><span style="background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 600;">[Duración]</span><span style="background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 600;">[Voces y locución]</span><span style="background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 600;">[Nivel y destinatarios]</span></div>
    3. Bloques de Pistas / Pasos Tutoriales Dinámicos: Cada sección o fase principal se presenta como un bloque estructurado con:
       <div style="background: #ffffff; border: 1px solid #fecaca; border-left: 5px solid #dc2626; border-radius: 12px; padding: 20px 24px; margin-bottom: 18px; box-shadow: 0 2px 6px rgba(220,38,38,0.02);">
         <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;">
           <div style="display: flex; align-items: center; gap: 10px;">
             <span style="background: #dc2626; color: #ffffff; padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; letter-spacing: 0.5px;">Pista / paso</span>
             <h2 style="color: #111827; font-size: 19px; font-weight: 700; margin: 0;">Título de la sección o fase (solo primera palabra en mayúscula)</h2>
           </div>
         </div>
         <div style="color: #111827; font-size: 14px; line-height: 1.65;">
           [Texto de la sección en negro puro con alta legibilidad]
         </div>
       </div>
    4. Cajas de Locución, Pautas de Grabación o Consejos de Tutorial (Callouts):
       <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; margin: 14px 0;">
         <div style="color: #dc2626; font-weight: 700; font-size: 12px; letter-spacing: 0.5px; margin-bottom: 6px;">🎙️ Pautas de grabación y consejos de locución</div>
         <div style="color: #111827; font-size: 13.5px; line-height: 1.55;">[Texto de consejo o pauta]</div>
       </div>
    5. Tablas o Escaletas de Radio:
       <table style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 1px solid #fecaca; border-radius: 8px; overflow: hidden;">
         <thead>
           <tr style="background: #fef2f2; color: #b91c1c; font-weight: 700; text-align: left; border-bottom: 2px solid #fca5a5;">
             <th style="padding: 10px 14px; font-size: 13px;">(Encabezados con solo primera palabra en mayúscula)</th>
           </tr>
         </thead>
         <tbody>
           <tr><td style="padding: 10px 14px; border-bottom: 1px solid #fee2e2; color: #111827; font-size: 13.5px;">...</td></tr>
         </tbody>
       </table>
  `
};

const LANG_NAMES: Record<LayoutLanguage, string> = {
  es: 'CASTELLANO (Español)',
  eu: 'EUSKERA (Euskara batua)',
  en: 'INGLÉS (English)'
};

const EUSKARAZ_SKILL_PROMPT = `
SKILL OBLIGATORIO DE TRADUCCIÓN AL EUSKERA ("euskaraz" v1.1 - NORMATIVA EUSKALTZAINDIA Y FUENTES OFICIALES DEL GOBIERNO VASCO):
Cuando traduzcas o generes contenido en euskera, DEBES aplicar rigurosamente las siguientes normas y terminología oficial:

1. PRINCIPIOS RECTORES:
   - Fidelidad estructural absoluta: No añadas, elimines, reordenes ni fusiones nada del original. Conserva encabezados, listas, tablas, numeración, negritas, cursivas, enlaces y jerarquía.
   - Traducción literal y fiel, no libre: Traduce el significado exacto de cada frase. Solo adapta la sintaxis cuando la literalidad produzca un euskera incorrecto o antinatural.
   - Euskara batua de uso común: Emplea el estándar unificado, evitando calcos del castellano, cultismos innecesarios o dialectalismos no admitidos en registro formal educativo.
   - Normativa vigente: Toda decisión ortográfica, morfológica y léxica debe ajustarse a las normas de Euskaltzaindia, Hiztegi Batua, gramática EGLU, Itzuli (Gobierno Vasco), Departamento de Educación, Digigunea/IkasLab, IVAP, EIZIE y Elhuyar/Euskalterm.

2. REGLAS DE SINTAXIS, MORFOLOGÍA Y ERRORES A EVITAR:
   - Orden de palabras SOV: El euskera es Sujeto–Objeto–Verbo (no SVO como el castellano). El elemento focalizado (galdegaia) va inmediatamente delante del verbo. El verbo auxiliar cierra la oración afirmativa neutra (ej.: "Iker etxera joango da", NUNCA "Iker joango da etxera"). En negativas: S + ez + auxiliar + O + participio.
   - Evita calcos literales del castellano (ej.: NO "pena merezi" sino "merezi"; NO "aitak" para "padres" sino "gurasoak").
   - Concordancia de auxiliares transitivos/intransitivos (nor / nor-nori / nor-nork / nor-nori-nork): ej. "etorri naiz" (no "etorri dut"), dativo obligatorio ("eman diot Aneri"), ergativo (-k / -ek) correcto en sujetos de verbos transitivos.
   - Declinaciones, plurales, demostrativos y posesivos correctos.
   - Ortografía y mayúsculas de Euskaltzaindia (en títulos solo la primera palabra en mayúscula, salvo nombres propios y siglas).
   - Registro educativo: claro, accesible y con la terminología oficial del Departamento de Educación del Gobierno Vasco y Digigunea/IkasLab.

3. GLOSARIO EXPERTO OBLIGATORIO (Educación y Nuevas Tecnologías Educativas):
   - Espacios, centros y organización educativa:
     * Aula -> Ikasgela
     * Aula del Futuro -> Etorkizuneko Ikasgela / IkasLab
     * Centro educativo -> Ikastetxea
     * Espacios flexibles -> Espazio malguak
     * Entorno de aprendizaje -> Ikaskuntza-ingurunea
     * Currículo -> Curriculuma
     * Competencias -> Konpetentziak
     * Alumnado -> Ikasleak
     * Profesorado -> Irakasleak
     * Tutor/a -> Tutorea
     * Equipo directivo -> Zuzendaritza-taldea
     * Programación didáctica -> Programazio didaktikoa
     * Unidad didáctica -> Unitate didaktikoa
     * Situación de aprendizaje (SdA) -> Ikaskuntza-egoera (IE)
   - Metodologías activas y evaluación:
     * Metodologías activas -> Metodologia aktiboak
     * Aprendizaje cooperativo -> Ikaskuntza kooperatiboa
     * Aprendizaje basado en proyectos (ABP) -> Proiektuetan oinarritutako ikaskuntza
     * Aula invertida (flipped classroom) -> Ikasgela alderantzikatua
     * Gamificación -> Gamifikazioa
     * Aprendizaje-servicio -> Ikaskuntza-zerbitzua
     * Evaluación formativa -> Ebaluazio formatiboa
     * Evaluación sumativa -> Ebaluazio sumatiboa
     * Rúbrica -> Errubrika
     * Portfolio digital -> Portfolio digitala
     * Diseño Universal para el Aprendizaje (DUA) -> Ikaskuntzarako Diseinu Unibertsala (IDU)
     * Pensamiento crítico -> Pentsamendu kritikoa
     * Metacognición -> Metakognizioa
   - Tecnología educativa y competencia digital:
     * Competencia digital -> Gaitasun digitala
     * Alfabetización digital -> Alfabetatze digitala
     * Digitalización -> Digitalizazioa
     * Pizarra digital interactiva (PDI) -> Arbela digital elkarreragilea (ADI)
     * Plataforma virtual -> Plataforma birtuala
     * Entorno Virtual de Aprendizaje (EVA/LMS) -> Ikaskuntza-ingurune birtuala (IVL)
     * Contenidos digitales -> Eduki digitalak
     * Recursos didácticos -> Baliabide didaktikoak
     * Dispositivo electrónico -> Gailu elektronikoa
     * Tableta -> Tableta | Ordenador -> Ordenagailua | Móvil -> Mugikorra | Pantalla -> Pantaila | Teclado -> Teklatua
     * Conectividad -> Konektibitatea | Red -> Sarea
   - Tecnologías emergentes e inteligencia artificial:
     * Inteligencia artificial (IA) -> Adimen artifiziala (AA)
     * Aprendizaje automático (machine learning) -> Ikaskuntza automatikoa
     * Aprendizaje profundo (deep learning) -> Ikaskuntza sakona
     * Realidad aumentada (RA) -> Errealitate areagotua (EA)
     * Realidad virtual (RV) -> Errealitate birtuala (EB)
     * Realidad mixta -> Errealitate mistoa
     * Pensamiento computacional -> Pentsamendu konputazionala
     * Programación -> Programazioa | Robótica -> Robotika | Codificación -> Kodeaketa
     * Impresión 3D -> 3D inprimaketa | Sensores -> Sentsoreak
     * Big data / macrodatos -> Datu handiak | Computación en la nube -> Hodeiko konputazioa
     * STEAM -> STEAM (Zientzia, Teknologia, Ingeniaritza, Artea eta Matematika)
   - Ciudadanía digital, seguridad y privacidad:
     * Ciudadanía digital -> Herritartasun digitala
     * Identidad digital -> Identitate digitala
     * Ciberseguridad -> Zibersegurtasuna
     * Protección de datos -> Datuen babesa
     * Privacidad -> Pribatutasuna
     * Huella digital -> Aztarna digitala
     * Brecha digital -> Etengabe digitala / Arrakala digitala
     * Uso responsable -> Erabilera arduratsua
     * Derechos de autor -> Egile-eskubideak | Licencia -> Lizentzia
   - Conserva nombres propios oficiales y marcas (ikasNOVA, ikasONDA, LOMLOE, Moodle, eXeLearning, Google Docs, etc.) y respeta las etiquetas HTML sin añadir notas del traductor.
`;

const isBasqueRequest = (language?: string, instruction?: string): boolean => {
  if (language === 'eu') return true;
  if (instruction && /euskar|euzkar|basque|vasco/i.test(instruction)) return true;
  return false;
};

const formatApiErrorMessage = (error: any): string => {
  const msg = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand') || msg.includes('overloaded')) {
    return 'El servicio de IA está experimentando alta demanda momentánea. Por favor, vuelve a pulsar en "Reintentar maquetación" en unos segundos.';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return 'Límite de solicitudes alcanzado temporalmente. Espera unos segundos y vuelve a intentar.';
  }
  if (msg.includes('permission denied') || msg.includes('PERMISSION_DENIED')) {
    return 'Permiso denegado por la API de Gemini. Comprueba que la variable GEMINI_API_KEY esté configurada y activa.';
  }
  if (msg.includes('API key not valid') || msg.includes('API_KEY_INVALID')) {
    return 'Clave de API no válida en el servidor. Por favor verifica GEMINI_API_KEY.';
  }
  return msg || 'Error en la generación con Gemini.';
};

/**
 * Executes streaming generation with multi-model fallback across gemini-3.8-flash,
 * gemini-flash-latest, and gemini-3.1-flash-lite. If the primary model fails or is
 * temporarily overloaded (503/429), it seamlessly tries the next model.
 */
const streamResponseWithFallback = async (
  ai: GoogleGenAI,
  prompt: string,
  urls: string[],
  res: Response
): Promise<void> => {
  const modelsToTry = [
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ];
  let lastError: any = null;
  let chunkCount = 0;

  for (const model of modelsToTry) {
    try {
      console.log(`[Stream] Attempting model: ${model}...`);
      const config: any = {};
      if (urls.length > 0) {
        config.tools = [{ urlContext: {} }];
      }

      const stream = await ai.models.generateContentStream({
        model,
        contents: prompt,
        config: Object.keys(config).length > 0 ? config : undefined,
      });

      for await (const chunk of stream) {
        if (chunk.text) {
          chunkCount++;
          res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
          (res as any).flush?.();
        }
      }

      if (chunkCount === 0) {
        throw new Error(`El modelo ${model} no devolvió ningún fragmento de texto.`);
      }

      // Stream successfully completed
      res.write('data: [DONE]\n\n');
      (res as any).flush?.();
      res.end();
      return;
    } catch (err: any) {
      console.warn(`Model ${model} streaming attempt failed (chunksSent=${chunkCount}):`, err?.message || err);
      lastError = err;

      // If we already sent chunks to the client, we cannot restart the stream with a different model mid-way
      if (chunkCount > 0) {
        break;
      }

      // If it failed with urlContext, also try without urlContext for this model before moving on
      if (urls.length > 0) {
        try {
          const fallbackStream = await ai.models.generateContentStream({
            model,
            contents: prompt,
          });

          for await (const chunk of fallbackStream) {
            if (chunk.text) {
              chunkCount++;
              res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
              (res as any).flush?.();
            }
          }

          if (chunkCount === 0) {
            throw new Error(`El modelo ${model} sin urlContext tampoco devolvió texto.`);
          }

          res.write('data: [DONE]\n\n');
          (res as any).flush?.();
          res.end();
          return;
        } catch (subErr: any) {
          console.warn(`Model ${model} without urlContext also failed:`, subErr?.message || subErr);
          lastError = subErr;
          if (chunkCount > 0) break;
        }
      }
    }
  }

  // If all models failed
  const friendlyMsg = formatApiErrorMessage(lastError);
  console.error("All Gemini models failed. Error:", friendlyMsg);
  if (!res.headersSent) {
    res.status(500).json({ error: friendlyMsg });
  } else {
    res.write(`data: ${JSON.stringify({ error: friendlyMsg })}\n\n`);
    (res as any).flush?.();
    res.end();
  }
};

// POST /api/gemini/transform
app.post('/api/gemini/transform', async (req: Request, res: Response) => {
  const { text, style, language, urls } = req.body || {};

  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'El contenido de texto a procesar es obligatorio.' });
    return;
  }

  const selectedStyle: LayoutStyle = (style in STYLE_PROMPTS) ? style : 'v7-standard';
  const targetLang = LANG_NAMES[language as LayoutLanguage] || 'CASTELLANO (Español)';
  const urlArray: string[] = Array.isArray(urls) ? urls : [];
  const urlList = urlArray.length > 0 ? `\n\nFUENTES EXTERNAS (URLs):\n${urlArray.join('\n')}` : '';

  const customRules = BASE_RULES
    .replace(
      'Tu misión es convertir texto en una "Ficha de Situación de Aprendizaje" (SdA) en CASTELLANO.',
      `Tu misión es convertir texto en una "Ficha de Situación de Aprendizaje" (SdA) en ${targetLang}.`
    )
    .replace(
      '2. IDIOMA: Solo Castellano.',
      `2. IDIOMA: Todo el contenido generado, textos, tablas y etiquetas visibles deben estar exclusivamente en ${targetLang}. Si el texto de entrada original está en otro idioma, TRADÚCELO fielmente al ${targetLang}, manteniendo exactamente el mismo sentido, sin resumir, omitir, ni eliminar ninguna frase, palabra o detalle.`
    );

  const euskarazInstructions = isBasqueRequest(language) ? `\n${EUSKARAZ_SKILL_PROMPT}\n` : '';

  const prompt = `
    ${customRules}
    ${euskarazInstructions}
    ${STYLE_PROMPTS[selectedStyle]}

    CONVIERTE ESTE CONTENIDO SIGUIENDO EL ESTILO SELECCIONADO. 
    MANTÉN LA FIDELIDAD ABSOLUTA E INTEGRIDAD: Traduce todo el contenido al ${targetLang} si es diferente. Está ESTRICTAMENTE PROHIBIDO resumir, omitir frases, omitir listas, o recortar palabras. Debes maquetar absolutamente todo el texto original de entrada. No inventes información que no esté en el origen.
    
    CONSISTENCIA ESTRUCTURAL ESTRICTA:
    - Aplica la plantilla estructural canónica del estilo de forma rigurosa y exacta.
    - Mantén la misma jerarquía de contenedores, tamaños tipográficos, espaciados, bordes y tarjetas para asegurar que cualquier documento maquetado con este estilo tenga un diseño perfectamente coherente, uniforme y estandarizado.
    Utiliza tanto el texto proporcionado como el contenido de los enlaces externos (Google Docs, Sheets, etc.) si están disponibles.
    
    CONTENIDO A PROCESAR:
    ${text}
    ${urlList}

    IMPORTANTE: Genera el código HTML completo, listo para copiar y pegar en un editor de Moodle (código fuente).
  `;

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  try {
    const ai = getAiClient();
    await streamResponseWithFallback(ai, prompt, urlArray, res);
  } catch (error: any) {
    console.error('Server Gemini Transform Error:', error);
    const friendlyMsg = formatApiErrorMessage(error);
    if (!res.headersSent) {
      res.status(500).json({ error: friendlyMsg });
    } else {
      res.write(`data: ${JSON.stringify({ error: friendlyMsg })}\n\n`);
      (res as any).flush?.();
      res.end();
    }
  }
});

// POST /api/gemini/refine
app.post('/api/gemini/refine', async (req: Request, res: Response) => {
  const { currentHtml, instruction, language } = req.body || {};

  if (!currentHtml || !instruction) {
    res.status(400).json({ error: 'Se requiere el HTML actual y la instrucción de mejora.' });
    return;
  }

  const targetLang = LANG_NAMES[language as LayoutLanguage] || 'CASTELLANO (Español)';
  const customRules = BASE_RULES
    .replace(
      'Tu misión es convertir texto en una "Ficha de Situación de Aprendizaje" (SdA) en CASTELLANO.',
      `Tu misión es convertir texto en una "Ficha de Situación de Aprendizaje" (SdA) en ${targetLang}.`
    )
    .replace(
      '2. IDIOMA: Solo Castellano.',
      `2. IDIOMA: Todo el contenido generado, textos, tablas y etiquetas visibles deben estar exclusivamente en ${targetLang}. Si el texto de entrada original está en otro idioma, TRADÚCELO fielmente al ${targetLang}, manteniendo exactamente el mismo sentido, sin resumir, omitir, ni eliminar ninguna frase, palabra o detalle.`
    );

  const euskarazInstructions = isBasqueRequest(language, instruction) ? `\n${EUSKARAZ_SKILL_PROMPT}\n` : '';

  const prompt = `
    REFINAMIENTO DE FICHA SdA V7 EN ${targetLang}:
    Actualiza el HTML manteniendo el estilo y la integridad de la información en ${targetLang}.
    
    HTML ACTUAL: ${currentHtml}
    INSTRUCCIÓN DE MEJORA: ${instruction}
    
    ${customRules}
    ${euskarazInstructions}
  `;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  try {
    const ai = getAiClient();
    await streamResponseWithFallback(ai, prompt, [], res);
  } catch (error: any) {
    console.error('Server Gemini Refine Error:', error);
    const friendlyMsg = formatApiErrorMessage(error);
    if (!res.headersSent) {
      res.status(500).json({ error: friendlyMsg });
    } else {
      res.write(`data: ${JSON.stringify({ error: friendlyMsg })}\n\n`);
      (res as any).flush?.();
      res.end();
    }
  }
});

// POST /api/gemini/translate
app.post('/api/gemini/translate', async (req: Request, res: Response) => {
  const { html, language } = req.body || {};

  if (!html) {
    res.status(400).json({ error: 'Se requiere el contenido HTML para traducir.' });
    return;
  }

  const targetLang = LANG_NAMES[language as LayoutLanguage] || 'CASTELLANO (Español)';
  const euskarazInstructions = isBasqueRequest(language) ? `\n${EUSKARAZ_SKILL_PROMPT}\n` : '';

  const prompt = `
    TRADUCCIÓN DE MAQUETACIÓN HTML MANTENIENDO FORMATO:
    Tu única tarea es traducir al idioma ${targetLang} todo el texto visible, etiquetas, títulos, párrafos, tablas, celdas, etc. contenidos en el código HTML de entrada.
    ${euskarazInstructions}
    REGLAS ESTRICTAS DE TRADUCCIÓN:
    1. MANTÉN EL FORMATO: Bajo ninguna circunstancia debes alterar las etiquetas HTML, atributos inline (style="..."), clases (class="..."), selectores, o estructuras (tablas, divs, flex, grids, etc.). Todo el código debe permanecer exactamente igual estructuralmente y visualmente.
    2. TRADUCCIÓN DE CALIDAD: Traduce todos los textos legibles de forma natural, fiel, completa y profesional al ${targetLang}. No omitas, ni resumas, ni elimines ninguna frase, palabra o detalle.
    3. REGLAS DE FORMATO DE SALIDA (CRÍTICO):
       - Tu respuesta debe ser ÚNICAMENTE el código HTML traducido puro.
       - Está TERMINANTEMENTE PROHIBIDO incluir cualquier introducción, saludo, preámbulo, explicación o conclusión.
       - Está TERMINANTEMENTE PROHIBIDO usar bloques de código de markdown (como \`\`\`html o \`\`\`).
       - Empieza directamente con la primera etiqueta HTML (por ejemplo, <div style="...">) y termina directamente con la última etiqueta HTML (</div>). No escribas nada más.

    HTML ORIGINAL A TRADUCIR:
    ${html}
  `;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  try {
    const ai = getAiClient();
    await streamResponseWithFallback(ai, prompt, [], res);
  } catch (error: any) {
    console.error('Server Gemini Translate Error:', error);
    const friendlyMsg = formatApiErrorMessage(error);
    if (!res.headersSent) {
      res.status(500).json({ error: friendlyMsg });
    } else {
      res.write(`data: ${JSON.stringify({ error: friendlyMsg })}\n\n`);
      (res as any).flush?.();
      res.end();
    }
  }
});

// Vite or Static file serving
const startServer = async () => {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
};

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
