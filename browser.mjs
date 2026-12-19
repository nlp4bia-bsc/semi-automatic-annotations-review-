import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const tmp = mkdtempSync(tmpdir() + "/dt4h-");
const port = process.env.TEST_PORT || "5087";
const url = "http://127.0.0.1:" + port;
const server = spawn(".py/bin/python", ["app.py", "--demo"], {
  env: { ...process.env, REVIEW_DB: tmp + "/test.sqlite", REVIEW_PORT: port },
  stdio: ["ignore", "ignore", "pipe"],
});
server.stderr.on("data", (s) => {
  if (!s.toString().includes("HTTP/")) console.log(s.toString());
});
let b;
try {
  b = await chromium.launch();
  const p = await b.newPage();
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("dialog", async (d) => {
    if (d.type() !== "confirm") {
      errors.push(d.message());
      console.error(d.message());
    }
    await d.accept();
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (r) => assert(r.url().startsWith(url)));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const wait = async (action, op = "edit") => {
    const [r] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/" + op)),
      action(),
    ]);
    assert(r.ok(), await r.text());
    await p.waitForTimeout(70);
  };
  for (let i = 0; i < 80; i++) {
    if (await fetch(url).catch(() => false)) break;
    await p.waitForTimeout(150);
  }
  await p.goto(url);
  assert.equal(await p.locator("html").getAttribute("lang"), "en");
  await p.locator(".language").selectOption("es");
  await p.getByLabel("Usuario").fill("admin");
  await p.getByLabel("Contraseña", { exact: true }).fill("admin");
  await click("Entrar");
  await p
    .locator("input[type=file]")
    .setInputFiles([
      "fixtures/nota.txt",
      "fixtures/vacia.txt",
      "fixtures/modelo.tsv",
    ]);
  assert.equal(
    await p.locator(".wizard select, .wizard details, .projects").count(),
    0,
  );
  await p.getByLabel("Nombre del proyecto").fill("Proyecto sintético");
  await click("Vista previa");
  await click("Confirmar importación");
  const project = () =>
    p.getByRole("button", { name: /Proyecto sintético/ }).click();
  await wait(project, "open");
  assert.deepEqual(
    await p.getByLabel("Etiqueta nueva").locator("option").allTextContents(),
    ["Síntoma", "+ Otra…"],
  );
  await wait(
    () =>
      p.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: true,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
        delete document.hidden;
      }),
    "pause",
  );
  await wait(() => click("Reanudar"), "open");
  await button("Reanudar").waitFor({ timeout: 68000 });
  await wait(() => click("Reanudar"), "open");
  const note = p.locator(".note");
  const key = (k) => wait(() => note.press(k));
  await key("Control+a");
  await note.press("ArrowRight");
  await key("v");
  await note.press("ArrowRight");
  await key("x");
  const choose = (k, v) =>
    wait(() => p.getByLabel(k, { exact: true }).selectOption(v));
  await choose("Incertidumbre", "no");
  await note.press("ArrowDown");
  await note.press("ArrowLeft");
  await note.press("ArrowLeft");
  const select = async (s) => {
    await note.evaluate((n, s) => {
      const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      const r = new Range();
      let a = n.textContent.indexOf(s),
        b = a + s.length,
        t;
      while ((t = walker.nextNode())) {
        if (a >= 0 && a < t.length) r.setStart(t, a);
        if (b <= t.length) {
          r.setEnd(t, b);
          break;
        }
        a -= t.length;
        b -= t.length;
      }
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      n.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    }, s);
    await p.waitForTimeout(100);
  };
  await p.getByLabel("Etiqueta", { exact: true }).selectOption("");
  await p.getByLabel("Etiqueta de sustitución").fill("Hallazgo");
  await wait(() => click("Aplicar"));
  assert.equal(
    await p.getByLabel("Etiqueta", { exact: true }).inputValue(),
    "Hallazgo",
  );
  await wait(() => click("Deshacer"));
  await select("Evolución:\n🙂");
  await p.getByLabel("Etiqueta nueva").selectOption("");
  await p.getByLabel("Nombre de etiqueta").fill("Sección");
  await wait(() => click("Añadir"));
  await p.getByLabel("Etiqueta nueva").selectOption("Síntoma");
  assert((await p.locator(".inspect h3").innerText()).includes("[0, 12)"));
  await wait(() => click("Deshacer"));
  await p.getByRole("button", { name: /2 · Síntoma/ }).click();
  await select("ni tos");
  await wait(() => click("Ajustar límites"));
  await choose("Negación", "yes");
  await choose("Incertidumbre", "ND");
  await select("Dolor");
  await wait(() => click("Añadir"));
  await choose("Negación", "no");
  await choose("Incertidumbre", "no");
  await p.getByRole("button", { name: /3 · Síntoma/ }).click();
  await key("Control+d");
  await wait(() => click("Deshacer"));
  await p.getByRole("button", { name: /3 · Síntoma/ }).click();
  await key("x");
  const input = p.getByPlaceholder("Motivo opcional");
  await input.fill("prueba");
  await input.press("Control+a");
  assert.equal(
    await input.evaluate((e) => e.selectionEnd - e.selectionStart),
    6,
  );
  await p.reload();
  await wait(project, "open");
  assert.equal(await p.locator(".reader button.on").count(), 1);
  for (let i = 0; i < 10; i++) await click("+");
  for (const width of [1440, 1920, 768, 375]) {
    await p.setViewportSize({ width, height: 900 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert(
      await note.evaluate(
        (n) =>
          n.scrollWidth <= n.clientWidth &&
          getComputedStyle(n).fontSize === "38px",
      ),
    );
  }
  await p.setViewportSize({ width: 1440, height: 960 });
  await wait(() => click("Enviar revisión"));
  await wait(() => click("Revisar mi envío"), "open");
  await wait(() => click("Fijar referencia"));
  await click("Proyectos");
  await click("Panel");
  console.log(await p.locator("tbody tr").first().innerText());
  assert.equal(
    await p.locator("tbody tr").first().locator("td").nth(3).innerText(),
    "0.3333",
  );
  const study = p.locator(".study");
  await study.getByText("Cambios netos de campo").waitFor();
  // Initial, final, modified, unchanged, added, removed, type, bounds, fields.
  assert.deepEqual(
    (
      await study.locator("tbody tr").first().locator("td").allInnerTexts()
    ).slice(1, 10),
    ["3", "3", "1", "1", "1", "1", "0", "1", "3"],
  );
  await study.locator("select").selectOption("adjudicated");
  assert.equal(
    await study.locator("tbody tr").first().locator("td").nth(3).innerText(),
    "0",
  );
  await p.setViewportSize({ width: 375, height: 900 });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log("Chromium OK");
} finally {
  await b?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
