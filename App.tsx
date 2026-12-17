import React, { useState, useRef, useEffect } from 'react';
import { ContentState, LayoutStyle } from './types';
import { transformToV7Stream, refineV7Stream, translateHtmlStream, cleanMarkdownHtml, stripMarkdownStreamPreview } from './services/gemini';
import { extractTextFromDocx, extractTextFromDoc, extractTextFromPDF, extractTextFromBlock } from './services/documentParser';
import { downloadAsGoogleDoc, copyRichTextForGoogleDocs, downloadHtmlFile } from './services/googleDocsExport';

const SAMPLE_SDA_IKASNOVA = `Título: Los guardianes de la biodiversidad en Navarra
Nivel educativo: 3º ESO - Biología y Geología
Temporalización: 6 sesiones lectivas (segundo trimestre)
Reto o desafío: ¿Cómo afecta el cambio ambiental a los ecosistemas fluviales de nuestra comunidad y qué medidas de mitigación podemos implantar a nivel local?

Objetivos de aprendizaje:
- Analizar los componentes bióticos y abióticos de los ecosistemas fluviales locales.
- Identificar el impacto de las actividades humanas sobre la flora y fauna de las riberas.
- Diseñar propuestas fundamentadas de sostenibilidad y conservación ecológica.

Criterios de evaluación (LOMLOE):
- Criterio 1.1: Identifica las relaciones tróficas y el flujo de materia y energía en ecosistemas terrestres y acuáticos.
- Criterio 2.3: Diseña y lleva a cabo pequeñas investigaciones científicas aplicando el método experimental.
- Criterio 3.2: Comunica conclusiones científicas con rigor, utilizando formatos digitales e infográficos.

Secuencia didáctica por fases:
Fase 1: Activación y motivación. Diagnóstico del estado ambiental del río mediante fotografías históricas y debate en asamblea.
Fase 2: Investigación de campo. Toma de muestras de macroinvertebrados y medición de parámetros físico-químicos (pH, turbidez, temperatura).
Fase 3: Estructuración y análisis. Elaboración de tablas comparativas y gráficas de biodiversidad.
Fase 4: Aplicación y producto final. Redacción de un decálogo de buenas prácticas y presentación ante el centro educativo.`;

const SAMPLE_SDA_IKASONDA = `Título: Onda verde: voces juveniles por la sostenibilidad
Episodio: 04 - El futuro de nuestros ríos
Duración estimada: 10 minutos
Locución: Sofía Ardanaz y Mikel Elizalde (Alumnado de 4º ESO)
Destinatarios: Toda la comunidad escolar

Objetivos de la emisión:
- Difundir buenas prácticas de cuidado del entorno natural y reducción de plásticos de un solo uso.
- Entrevistar al técnico municipal de medio ambiente sobre la gestión y renaturalización de riberas.
- Fomentar la competencia comunicativa oral y la producción de podcast educativo en el centro.

Escaleta del programa de radio:
Pista 01 (00:00 - 01:30): Sintonía de cabecera ikasONDA, saludo de los locutores y presentación del sumario del episodio.
Pista 02 (01:30 - 04:15): Noticia de la semana: la puesta en marcha del proyecto de compostaje y reciclaje en el patio escolar.
Pista 03 (04:15 - 07:30): Entrevista en directo a Elena Martínez, bióloga y educadora ambiental, sobre la fauna de las cuencas fluviales.
Pista 04 (07:30 - 09:15): Micrófono abierto con opiniones y preguntas formuladas por el alumnado de diferentes cursos.
Pista 05 (09:15 - 10:00): Despedida de los presentadores, créditos técnicos del equipo de sonido y cierre musical.

Pautas de grabación y consejos de locución:
- Ajustar los niveles de entrada en la mesa antes de encender el rótulo luminoso de ON AIR.
- Mantener una distancia constante de unos 15 centímetros respecto al micrófono dinámico.
- Articular con claridad y realizar pausas deliberadas al cambiar de bloque temático en la escaleta.`;

// PDF.js, JSZip and Mammoth are loaded via scripts in index.html
declare global {
  interface Window {
    pdfjsLib: any;
    JSZip: any;
    mammoth: any;
  }
}

