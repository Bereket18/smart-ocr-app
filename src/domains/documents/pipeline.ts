import { ProcessorRegistry } from "@/core/pipeline/registry";
import { boardingPassProcessor } from "./processors/boardingPassProcessor";
import { classifyProcessor } from "./processors/classifyProcessor";
import { deadlineProcessor } from "./processors/deadlineProcessor";
import { mrzProcessor } from "./processors/mrzProcessor";

/**
 * Default document pipeline. New capabilities are added here:
 *   .registerAll([classifyProcessor, deadlineProcessor, chequeValidator, ...])
 * `runPipeline` sorts by `order`, so registration order does not matter.
 */
export function createDocumentPipeline(): ProcessorRegistry {
  return new ProcessorRegistry().registerAll([
    classifyProcessor,
    mrzProcessor,
    boardingPassProcessor,
    deadlineProcessor,
  ]);
}
