import type { Section } from "./export-doc";

/**
 * The binder: pieces from several chats and pages, kept in this browser until they become one document.
 * It uses the extension's own database, which needs no permission and which no website can read.
 */
export type NewPart = {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  savedAt: string;
  sections: Section[];
  /** Pictures that stay on the web, by id. */
  linked: Record<string, string>;
  /** The ids of its pictures, which are kept apart. */
  pictures: string[];
};
export type Part = NewPart & {
  place: number;
  /** The blocks as someone changed them. Without it, the part is as it was saved. */
  html?: string;
  /** Taken out of the binder. Undo can bring it back until the binder is closed; then `tidyBinder` or `openBinder` deletes it. */
  gone?: boolean;
};
/** What belongs to the whole binder: its title, and text of one's own above the parts. */
export type About = { title: string; own: string };

/** Held by the tab in which the binder is open. */
export const LOCK = "chatleaf-binder";
/** Tells an open binder page about a new part, and finds out whether there is one. */
export const CHANNEL = "chatleaf-binder";
export type News = { type: "added"; id: string } | { type: "show" } | { type: "here" };

const HOUR = 3_600_000;
type Picture = { part: string; id: string; at: number; data: string };

let opened: Promise<IDBDatabase> | undefined;
function database(): Promise<IDBDatabase> {
  return (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("binder", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("parts", { keyPath: "id" });
      request.result.createObjectStore("pictures", { keyPath: ["part", "id"] });
      request.result.createObjectStore("about");
    };
    request.onsuccess = () => {
      request.result.onclose = () => (opened = undefined);
      resolve(request.result);
    };
    request.onerror = () => {
      opened = undefined;
      reject(request.error);
    };
  }));
}

/** Runs one step that happens completely or not at all. */
async function step<T>(mode: IDBTransactionMode, act: (store: Store, done: (value: T) => void) => void): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const work = db.transaction(["parts", "pictures", "about"], mode);
    let result: T;
    work.oncomplete = () => resolve(result);
    work.onabort = () => reject(work.error); // every failure ends here, and only here is the reason known
    act((name) => work.objectStore(name), (value) => (result = value));
  });
}
const read = <T>(request: IDBRequest<T>, then: (value: T) => void) => (request.onsuccess = () => then(request.result));
const allOf = (part: string) => IDBKeyRange.bound([part, ""], [part, "\uffff"]);

export const keepPicture = (part: string, id: string, data: string) =>
  step<void>("readwrite", (store) => void store("pictures").put({ part, id, at: Date.now(), data } satisfies Picture));

/** Puts a part at the end, after its pictures. Returns how many parts there are now. */
export const addPart = (part: NewPart) => step<number>("readwrite", (store, done) => {
  read(store("parts").getAll() as IDBRequest<Part[]>, (all) => {
    store("parts").put({ ...part, place: Math.max(0, ...all.map((p) => p.place)) + 1 } satisfies Part);
    done(all.filter((p) => !p.gone).length + 1);
  });
});

export const countParts = () => step<number>("readonly", (store, done) => {
  read(store("parts").getAll() as IDBRequest<Part[]>, (all) => done(all.filter((p) => !p.gone).length));
});

export const onePart = (id: string) => step<Part | undefined>("readonly", (store, done) => { read(store("parts").get(id), done); });

export const picturesOf = (part: string) => step<Map<string, string>>("readonly", (store, done) => {
  read(store("pictures").getAll(allOf(part)) as IDBRequest<Picture[]>, (all) => done(new Map(all.map((p) => [p.id, p.data]))));
});

type Store = (name: "parts" | "pictures" | "about") => IDBObjectStore;
/** Deletes for good what was taken out. Gives back the rest. */
function dropGone(store: Store, all: Part[]): Part[] {
  for (const { id } of all.filter((p) => p.gone)) {
    store("parts").delete(id);
    store("pictures").delete(allOf(id));
  }
  return all.filter((p) => !p.gone);
}

/** The same, at a moment when the binder is not open and nobody can undo. */
export const tidyBinder = () => navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => lock ? step<void>("readwrite", (store) => {
  read(store("parts").getAll() as IDBRequest<Part[]>, (all) => void dropGone(store, all));
}) : undefined);

/** Everything in its order. Deletes what was taken out before, and pictures whose part never came. */
export const openBinder = () => step<{ parts: Part[]; about: About }>("readwrite", (store, done) => {
  read(store("parts").getAll() as IDBRequest<Part[]>, (all) => {
    const parts = dropGone(store, all).sort((a, b) => a.place - b.place);
    read(store("about").get("binder"), (about?: Partial<About>) => done({ parts, about: { title: about?.title ?? "", own: about?.own ?? "" } }));
    const known = new Set(parts.map((p) => p.id));
    read(store("pictures").openCursor(), (cursor) => {
      if (!cursor) return;
      const { part, at } = cursor.value as Picture;
      if (!known.has(part) && Date.now() - at > HOUR) cursor.delete();
      cursor.continue();
    });
  });
});

export type Kept = { id: string; html?: string | undefined };
/** Remembers the order and the changed text. Parts that are not named were taken out. Ones that came in meanwhile stay, at the end. */
export const keepBinder = (kept: Kept[], about: About, known: Set<string>) => step<void>("readwrite", (store) => {
  store("about").put(about, "binder");
  read(store("parts").getAll() as IDBRequest<Part[]>, (all) => {
    for (const part of all) {
      const at = kept.findIndex((k) => k.id === part.id);
      const { gone: _gone, ...rest } = part;
      if (at >= 0) store("parts").put({ ...rest, place: at + 1, ...(kept[at]!.html !== undefined && { html: kept[at]!.html }) } satisfies Part);
      else if (known.has(part.id)) store("parts").put({ ...part, gone: true } satisfies Part);
      else store("parts").put({ ...rest, place: kept.length + part.place + 1 } satisfies Part);
    }
  });
});
