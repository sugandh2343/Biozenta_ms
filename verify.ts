import { start } from "./server";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { normalize } from "./audience";
async function run() {
  delete process.env.BMC_AI_ENABLE;
  delete process.env.BMC_CHANNEL_ENABLE;
  delete process.env.PILOT_SEND;
  delete process.env.BMC_REQUIRE_REVIEW;
  delete process.env.BMC_REQUIRE_MFA;
  assert.equal(normalize(" X@Y.COM "), "x@y.com");
  assert.equal(normalize("a@b.c,d@e.f"), "");
  const email = (process.env.ADMIN_EMAIL = "admin@example.invalid"),
    password = (process.env.ADMIN_PASSWORD = randomUUID());
  let connection!: import("./database").Database;
  delete process.env.PILOT_SEND;
  const stop = await start("memory://", 3189, async (db) => {
    connection = db;
    await db.exec(
      "insert into contacts(tenant,email,bucket,name,proof) values(gen_random_uuid(),'outside@example.invalid','General','Hidden','fixture')",
    );
  });
  try {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const p = await browser.newPage();
      p.setDefaultTimeout(5000);
      const url = "http://127.0.0.1:3189";
      await p.goto(url);
      assert.equal((await p.request.get(url + "/api/me")).status(), 401);
      assert.equal(
        (
          await p.request.post(url + "/api/login", {
            data: { email, password },
          })
        ).status(),
        403,
      );
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill("wrong");
      await p.getByText("Continue").click();
      await p.getByText("Sign in with valid credentials").waitFor();
      await p.getByLabel("Password").fill(password);
      await p.getByText("Continue").click();
      await p.locator("main").waitFor();
      await p.reload();
      await p.locator("main").waitFor();
      await p.getByRole("button",{name:"Audience",exact:true}).click();
      await p.getByText("+ Add contact").click();
      await p.getByLabel("Email address").fill("User@example.invalid");
      await p.getByRole("button", { name: "Save" }).click();
      await p.getByText("No consent").waitFor();
      await p.getByText("Edit").click();
      await p.getByLabel("Permanently suppress email").check();
      await p.getByRole("button", { name: "Save" }).click();
      await p.getByText("Suppressed").waitFor();
      await p.getByText("Import CSV").click();
      await p.locator("input[type=file]").setInputFiles({
        name: "data.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "email,name,proof\nuser@example.invalid,X,test\nbad,Y,test\nother@example.invalid,Z,test",
        ),
      });
      await p.getByRole("button", { name: "Save" }).click();
      await p
        .getByText("1 added · Invalid or duplicate records 1, 2")
        .waitFor();
      await p.getByText("Suppressed").waitFor();

      await p.getByRole("button", { name: "Campaigns" }).click();
      await p.getByText("New draft").click();
      await p.getByLabel("Subject").fill("Testing");
      await p.getByRole("button",{name:"Continue"}).click();
      await p.getByLabel("Message").fill("Hi {{name}}");
      await p.getByRole("button",{name:"Continue"}).click();
      await p.getByText("Hi Z").waitFor();
      await p.getByText("Save draft").click();
      await p.getByText("General · 1 eligible").waitFor();
      assert.equal(
        (await (await p.request.get(url + "/api/contacts")).json()).length,
        2,
      );
      assert.equal(
        (
          await p.request.post(url + "/api/contact", {
            headers: { origin: url },
            data: { contact: 1, list: "Other" },
          })
        ).status(),
        404,
      );
      assert.equal(
        (
          await p.request.post(url + "/api/queue", {
            headers: { origin: url },
            data: { id: 1 },
          })
        ).status(),
        503,
      );
      const [{ token }] = (
        await connection.query<any>(
          "insert into deliveries(tenant,draft,contact,subject,body,status) select tenant,1,id,'test','test','excluded' from contacts where email='other@example.invalid' returning token",
        )
      ).rows;
      await p.request.get(url + "/unsubscribe/" + token);
      assert.equal(
        (await (await p.request.get(url + "/api/drafts")).json())[0].eligible,
        1,
      );
      await p.request.post(url + "/unsubscribe/" + token);
      assert.equal(
        (await (await p.request.get(url + "/api/drafts")).json())[0].eligible,
        0,
      );
      await p.getByRole("button", { name: "Team" }).click();
      await p.getByText("Recent activity").waitFor();
      await p.getByLabel("Member email").fill("new@example.invalid");
      await p.getByLabel("Initial password").fill(randomUUID());
      await p.getByText("Add member").click();
      await p.getByLabel("Role for new@example.invalid").waitFor();
      await p.getByRole("button", { name: "Audience" }).click();
      await p.getByText("Consent history").first().click();
      await p.locator("details[open] p").first().waitFor();
      await p.getByRole("button", { name: "Segments" }).click();
      await p.getByLabel("Segment name").fill("Matching domain");
      await p.getByLabel("Email domain").fill("example.invalid");
      await p.getByText("Save segment").click();
      await p.getByText("0 eligible of 2 matching").waitFor();
      await connection.exec(
        "update sessions set expires=now()-interval '1 minute'",
      );
      assert.equal((await p.request.get(url + "/api/me")).status(), 401);
      await p.reload();
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill(password);
      await p.getByText("Continue").click();
      await p.getByText("Profile",{exact:true}).click();
      await p.getByText("Sign out").click();
      await p.getByText("Continue").waitFor();
      assert.equal((await p.request.get(url + "/api/me")).status(), 401);
      console.log("PASS");
    } finally {
      await browser.close();
    }
  } finally {
    await stop();
  }
}
run();
