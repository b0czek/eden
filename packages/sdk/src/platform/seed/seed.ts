import { io } from "../filesystem/native-io";
import { log } from "../logging/logger";

/**
 * Seed Database
 *
 * Centralized seeding mechanism that writes seed configuration directly
 * to the database. This runs once at startup before services initialize.
 */

import * as path from "node:path";
import type { EdenSeedConfig, EdenUserConfig } from "@edenapp/types";
import * as Effect from "effect/Effect";
import { ensureDirectoryRestriction } from "../../core/user/directory-restriction";
import { defaultGrantsForRole } from "../../core/user/grants";
import { openKeyvSqlite } from "../storage/keyv-sqlite";

// Key constants matching the user storage schema
const USERS_SEED_VERSION_KEY = "_seed:users:version";
const USERS_INDEX_KEY = "users:index";
const DEFAULT_USER_KEY = "users:default";

/**
 * Seed the database from a seed config file (eden-seed.json)
 *
 * This should be called once during Eden startup, before any services
 * are initialized. After seeding, services simply read from the database.
 */
export const seedDatabase = Effect.fn(function* (
  systemDirectory: string,
  seedPath: string,
  homeDirectory: string,
) {
  const seedConfig = yield* io.readFile(seedPath, "utf-8").pipe(
    Effect.flatMap((content) =>
      Effect.try(() => JSON.parse(content) as EdenSeedConfig),
    ),
    Effect.catch(() => Effect.succeed(undefined)),
  );
  if (!seedConfig) {
    log.info(`No seed configuration found at ${seedPath}`);
    return;
  }
  const usersDb = yield* openKeyvSqlite({
    dbPath: path.join(systemDirectory, "users.db"),
    label: "user seed storage",
    closedMessage: "User seed storage closed",
  });
  const usersSeeded = Boolean(yield* usersDb.read(USERS_SEED_VERSION_KEY));
  const settings = yield* openNamespacedSeed(
    systemDirectory,
    SETTINGS_SECTION,
    seedConfig.settings,
  );
  const storage = yield* openNamespacedSeed(
    systemDirectory,
    STORAGE_SECTION,
    seedConfig.storage,
  );
  if (usersSeeded && !settings?.pending && !storage?.pending) {
    log.info("All sections already seeded, skipping");
    return;
  }
  log.info("Seeding database...");
  if (!usersSeeded) {
    if (seedConfig.users?.length)
      yield* seedUsers(usersDb, seedConfig.users, homeDirectory);
    if (seedConfig.defaultUsername) {
      yield* usersDb.write(DEFAULT_USER_KEY, seedConfig.defaultUsername);
      log.info(`Seeded default user: ${seedConfig.defaultUsername}`);
    }
    yield* usersDb.write(USERS_SEED_VERSION_KEY, "1");
  } else log.info("Users already seeded, skipping");
  if (settings) yield* seedNamespaced(SETTINGS_SECTION, settings);
  if (storage) yield* seedNamespaced(STORAGE_SECTION, storage);
  log.info("Seeding complete");
}, Effect.scoped);

type SeedConnection = Effect.Success<ReturnType<typeof openKeyvSqlite>>;

function getUserKey(username: string): string {
  return `user:${username}`;
}

const seedUsers = Effect.fn(function* (
  db: SeedConnection,
  users: EdenUserConfig[],
  homeDirectory: string,
) {
  const usernames: string[] = [];

  for (const user of users) {
    const existingUser = yield* db.read(getUserKey(user.username));
    if (existingUser) {
      log.info(`User "${user.username}" already exists, skipping`);
      continue;
    }

    const now = Date.now();
    const role = user.role ?? "standard";
    const directoryRestriction = yield* ensureDirectoryRestriction(
      homeDirectory,
      role,
      user.directoryRestriction,
    );
    const storedUser = {
      username: user.username,
      name: user.name,
      role,
      directoryRestriction,
      grants: user.grants ?? defaultGrantsForRole(role),
      createdAt: now,
      updatedAt: now,
      passwordHash: user.passwordHash,
      passwordSalt: user.passwordSalt,
    };

    yield* db.write(getUserKey(user.username), storedUser);
    usernames.push(user.username);
    log.info(`Seeded user: ${user.name} (${user.username})`);
  }

  // Update user index
  const existingIndex = yield* db.read(USERS_INDEX_KEY);
  const currentIds = Array.isArray(existingIndex) ? existingIndex : [];
  const mergedUsernames = [...new Set([...currentIds, ...usernames])];
  yield* db.write(USERS_INDEX_KEY, mergedUsernames);
});

/**
 * A seed section of `appId -> key -> string` entries written to one store as
 * `${appId}:${key}`. Its version key gates the whole section, so entries the
 * user later deletes are not restored on the next start.
 */
interface NamespacedSection {
  name: string;
  fileName: string;
  versionKey: string;
}

const SETTINGS_SECTION: NamespacedSection = {
  name: "settings",
  fileName: "settings.db",
  versionKey: "_seed:settings:version",
};

const STORAGE_SECTION: NamespacedSection = {
  name: "storage",
  fileName: "storage.db",
  versionKey: "_seed:storage:version",
};

type NamespacedEntries = Record<string, Record<string, string>>;

const openNamespacedSeed = Effect.fn(function* (
  systemDirectory: string,
  section: NamespacedSection,
  raw: unknown,
) {
  const entries = normalizeNamespacedEntries(raw);
  if (Object.keys(entries).length === 0) return undefined;
  const db = yield* openKeyvSqlite({
    dbPath: path.join(systemDirectory, section.fileName),
    label: `${section.name} seed storage`,
    closedMessage: `${section.name} seed storage closed`,
  });
  const pending = !(yield* db.read(section.versionKey));
  return { db, entries, pending };
});

function normalizeNamespacedEntries(raw: unknown): NamespacedEntries {
  const result: NamespacedEntries = {};
  if (!raw || typeof raw !== "object") return result;
  for (const [appId, appEntries] of Object.entries(raw)) {
    if (!appId || !appEntries || typeof appEntries !== "object") continue;
    const entries = Object.entries(appEntries).filter(
      ([key, value]) => key && value !== undefined && value !== null,
    );
    if (entries.length === 0) continue;
    result[appId] ??= {};
    for (const [key, value] of entries) result[appId][key] = String(value);
  }
  return result;
}

const seedNamespaced = Effect.fn(function* (
  section: NamespacedSection,
  {
    db,
    entries,
    pending,
  }: { db: SeedConnection; entries: NamespacedEntries; pending: boolean },
) {
  if (!pending) {
    log.info(`Seed section "${section.name}" already seeded, skipping`);
    return;
  }
  for (const [appId, appEntries] of Object.entries(entries)) {
    for (const [key, value] of Object.entries(appEntries)) {
      const namespacedKey = `${appId}:${key}`;
      const existing = yield* db.read(namespacedKey);
      if (existing !== undefined) {
        log.info(`${section.name} "${namespacedKey}" already exists, skipping`);
        continue;
      }
      yield* db.write(namespacedKey, value);
      log.info(`Seeded ${section.name}: ${namespacedKey}`);
    }
  }
  yield* db.write(section.versionKey, "1");
});
