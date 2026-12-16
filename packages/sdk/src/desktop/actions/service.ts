import type { ActionInfo } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { PackageCatalog } from "../../applications/packages/catalog";

export interface Actions {
  /** Every action declared by an installed app, ordered by app ID, then manifest order. */
  list: () => Effect.Effect<ActionInfo[]>;
}

export const Actions = Context.Service<"eden/Actions", Actions>("eden/Actions");

export const ActionsLive = Layer.effect(
  Actions,
  Effect.gen(function* () {
    const catalog = yield* PackageCatalog;

    const list = Effect.fn(function* () {
      const apps = catalog
        .allApps()
        .filter((app) => app.actions?.length)
        .sort((left, right) =>
          left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
        );
      return yield* Effect.forEach(apps, (app) =>
        Effect.gen(function* () {
          const owner = {
            appId: app.id,
            name: app.name,
            icon: yield* catalog.getIcon(app.id),
          };
          return yield* Effect.forEach(app.actions ?? [], (action) =>
            Effect.gen(function* () {
              const info: ActionInfo = {
                id: `${app.id}/${action.id}`,
                owner,
                label: action.label,
                available: true,
              };
              if (action.description !== undefined)
                info.description = action.description;
              if (action.icon !== undefined) {
                const icon = yield* catalog.getImage(app.id, action.icon);
                if (icon !== undefined) info.icon = icon;
              }
              return info;
            }),
          );
        }),
      ).pipe(Effect.map((groups) => groups.flat()));
    });

    return { list } satisfies Actions;
  }),
);
