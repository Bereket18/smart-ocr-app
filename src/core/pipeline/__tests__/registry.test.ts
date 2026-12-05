import { describe, expect, it } from "vitest";

import { runPipeline, ProcessorRegistry } from "@/core/pipeline/registry";
import type { Processor } from "@/core/pipeline/types";
import { createEmptyDocument } from "@/core/types/document";
import { testContext } from "@/test-utils/context";

function document() {
  return createEmptyDocument({ ownerId: "u1" });
}

function taggingProcessor(id: string, order: number): Processor {
  return {
    id,
    order,
    async run(doc) {
      return { ...doc, tags: [...doc.tags, id] };
    },
  };
}

describe("ProcessorRegistry", () => {
  it("rejects duplicate ids", () => {
    const registry = new ProcessorRegistry().register(taggingProcessor("a", 10));
    expect(() => registry.register(taggingProcessor("a", 20))).toThrow(/already registered/);
  });

  it("runs processors in ascending order regardless of registration order", async () => {
    const registry = new ProcessorRegistry().registerAll([
      taggingProcessor("third", 30),
      taggingProcessor("first", 10),
      taggingProcessor("second", 20),
    ]);

    const result = await runPipeline(document(), registry, testContext());

    expect(result.document.tags).toEqual(["first", "second", "third"]);
    expect(result.applied).toEqual(["first", "second", "third"]);
  });
});

describe("runPipeline", () => {
  it("isolates a failing processor and still applies the rest", async () => {
    const registry = new ProcessorRegistry().registerAll([
      taggingProcessor("before", 10),
      {
        id: "explodes",
        order: 20,
        async run() {
          throw new Error("boom");
        },
      },
      taggingProcessor("after", 30),
    ]);

    const result = await runPipeline(document(), registry, testContext());

    expect(result.document.tags).toEqual(["before", "after"]);
    expect(result.applied).toEqual(["before", "after"]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]?.id).toBe("explodes");
    expect(result.failed[0]?.error.code).toBe("PROCESSOR_FAILED");
  });

  it("skips processors whose supports() returns false", async () => {
    const registry = new ProcessorRegistry().registerAll([
      {
        id: "never",
        order: 10,
        supports: () => false,
        async run(doc) {
          return { ...doc, tags: ["should-not-run"] };
        },
      },
      taggingProcessor("always", 20),
    ]);

    const result = await runPipeline(document(), registry, testContext());

    expect(result.document.tags).toEqual(["always"]);
    expect(result.applied).toEqual(["always"]);
  });

  it("returns the document untouched when the registry is empty", async () => {
    const input = document();
    const result = await runPipeline(input, new ProcessorRegistry(), testContext());

    expect(result.document).toBe(input);
    expect(result.applied).toEqual([]);
    expect(result.failed).toEqual([]);
  });
});
