import AsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import { useEffect, useState } from 'react'

import { createFirestoreScanRemote } from '@/domains/scans/firestoreRemote'
import {
  readPending,
  removePending,
  upsertPending,
  writePending,
} from '@/domains/scans/pending'
import { persistScan } from '@/domains/scans/persist'
import { getCurrentUserId } from '@/services/firebase.service'
import { useScanStore } from '@/store/scanStore'
import { Scan } from '@/types/index'

const remote = createFirestoreScanRemote()

/** Queue a scan for sync. Never throws — a failed queue write must not block the user. */
export async function saveToLocalDB(scan: Scan): Promise<void> {
  try {
    const pending = await readPending(AsyncStorage)
    await writePending(AsyncStorage, upsertPending(pending, scan))
  } catch (err: any) {
    console.log('Local save error:', err.message)
  }
}

/** Push every queued scan; keep the ones that still fail. Returns what remains. */
export async function syncPendingScans(): Promise<Scan[]> {
  const userId = getCurrentUserId()
  if (!userId) return readPending(AsyncStorage)

  let pending = await readPending(AsyncStorage)
  if (pending.length === 0) return pending

  for (const scan of pending) {
    try {
      await persistScan(remote, userId, scan)

      useScanStore.getState().setScans(
        useScanStore.getState().scans.map((s) =>
          s.id === scan.id ? { ...s, synced: true } : s
        )
      )

      pending = removePending(pending, scan.id)
      console.log('Synced offline scan:', scan.id)
    } catch (err: any) {
      console.log('Failed to sync scan:', scan.id, err.message)
    }
  }

  await writePending(AsyncStorage, pending)
  return pending
}

export function useOfflineSync() {
  const [isOnline, setIsOnline] = useState(true)
  const [pendingCount, setPendingCount] = useState(0)

  async function loadPendingCount() {
    try {
      const pending = await readPending(AsyncStorage)
      setPendingCount(pending.length)
    } catch {
      setPendingCount(0)
    }
  }

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(async (state) => {
      const online = state.isConnected === true
      setIsOnline(online)

      if (online) {
        console.log('Back online — syncing pending scans...')
        await syncPendingScans()
        await loadPendingCount()
      }
    })

    loadPendingCount()

    return unsubscribe
  }, [])

  return { isOnline, pendingCount }
}
