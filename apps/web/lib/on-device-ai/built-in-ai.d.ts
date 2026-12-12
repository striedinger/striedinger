type AIAvailability = "unavailable" | "downloadable" | "downloading" | "available";

interface AIDownloadProgressEvent extends Event {
  readonly loaded: number;
}

interface AICreateMonitor extends EventTarget {
  addEventListener<Options extends AddEventListenerOptions>(
    type: "downloadprogress",
    listener: (event: Readonly<AIDownloadProgressEvent>) => void,
    options?: boolean | Readonly<Options>,
  ): void;
  addEventListener<Options extends AddEventListenerOptions>(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | Readonly<Options>,
  ): void;
}

interface AICreateOptions {
  readonly monitor?: (monitor: AICreateMonitor) => void;
  readonly signal?: AbortSignal;
}

interface AIDestroyable {
  destroy(): void;
}

interface AIRequestOptions {
  readonly signal?: AbortSignal;
}

type LanguageModelExpected = {
  readonly type: "text" | "image" | "audio";
  readonly languages?: readonly string[];
};

interface LanguageModelMessage {
  readonly role: "system" | "user" | "assistant";
  readonly content:
    | string
    | readonly { readonly type: "text" | "image" | "audio"; readonly value: unknown }[];
}

interface LanguageModelOptions {
  readonly expectedInputs?: readonly LanguageModelExpected[];
  readonly expectedOutputs?: readonly LanguageModelExpected[];
}

interface LanguageModelCreateOptions extends AICreateOptions, LanguageModelOptions {
  readonly initialPrompts?: readonly LanguageModelMessage[];
}

interface LanguageModelPromptOptions extends AIRequestOptions {
  readonly responseConstraint?: object;
  readonly omitResponseConstraintInput?: boolean;
}

interface LanguageModelSession extends AIDestroyable {
  readonly inputQuota: number;
  readonly inputUsage: number;
  prompt<OptionsType extends LanguageModelPromptOptions>(
    input: Readonly<string | readonly LanguageModelMessage[]>,
    options?: Readonly<OptionsType>,
  ): Promise<string>;
  promptStreaming<OptionsType extends LanguageModelPromptOptions>(
    input: Readonly<string | readonly LanguageModelMessage[]>,
    options?: Readonly<OptionsType>,
  ): ReadableStream<string>;
}

declare const LanguageModel: {
  availability<OptionsType extends LanguageModelOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<AIAvailability>;
  create<OptionsType extends LanguageModelCreateOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<LanguageModelSession>;
};

interface AILanguageOptions {
  readonly expectedInputLanguages?: readonly string[];
  readonly expectedContextLanguages?: readonly string[];
  readonly outputLanguage?: string;
}

interface SummarizerOptions extends AILanguageOptions {
  readonly format?: "markdown" | "plain-text";
  readonly length?: "short" | "medium" | "long";
  readonly type?: "key-points" | "tldr" | "teaser" | "headline";
}

interface SummarizerCreateOptions extends AICreateOptions, SummarizerOptions {
  readonly sharedContext?: string;
}

interface SummarizerSession extends AIDestroyable {
  readonly inputQuota: number;
  measureInputUsage(input: string): Promise<number>;
  summarize<Options extends AIRequestOptions & { readonly context?: string }>(
    input: string,
    options?: Readonly<Options>,
  ): Promise<string>;
  summarizeStreaming<Options extends AIRequestOptions & { readonly context?: string }>(
    input: string,
    options?: Readonly<Options>,
  ): ReadableStream<string>;
}

declare const Summarizer: {
  availability<OptionsType extends SummarizerOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<AIAvailability>;
  create<OptionsType extends SummarizerCreateOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<SummarizerSession>;
};

interface RewriterOptions extends AILanguageOptions {
  readonly format?: "as-is" | "markdown" | "plain-text";
  readonly length?: "as-is" | "shorter" | "longer";
  readonly tone?: "as-is" | "more-formal" | "more-casual";
}

interface RewriterCreateOptions extends AICreateOptions, RewriterOptions {
  readonly sharedContext?: string;
}

interface RewriterSession extends AIDestroyable {
  rewrite<Options extends AIRequestOptions & { readonly context?: string }>(
    input: string,
    options?: Readonly<Options>,
  ): Promise<string>;
  rewriteStreaming<Options extends AIRequestOptions & { readonly context?: string }>(
    input: string,
    options?: Readonly<Options>,
  ): ReadableStream<string>;
}

declare const Rewriter: {
  availability<OptionsType extends RewriterOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<AIAvailability>;
  create<OptionsType extends RewriterCreateOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<RewriterSession>;
};

interface ProofreaderOptions {
  readonly expectedInputLanguages?: readonly string[];
}

interface ProofreadCorrection {
  readonly correction: string;
  readonly endIndex: number;
  readonly startIndex: number;
}

interface ProofreaderSession extends AIDestroyable {
  proofread<OptionsType extends AIRequestOptions>(
    input: string,
    options?: Readonly<OptionsType>,
  ): Promise<{
    readonly correctedInput: string;
    readonly corrections: readonly ProofreadCorrection[];
  }>;
}

declare const Proofreader: {
  availability<OptionsType extends ProofreaderOptions>(
    options?: Readonly<OptionsType>,
  ): Promise<AIAvailability>;
  create<Options extends AICreateOptions & ProofreaderOptions>(
    options?: Readonly<Options>,
  ): Promise<ProofreaderSession>;
};

interface TranslatorOptions {
  readonly sourceLanguage: string;
  readonly targetLanguage: string;
}

interface TranslatorSession extends AIDestroyable {
  translate<OptionsType extends AIRequestOptions>(
    input: string,
    options?: Readonly<OptionsType>,
  ): Promise<string>;
}

declare const Translator: {
  availability(options: Readonly<TranslatorOptions>): Promise<AIAvailability>;
  create<Options extends AICreateOptions & TranslatorOptions>(
    options: Readonly<Options>,
  ): Promise<TranslatorSession>;
};

interface LanguageDetectorSession extends AIDestroyable {
  detect<OptionsType extends AIRequestOptions>(
    input: string,
    options?: Readonly<OptionsType>,
  ): Promise<{ readonly confidence: number; readonly detectedLanguage: string }[]>;
}

declare const LanguageDetector: {
  availability(
    options?: Readonly<{ readonly expectedInputLanguages?: readonly string[] }>,
  ): Promise<AIAvailability>;
  create<Options extends AICreateOptions & { readonly expectedInputLanguages?: readonly string[] }>(
    options?: Readonly<Options>,
  ): Promise<LanguageDetectorSession>;
};
