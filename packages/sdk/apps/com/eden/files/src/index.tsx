import { PageStorage } from "@edenapp/solid-kit/page-storage";
import { render } from "solid-js/web";
import App from "./App";
import "@edenapp/files-core/styles.css";
import "./styles.css";

const root = document.getElementById("root");

if (root) {
  render(
    () => (
      <PageStorage>
        <App />
      </PageStorage>
    ),
    root,
  );
}
