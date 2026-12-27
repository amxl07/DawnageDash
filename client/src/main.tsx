import { createRoot } from "react-dom/client";
import App from "./App";
import { watchForErrors } from "./lib/problems";
import "./index.css";

watchForErrors(window);

createRoot(document.getElementById("root")!).render(<App />);
