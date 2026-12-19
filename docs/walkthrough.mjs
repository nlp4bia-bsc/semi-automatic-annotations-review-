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
      !["Password updated", "Your request is awaiting approval."].includes(
        d.message(),
      )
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
    await p.getByLabel("Username", { exact: true }).fill(name);
    await p.getByLabel("Password", { exact: true }).fill(pw);
    await wait(reg ? "register" : "login", () =>
      click(reg ? "Register" : "Sign in"),
    );
  };
  for (let i = 0; i < 1200; i++) {
    if (await fetch(url).catch(() => false)) break;
    await p.waitForTimeout(150);
  }
  await p.goto(url);
  for (const path of [
    "/DT4H-Guide.pdf",
    "/docs/DT4H-Guide.pdf",
    "/public/DT4H-Guide.pdf",
  ])
    assert.equal((await p.request.get(url + path)).status(), 404);
  assert.equal(await p.locator('a[href*=".pdf"]').count(), 0);
  assert.equal(await p.locator("html").getAttribute("lang"), "en");
  await shot("login", ".login");
  const pwd = randomUUID(),
    admin = randomUUID();
  await login("reviewer01", pwd, true);
  await login("admin", "admin");
  await p.locator(".wizard").waitFor();
  assert.equal(
    await p.locator(".projects, .wizard select, .wizard details").count(),
    0,
  );
  await click("My account");
  await p.getByLabel("Current", { exact: true }).fill("admin");
  await p.getByLabel("New", { exact: true }).fill(admin);
  await wait("password", () => click("Update"));
  await shot("accounts", ".home>div");
  await wait("account", () => click("Approve"));
  await click("Projects");
  await click("Use example");
  await wait("preview", () => click("Preview"));
  await shot("wizard", ".wizard");
  await wait("create", () => click("Confirm import"));
  assert.equal(await p.getByText("Blind · two reviewers").count(), 0);
  await p.getByText("Share project", { exact: true }).click();
  await p.locator(".sharing input").fill("reviewer01");
  await wait("assign", () => click("Share"));
  await btn("Revoke access").waitFor();
  await shot("assign", ".projects");
  await wait("logout", () => click("Sign out · admin"));
  await login("reviewer01", pwd);
  const project = () =>
    p.getByRole("button", { name: /Synthetic project/ }).click();
  await wait("open", project);
  const guest = p.locator(".comment").first();
  await guest.locator("summary").click();
  await guest.locator("textarea").fill("Guest only");
  await wait("edit", () => click("Save comment"));
  await wait("home", () => click("Projects"));
  await wait("logout", () => click("Sign out · reviewer01"));
  await login("admin", admin);
  await wait("open", project);
  assert.equal(await guest.locator("textarea").inputValue(), "");
  const comments = ["Check this mention", "Negated by the preceding word"];
  for (let i = 0; i < 2; i++) {
    const block = p.locator(".comment").nth(i);
    await block.locator("summary").click();
    await block.locator("textarea").fill(comments[i]);
    await wait("edit", () => click("Save comment"));
  }
  await p.reload();
  await wait("open", project);
  await p.locator(".language").selectOption("es");
  await p.getByText("Comentario · Negación", { exact: true }).click();
  assert.equal(
    await p.locator(".comment textarea").nth(1).inputValue(),
    comments[1],
  );
  await p.locator(".language").selectOption("en");
  await p.getByText("Comment · Negation", { exact: true }).click();
  await shot("review", ".workspace");
  await shot("fields", ".inspect fieldset section:nth-child(2)");
  for (let i = 1; i <= 3; i++) {
    await p
      .getByRole("button", { name: new RegExp("^" + i + " · Symptom") })
      .click();
    for (let n = 0; n < 3; n++)
      await wait("edit", () => btn("✓ Confirm").nth(n).click());
  }
  await wait("edit", () => click("Submit review"));
  await wait("home", () => click("Projects"));
  await wait("open", project);
  await btn("Reviewed without entities").waitFor();
  await wait("edit", () => click("Reviewed without entities"));
  await click("Projects");
  await project();
  for (let n = 0; n < 2; n++) {
    await wait("open", () => btn("Review my submission").first().click());
    if (n === 0) {
      await p.locator(".reader details").last().locator("summary").click();
      for (const comment of comments)
        await p.getByText(comment, { exact: true }).waitFor();
    }
    await wait("edit", () => click("Freeze reference"));
  }
  await click("Projects");
  await p.getByText("Export annotations", { exact: true }).click();
  await shot("exports", ".sensitive");
  async function download(button, file) {
    const [d] = await Promise.all([p.waitForEvent("download"), click(button)]);
    assert(d.suggestedFilename().endsWith(file.split(".").pop()));
    await d.saveAs(dir + "/" + file);
  }
  await download("BRAT · TXT + ANN", "final.zip");
  await download("Parquet · ner_lab", "final.parquet");
  await click("Dashboard");
  await shot("stats", ".exportbox");
  await download("Publication statistics", "stats.json");
  const data = readFileSync(dir + "/stats.json", "utf8");
  for (const marker of [
    "admin",
    "reviewer01",
    "Synthetic project",
    "Symptom",
    "fever",
    "cough.",
    "demo-1",
    "local_legend",
    ...comments,
  ])
    assert(!data.includes(marker), marker);
  assert.equal(JSON.parse(data).evaluation.strict.tp, 3);
  await p.getByLabel("Analysis group").selectOption("adjudication_draft");
  await p.getByText("No observations in this group.").waitFor();
  assert.deepEqual(errors, []);
  console.log("Guide flow and three downloads OK");
} finally {
  await b?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
