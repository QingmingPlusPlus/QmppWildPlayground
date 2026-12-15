import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/tokens.css";
import "./styles/app.css";
import App from "./App";
import { loadPersistedAppState } from "./settings/persistence";
import {
  applySettingsToDocument,
  resolveEffectiveTheme,
} from "./settings/settings";

async function bootstrap() {
  const initialState = await loadPersistedAppState();
  applySettingsToDocument(
    initialState.settings,
    resolveEffectiveTheme(initialState.settings.themeMode)
  );

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App initialState={initialState} />
    </React.StrictMode>
  );
}

void bootstrap();
