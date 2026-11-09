// The booking form kept while a customer signs in (the page reloads with a new account, so its state is lost).
// Text choices go to sessionStorage; repair photos are real files, too big for it, so they go to IndexedDB,
// which stores files as they are. Both stay until the booking is sent or the form is reset, so a refresh
// after signing in doesn't lose anything either. Drafts older than DRAFT_HOURS are ignored.
const DRAFT_KEY = "vse_booking_draft";
const DRAFT_HOURS = 3;
const DB_NAME = "vse_booking";
const STORE = "draft";

export function saveDraft(fields) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...fields, savedAt: Date.now() }));
  } catch {
    // storage unavailable: the customer fills the form in again
  }
}

// The saved choices, or null. Reading doesn't remove them (React may run this twice in development).
export function readDraft(isValid = () => true) {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    if (!d || Date.now() - (d.savedAt || 0) > DRAFT_HOURS * 3600 * 1000 || !isValid(d)) return null;
    return d;
  } catch {
    return null;
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, work) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// files: File objects. Resolves true when they were saved.
export async function saveDraftPhotos(files) {
  try {
    await withStore("readwrite", (store) => store.put({ savedAt: Date.now(), files: [...files] }, "photos"));
    return true;
  } catch {
    return false;
  }
}

// The saved photo files ([] when there are none, they're too old, or the browser can't store them)
export async function loadDraftPhotos() {
  try {
    const saved = await withStore("readonly", (store) => store.get("photos"));
    if (!saved || Date.now() - saved.savedAt > DRAFT_HOURS * 3600 * 1000) return [];
    return saved.files.filter((f) => f instanceof Blob);
  } catch {
    return [];
  }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // nothing to clear
  }
  withStore("readwrite", (store) => store.delete("photos")).catch(() => {});
}
