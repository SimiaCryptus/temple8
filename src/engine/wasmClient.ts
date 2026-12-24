import type {
  DataContext,
  Dataset,
  Diagnostic,
  Dialect,
  FilterSpec,
  OutputFormat,
  RenderResult,
  SchemaReport,
  Temple8Engine,
  TranspileResult,
} from "../types";

interface Temple8WasmExports {
  memory: WebAssembly.Memory;
  temple8_alloc(len: number): number;
  temple8_dealloc(ptr: number, len: number): void;
  temple8_last_len(): number;
  temple8_ingest(ptr: number, len: number): number;
  temple8_infer(ptr: number, len: number): number;
  temple8_validate(ptr: number, len: number): number;
  temple8_transpile(ptr: number, len: number): number;
  temple8_synthesize(ptr: number, len: number): number;
  temple8_render(ptr: number, len: number): number;
  temple8_filters(): number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buildWasmImports(): WebAssembly.Imports {
  const noopProxy = new Proxy<Record<string, (...args: unknown[]) => unknown>>(
    {},
    {
      get() {
        return () => 0;
      },
    },
  );
  return {
    __wbindgen_placeholder__: noopProxy,
    __wbindgen_externref_xform__: noopProxy,
  };
}

export class WasmTemple8Client implements Temple8Engine {
  readonly mode = "wasm-pwa" as const;
  private exportsPromise: Promise<Temple8WasmExports>;

  constructor(wasmUrlOrPromise: string | Promise<Temple8WasmExports> = "./temple8.wasm") {
    this.exportsPromise =
      typeof wasmUrlOrPromise === "string"
        ? WasmTemple8Client.loadExports(wasmUrlOrPromise)
        : wasmUrlOrPromise;
  }

  /** Node.js / Vitest / Worker loader from raw WASM bytes for parity tests. */
  static fromBytes(bytes: BufferSource): WasmTemple8Client {
    const promise = WebAssembly.instantiate(bytes, buildWasmImports()).then(
      ({ instance }) => instance.exports as unknown as Temple8WasmExports,
    );
    return new WasmTemple8Client(promise);
  }

  private static async loadExports(wasmUrl: string): Promise<Temple8WasmExports> {
    const resp = await fetch(wasmUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch ${wasmUrl}: HTTP ${resp.status}`);
    }
    const imports = buildWasmImports();
    let instance: WebAssembly.Instance;
    if (typeof WebAssembly.instantiateStreaming === "function") {
      try {
        ({ instance } = await WebAssembly.instantiateStreaming(resp.clone(), imports));
      } catch {
        const bytes = await resp.arrayBuffer();
        ({ instance } = await WebAssembly.instantiate(bytes, imports));
      }
    } else {
      const bytes = await resp.arrayBuffer();
      ({ instance } = await WebAssembly.instantiate(bytes, imports));
    }
    return instance.exports as unknown as Temple8WasmExports;
  }

  private async callJson<T>(
    fnName: keyof Pick<
      Temple8WasmExports,
      | "temple8_ingest"
      | "temple8_infer"
      | "temple8_validate"
      | "temple8_transpile"
      | "temple8_synthesize"
      | "temple8_render"
    >,
    payload: unknown,
  ): Promise<T> {
    const exp = await this.exportsPromise;
    const inputBytes = encoder.encode(JSON.stringify(payload));
    const inPtr = exp.temple8_alloc(inputBytes.length);
    new Uint8Array(exp.memory.buffer, inPtr, inputBytes.length).set(inputBytes);

    const outPtr = exp[fnName](inPtr, inputBytes.length);
    exp.temple8_dealloc(inPtr, inputBytes.length);

    const outLen = exp.temple8_last_len();
    const outBytes = new Uint8Array(exp.memory.buffer, outPtr, outLen).slice();
    exp.temple8_dealloc(outPtr, outLen);

    const parsed = JSON.parse(decoder.decode(outBytes)) as T & { error?: string };
    if (parsed && typeof parsed === "object" && "error" in parsed && parsed.error) {
      throw new Error(parsed.error);
    }
    return parsed;
  }

  async ingest(
    content: string,
    sourceLabel?: string,
    options?: { name?: string; format?: string; raw_strings?: boolean },
  ): Promise<Dataset> {
    return this.callJson<Dataset>("temple8_ingest", {
      content,
      source_label: sourceLabel,
      options: options ?? {},
    });
  }

  async infer(context: DataContext): Promise<SchemaReport> {
    return this.callJson<SchemaReport>("temple8_infer", context);
  }

  async validate(
    template: string,
    dialect: Dialect,
    context: DataContext,
  ): Promise<{ diagnostics: Diagnostic[] }> {
    return this.callJson<{ diagnostics: Diagnostic[] }>("temple8_validate", {
      template,
      dialect,
      context,
    });
  }

  async transpile(template: string, from: Dialect, to: Dialect): Promise<TranspileResult> {
    return this.callJson<TranspileResult>("temple8_transpile", {
      template,
      from,
      to,
    });
  }

  async synthesize(
    context: DataContext,
    dialect: Dialect,
    outputFormat: OutputFormat,
  ): Promise<{ template: string }> {
    return this.callJson<{ template: string }>("temple8_synthesize", {
      context,
      dialect,
      output_format: outputFormat,
    });
  }

  async render(
    template: string,
    context: DataContext,
    options: {
      dialect: Dialect;
      output_format: OutputFormat;
      wrap_standalone_html?: boolean;
      title?: string;
    },
  ): Promise<RenderResult> {
    return this.callJson<RenderResult>("temple8_render", {
      template,
      context,
      options: {
        ...options,
        generated_at: new Date().toISOString(),
      },
    });
  }

  async filters(): Promise<FilterSpec[]> {
    const exp = await this.exportsPromise;
    const outPtr = exp.temple8_filters();
    const outLen = exp.temple8_last_len();
    const outBytes = new Uint8Array(exp.memory.buffer, outPtr, outLen).slice();
    exp.temple8_dealloc(outPtr, outLen);
    return JSON.parse(decoder.decode(outBytes)) as FilterSpec[];
  }
}
