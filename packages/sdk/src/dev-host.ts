import { createEden } from "./host";

const dataDirectory = process.env.EDEN_DEV_DATA_DIRECTORY ?? ".eden-dev";
const stateDirectory =
  process.env.EDEN_DEV_HOT_RELOAD_DIRECTORY ?? ".eden-hot-reload";
const seedPath = process.env.EDEN_DEV_SEED_PATH;

createEden({
  development: true,
  tiling: {
    mode: "smart",
    gap: 8,
    padding: 8,
    minTileWidth: 600,
    minTileHeight: 400,
  },
  dataDirectory,
  seedPath,
  window: {
    title: "Eden SDK Dev Host",
  },
  hotReload: {
    enabled: true,
    stateDirectory,
  },
  appearance: {
    themes: [
      {
        id: "dev-pink",
        name: "Pink",
        colorScheme: "light",
        colors: {
          "bg-primary": "#faf5f7",
          "bg-secondary": "#ffeef5",
          "bg-glass-strong": "rgba(255, 240, 245, 0.8)",
          "surface-secondary": "#faf5f7",
          "surface-tertiary": "#f5eef1",
          "surface-hover": "rgba(214, 51, 108, 0.08)",
          "surface-active": "rgba(214, 51, 108, 0.14)",
          "accent-primary": "#c2255c",
          "accent-primary-hover": "#a61e4d",
          "accent-primary-active": "#9c1b4a",
          "accent-blue": "rgb(194, 37, 92)",
          "accent-blue-dark": "rgb(166, 30, 77)",
          "accent-purple": "#b83280",
          "accent-purple-light": "#a8307a",
          info: "#a8325e",
          "border-light": "rgba(255, 182, 193, 0.2)",
          "border-medium": "rgba(255, 182, 193, 0.3)",
          "border-separator": "rgba(255, 182, 193, 0.25)",
        },
      },
    ],
  },
  coreApps: ["com.eden.eveshell", "com.eden.toaster", "com.eden.context-menu"],
  restrictedApps: ["com.eden.login", "com.eden.users"],
});
