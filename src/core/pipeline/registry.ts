import { AppError } from "../errors";
import type { SmartDocument } from "../types/document";
import type { PipelineResult, Processor, ProcessorContext } from "./types";

/**
 * Holds processors and runs them in order. Failure of one step is isolated so
 * an unfinished feature (e.g. cheque reader) never breaks the whole pipeline.
 */
export class ProcessorRegistry {
  private readonly processors = new Map<string, Processor>();

  register(processor: Processor): this {
    if (this.processors.has(processor.id)) {
      throw new AppError("VALIDATION", `Processor already registered: ${processor.id}`);
    }
    this.processors.set(processor.id, processor);
    return this;
  }

  registerAll(processors: readonly Processor[]): this {
    for (const processor of processors) this.register(processor);
    return this;
  }

  has(id: string): boolean {
    return this.processors.has(id);
  }

  ordered(): Processor[] {
    return [...this.processors.values()].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
  }
}

export async function runPipeline(
  document: SmartDocument,
  registry: ProcessorRegistry,
  context: ProcessorContext,
): Promise<PipelineResult> {
  let current = document;
  const applied: string[] = [];
  const failed: { id: string; error: AppError }[] = [];

  for (const processor of registry.ordered()) {
    if (processor.supports && !processor.supports(current)) continue;

    try {
      current = await processor.run(current, context);
      applied.push(processor.id);
    } catch (error) {
      const appError = AppError.from(error, "PROCESSOR_FAILED");
      failed.push({ id: processor.id, error: appError });
      context.log.warn(`Processor failed: ${processor.id}`, { error: appError });
    }
  }

  return { document: current, applied, failed };
}
