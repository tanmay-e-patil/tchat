import type { UIMessage } from "ai";
import type { DrizzleChat } from "@/lib/db/schema";

const DB_NAME = "tchat-local-v1";
const DB_VERSION = 1;
const CHATS_STORE = "chats";
const MESSAGES_STORE = "messages";
const USER_ID_INDEX = "userId";

export interface LocalChatRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  userId: string;
}

export type StoredUIMessage = UIMessage;

export interface LocalMessagesRecord {
  chatId: string;
  messages: StoredUIMessage[];
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CHATS_STORE)) {
          const chatsStore = db.createObjectStore(CHATS_STORE, {
            keyPath: "id",
          });
          chatsStore.createIndex(USER_ID_INDEX, "userId", { unique: false });
        }
        if (!db.objectStoreNames.contains(MESSAGES_STORE)) {
          db.createObjectStore(MESSAGES_STORE, { keyPath: "chatId" });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toLocalChatRecord(chat: DrizzleChat): LocalChatRecord {
  return {
    id: chat.id,
    title: chat.title,
    createdAt: toIsoString(chat.createdAt),
    updatedAt: toIsoString(chat.updatedAt),
    userId: chat.userId,
  };
}

function fromLocalChatRecord(record: LocalChatRecord): DrizzleChat {
  return {
    id: record.id,
    title: record.title,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
    userId: record.userId,
  };
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadLocalChats(userId: string): Promise<DrizzleChat[]> {
  try {
    const db = await openDb();
    if (!db) return [];

    const tx = db.transaction(CHATS_STORE, "readonly");
    const store = tx.objectStore(CHATS_STORE);
    const records = store.indexNames.contains(USER_ID_INDEX)
      ? await requestToPromise<LocalChatRecord[]>(
          store.index(USER_ID_INDEX).getAll(userId)
        )
      : (await requestToPromise<LocalChatRecord[]>(store.getAll())).filter(
          (r) => r.userId === userId
        );

    return records
      .map(fromLocalChatRecord)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  } catch {
    return [];
  }
}

export async function saveLocalChats(chats: DrizzleChat[]): Promise<void> {
  if (chats.length === 0) return;

  try {
    const db = await openDb();
    if (!db) return;

    const tx = db.transaction(CHATS_STORE, "readwrite");
    const store = tx.objectStore(CHATS_STORE);

    const userIds = new Set(chats.map((c) => c.userId));
    if (userIds.size === 1 && store.indexNames.contains(USER_ID_INDEX)) {
      const userId = chats[0].userId;
      const incomingIds = new Set(chats.map((c) => c.id));
      const existing = await requestToPromise<LocalChatRecord[]>(
        store.index(USER_ID_INDEX).getAll(userId)
      );
      for (const record of existing) {
        if (!incomingIds.has(record.id)) {
          store.delete(record.id);
        }
      }
    }

    for (const chat of chats) {
      store.put(toLocalChatRecord(chat));
    }

    await transactionDone(tx);
  } catch {
    // Gracefully ignore IndexedDB errors (e.g., private browsing or quota limits)
  }
}

export async function upsertLocalChats(chats: DrizzleChat[]): Promise<void> {
  if (chats.length === 0) return;

  try {
    const db = await openDb();
    if (!db) return;

    const tx = db.transaction(CHATS_STORE, "readwrite");
    const store = tx.objectStore(CHATS_STORE);
    for (const chat of chats) {
      store.put(toLocalChatRecord(chat));
    }
    await transactionDone(tx);
  } catch {
    // Gracefully ignore IndexedDB errors
  }
}

export async function upsertLocalChat(chat: DrizzleChat): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;

    const tx = db.transaction(CHATS_STORE, "readwrite");
    tx.objectStore(CHATS_STORE).put(toLocalChatRecord(chat));
    await transactionDone(tx);
  } catch {
    // Gracefully ignore IndexedDB errors
  }
}

export async function deleteLocalChat(chatId: string): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;

    const tx = db.transaction([CHATS_STORE, MESSAGES_STORE], "readwrite");
    tx.objectStore(CHATS_STORE).delete(chatId);
    tx.objectStore(MESSAGES_STORE).delete(chatId);
    await transactionDone(tx);
  } catch {
    // Gracefully ignore IndexedDB errors
  }
}

export async function loadLocalMessages(
  chatId: string
): Promise<UIMessage[] | null> {
  try {
    const db = await openDb();
    if (!db) return null;

    const tx = db.transaction(MESSAGES_STORE, "readonly");
    const record = await requestToPromise<LocalMessagesRecord | undefined>(
      tx.objectStore(MESSAGES_STORE).get(chatId)
    );
    return record ? record.messages : null;
  } catch {
    return null;
  }
}

export async function saveLocalMessages(
  chatId: string,
  messages: UIMessage[]
): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;

    const tx = db.transaction(MESSAGES_STORE, "readwrite");
    const record: LocalMessagesRecord = {
      chatId,
      messages,
      updatedAt: Date.now(),
    };
    tx.objectStore(MESSAGES_STORE).put(record);
    await transactionDone(tx);
  } catch {
    // Gracefully ignore IndexedDB errors
  }
}
