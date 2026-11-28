/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY?: string
  readonly VITE_OPENAI_API_KEY?: string
  readonly VITE_GROK_API_KEY?: string
  readonly VITE_NVIDIA_API_KEY?: string
  readonly VITE_OPENROUTER_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv & {
    readonly VITEST?: boolean
  }
}
