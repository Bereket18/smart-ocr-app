import type { AppConfig } from "../config/env";
import type { AppError } from "../errors";
import type { Logger } from "../logger";
import type { SmartDocument } from "../types/document";

/** Everything a processor may need, injected — no hidden globals. */
export interface ProcessorContext {
  readonly config: AppConfig;
  readonly log: Logger;
}

/**
 * A single pipeline step. Registering a new capability = adding a Processor.
 * `order` ascending; `supports` lets a step opt out for certain documents.
 */
export interface Processor {
  readonly id: string;
  readonly order: number;
  supports?(document: SmartDocument): boolean;
  run(document: SmartDocument, context: ProcessorContext): Promise<SmartDocument>;
}

export interface PipelineFailure {
  readonly id: string;
  readonly error: AppError;
}

export interface PipelineResult {
  readonly document: SmartDocument;
  readonly applied: readonly string[];
  readonly failed: readonly PipelineFailure[];
}
