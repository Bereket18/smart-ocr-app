import { getAppConfig } from "@/core/config/env";
import { createLogger } from "@/core/logger";
import { runPipeline } from "@/core/pipeline/registry";
import type { PipelineResult, ProcessorContext } from "@/core/pipeline/types";
import { createEmptyDocument, type SmartDocument } from "@/core/types/document";
import type { DocumentRepository } from "@/data/repositories/documentRepository";
import { createDocumentPipeline } from "./pipeline";

export interface IngestInput {
  ownerId: string;
  text: string;
  imageUri?: string;
  language?: string;
  title?: string;
}

/**
 * Orchestrates: build document -> run processor pipeline -> persist.
 * Depends only on the repository interface, so local vs Firestore is transparent.
 */
export class DocumentService {
  private readonly registry = createDocumentPipeline();

  constructor(
    private readonly repository: DocumentRepository,
    private readonly context: ProcessorContext,
  ) {}

  async ingest(input: IngestInput): Promise<PipelineResult> {
    const base = createEmptyDocument({ ownerId: input.ownerId, title: input.title });

    const document: SmartDocument = {
      ...base,
      status: "processing",
      pages:
        input.imageUri || input.text
          ? [
              {
                index: 0,
                imageUri: input.imageUri ?? "",
                remoteUrl: null,
                text: input.text,
                language: input.language ?? "und",
              },
            ]
          : [],
    };

    const result = await runPipeline(document, this.registry, this.context);
    const saved = await this.repository.save({ ...result.document, status: "ready" });
    return { ...result, document: saved };
  }
}

export function createDocumentService(repository: DocumentRepository): DocumentService {
  return new DocumentService(repository, {
    config: getAppConfig(),
    log: createLogger("documents"),
  });
}
