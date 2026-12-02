import { useCallback, useEffect, useMemo, useState } from "react";

import type { SmartDocument } from "@/core/types/document";
import { LocalDocumentRepository } from "@/data/repositories/localDocumentRepository";

/**
 * Local documents hook (offline drafts). Repository is injected so it can be
 * swapped for a Firestore-backed implementation in Milestone 1.
 */
export function useDocuments(ownerId?: string) {
  const repository = useMemo(() => new LocalDocumentRepository(), []);
  const [documents, setDocuments] = useState<SmartDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const next = await repository.list(ownerId ? { ownerId } : {});
      setDocuments(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, [repository, ownerId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await repository.remove(id);
      setDocuments((prev) => prev.filter((doc) => doc.id !== id));
    },
    [repository],
  );

  return { documents, loading, error, refresh, remove, repository };
}
