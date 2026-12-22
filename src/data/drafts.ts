export type Draft = {
  fields: [string, string][]
  photo: Blob | null
  angles: (string | Blob)[]
  wants: string[]
  targets: string[]
}
const temporary = new Map<string, Draft>()
// Only an explicit save by a signed-in member writes local data to disk.
export async function draft(
  uid: string,
  persist: boolean,
  value?: Draft | null,
): Promise<Draft | undefined> {
  if (!persist) {
    if (value === null) temporary.delete(uid)
    else if (value) temporary.set(uid, structuredClone(value))
    return temporary.get(uid)
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('giftloop-drafts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<Draft | undefined>((resolve, reject) => {
      const tx = db.transaction('drafts', value === undefined ? 'readonly' : 'readwrite')
      const bucket = tx.objectStore('drafts')
      const req = value === null ? bucket.delete(uid) : value ? bucket.put(value, uid) : bucket.get(uid)
      tx.oncomplete = () => resolve(value === undefined ? req.result : undefined)
      tx.onabort = () => reject(Error('Local draft storage is unavailable.'))
    })
  } finally {
    db.close()
  }
}
