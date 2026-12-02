import type {
  RuntimeAppManifest,
  SettingsCategory,
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
  SettingsPanelDefinition,
  SettingsPanelError,
  SettingsPanelLocalizedText,
  SettingsPanelProviderContext,
  SettingsPanelRegistration,
  SettingsPanelRegistrationOptions,
  SettingsPanelResponse,
  SettingsPanelSummary,
  SettingsPanelValue,
  SettingsPanelView,
  UserGrantOption,
  UserProfile,
} from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as v from "valibot";
import type { SettingsPanelFile } from "../../../api/settings";
import { PackageCatalog } from "../../../applications/packages/catalog";
import { SessionContext } from "../../../desktop/session/context";
import { log } from "../../../platform/logging/logger";
import { asError } from "../../effects/io";
import type { Event } from "../../events/event";
import { ExecutionContext } from "../../execution/context";
import { Settings } from "../service";
import {
  actionAuthorization,
  applyActionAuthorization,
  canOpenPanel,
  collectPanelGrantOptions,
  hasUserGrant,
} from "./authorization";
import {
  SettingsPanelActionFailure,
  SettingsPanelRegistrationError,
  SettingsPanelViewValidationError,
} from "./errors";
import type { SettingsPanelFileResolver } from "./file-input";
import {
  createGeneratedSettingsPanel,
  type GeneratedPanelOwner,
} from "./generated";
import {
  PanelRegistry,
  releaseFileWork,
  type SettingsPanelEvents,
} from "./registry";
import { cloneRendererValue } from "./serialization";
import type {
  InternalSettingsPanelProvider,
  PanelRenderer,
  SettingsPanelRecord,
} from "./types";
import { cloneAndValidatePanelActionInvocation } from "./validation/actions";
import {
  cloneAndValidatePanelDefinition,
  validatePanelProvider,
} from "./validation/definition";
import { localized } from "./validation/primitives";
import { cloneAndValidatePanelView } from "./validation/view";

export interface SettingsPanels {
  registerPanel: (
    definition: SettingsPanelDefinition,
    provider: InternalSettingsPanelProvider,
    options?: SettingsPanelRegistrationOptions,
  ) => SettingsPanelRegistration;
  registerBuiltinPanel: (
    definition: SettingsPanelDefinition,
    provider: InternalSettingsPanelProvider,
    renderer?: PanelRenderer,
  ) => SettingsPanelRegistration;
  synchronizeManifestPanels: () => void;
  registerGeneratedBuiltinCategory: (category: SettingsCategory) => void;
  listPanels: () => Effect.Effect<SettingsPanelSummary[]>;
  loadPanel: (panelId: string) => Effect.Effect<SettingsPanelResponse>;
  /** `resolveFile` resolves the file sent with an action that declares one. */
  invokeAction: (
    panelId: string,
    actionId: string,
    invocation: SettingsPanelActionInvocation,
    resolveFile?: SettingsPanelFileResolver,
  ) => Effect.Effect<SettingsPanelActionResponse>;
  listGrantOptions: () => UserGrantOption[];
  dispose: () => void;
  changed: Event<SettingsPanelEvents["panels-changed"]>;
  synchronizeManifestPanel: (manifest: RuntimeAppManifest) => void;
  removeManifestPanel: (appId: string) => void;
  invalidate: (
    reason: SettingsPanelEvents["panels-changed"]["reason"],
    panelId?: string,
  ) => void;
}

export const SettingsPanels = Context.Service<
  "eden/SettingsPanels",
  SettingsPanels
>("eden/SettingsPanels");

