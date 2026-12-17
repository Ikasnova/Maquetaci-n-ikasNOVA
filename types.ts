
export type LayoutStyle = 'v7-standard' | 'modern-artistic' | 'table-boxes' | 'formal-academic' | 'bento-clean' | 'creative-visual' | 'activity-edu' | 'step-process' | 'editable-form' | 'ikasonda';
export type LayoutLanguage = 'es' | 'eu' | 'en';

export interface ContentState {
  rawText: string;
  refinementPrompt: string;
  generatedHtml: string;
  uploadedHtml: string;
  isGenerating: boolean;
  isRefining: boolean;
  error: string | null;
  viewMode: 'preview' | 'code' | 'googledocs';
  layoutStyle: LayoutStyle;
  language: LayoutLanguage;
  urls: string[];
  uploadedFileName?: string | null;
  uploadedFileSize?: number | null;
}

export interface StylerSettings {
  includeGoogleFonts: boolean;
  primaryColor: string;
  accentColor: string;
  purpleEmphasis: string;
  textColor: string;
  bgColor: string;
}