const App: React.FC = () => {
  const [state, setState] = useState<ContentState & { 
    isExtracting: boolean; 
    isTranslatingHtml: boolean;
  }>({
    rawText: '',
    refinementPrompt: '',
    generatedHtml: '',
    uploadedHtml: '',
    isGenerating: false,
    isRefining: false,
    isExtracting: false,
    isTranslatingHtml: false,
    error: null,
    viewMode: 'preview',
    layoutStyle: 'v7-standard',
    language: 'es',
    urls: [],
    uploadedFileName: null,
    uploadedFileSize: null
  });

  const [urlInput, setUrlInput] = useState('');
  const [showDocsGuide, setShowDocsGuide] = useState(false);
  const [showRawTextEditor, setShowRawTextEditor] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4000);
  };

  useEffect(() => {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }, []);

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setState(prev => ({ ...prev, rawText: e.target.value }));
  };

  const handleRefinementChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setState(prev => ({ ...prev, refinementPrompt: e.target.value }));
  };

  const handleStyleChange = (style: LayoutStyle) => {
    setState(prev => ({ ...prev, layoutStyle: style }));
  };

  const handleAddUrl = () => {
    if (!urlInput.trim()) return;
    if (!urlInput.startsWith('http')) {
      setState(prev => ({ ...prev, error: 'La URL debe empezar por http:// o https://' }));
      return;
    }
    setState(prev => ({ ...prev, urls: [...prev.urls, urlInput.trim()], error: null }));
    setUrlInput('');
  };

  const handleRemoveUrl = (index: number) => {
    setState(prev => ({ ...prev, urls: prev.urls.filter((_, i) => i !== index) }));
  };

  const processUploadedFile = async (file: File) => {
    setState(prev => ({ 
      ...prev, 
      isExtracting: true, 
      error: null,
      uploadedFileName: file.name,
      uploadedFileSize: file.size
    }));

    try {
      const fileName = file.name.toLowerCase();
      let text = '';
      const isHtml = fileName.endsWith('.html') || fileName.endsWith('.htm');

      if (fileName.endsWith('.docx')) {
        text = await extractTextFromDocx(file);
      } else if (fileName.endsWith('.doc')) {
        text = await extractTextFromDoc(file);
      } else if (fileName.endsWith('.pdf')) {
        text = await extractTextFromPDF(file);
      } else if (fileName.endsWith('.block')) {
        text = await extractTextFromBlock(file);
      } else if (isHtml) {
        text = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target?.result as string);
          reader.readAsText(file);
        });
      } else {
        // Plain text, markdown, csv, or text files
        text = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target?.result as string);
          reader.readAsText(file);
        });
      }

      if (!text || text.trim().length === 0) {
        throw new Error("No se pudo extraer contenido legible del archivo.");
      }

      const wordCount = text.trim().split(/\s+/).length;

      if (isHtml) {
        setState(prev => ({ 
          ...prev, 
          rawText: '',
          uploadedHtml: text,
          generatedHtml: text,
          viewMode: 'preview',
          isExtracting: false,
          error: null
        }));
        showToast(`Documento HTML "${file.name}" cargado (${wordCount} palabras).`);
      } else {
        setState(prev => ({ 
          ...prev, 
          rawText: text,
          uploadedHtml: '',
          isExtracting: false,
          error: null
        }));
        showToast(`Documento "${file.name}" cargado (${wordCount} palabras). ¡Listo para maquetar!`);
      }
    } catch (err: any) {
      console.error("File processing error:", err);
      setState(prev => ({ 
        ...prev, 
        isExtracting: false, 
        uploadedFileName: null,
        uploadedFileSize: null,
        error: err.message || "Error al leer el archivo. Intenta con un archivo .docx, .pdf o .txt." 
      }));
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processUploadedFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const handleClearUploadedFile = () => {
    setState(prev => ({
      ...prev,
      rawText: '',
      uploadedFileName: null,
      uploadedFileSize: null,
      uploadedHtml: ''
    }));
  };

  const handleLoadSample = (sampleType: 'ikasnova' | 'ikasonda') => {
    const isIkasonda = sampleType === 'ikasonda';
    setState(prev => ({
      ...prev,
      rawText: isIkasonda ? SAMPLE_SDA_IKASONDA : SAMPLE_SDA_IKASNOVA,
      uploadedHtml: '',
      uploadedFileName: null,
      uploadedFileSize: null,
      layoutStyle: isIkasonda ? 'ikasonda' : 'v7-standard',
      error: null
    }));
    showToast(isIkasonda ? 'Ejemplo de radio cargado con estilo ikasONDA.' : 'Ejemplo de SdA cargado con estilo ikasNOVA V7.');
  };

  const handleGenerate = async () => {
    const textToProcess = state.rawText.trim() || state.uploadedHtml.trim();
    if (!textToProcess && state.urls.length === 0) {
      showToast("Por favor, escribe contenido, carga un ejemplo o sube un documento para maquetar.");
      return;
    }
    setState(prev => ({ 
      ...prev, 
      isGenerating: true, 
      error: null, 
      generatedHtml: '', 
      viewMode: prev.viewMode === 'code' ? 'preview' : prev.viewMode 
    }));

    try {
      let fullHtml = '';
      await transformToV7Stream(textToProcess, state.layoutStyle, state.language, state.urls, (chunk) => {
        fullHtml += chunk;
        const livePreview = stripMarkdownStreamPreview(fullHtml);
        setState(prev => ({ ...prev, generatedHtml: livePreview }));
      });
      const finalHtml = cleanMarkdownHtml(fullHtml) || fullHtml.trim();
      if (!finalHtml) {
        throw new Error("No se ha recibido contenido maquetado del servidor. Por favor, vuelve a pulsar en 'Reintentar maquetación'.");
      }
      setState(prev => ({ ...prev, generatedHtml: finalHtml, isGenerating: false }));
      showToast("¡Maquetación completada con éxito! Puedes descargarla para Google Docs.");
    } catch (err: any) {
      setState(prev => ({ ...prev, isGenerating: false, error: err.message, generatedHtml: '' }));
    }
  };

  const handleTranslateHtml = async () => {
    const contentToTranslate = state.uploadedHtml || state.generatedHtml;
    if (!contentToTranslate) return;
    setState(prev => ({ ...prev, isTranslatingHtml: true, error: null, generatedHtml: '', viewMode: 'preview' }));
    try {
      let fullHtml = '';
      await translateHtmlStream(contentToTranslate, state.language, (chunk) => {
        fullHtml += chunk;
        const livePreview = stripMarkdownStreamPreview(fullHtml);
        setState(prev => ({ ...prev, generatedHtml: livePreview }));
      });
      const finalHtml = cleanMarkdownHtml(fullHtml) || fullHtml.trim();
      if (!finalHtml) {
        throw new Error("No se pudo traducir la maquetación. Inténtalo de nuevo.");
      }
      setState(prev => ({ ...prev, generatedHtml: finalHtml, isTranslatingHtml: false }));
      showToast("¡Traducción de maquetación finalizada!");
    } catch (err: any) {
      setState(prev => ({ ...prev, isTranslatingHtml: false, error: err.message, generatedHtml: contentToTranslate }));
    }
  };

  const handleRefine = async () => {
    if (!state.refinementPrompt.trim() || !state.generatedHtml) return;
    const original = state.generatedHtml;
    setState(prev => ({ ...prev, isRefining: true, error: null, generatedHtml: '' }));
    try {
      let refined = '';
      await refineV7Stream(original, state.refinementPrompt, state.language, (chunk) => {
        refined += chunk;
        const livePreview = stripMarkdownStreamPreview(refined);
        setState(prev => ({ ...prev, generatedHtml: livePreview }));
      });
      const finalRefined = cleanMarkdownHtml(refined) || refined.trim();
      if (!finalRefined) {
        throw new Error("No se pudo aplicar la mejora a la maquetación. Inténtalo de nuevo.");
      }
      setState(prev => ({ ...prev, generatedHtml: finalRefined, isRefining: false, refinementPrompt: '' }));
      showToast("¡Mejora aplicada a la maquetación!");
    } catch (err: any) {
      setState(prev => ({ ...prev, isRefining: false, error: err.message, generatedHtml: original }));
    }
  };

  const handleDownloadDoc = () => {
    if (!state.generatedHtml) return;
    const baseTitle = state.uploadedFileName 
      ? state.uploadedFileName.replace(/\.[^/.]+$/, '') 
      : 'Maquetacion_SdA';
    downloadAsGoogleDoc(state.generatedHtml, baseTitle, state.layoutStyle);
    showToast("¡Archivo .doc descargado! Ábrelo o súbelo en Google Docs.");
  };

  const handleCopyForGoogleDocs = async () => {
    if (!state.generatedHtml) return;
    try {
      await copyRichTextForGoogleDocs(state.generatedHtml, state.layoutStyle);
      showToast("¡Copiado para Google Docs! Abre tu documento y presiona Ctrl + V.");
    } catch (e) {
      showToast("Error al copiar. Descarga el archivo .doc directamente.");
    }
  };

  const handleDownloadHtml = () => {
    if (!state.generatedHtml) return;
    const baseTitle = state.uploadedFileName 
      ? state.uploadedFileName.replace(/\.[^/.]+$/, '') 
      : 'Maquetacion_SdA';
    downloadHtmlFile(state.generatedHtml, baseTitle);
    showToast("Archivo HTML descargado para Moodle/eXeLearning.");
  };

  const handleCopyMoodleCode = () => {
    if (!state.generatedHtml) return;
    navigator.clipboard.writeText(state.generatedHtml).then(() => {
      showToast("Código HTML copiado para el editor de Moodle / eXeLearning.");
    });
  };

  const styles: { id: LayoutStyle; label: string; desc: string }[] = [
    { id: 'v7-standard', label: 'V7 Estándar', desc: 'Limpio y profesional' },
    { id: 'ikasonda', label: 'ikasONDA', desc: 'Radio/podcast, tutorial y dinámico' },
    { id: 'modern-artistic', label: 'Moderno', desc: 'Artístico e informal' },
    { id: 'table-boxes', label: 'Tablas', desc: 'Cuadros y tablas' },
    { id: 'formal-academic', label: 'Académico', desc: 'Formal y serio' },
    { id: 'bento-clean', label: 'Bento moderno', desc: 'Asimétrico y limpio' },
    { id: 'creative-visual', label: 'Visual creativo', desc: 'Dinámico y vivo' },
    { id: 'activity-edu', label: 'Actividad educativa', desc: 'Moderna, formal y clara' },
    { id: 'step-process', label: 'Proceso por pasos', desc: 'Dinámico y secuencial' },
    { id: 'editable-form', label: 'Ficha formulario', desc: 'Campos rellenables y editables' },
  ];

  const wordCount = state.rawText.trim() ? state.rawText.trim().split(/\s+/).length : 0;
  const charCount = state.rawText.length;

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-800">
      {/* Top Navbar */}
      <header className="bg-white border-b px-6 py-3 flex justify-between items-center shadow-sm z-30">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#6080a3] rounded-xl flex items-center justify-center text-white font-bold text-xl shadow-md shadow-[#6080a3]/20">
            SdA
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 leading-tight">ikasNOVA SdA V7</h1>
              <span className="bg-blue-100 text-[#6080a3] text-[10px] font-bold px-2 py-0.5 rounded-full">
                Google Docs Ready
              </span>
            </div>
            <p className="text-[10px] text-slate-500 font-medium">
              Maquetación profesional con descarga .doc para Google Docs y Moodle
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {state.generatedHtml && (
            <>
              {/* Main Google Docs Download Button */}
              <button
                onClick={handleDownloadDoc}
                title="Descargar documento en formato Word / Google Docs maquetado"
                className="px-4 py-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-white rounded-xl font-bold text-xs shadow-md shadow-blue-500/20 transition-all flex items-center gap-2 hover:-translate-y-0.5 active:translate-y-0"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Descargar .doc (Google Docs)</span>
              </button>

              {/* Copy Rich Text for Google Docs */}
              <button
                onClick={handleCopyForGoogleDocs}
                title="Copiar texto enriquecido para pegar directamente en un Google Doc (Ctrl+V)"
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-[#2563eb]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                <span>Copiar para Google Docs</span>
              </button>

              {/* Copy HTML for Moodle */}
              <button 
                onClick={handleCopyMoodleCode} 
                title="Copiar código HTML para el editor Moodle / eXeLearning"
                className="px-3 py-2 bg-[#3ed7ae] hover:bg-[#34b895] text-white rounded-xl font-bold text-xs shadow-md shadow-[#3ed7ae]/20 transition-all flex items-center gap-1.5"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z" />
                  <path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2H6z" />
                </svg>
                <span>Moodle HTML</span>
              </button>
            </>
          )}

          <button
            onClick={() => setShowDocsGuide(true)}
            className="p-2 text-slate-400 hover:text-blue-600 rounded-xl hover:bg-slate-100 transition-colors"
            title="¿Cómo abrir o pegar en Google Docs?"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>

          <button 
            onClick={() => setState({ 
              rawText: '', 
              generatedHtml: '', 
              uploadedHtml: '', 
              uploadedFileName: null,
              uploadedFileSize: null,
              error: null, 
              urls: [], 
              isTranslatingHtml: false, 
              isGenerating: false, 
              isRefining: false,
              isExtracting: false,
              refinementPrompt: '',
              viewMode: 'preview',
              layoutStyle: 'v7-standard',
              language: 'es'
            })} 
            className="px-3 py-2 text-slate-400 hover:text-slate-700 font-bold text-xs"
          >
            Reiniciar
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 flex overflow-hidden">
        {/* Left Sidebar: Upload & Config */}
        <div className="w-[430px] flex flex-col border-r bg-white shadow-xl flex-shrink-0">
          <div className="p-5 flex-1 flex flex-col overflow-y-auto">
            
            {/* Document Upload Area */}
            <div className="mb-5">
              <div className="flex justify-between items-center mb-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-[#2563eb]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span>Subir documento</span>
                </label>
                {state.uploadedFileName && (
                  <button 
                    onClick={handleClearUploadedFile} 
                    className="text-[11px] font-semibold text-red-500 hover:underline"
                  >
                    Quitar archivo
                  </button>
                )}
              </div>

              {/* Drag & Drop Card */}
              <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                  isDraggingFile 
                    ? 'border-[#2563eb] bg-blue-50/70 scale-[0.99]' 
                    : state.uploadedFileName
                      ? 'border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50/70'
                      : 'border-slate-200 hover:border-[#6080a3] bg-slate-50 hover:bg-slate-100/70'
                }`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileUpload} 
                  accept=".docx,.doc,.pdf,.txt,.md,.block,.html,.htm" 
                  className="hidden" 
                />

                {state.isExtracting ? (
                  <div className="py-3 flex flex-col items-center justify-center gap-2">
                    <div className="w-6 h-6 border-2 border-[#2563eb]/20 border-t-[#2563eb] rounded-full animate-spin"></div>
                    <span className="text-xs font-bold text-slate-700">Leyendo y extrayendo documento...</span>
                  </div>
                ) : state.uploadedFileName ? (
                  <div className="flex items-center justify-between text-left">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0 font-bold text-xs uppercase">
                        {state.uploadedFileName.split('.').pop() || 'DOC'}
                      </div>
                      <div className="overflow-hidden">
                        <p className="text-xs font-bold text-slate-800 truncate" title={state.uploadedFileName}>
                          {state.uploadedFileName}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {wordCount} palabras extraídas {state.uploadedFileSize ? `• ${(state.uploadedFileSize / 1024).toFixed(1)} KB` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-100 px-2 py-1 rounded-lg flex-shrink-0">
                      Cargado ✓
                    </span>
                  </div>
                ) : (
                  <div className="py-2 flex flex-col items-center justify-center gap-1.5">
                    <div className="w-8 h-8 rounded-full bg-blue-50 text-[#2563eb] flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-700">Haz clic o arrastra tu documento aquí</span>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Word (.docx, .doc), PDF, eXeLearning (.block), Markdown o HTML
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Content Textarea (collapsible if file loaded, or direct editing) */}
            <div className="mb-4">
              <div className="flex justify-between items-center mb-1.5 flex-wrap gap-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                  {state.uploadedFileName ? 'Texto extraído del documento' : 'Texto a maquetar'}
                </label>
                {state.uploadedFileName ? (
                  <button 
                    onClick={() => setShowRawTextEditor(!showRawTextEditor)} 
                    className="text-[10px] font-bold text-[#6080a3] hover:underline"
                  >
                    {showRawTextEditor ? 'Ocultar editor de texto' : 'Ver / Editar texto'}
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleLoadSample('ikasnova')}
                      className="text-[10px] font-bold text-[#6080a3] hover:bg-blue-50 px-2 py-0.5 rounded transition-colors"
                      title="Cargar texto de ejemplo para probar ikasNOVA"
                    >
                      Ejemplo SdA
                    </button>
                    <span className="text-slate-300 text-[10px]">|</span>
                    <button
                      type="button"
                      onClick={() => handleLoadSample('ikasonda')}
                      className="text-[10px] font-bold text-red-600 hover:bg-red-50 px-2 py-0.5 rounded transition-colors"
                      title="Cargar guion de ejemplo para probar ikasONDA"
                    >
                      Ejemplo ikasONDA
                    </button>
                  </div>
                )}
              </div>

              {(!state.uploadedFileName || showRawTextEditor) && (
                <div className="relative">
                  <textarea
                    value={state.rawText}
                    onChange={handleTextChange}
                    placeholder="Pega el contenido del documento, tema o situación de aprendizaje aquí..."
                    className="h-32 w-full p-3.5 border border-slate-200 bg-slate-50/70 rounded-xl focus:ring-2 focus:ring-[#6080a3] outline-none resize-none text-xs transition-all shadow-inner"
                  />
                  {state.rawText && (
                    <div className="absolute right-2.5 bottom-2.5 text-[9px] font-semibold text-slate-400 bg-white/90 px-1.5 py-0.5 rounded border">
                      {wordCount} palabras | {charCount} carácteres
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* External Links */}
            <div className="mb-5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2">
                Enlaces externos (Google Docs, etc.)
              </label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddUrl()}
                  placeholder="https://docs.google.com/document/..."
                  className="flex-1 p-2 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#6080a3]"
                />
                <button 
                  onClick={handleAddUrl} 
                  className="px-3 py-2 bg-[#6080a3] hover:bg-[#4d6b8a] text-white rounded-xl text-xs font-bold transition-colors"
                >
                  Añadir
                </button>
              </div>
              {state.urls.length > 0 && (
                <div className="flex flex-col gap-1 max-h-24 overflow-auto">
                  {state.urls.map((url, i) => (
                    <div key={i} className="flex justify-between items-center bg-slate-50 p-2 rounded-lg border border-slate-100 group">
                      <span className="text-[10px] text-slate-600 truncate flex-1 mr-2">{url}</span>
                      <button onClick={() => handleRemoveUrl(i)} className="text-slate-300 hover:text-red-500 transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Language Selector */}
            <div className="mb-5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2">
                Idioma de generación
              </label>
              <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                <button
                  onClick={() => setState(prev => ({ ...prev, language: 'es' }))}
                  className={`flex-1 py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
                    state.language === 'es' ? 'bg-white text-[#6080a3] shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Castellano
                </button>
                <button
                  onClick={() => setState(prev => ({ ...prev, language: 'eu' }))}
                  className={`flex-1 py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
                    state.language === 'eu' ? 'bg-white text-[#6080a3] shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Euskera
                </button>
                <button
                  onClick={() => setState(prev => ({ ...prev, language: 'en' }))}
                  className={`flex-1 py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
                    state.language === 'en' ? 'bg-white text-[#6080a3] shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Inglés
                </button>
              </div>
            </div>

            {/* Layout Style Grid */}
            <div className="mb-5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2">
                Estilo de maquetación
              </label>
              <div className="grid grid-cols-2 gap-2">
                {styles.map((style) => {
                  const isSelected = state.layoutStyle === style.id;
                  const isIkasonda = style.id === 'ikasonda';
                  return (
                    <button
                      key={style.id}
                      onClick={() => handleStyleChange(style.id)}
                      className={`p-2.5 border-2 rounded-xl text-left transition-all ${
                        isSelected 
                          ? isIkasonda 
                            ? 'border-red-500 bg-red-50/60 shadow-sm' 
                            : 'border-[#6080a3] bg-slate-50 shadow-sm' 
                          : 'border-slate-100 hover:border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className={`text-xs font-bold ${
                          isSelected 
                            ? isIkasonda 
                              ? 'text-red-600' 
                              : 'text-[#6080a3]' 
                            : 'text-slate-700'
                        }`}>
                          {style.label}
                        </div>
                        {isIkasonda && (
                          <span className="text-[8px] bg-red-600 text-white font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider flex-shrink-0 animate-pulse">
                            ON AIR
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-tight mt-0.5">{style.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main Format Action Button */}
            <div className="mt-2">
              <button
                onClick={handleGenerate}
                disabled={state.isGenerating || (!state.rawText.trim() && !state.uploadedHtml.trim() && state.urls.length === 0)}
                className={`w-full py-3.5 rounded-2xl font-bold shadow-xl transition-all flex items-center justify-center gap-2.5 text-white ${
                  state.layoutStyle === 'ikasonda'
                    ? 'bg-red-600 hover:bg-red-700 shadow-red-600/20'
                    : 'bg-[#6080a3] hover:bg-[#4d6b8a] shadow-[#6080a3]/20'
                } ${state.isGenerating || (!state.rawText.trim() && !state.uploadedHtml.trim() && state.urls.length === 0) ? 'opacity-50 cursor-not-allowed' : 'hover:-translate-y-0.5'}`}
              >
                {state.isGenerating ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                    <span className="text-sm">Maquetando documento...</span>
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                    <span className="text-sm">
                      {state.uploadedFileName ? `Maquetar documento en ${state.layoutStyle === 'ikasonda' ? 'ikasONDA' : 'estilo elegido'}` : 'Maquetar contenido'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Direct HTML Translation if uploaded file is HTML */}
            {state.uploadedHtml && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200/60 rounded-xl flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-emerald-800 text-xs font-bold">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-emerald-500" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  <span>Archivo HTML cargado</span>
                </div>
                <button
                  onClick={handleTranslateHtml}
                  disabled={state.isTranslatingHtml}
                  className="w-full py-2 bg-[#3ed7ae] hover:bg-[#34b895] text-white rounded-lg font-bold text-xs shadow transition-all flex items-center justify-center gap-1.5"
                >
                  {state.isTranslatingHtml ? 'Traduciendo HTML...' : 'Traducir manteniendo formato'}
                </button>
              </div>
            )}
          </div>

          {/* Prompt Refiner */}
          {state.generatedHtml && (
            <div className="p-4 border-t bg-[#f8fafc]">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2">
                Refinar resultado
              </label>
              <div className="flex flex-col gap-2">
                <textarea
                  value={state.refinementPrompt}
                  onChange={handleRefinementChange}
                  placeholder="Ej: Añade una fila más a la escaleta, o resalta el paso 2 en rojo..."
                  className="w-full p-2.5 border rounded-xl text-xs h-16 bg-white shadow-sm outline-none focus:ring-2 focus:ring-[#7e4d99]"
                />
                <button 
                  onClick={handleRefine} 
                  disabled={state.isRefining} 
                  className="py-2.5 bg-[#7e4d99] hover:bg-[#6b3f82] text-white rounded-xl font-bold text-xs shadow-md shadow-[#7e4d99]/20 transition-colors"
                >
                  {state.isRefining ? 'Aplicando mejora...' : 'Aplicar mejora'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Preview Area */}
        <div className="flex-1 flex flex-col bg-[#f1f5f9] overflow-hidden">
          {/* View Mode Bar */}
          <div className="bg-white/90 backdrop-blur-sm border-b px-6 py-2 flex justify-between items-center sticky top-0 z-20">
            <div className="flex bg-slate-200/60 p-1 rounded-xl gap-1">
              <button 
                onClick={() => setState({ ...state, viewMode: 'preview' })} 
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  state.viewMode === 'preview' ? 'bg-white shadow text-[#6080a3]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                <span>Vista visual</span>
              </button>

              <button 
                onClick={() => setState({ ...state, viewMode: 'googledocs' })} 
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  state.viewMode === 'googledocs' ? 'bg-white shadow text-[#2563eb]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-[#2563eb]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Formato Google Docs (A4)</span>
              </button>

              <button 
                onClick={() => setState({ ...state, viewMode: 'code' })} 
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  state.viewMode === 'code' ? 'bg-white shadow text-[#6080a3]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                <span>Código Moodle</span>
              </button>
            </div>

            {state.generatedHtml && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDownloadDoc}
                  className="px-3 py-1.5 bg-[#2563eb] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-[#1d4ed8] transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Descargar .doc</span>
                </button>
                <button
                  onClick={handleDownloadHtml}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
                  title="Descargar archivo .html"
                >
                  .html
                </button>
              </div>
            )}

            {state.error && (
              <div className="text-xs text-red-600 font-bold bg-red-50 border border-red-200 px-3 py-1 rounded-full">
                ⚠️ {state.error}
              </div>
            )}
          </div>

          {/* Preview Container */}
          <div className="flex-1 overflow-auto p-6 md:p-8">
            {state.isGenerating && !state.generatedHtml ? (
              /* Active Generation In Progress (Before first chunk or while streaming starts) */
              <div className="h-full flex flex-col items-center justify-center space-y-5 max-w-lg mx-auto text-center animate-in fade-in duration-300">
                <div className="relative">
                  <div className={`w-20 h-20 rounded-3xl flex items-center justify-center shadow-xl ${
                    state.layoutStyle === 'ikasonda' 
                      ? 'bg-red-50 text-red-600 border border-red-200' 
                      : 'bg-blue-50 text-[#6080a3] border border-blue-200'
                  }`}>
                    <div className={`w-10 h-10 border-3 border-current/20 rounded-full animate-spin ${
                      state.layoutStyle === 'ikasonda' ? 'border-t-red-600' : 'border-t-[#6080a3]'
                    }`}></div>
                  </div>
                  {state.layoutStyle === 'ikasonda' && (
                    <span className="absolute -top-2 -right-2 bg-red-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider animate-pulse shadow">
                      ON AIR
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="font-bold text-slate-800 text-lg">
                    Maquetando en estilo {styles.find(s => s.id === state.layoutStyle)?.label || 'elegido'}...
                  </h3>
                  <p className="text-xs text-slate-500 mt-2 max-w-sm mx-auto leading-relaxed">
                    Estructurando bloques pedagógicos, aplicando mayúscula únicamente en la primera palabra de los títulos y viñetas con punto distintivo.
                  </p>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-400 bg-white px-3.5 py-1.5 rounded-full border border-slate-200 shadow-sm">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></div>
                  <span>Conectado al motor editorial Gemini • Generando respuesta...</span>
                </div>
              </div>
            ) : state.error && !state.generatedHtml ? (
              /* Error State */
              <div className="h-full flex flex-col items-center justify-center space-y-4 max-w-md mx-auto text-center animate-in fade-in duration-300">
                <div className="w-16 h-16 bg-red-100 text-red-600 rounded-3xl flex items-center justify-center text-2xl shadow-lg border border-red-200">
                  ⚠️
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base">No se pudo completar la maquetación</h3>
                  <p className="text-xs text-red-600 mt-1.5 bg-red-50 p-3 rounded-xl border border-red-200 text-left font-mono leading-relaxed">
                    {state.error}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleGenerate}
                    className="px-5 py-2.5 bg-[#6080a3] hover:bg-[#4d6b8a] text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-2"
                  >
                    <span>Reintentar maquetación</span>
                  </button>
                  <button
                    onClick={() => setState(prev => ({ ...prev, error: null }))}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                  >
                    Cerrar aviso
                  </button>
                </div>
              </div>
            ) : state.generatedHtml ? (
              state.viewMode === 'preview' ? (
                /* Standard Web View */
                <div className="max-w-5xl mx-auto bg-white rounded-2xl shadow-xl overflow-hidden min-h-full border border-slate-100 animate-in fade-in duration-300">
                  <div dangerouslySetInnerHTML={{ __html: state.generatedHtml }} />
                </div>
              ) : state.viewMode === 'googledocs' ? (
                /* Google Docs A4 Simulated Sheet */
                <div className="max-w-4xl mx-auto flex flex-col items-center">
                  <div className="w-full mb-3 flex items-center justify-between text-xs text-slate-500 bg-white/70 backdrop-blur px-4 py-2 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-blue-500"></div>
                      <span className="font-semibold text-slate-700">Simulación de página Google Docs (formato A4 con márgenes)</span>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={handleDownloadDoc}
                        className="text-[#2563eb] font-bold hover:underline"
                      >
                        📥 Descargar archivo .doc
                      </button>
                      <span>•</span>
                      <button 
                        onClick={handleCopyForGoogleDocs}
                        className="text-[#2563eb] font-bold hover:underline"
                      >
                        📋 Copiar al portapapeles
                      </button>
                    </div>
                  </div>

                  {/* A4 Paper Sheet */}
                  <div 
                    className="w-full bg-white shadow-2xl rounded-sm border border-slate-300 min-h-[1050px] p-10 md:p-14 animate-in fade-in duration-300"
                    style={{
                      boxShadow: '0 8px 30px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)'
                    }}
                  >
                    <div dangerouslySetInnerHTML={{ __html: state.generatedHtml }} />
                  </div>
                </div>
              ) : (
                /* Code View for Moodle / eXeLearning */
                <div className="flex flex-col h-full gap-4 max-w-5xl mx-auto">
                  <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex items-center justify-between gap-3 text-amber-800 text-xs">
                    <div className="flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p>
                        <strong>Tip para Moodle / eXeLearning:</strong> Haz clic en el botón <strong>"Código Fuente" (&lt;&gt;)</strong> del editor para pegar este HTML puro con estilos inline.
                      </p>
                    </div>
                    <button
                      onClick={handleCopyMoodleCode}
                      className="px-3 py-1 bg-amber-200/80 hover:bg-amber-300 text-amber-900 rounded-lg font-bold text-xs transition-colors flex-shrink-0"
                    >
                      Copiar código
                    </button>
                  </div>
                  <div className="bg-[#0f172a] text-[#94a3b8] rounded-2xl p-6 font-mono text-[12.5px] flex-1 overflow-auto border border-slate-800 shadow-inner">
                    <pre className="whitespace-pre-wrap text-emerald-400">{state.generatedHtml}</pre>
                  </div>
                </div>
              )
            ) : (
              /* Empty state */
              <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4 max-w-md mx-auto text-center">
                <div className="w-20 h-20 bg-white rounded-3xl shadow-xl flex items-center justify-center text-slate-300 border border-slate-100">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-[#6080a3]/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-bold text-slate-700 text-base">Previsualización de documento</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Sube un documento (.docx, .doc, .pdf, .txt) o pega texto a la izquierda, selecciona el estilo (como <strong>ikasONDA</strong> o <strong>V7 Estándar</strong>) y pulsa en maquetar.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 bg-blue-50 hover:bg-blue-100 text-[#2563eb] rounded-xl text-xs font-bold transition-colors"
                  >
                    + Subir un documento
                  </button>
                  <button
                    onClick={() => handleLoadSample('ikasnova')}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                  >
                    Probar ejemplo SdA
                  </button>
                  <button
                    onClick={() => handleLoadSample('ikasonda')}
                    className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-xs font-bold transition-colors"
                  >
                    Probar ikasONDA
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs font-medium border border-slate-700 animate-in slide-in-from-bottom duration-300">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-emerald-400 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
          </svg>
          <span>{toastMessage}</span>
          <button 
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-2 text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Google Docs Usage Modal */}
      {showDocsGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#2563eb] flex items-center justify-center font-bold">
                  📄
                </div>
                <h3 className="font-bold text-slate-800 text-base">Cómo usar tu maquetación en Google Docs</h3>
              </div>
              <button 
                onClick={() => setShowDocsGuide(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
              <div className="p-3 bg-blue-50/60 border border-blue-200/60 rounded-xl">
                <h4 className="font-bold text-[#2563eb] mb-1 flex items-center gap-1.5">
                  <span>Opción 1: Descargar archivo .doc (Recomendado)</span>
                </h4>
                <p>
                  1. Haz clic en el botón azul <strong>"Descargar .doc (Google Docs)"</strong> en la barra superior.
                </p>
                <p className="mt-1">
                  2. Ve a tu Google Drive (<a href="https://drive.google.com" target="_blank" rel="noreferrer" className="text-blue-600 underline">drive.google.com</a>) y sube el archivo .doc descargado.
                </p>
                <p className="mt-1">
                  3. Haz doble clic en el archivo para abrirlo con Google Docs. ¡Todas las cabeceras, tablas, colores y bloques de contenido aparecerán maquetados!
                </p>
              </div>

              <div className="p-3 bg-emerald-50/60 border border-emerald-200/60 rounded-xl">
                <h4 className="font-bold text-emerald-700 mb-1 flex items-center gap-1.5">
                  <span>Opción 2: Copiar y pegar directamente</span>
                </h4>
                <p>
                  1. Haz clic en <strong>"Copiar para Google Docs"</strong>.
                </p>
                <p className="mt-1">
                  2. Abre cualquier documento en blanco de Google Docs y presiona <strong>Ctrl + V</strong> (o Cmd + V en Mac).
                </p>
                <p className="mt-1">
                  3. Google Docs conservará el texto formateado, colores y tablas al pegar.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <h4 className="font-bold text-slate-700 mb-1">Para Moodle o eXeLearning</h4>
                <p>
                  Usa el botón <strong>"Moodle HTML"</strong> o la pestaña <strong>"Código Moodle"</strong> para copiar el código HTML con estilos inline e insertarlo en el botón <em>&lt;&gt; Código Fuente</em> de tu editor.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setShowDocsGuide(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