export const SettingsPanelsLive = Layer.effect(
  SettingsPanels,
  Effect.gen(function* () {
    const settings = yield* Settings;
    const packageCatalog = yield* PackageCatalog;
    const sessionContext = yield* SessionContext;
    const executionContext = yield* ExecutionContext;
    const registry = yield* PanelRegistry;
    const { panels, changed, registerPanel, register } = registry;

    function registerBuiltinPanel(
      definition: SettingsPanelDefinition,
      provider: InternalSettingsPanelProvider,
      renderer: PanelRenderer = "generic",
    ): SettingsPanelRegistration {
      const copied = cloneAndValidatePanelDefinition(definition);
      validatePanelProvider(copied, provider);
      if (!definition.id.startsWith("eden.")) {
        throw new SettingsPanelRegistrationError({
          panelId: definition.id,
          message: "Built-in panel IDs must begin with eden.",
        });
      }
      if (renderer !== "generic" && !definition.grant?.trim()) {
        throw new SettingsPanelRegistrationError({
          panelId: definition.id,
          message: "Custom settings panels require a panel grant",
        });
      }
      return register(copied, provider, "eden", renderer);
    }

    function synchronizeManifestPanels(): void {
      const liveIds = new Set<string>();
      for (const manifest of packageCatalog.allApps()) {
        if (!manifest.settings?.length) continue;
        liveIds.add(manifest.id);
        synchronizeManifestPanel(manifest);
      }

      for (const record of panels.values()) {
        if (
          record.source === "application" &&
          record.ownerAppId &&
          !liveIds.has(record.ownerAppId)
        ) {
          deletePanelTree(record.definition.id);
        }
      }
    }
    function registerGeneratedBuiltinCategory(
      category: SettingsCategory,
    ): void {
      if (category.view) {
        throw new SettingsPanelRegistrationError({
          panelId: `eden.${category.id}`,
          message: `Custom settings category "${category.id}" requires a trusted provider`,
        });
      }
      const panelId = `eden.${category.id}`;
      if (panels.has(panelId)) return;
      registerGeneratedPanel(
        panelId,
        {
          id: "com.eden",
          name: category.name,
          description: category.description,
          icon: category.icon,
          settings: [category],
        },
        "eden",
      );
    }
    const listPanels = Effect.fn(function* (): Effect.fn.Return<
      SettingsPanelSummary[]
    > {
      const snapshot = activeSnapshot();
      if (!snapshot) return [];

      const summaries: SettingsPanelSummary[] = [];
      for (const record of panels.values()) {
        if (!canOpen(record, snapshot.user)) continue;

        let icon = record.definition.icon;
        if (record.source === "application" && record.ownerAppId) {
          icon = yield* packageCatalog.getIcon(record.ownerAppId);
          if (!sameSession(snapshot)) return [];
        }
        summaries.push(
          cloneRendererValue({
            id: record.definition.id,
            parentId: record.definition.parentId,
            title: record.definition.title,
            description: record.definition.description,
            icon,
            source: record.source,
          }),
        );
      }
      return summaries;
    });
    const loadPanel = Effect.fn(function* (
      panelId: string,
    ): Effect.fn.Return<SettingsPanelResponse> {
      const snapshot = activeSnapshot();
      if (!snapshot) return { error: authorizationError() };
      const record = panels.get(panelId);
      if (!record) return { error: notFoundError() };
      if (!canOpen(record, snapshot.user))
        return { error: authorizationError() };
      const current = recheck(record, snapshot);
      if (!current) return { error: sessionChangedError() };
      return yield* Effect.gen(function* () {
        const loaded = yield* executionContext.provide(
          record.provider.load(providerContext(record, current)),
          { principal: { kind: "user", profile: current.user } },
        );
        return yield* Effect.try({
          try: () => {
            if (!recheck(record, snapshot)) {
              return { error: sessionChangedError() };
            }
            const actions = actionAuthorization(record, current.user);
            const metadata = {
              id: record.definition.id,
              parentId: record.definition.parentId,
              title: record.definition.title,
              description: record.definition.description,
              icon: record.definition.icon,
              banner: record.definition.banner,
              source: record.source,
              actions,
            };
            if (record.renderer === "generic") {
              const view = cloneAndValidatePanelView(
                record.definition,
                loaded as SettingsPanelView,
              );
              const access = new Map(
                actions.map((action) => [action.id, action.authorized]),
              );
              return {
                panel: cloneRendererValue({
                  ...metadata,
                  renderer: "generic" as const,
                  view: applyActionAuthorization(view, access),
                }),
              };
            }
            const custom = cloneRendererValue(
              loaded as { data?: SettingsPanelValue },
            );
            return {
              panel: cloneRendererValue({
                ...metadata,
                renderer: record.renderer,
                data: custom.data,
              }),
            };
          },
          catch: asError,
        });
      }).pipe(
        Effect.catch((error) =>
          Effect.sync((): SettingsPanelResponse => {
            if (error instanceof SettingsPanelViewValidationError) {
              return {
                error: {
                  code: "load_failed",
                  message: `The settings panel returned an invalid view at ${error.path}.`,
                  fields: { [error.path]: "This view value is invalid." },
                },
              };
            }
            log.warn(`Settings panel "${panelId}" loader failed`);
            return {
              error: {
                code: "load_failed",
                message: "The settings panel could not be loaded.",
              },
            };
          }),
        ),
      );
    });
    const invokeAction = Effect.fn(function* (
      panelId: string,
      actionId: string,
      invocation: SettingsPanelActionInvocation,
      resolveFile?: SettingsPanelFileResolver,
    ): Effect.fn.Return<SettingsPanelActionResponse> {
      const snapshot = activeSnapshot();
      if (!snapshot) return { success: false, error: authorizationError() };
      const record = panels.get(panelId);
      if (!record) return { success: false, error: notFoundError() };
      if (!canOpen(record, snapshot.user)) {
        return { success: false, error: authorizationError() };
      }
      const action = record.definition.actions?.find(
        (candidate) => candidate.id === actionId,
      );
      const handler = record.provider.actions?.[actionId];
      if (!action || !handler) {
        return {
          success: false,
          error: {
            code: "not_found",
            message: "The requested settings action does not exist.",
          },
        };
      }
      if (action.grant && !hasUserGrant(snapshot.user, action.grant)) {
        return { success: false, error: authorizationError() };
      }
      const validated = cloneAndValidatePanelActionInvocation(
        invocation,
        action,
      );
      const failures = validated.failures;
      if (failures.length > 0) {
        return {
          success: false,
          error: {
            code: "validation",
            message: "The settings action input is invalid.",
            fields: Object.fromEntries(
              failures.map(({ path, message }) => [path, message]),
            ),
          },
        };
      }
      const { file: _location, ...input } = validated.invocation;
      const run = (file?: SettingsPanelFile) =>
        Effect.gen(function* (): Effect.fn.Return<SettingsPanelActionResponse> {
          const current = recheck(record, snapshot);
          if (!current) {
            return { success: false, error: sessionChangedError() };
          }
          if (action.grant && !hasUserGrant(current.user, action.grant)) {
            return { success: false, error: authorizationError() };
          }
          return yield* Effect.gen(function* () {
            yield* executionContext.provide(
              handler(
                { ...input, ...(file && { file }) },
                providerContext(record, current),
              ),
              { principal: { kind: "user", profile: current.user } },
            );
            // A completed action stays completed even if the session changed meanwhile.
            return { success: true };
          }).pipe(
            Effect.catch((error) =>
              Effect.sync((): SettingsPanelActionResponse => {
                const failure = operatorFailure(error);
                // Action input is deliberately never included in diagnostics.
                // Operator text from the provider is safe to log.
                log.warn(
                  `Settings panel "${panelId}" action "${actionId}" failed${failure.log ? `: ${failure.log}` : ""}`,
                );
                return {
                  success: false,
                  error: {
                    code: "action_failed",
                    message: failure.message,
                    ...(failure.detail === undefined
                      ? {}
                      : { detail: failure.detail }),
                  },
                };
              }),
            ),
          );
        });
      const location = validated.invocation.file;
      if (!action.file || !location) return yield* run();
      // Only the client command supplies a resolver.
      if (!resolveFile)
        return {
          success: false,
          error: { code: "action_failed", message: operatorFailure(0).message },
        };
      const file = yield* Effect.result(
        resolveFile(location, action.file, snapshot.user, record.fileWork),
      );
      if (file._tag === "Failure") {
        // The reason never includes the path.
        log.warn(
          `Settings panel "${panelId}" action "${actionId}" rejected its file: ${file.failure.message}`,
        );
        return {
          success: false,
          error: {
            code: "validation",
            message: "The settings action input is invalid.",
            fields: { file: "This file cannot be used." },
          },
        };
      }
      return yield* run(file.success);
    });
    function listGrantOptions(): UserGrantOption[] {
      return collectPanelGrantOptions(panels.values());
    }
    function synchronizeManifestPanel(manifest: RuntimeAppManifest): void {
      removeManifestPanel(manifest.id);
      if (!manifest.settings?.length) return;
      try {
        registerGeneratedPanel(`app.${manifest.id}`, manifest, "application");
      } catch (error) {
        log.warn(
          `Skipping invalid settings panel for app "${manifest.id}": ${errorMessage(error)}`,
        );
      }
    }
    function removeManifestPanel(appId: string): void {
      deletePanelTree(`app.${appId}`);
    }
    function deletePanelTree(panelId: string): void {
      for (const record of Array.from(panels.values())) {
        if (record.definition.parentId === panelId) {
          deletePanelTree(record.definition.id);
        }
      }
      const record = panels.get(panelId);
      panels.delete(panelId);
      if (record) releaseFileWork(record);
    }
    function registerGeneratedPanel(
      panelId: string,
      owner: GeneratedPanelOwner,
      source: "eden" | "application",
    ): void {
      const generated = createGeneratedSettingsPanel(
        panelId,
        owner,
        source,
        settings,
        hasUserGrant,
      );
      const definition = cloneAndValidatePanelDefinition(generated.definition);
      validatePanelProvider(definition, generated.provider);
      register(
        definition,
        generated.provider,
        source,
        "generic",
        generated.ownerAppId,
        generated.settings,
      );
    }
    function activeSnapshot():
      | { sessionId: string; user: UserProfile }
      | undefined {
      const user = sessionContext.getCurrentUser();
      if (!user) return undefined;
      return { sessionId: sessionContext.getSessionId(), user };
    }
    function sameSession(snapshot: {
      sessionId: string;
      user: UserProfile;
    }): boolean {
      const current = sessionContext.getCurrentUser();
      return (
        sessionContext.getSessionId() === snapshot.sessionId &&
        current?.username === snapshot.user.username &&
        current.role === snapshot.user.role &&
        current.updatedAt === snapshot.user.updatedAt &&
        current.grants.length === snapshot.user.grants.length &&
        current.grants.every(
          (grant, index) => grant === snapshot.user.grants[index],
        )
      );
    }
    function recheck(
      record: SettingsPanelRecord,
      snapshot: { sessionId: string; user: UserProfile },
    ): { sessionId: string; user: UserProfile } | undefined {
      if (panels.get(record.definition.id)?.token !== record.token) {
        return undefined;
      }
      if (!sameSession(snapshot)) return undefined;
      const user = sessionContext.getCurrentUser();
      if (!user || !canOpen(record, user)) return undefined;
      return { sessionId: snapshot.sessionId, user };
    }
    function providerContext(
      record: SettingsPanelRecord,
      snapshot: { sessionId: string; user: UserProfile },
    ): SettingsPanelProviderContext {
      return {
        panelId: record.definition.id,
        sessionId: snapshot.sessionId,
        user: snapshot.user,
        hasGrant: (grant) => hasUserGrant(snapshot.user, grant),
      };
    }
    function ancestors(
      record: SettingsPanelRecord,
    ): SettingsPanelRecord[] | undefined {
      const ancestors: SettingsPanelRecord[] = [];
      let parentId = record.definition.parentId;
      while (parentId) {
        const parent = panels.get(parentId);
        if (!parent) return undefined;
        ancestors.push(parent);
        parentId = parent.definition.parentId;
      }
      return ancestors;
    }
    function canOpen(record: SettingsPanelRecord, user: UserProfile): boolean {
      const parents = ancestors(record);
      return !!parents && canOpenPanel(record, user, parents);
    }
    function authorizationError(): SettingsPanelError {
      return {
        code: "authorization",
        message: "You are not authorized to access this settings panel.",
      };
    }
    function notFoundError(): SettingsPanelError {
      return {
        code: "not_found",
        message: "The requested settings panel does not exist.",
      };
    }
    function sessionChangedError(): SettingsPanelError {
      return {
        code: "session_changed",
        message: "The active session changed. Reload the settings panel.",
      };
    }
    // Only a provider's explicit failure reaches the operator. Other error
    // messages can hold internal details and are not localized.
    // The parsed copies are plain values, whatever the provider passed.
    function operatorFailure(error: unknown): {
      log?: string;
      message: SettingsPanelLocalizedText;
      detail?: SettingsPanelLocalizedText;
    } {
      const generic = {
        message: { en: "Operation failed", pl: "Operacja nie powiodła się" },
      };
      if (!(error instanceof SettingsPanelActionFailure)) return generic;
      const message = v.safeParse(localized, error.localizedMessage);
      if (!message.success) return generic;
      const detail = v.safeParse(localized, error.detail);
      return {
        log: error.message,
        message: message.output,
        detail: detail.success ? detail.output : undefined,
      };
    }
    function errorMessage(error: unknown): string {
      return error instanceof Error ? error.message : "Unknown error";
    }
    return {
      registerPanel,
      registerBuiltinPanel,
      synchronizeManifestPanels,
      registerGeneratedBuiltinCategory,
      listPanels,
      loadPanel,
      invokeAction,
      listGrantOptions,
      dispose: registry.dispose,
      changed,
      synchronizeManifestPanel,
      removeManifestPanel,
      invalidate: (
        reason: SettingsPanelEvents["panels-changed"]["reason"],
        panelId?: string,
      ) => changed.emit({ reason, panelId }),
    };
  }),
);
