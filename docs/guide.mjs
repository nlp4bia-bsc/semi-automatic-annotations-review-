import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const pic = (name, alt) =>
  '<img alt="' +
  alt +
  '" src="data:image/png;base64,' +
  readFileSync(".deps/shots/" + name + ".png").toString("base64") +
  '">';
const step = (i, title, content) =>
  '<div class="step"><em>' +
  i +
  "</em><div><h3>" +
  title +
  "</h3>" +
  content +
  "</div></div>";
const page = (i, role, title, subtitle, body) =>
  `<section><header><svg width="35" height="35" viewBox="0 0 36 36"><rect width="36" height="36" rx="11" fill="#6ce2ce"/><path d="M7 18h6l3-9 5 18 3-9h5" fill="none" stroke="#103752" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>DT4H <span>Review Tool</span><aside>QUICK START &nbsp; / &nbsp; 0${i}</aside></header><main><div class="kicker">${role}</div><h1>${title}</h1><p class="lead">${subtitle}</p>${body}</main><footer>LOCAL DEMO &nbsp; · &nbsp; SYNTHETIC DATA ONLY <b>${i} &nbsp; / &nbsp; 4</b></footer></section>`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>DT4H Review Tool | Quick start for the local demo</title>
<style>
@page{size:A4;margin:0}*{box-sizing:border-box;print-color-adjust:exact}body{margin:0;color:#233f55;font:15.5px/1.39 Lato,Arial,sans-serif}
section{width:210mm;height:296.8mm;position:relative;break-after:page}section:last-child{break-after:auto}
header,footer{display:flex;align-items:center;font-weight:700}
header{height:84px;gap:6px;padding:0 56px;background:#102f47;color:white;font-size:23px}
header svg{margin-right:7px}header span{color:#8ce8d9}aside{margin-left:auto;font-size:12px;letter-spacing:1.75px;color:#ceefea}
footer{position:absolute;bottom:30px;left:56px;right:56px;padding-top:13px;border-top:1px solid #c9dade;color:#4a6276;font-size:11px;letter-spacing:1.5px}footer b{margin-left:auto;color:#006a63}
main{padding:31px 56px 0}.kicker{color:#007667;font-size:13px;letter-spacing:2px;font-weight:900;text-transform:uppercase}
h1,h2,h3{color:#102f47;margin:0;line-height:1.14}h1{font:700 40px/1.15 "Space Grotesk",Lato;letter-spacing:-1.55px;margin:9px 0 11px}h2{font-size:22px;margin-bottom:10px}h3{font-size:19px;margin:2px 0 6px}
p{margin:0}.lead{font-size:18px;color:#4a6276;margin-bottom:26px}
b{color:#0a615a;font-weight:800}.step{display:flex;gap:13px;margin:0 0 18px;align-items:start}
em{display:grid;place-items:center;flex:none;width:29px;height:29px;border-radius:50%;font:800 15px Lato;background:#d9f5ee;color:#006356}
code{font:600 15px "DejaVu Sans Mono";color:#153b59}pre{padding:13px 20px;border-radius:9px;background:#12344b;color:#9dfbe2;font:600 17px "DejaVu Sans Mono";margin:13px 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:center;margin:15px 0}
img{width:100%;display:block;border-radius:10px;border:1px solid #d4e4e9}
.box{padding:18px 22px;border-radius:12px;background:#e6f7f3;margin:15px 0}
.warn{background:#fff3d9;border-left:4px solid #e8ad41;border-radius:3px 10px 10px 3px;color:#634818}.warn b{color:#704600}
.split{border-top:1px solid #d4e1e9;padding-top:16px;margin-top:15px}
figure{margin:0}figcaption{margin:8px 0;font-size:13px;color:#49687b}
a{color:#006958} .flat{margin:0}.grid .step:last-child{margin-bottom:0}
</style>
${page(
  1,
  "Setup   /   Administrator",
  "Start the local demo",
  "Use the offline package on an Ubuntu 24.04 x86-64 computer with the system Python 3.12. Use synthetic data only.",
  `
${step(1, "Extract the ZIP", "Unzip <code>DT4H-Offline.zip</code> into a private, writable folder. Open the extracted <b>DT4H</b> folder, then right-click inside it and choose <b>Open in Terminal</b>.")}
${step(2, "Run one command", '<pre>bash start.sh</pre>The first launch prepares the included dependencies offline. Leave the terminal open. When the server is ready, open <a href="http://127.0.0.1:5050">http://127.0.0.1:5050</a> in your browser.')}
<div class="grid split" style="grid-template-columns:1fr 274px"><div>
${step(3, "Sign in as administrator", "On a new installation, enter <code>admin</code> in both <b>Username</b> and <b>Password</b>. Select <b>Sign in</b>. English is the default. Choose <b>Castellano</b> in the top bar to switch to Spanish.")}
${step(4, "Change the password", "Under <b>Change password</b>, enter the current password in <b>Current</b> and a unique password of at least eight characters in <b>New</b>. Select <b>Update</b>.")}</div>
${pic("login", "English sign-in and registration form")}</div>
<div class="box"><b>Stop and restart</b><br>Press <code>Ctrl+C</code> in the terminal to stop. Run the same command in the same folder to return to your accounts and projects. Keep <code>demo.sqlite</code> private.</div>`,
)}
${page(
  2,
  "Access   /   Reviewer and administrator",
  "Set up accounts and a project",
  "Use separate accounts on the same computer. The administrator approves a new account and then grants access to each project.",
  `
${step(1, "Reviewer · Request an account", "Sign out with <b>Sign out</b>. On the sign-in screen, choose a username and a password of at least eight characters. Select <b>Register</b>. Wait for approval.")}
${step(2, "Administrator · Approve the request", "Sign in as admin. In <b>Accounts</b>, find the reviewer and select <b>Approve</b>. Use <b>Deactivate</b> to revoke access later.")}
<div class="grid split" style="grid-template-columns:1fr 1fr"><div>
${step(3, "Create the practice project", "In <b>New project</b>, enter a name. Keep the default prediction workflow and <b>Assisted</b> mode. Select <b>Use example</b> to load the sample.")}
${step(4, "Check the preview", "Select <b>Preview</b>. Expect two notes, three valid mentions and one empty note. Select <b>Confirm import</b>.")}
${step(5, "Assign the reviewer", "In <b>Projects</b>, expand <b>Assignments and audit</b>. Tick the approved username. The change saves automatically.")}
</div>${pic("wizard", "Project form with the built-in synthetic example selected")}</div>
<div class="box"><b>Other workflows</b><br>Choose <b>Annotate from scratch</b> with unannotated synthetic TXT files to start from scratch. For <b>Blind</b> mode, assign two independent reviewers.</div>`,
)}
${page(
  3,
  "Review   /   Clinical team",
  "Review and close each note",
  "Sign in as the assigned reviewer. Open the project and choose a note in the left column. The activity timer starts when the note opens.",
  `
<figure>${pic("review", "Review workspace with the note queue, text and decision panel")}<figcaption>Left to right &nbsp; · &nbsp; Assigned notes, original text and the inspector for the selected mention.</figcaption></figure>
<div class="grid" style="align-items:start"><div>
${step(1, "Check each mention", "Select a highlight. Confirm or correct <b>Mention</b>, <b>Negation</b> and <b>Uncertainty</b> separately.")}
${step(2, "Comment on a field", "Choose <b>Add comment</b> under that field. Write a note and select <b>Save comment</b> before moving on. Comments do not confirm a field.")}</div><div>
${step(3, "Submit the note", "Select text to <b>Add</b> a mention or <b>Adjust boundaries</b>. Resolve pending fields, then select <b>Submit review</b> or <b>Reviewed without entities</b>.")}
${step(4, "Administrator · Adjudicate", "Select <b>Adjudicate</b>. Expand each <b>Review</b> to read comments. Resolve doubts and select <b>Freeze reference</b> for each note.")}</div></div>
<div class="box flat"><b>Taking a break?</b> Decisions save automatically. Comments need a separate save. Inactivity pauses the timer. Select <b>Resume</b> to continue.</div>`,
)}
${page(
  4,
  "Export   /   Administrator",
  "Choose the right download",
  "Return to Projects. Keep annotation files separate from the statistics intended for a paper. All downloads stay on the local computer.",
  `
<h2>1 &nbsp; Final annotations · internal use only</h2>
<p>After every note has a frozen reference, expand <b>Export annotations</b>. Both formats include text and exclude reviewer comments. Keep both files internal.</p>
<div style="margin:15px 0">${pic("exports", "Two internal annotation download buttons")}</div>
<p><b>Parquet · ner_lab</b> saves one row per note, including empty notes. Choose this format to retain attribute scores, cues and source fields when available.</p>
<p style="margin-top:10px"><b>BRAT · TXT + ANN</b> saves a ZIP with one text file and one annotation file per note. The archive includes a configuration and a name map. It omits scores, cues and review history.</p>
<div class="split"><h2>2 &nbsp; Aggregate statistics · publication review</h2>
<p>Open <b>Dashboard</b> and select <b>Publication statistics</b>. Confirm to save the JSON report. It contains aggregate metrics without text, comments, mentions, usernames or record IDs.</p></div>
<div style="margin:16px 0">${pic("stats", "Aggregate statistics download and local code key")}</div>
<p>Use <b>Local code key</b> to interpret label and custom field codes. This key is excluded from the report. Use submitted reviews for effort and frozen references for model evaluation.</p>
<div class="box warn"><b>Before sharing any result</b><br>Small counts can reveal information. Review the aggregates locally and obtain institutional approval. This demo is for synthetic data only.</div>`,
)}
</html>`;

const b = await chromium.launch();
try {
  const p = await b.newPage();
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  const gaps = await p
    .locator("section")
    .evaluateAll((pages) =>
      pages.map(
        (el) =>
          el.querySelector("footer").getBoundingClientRect().top -
          el.querySelector("main").getBoundingClientRect().bottom,
      ),
    );
  console.log("Clearance before footers", gaps);
  if (gaps.some((g) => g < 0)) throw new Error("Page overflow");
  await p.pdf({
    path: "docs/DT4H-Guide.pdf",
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
  });
} finally {
  await b.close();
}
