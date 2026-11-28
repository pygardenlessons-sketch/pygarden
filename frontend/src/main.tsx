import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { initAccount } from "./game/account.ts";
import "./styles.css";

// Перевірити, чи гравець уже увійшов (і завантажити його прогрес)
void initAccount();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
