import { start } from "./server";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import type { Database } from "./database";
import { TOTP } from "otpauth";
import { randomBytes } from "node:crypto";
async function run() {
  delete process.env.BMC_AI_ENABLE;
  delete process.env.BMC_CHANNEL_ENABLE;
  delete process.env.PILOT_SEND;
  delete process.env.BMC_REQUIRE_REVIEW;
  delete process.env.BMC_REQUIRE_MFA;
  process.env.BMC_MFA_KEY = randomBytes(32).toString("hex");
  const root = await mkdtemp(join(tmpdir(), "bmc-restore-"));
  const live = join(root, "pilot"),
    restored = join(root, "restore");
  const email = (process.env.ADMIN_EMAIL = "admin@example.invalid"),
    password = (process.env.ADMIN_PASSWORD = randomUUID());
  let db!: Database;
  const boot = (path: string) =>
    start(
      path,
      3193,
      async (c) => {
        db = c;
      },
      {
        allow: new Set(["member@example.invalid"]),
        from: email,
        base: "https://example.invalid",
        send: async () => {
          throw Error("No transmission");
        },
      },
    );
  let stop = await boot(live);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(8000);
    const origin = "http://127.0.0.1:3193";
    await p.goto(origin);
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("Password").fill(password);
    const click = (name: string) =>
      p.getByRole("button", { name, exact: true }).click();
    await click("Continue");
    await click("Overview");
    await p.getByText("Workspace settings").click();
    await click("Rename organization");
    await p.getByLabel("Organization name").fill("Restore test");
    await click("Save name");
    await p.getByRole("heading", { name: "Restore test" }).waitFor();
    const post = (path: string, data: any) =>
      p.request.post(origin + "/api/" + path, { headers: { origin }, data });
    for (const address of ["member@example.invalid", "excluded@other.invalid"])
      await post("contacts", { email: address, proof: "fixture" });
    await post("segments", {
      label: "Internal",
      domain: "example.invalid",
      bucket: "",
    });
    await click("Audience");
    const download = p.waitForEvent("download");
    await click("Export Excel");
    const path = join(root, "contacts.xlsx");
    await (await download).saveAs(path);
    await click("Import Excel");
    await p.locator("input[type=file]").setInputFiles(path);
    await click("Save");
    await p.getByText("0 added · Invalid or duplicate records 1, 2").waitFor();
    await click("Segments");
    await p.getByLabel("Segment name").fill("Nested");
    await click("Add filters");
    await p.getByLabel("Filter type").last().selectOption("domain");
    await p.getByLabel("Filter value").fill("example.invalid");
    await click("Add group");
    await p.getByLabel("Filter type").last().selectOption("list");
    await p.getByLabel("Filter value").last().fill("General");
    await click("Save segment");
    await p.getByText("Nested", { exact: true }).waitFor();
    await click("Campaigns");
    await click("New draft");
    await p.getByLabel("Recipient list or segment").selectOption("s2");
    await p.getByLabel("Subject").fill("Review");
    await click("Continue");
    await p.getByLabel("Message").fill("Hello");
    await p.getByText("Design with blocks").click();
    await click("Use block editor");
    await click("Add heading");
    await p.getByLabel("heading text").fill("Heading test");
    await click("Move up");
    await click("Add button");
    await p.getByLabel("button text").fill("Learn more");
    await p
      .getByLabel("HTTPS destination")
      .fill("https://example.invalid/info");
    await p.getByText("Save a reusable version").click();
    await p.getByLabel("Template name").fill("Greeting");
    await click("Save template");
    await p.getByText("Template version saved").waitFor();
    await click("Back");
    await p.getByLabel("Subject").fill("Changed");
    await p.getByLabel("Template version").selectOption("1");
    assert.equal(await p.getByLabel("Subject").inputValue(), "Review");
    await click("Continue");
    await click("Continue");
    await p.getByRole("heading", { name: "Heading test" }).waitFor();
    await click("Save draft");
    const savedBlocks = (
      await (await p.request.get(origin + "/api/drafts")).json()
    )[0].blocks;
    assert.deepEqual(
      savedBlocks.map((b: any) => b.kind),
      ["heading", "paragraph", "button"],
    );
    await p.getByText("Nested · 1 eligible").waitFor();
    const { digest } = await (await post("review", { id: 1 })).json();
    await db.exec("update contacts set name='New name' where id=1");
    assert.equal(
      (await (await post("queue", { id: 1, digest })).json()).count,
      0,
    );
    let message = "";
    p.once("dialog", async (d) => {
      message = d.message();
      await d.accept();
    });
    await click("Review pilot");
    await click("Pause");
    await click("Resume");
    await p.getByRole("button", { name: "Pause" }).waitFor();
    assert.match(message, /member@example.invalid/);
    assert.doesNotMatch(message, /excluded@/);
    await db.exec("update deliveries set status='submitting'");
    const close = stop;
    stop = async () => {};
    await close();
    await cp(live, restored, { recursive: true });
    stop = await boot(restored);
    assert.equal(
      (await db.query<any>("select status from deliveries")).rows[0].status,
      "unknown",
    );
    await p.reload();
    await click("Overview");
    await p.getByText("unknown · 1").waitFor();
    await p.getByRole("heading", { name: "Restore test" }).waitFor();
    await click("Security");
    await p.getByLabel("Current password").fill(password);
    await click("Set up authenticator");
    await p.getByLabel("Six-digit code").waitFor();
    const seed = await p.locator("form p").last().innerText();
    await p
      .getByLabel("Six-digit code")
      .fill(new TOTP({ secret: seed }).generate());
    await click("Confirm authenticator");
    await p.getByText("Stored safely").waitFor();
    const backupCode = await p.locator("article p").innerText();
    await click("Stored safely");
    await p.getByText("Profile",{exact:true}).click();
    await click("Sign out");
    await click("Recover account");
    const newPassword = randomUUID();
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("New password").fill(newPassword);
    await p.getByLabel("One-time recovery code").fill(backupCode);
    await click("Continue");
    await p.getByText(/Account recovered/).waitFor();
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("Password").fill(newPassword);
    await click("Continue");
    await click("Security");
    await p.getByText("Set up authenticator").waitFor();
    await click("Automation");
    await p.getByLabel("Workflow name").fill("New lead");
    await p.getByLabel("Action").selectOption("task");
    await p.getByLabel("Follow-up title").fill("Review enquiry");
    await click("Activate workflow");
    await click("Pause workflow");
    await click("Resume workflow");
    await p.getByRole("button", { name: "Pause workflow" }).waitFor();
    await post("contacts", { email: "new@example.invalid", proof: "fixture" });
    await click("Edit workflow");
    await p.getByLabel("Follow-up title").fill("Updated enquiry");
    await click("Add step");
    await p.getByLabel("Tag to check").fill("Qualified");
    await p.getByLabel("Task title", { exact: true }).fill("Qualified enquiry");
    await p.getByLabel("Otherwise").selectOption("tag");
    await p.getByLabel("Alternative tag").fill("Pending qualification");
    await click("Publish version");
    await p.getByText("Version 2", { exact: true }).waitFor();
    await p.getByText("Version history").click();
    await click("Use version 1");
    assert.equal(
      await p.getByLabel("Follow-up title").inputValue(),
      "Review enquiry",
    );
    await click("Cancel revision");
    await click("Follow-ups");
    for (
      let i = 0;
      i < 20 && !(await p.getByText("Review enquiry").count());
      i++
    ) {
      await p.waitForTimeout(500);
      await click("Refresh tasks");
    }
    await click("Assign to me");
    await click("Mark done");
    await p.getByText("Reopen").waitFor();
    await click("Directory");
    await p.getByLabel("Business code").fill("P1");
    await p.getByLabel("Display name").fill("Test product");
    await click("Create record");
    await p.getByLabel("Link contact").selectOption("1");
    await p.getByText("1 linked contacts").waitFor();
    assert.equal(
      (
        await post("segments", {
          label: "Products",
          domain: "",
          bucket: "",
          rules: { op: "product", value: "P1" },
        })
      ).status(),
      204,
    );
    const totals = async () =>
      (await (await p.request.get(origin + "/api/segments")).json())[0].total;
    assert.equal(await totals(), 1);
    await click("Unlink");
    await p.getByText("0 linked contacts").waitFor();
    assert.equal(await totals(), 0);
    await click("Forms");
    await p.getByLabel("Form title").fill("Enquiry");
    await p.getByLabel("Introduction").fill("Example <b>text</b>");
    await p.getByLabel("List for new contacts").fill("Form");
    await p.getByLabel("Optional marketing").fill("Request newsletter");
    await click("Create form");
    const href = await p.getByText("Open form").getAttribute("href");
    const visitor = await browser.newPage();
    await visitor.goto(origin + href);
    assert.equal(await visitor.locator("b").count(), 0);
    await visitor.getByLabel("Full name").fill("Guest");
    await visitor.getByLabel("Email address").fill("guest@example.invalid");
    await visitor.getByLabel("Request newsletter").check();
    await visitor.getByText("Submit enquiry").click();
    await visitor.getByText(/Thank you/).waitFor();
    await click("Refresh submissions");
    await p.getByText("1 unique enquiries · 1 requested marketing").waitFor();
    assert.equal(
      (
        await db.query<any>(
          "select proof from contacts where email='guest@example.invalid'",
        )
      ).rows[0].proof,
      "",
    );
    await click("Pause form");
    await p.getByText("Enable form").waitFor();
    assert.equal((await visitor.goto(origin + href))?.status(), 404);
    await visitor.close();
    console.log("Enquiry form, unverified consent, pause PASS");
    console.log("Directory links and dynamic product segment PASS");
    await click("Reports");
    await p.getByRole("cell", { name: "Review", exact: true }).waitFor();
    await p.getByLabel("Search campaigns").fill("nobody");
    await p.getByText("No matching recipient records.").waitFor();
    await p.getByLabel("Search campaigns").fill("review");
    await p.getByLabel("Approved from (UTC)").fill("2099-01-01");
    await p.getByText("No matching recipient records.").waitFor();
    await click("Clear filters");
    const downloadPDF = p.waitForEvent("download", { timeout: 25000 });
    await click("Download PDF");
    const file = await downloadPDF;
    assert.equal(file.suggestedFilename(), "campaign-results.pdf");
    assert.equal(
      (await (await import("node:fs/promises")).readFile(await file.path()))
        .subarray(0, 4)
        .toString(),
      "%PDF",
    );
    console.log("Approval dates and direct PDF download PASS");
    const reportDownload = p.waitForEvent("download");
    await click("Download Excel");
    const report = await reportDownload;
    assert.equal(report.suggestedFilename(), "campaign-results.xlsx");
    assert.equal(await report.failure(), null);
    const pdf = await p.pdf();
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    await click("Pipeline");
    await p.getByText("New pipeline").click();
    await p.getByLabel("Pipeline name").fill("Domestic");
    await p.getByLabel("Currency code").fill("INR");
    await p.getByLabel("Open stages").fill("Lead, Qualified");
    await click("Create pipeline");
    await p.getByText("New opportunity").click();
    await p.getByLabel("Deal title").fill("Test opportunity");
    await p.locator('select[name="contact"]').selectOption("1");
    await p.getByLabel("Value in INR").fill("450");
    await click("Create deal");
    await p.getByLabel("Move to").selectOption("Won");
    await click("Update deal");
    await p.getByText("Won · 1").waitFor();
    console.log("CRM pipeline PASS");
    assert.equal(
      (
        await post("catalog", {
          kind: "territory",
          code: "FIELD",
          label: "Field",
        })
      ).status(),
      204,
    );
    await click("Team");
    await click("Require independent review");
    await p
      .getByText("A second person must approve each campaign revision.")
      .waitFor();
    await click("Require two reviewers");
    await p
      .getByText("Two different reviewers must approve each new submission.")
      .waitFor();
    await click("Require one reviewer");
    await p
      .getByText("A second person must approve each campaign revision.")
      .waitFor();
    await click("Allow direct admin approval");
    await p
      .getByRole("button", { name: "Require independent review" })
      .waitFor();
    await p.getByText("Department permissions").click();
    await p.getByLabel("Department name").fill("Field staff");
    await p.getByLabel("Module access").selectOption("audience");
    await p.getByLabel("Territory access").selectOption("FIELD");
    await click("Create department");
    await p
      .locator('option[value="Field staff"]')
      .first()
      .waitFor({ state: "attached" });
    await click("Pipeline");
    console.log("Territory department browser PASS");
    process.env.BMC_REQUIRE_REVIEW = "true";
    const peer = {
      email: "reviewer@example.invalid",
      role: "reviewer",
      password: randomUUID(),
    };
    assert.equal((await post("team", peer)).status(), 204);
    assert.equal(
      (
        await post("drafts", {
          subject: "Peer approval",
          body: "Content",
          bucket: "General",
        })
      ).status(),
      204,
    );
    const draft = (
      await (await p.request.get(origin + "/api/drafts")).json()
    )[0];
    const review = await (await post("review", { id: draft.id })).json();
    assert.equal(
      (
        await (
          await post("queue", { id: draft.id, digest: review.digest })
        ).json()
      ).count,
      0,
    );
    await click("Campaigns");
    await click("Submit for review");
    await p.getByText(/Content review · pending/).waitFor();
    const other = await browser.newPage();
    await other.goto(origin);
    await other.getByLabel("Email").fill(peer.email);
    await other.getByLabel("Password").fill(peer.password);
    await other.getByText("Continue").click();
    await other.getByLabel("Review decision").selectOption("approved");
    assert.equal(
      (await other.request.get(origin + "/api/contacts")).status(),
      403,
    );
    await other.getByLabel("Review comment").fill("Reviewed locally");
    await other.getByText("Record decision").click();
    await other.getByText("No pending reviews.").waitFor();
    await click("Channels");
    await p.getByText("Register channel consent").click();
    await p.locator('select[name="contact"]').selectOption("1");
    await p.getByLabel("International phone").fill("+12025550101");
    await p.getByLabel("Channel consent evidence").fill("Fixture");
    await click("Register consent");
    await p.getByLabel("Approved provider template ID").fill("test_template");
    await click("Prepare request");
    await p.getByText("sms · pending").waitFor();
    await other.getByRole("button", { name: "Channels" }).click();
    await other.getByText("Approve request").click();
    await other.getByText("No pending reviews.").count();
    await other.getByText("Approve request").waitFor({ state: "detached" });
    await click("Refresh requests");
    await p.getByText("sms · approved").waitFor();
    await click("Revoke consent");
    await p.getByText("sms · cancelled").waitFor();
    await click("Campaigns");
    console.log("Channel approval and revocation PASS");
    await other.close();
    await click("Refresh outcomes");
    await p.getByText(/Content review · approved/).waitFor();
    process.env.BMC_REQUIRE_MFA = "true";
    assert.equal((await p.request.get(origin + "/api/contacts")).status(), 403);
    await p.reload();
    await p.getByText(/Set up your authenticator before/).waitFor();
    console.log("Independent peer review and mandatory MFA gate PASS");
    console.log("Report filter, workbook download and print rendering PASS");
    console.log("Workflow and follow-up board PASS");
    console.log("Browser MFA recovery PASS");
    console.log("Chrome approval, pause, resume and offline restore PASS");
  } finally {
    await browser.close();
    try {
      await stop();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}
run();
