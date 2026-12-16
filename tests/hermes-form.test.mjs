import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import { filePath } from "../server/io/drop";
import { agent, harness, read, submit } from "./registry-harness";

// React Native ships a runnable Hermes interpreter on macOS. Node alone cannot
// reproduce the last-row capture in a client bundle evaluated from a string.
it.runIf(process.platform === "darwin")("preserves each row when Hermes evaluates the form bundle", async () => {
  const { build } = await import("vite");
  const result = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      target: "es2020", write: false, minify: false,
      lib: { entry: "client/form-state.ts", name: "Form", formats: ["iife"] },
    },
  });
  const chunk = Array.isArray(result) && result[0]?.output[0];
  if (!chunk || chunk.type !== "chunk") throw new Error("Missing form bundle");
  const hermes = join(process.cwd(), "node_modules/react-native/sdks/hermesc/osx-bin/hermes");
  const fields = [{ key: "FIRST", kind: "text" }, { key: "SECOND", kind: "text" }];
  const input = chunk.code + `
    const form = Form.formFromView(${JSON.stringify({ fields })});
    form.rows[0].value.text = "sample-first";
    form.rows[1].value.text = "sample-second";
    print(JSON.stringify(Form.checkForm(key => key, form).entries));
  `;
  const output = execFileSync(hermes, ["-"], { input, encoding: "utf8" });
  const { registry, dropRoot } = harness();
  const { requestId } = await registry.create(agent(), { fields });
  try {
    expect(await submit(registry, requestId, JSON.parse(output))).toEqual({ ok: true, state: "delivered" });
    expect(read(filePath(dropRoot, requestId, "FIRST"))).toBe("sample-first");
    expect(read(filePath(dropRoot, requestId, "SECOND"))).toBe("sample-second");
  } finally {
    await registry.shutdown();
  }
});
