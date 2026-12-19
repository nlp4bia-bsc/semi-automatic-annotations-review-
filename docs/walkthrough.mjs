import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const tmp = mkdtempSync(tmpdir() + "/dt4h-guide-"),
  port = process.env.TEST_PORT || "5089",
  url = "http://127.0.0.1:" + port;
const dir = ".deps/shots";
mkdirSync(dir, { recursive: true });
const server = spawn("bash", ["start.sh"], {
  cwd: process.env.DEMO_DIR || ".",
  env: { ...process.env, REVIEW_DB: tmp + "/guide.sqlite", REVIEW_PORT: port },
});
server.stderr.on("data", (s) => {
  if (!s.toString().includes("HTTP/")) console.error(s.toString());
});
let b;
try {
  b = await chromium.launch();
  const p = await b.newPage({
    viewport: { width: 1440, height: 1030 },
    deviceScaleFactor: 1.55,
  });
  p.setDefaultTimeout(5200);
  const errors = [];
  p.on("dialog", async (d) => {
    if (
      d.type() !== "confirm" &&
      !["Actualizada", "Solicitud pendiente"].includes(d.message())
    )
      errors.push(d.message());
    await d.accept();
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (r) => assert(r.url().startsWith(url)));
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const wait = async (op, act) => {
    const [r] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/" + op)),
      act(),
    ]);
    assert(r.ok(), op + " " + r.status());
    await p.waitForTimeout(140);
  };
  const shot = async (name, selector) => {
    await p.mouse.move(1, 1);
    await p.waitForTimeout(250);
    await p.locator(selector).screenshot({ path: dir + "/" + name + ".png" });
  };
  const login = async (name, pw, reg = false) => {
    await p.getByLabel("Usuario", { exact: true }).fill(name);
    await p.getByLabel("Contraseña", { exact: true }).fill(pw);
    await wait(reg ? "register" : "login", () =>
      click(reg ? "Registrarse" : "Entrar"),
    );
  };
  for (let i = 0; i < 1200; i++) {
    if (await fetch(url).catch(() => false)) break;
    await p.waitForTimeout(150);
  }
  await p.goto(url);
  const pdf = await p.request.get(url + "/DT4H-Guide.pdf");
  assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");
  await shot("login", ".login");
  const pwd = randomUUID(),
    admin = randomUUID();
  await login("reviewer01", pwd, true);
  await login("admin", "admin");
  await p.getByLabel("Actual", { exact: true }).fill("admin");
  await p.getByLabel("Nueva", { exact: true }).fill(admin);
  await wait("password", () => click("Actualizar"));
  await shot("accounts", ".home>div");
  await wait("account", () => click("Aprobar"));
  await click("Usar ejemplo");
  await wait("preview", () => click("Vista previa"));
  await shot("wizard", ".wizard");
  await wait("create", () => click("Confirmar importación"));
  await p.getByText("Asignaciones y auditoría", { exact: true }).click();
  await wait("assign", () => p.locator("input[type=checkbox]").click());
  assert(await p.locator("input[type=checkbox]").isChecked());
  await shot("assign", ".projects");
  await click("Salir · admin");
  await login("reviewer01", pwd);
  const project = () =>
    p.getByRole("button", { name: /Proyecto sintético/ }).click();
  const open = (i) =>
    wait("open", () =>
      p.getByRole("button", { name: new RegExp("Nota " + i) }).click(),
    );
  await project();
  await open(1);
  await shot("review", ".workspace");
  await shot("fields", ".inspect fieldset section:nth-child(2)");
  for (let i = 1; i <= 3; i++) {
    await p
      .getByRole("button", { name: new RegExp("^" + i + " · Síntoma") })
      .click();
    for (let n = 0; n < 3; n++)
      await wait("edit", () => btn("✓ Confirmar").nth(n).click());
  }
  await wait("edit", () => click("Enviar revisión"));
  await open(2);
  await wait("edit", () => click("Revisado sin entidades"));
  await click("Salir · reviewer01");
  await login("admin", admin);
  await project();
  for (let n = 0; n < 2; n++) {
    await wait("open", () => btn("Adjudicar").first().click());
    await wait("edit", () => click("Fijar referencia"));
  }
  await click("Proyectos");
  await p.getByText("Exportar anotaciones", { exact: true }).click();
  await shot("exports", ".sensitive");
  async function download(button, file) {
    const [d] = await Promise.all([p.waitForEvent("download"), click(button)]);
    assert(d.suggestedFilename().endsWith(file.split(".").pop()));
    await d.saveAs(dir + "/" + file);
  }
  await download("BRAT · TXT + ANN", "final.zip");
  await download("Parquet · ner_lab", "final.parquet");
  await click("Panel");
  await shot("stats", ".exportbox");
  await download("Estadísticas para publicación", "stats.json");
  const data = readFileSync(dir + "/stats.json", "utf8");
  for (const marker of [
    "admin",
    "reviewer01",
    "Proyecto sintético",
    "Síntoma",
    "fiebre",
    "tos.",
    "demo-1",
    "local_legend",
  ])
    assert(!data.includes(marker), marker);
  assert.equal(JSON.parse(data).evaluation.strict.tp, 3);
  assert.deepEqual(errors, []);
  console.log("Guide flow and three downloads OK");
} finally {
  await b?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
