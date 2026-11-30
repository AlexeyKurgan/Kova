import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import App from "./App";
import TitleBar from "./components/TitleBar";
import { ConfirmProvider } from "./components/ConfirmProvider";
import "./styles/tokens.css";
import "./styles/global.css";

const query = new URLSearchParams(window.location.search);
const legacy = query.get("legacy") === "1";
const root = ReactDOM.createRoot(document.getElementById("root")!);

async function boot() {
  if (legacy) {
    root.render(
      <React.StrictMode>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </React.StrictMode>,
    );
    return;
  }

  const [{ MantineProvider }, { homeTheme }, { default: HomePreview }] =
    await Promise.all([
      import("@mantine/core"),
      import("./home/theme"),
      import("./home/HomePreview"),
    ]);

  const initialTheme =
    window.localStorage.getItem("kova-theme") === "light" ? "light" : "dark";

  root.render(
    <React.StrictMode>
      <MantineProvider theme={homeTheme} defaultColorScheme={initialTheme}>
        <ConfirmProvider>
          <div className="kh-app-root">
            <TitleBar />
            <HomePreview />
          </div>
        </ConfirmProvider>
      </MantineProvider>
    </React.StrictMode>,
  );
}

void boot();
