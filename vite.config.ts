import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Ein einzelnes HTML-File, damit der Prototyp überall als eine Datei läuft.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { target: "es2020" },
});
