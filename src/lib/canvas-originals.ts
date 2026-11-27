/**
 * The pictures put on the canvas are kept shrunk (see `storeImage` in flow-canvas.tsx: a browser's storage is small), so what the canvas draws is not
 * what was dropped. The file as it came is kept beside it here, under the same name, in IndexedDB, which has room: an export draws from this one.
 */
const DATABASE = "studio-canvas-originals";
const STORE = "files";

const open = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });

export async function keepOriginal(name: string, file: Blob) {
  try {
    const db = await open();
    await new Promise((done, fail) => {
      const write = db.transaction(STORE, "readwrite");
      write.objectStore(STORE).put(file, name);
      write.oncomplete = done;
      write.onerror = () => fail(write.error);
    });
    db.close();
  } catch {
    // Blocked or full: the picture is still on the canvas, at the size it is kept at.
  }
}

/** A file as a data address, the kind the canvas already draws everywhere. */
const dataOf = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

/** For each kept picture (name to its stored address) that has its original: the stored address, and the original as a data address to draw instead (a `blob:` address is not read by Safari the way the drawing code asks for it). */
export async function originalSwaps(pictures: Map<string, string>) {
  const swaps = new Map<string, string>();
  try {
    const db = await open();
    const read = db.transaction(STORE).objectStore(STORE);
    await Promise.all(
      Array.from(pictures, ([name, data]) =>
        new Promise<Blob | undefined>((done) => {
          const request = read.get(name);
          request.onsuccess = () => done(request.result instanceof Blob ? request.result : undefined);
          request.onerror = () => done(undefined);
        }).then(async (blob) => {
          if (data && blob) swaps.set(data, await dataOf(blob));
        }),
      ),
    );
    db.close();
  } catch {
    // None kept: the export draws what the canvas does.
  }
  return swaps;
}
