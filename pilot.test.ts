import { provision, syncProducts } from "./operations";
import { start } from "./server";
import { dispatch, type Transport } from "./dispatch";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import nodemailer from "nodemailer";
import { readFileSync } from "node:fs";
import type { Database } from "./database";
async function run() {
  delete process.env.BMC_AI_ENABLE;
  delete process.env.BMC_CHANNEL_ENABLE;
  delete process.env.PILOT_SEND;
  delete process.env.BMC_REQUIRE_REVIEW;
  delete process.env.BMC_REQUIRE_MFA;
  process.env.BMC_DAILY_LIMIT = "100";
  let db!: Database;
  const messages: string[] = [];
  const smtp = createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "",
      data = false,
      content = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      while (buffer.includes("\r\n")) {
        const line = buffer.slice(0, buffer.indexOf("\r\n"));
        buffer = buffer.slice(line.length + 2);
        if (data && line !== ".") {
          content += line + "\n";
          continue;
        }
        if (line === ".") {
          messages.push(content);
          data = false;
        }
        if (line === "DATA") data = true;
        socket.write(
          (line === "DATA"
            ? "354 Continue"
            : line === "QUIT"
              ? "221 Bye"
              : "250 OK") + "\r\n",
        );
      }
    });
  });
  await new Promise<void>((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  const client = nodemailer.createTransport({
    host: "127.0.0.1",
    port: (smtp.address() as any).port,
    secure: false,
    ignoreTLS: true,
  });
  const email = (process.env.ADMIN_EMAIL = "operator@example.invalid"),
    password = (process.env.ADMIN_PASSWORD = randomUUID());
  const mail: Transport = {
    from: "from@example.invalid",
    base: "https://example.invalid",
    allow: new Set([email]),
    send: async (m) => (await client.sendMail(m)).accepted.length > 0,
  };
  const requests: any[] = [];
  const receiver = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw);
    requests.push(payload);
    if (req.headers.authorization !== "Bearer " + keyForTest) {
      res.writeHead(401);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/ai") {
      res.end(
        JSON.stringify({
          choices: [{ message: { content: "Local contract fixture" } }],
        }),
      );
      return;
    }
    if (
      req.headers["idempotency-key"] !== payload.id ||
      payload.channel !== "sms"
    ) {
      res.writeHead(503);
      res.end();
      return;
    }
    res.end(JSON.stringify({ accepted: true, id: "local-test" }));
  });
  const keyForTest = randomUUID();
  await new Promise<void>((resolve) =>
    receiver.listen(0, "127.0.0.1", resolve),
  );
  const gateway = "http://127.0.0.1:" + (receiver.address() as any).port;
  const stop = await start(
    process.argv.includes("--native")
      ? "postgresql://bmc_test@127.0.0.1:"+(process.env.BMC_CHECK_PORT||"55439")+"/"+process.env.BMC_CHECK_DB
      : "memory://",
    3191,
    async (connection) => {
      db = connection;
    },
    mail,
    gatewayClient(
      gateway,
      keyForTest,
      new Set(["+12025550101", "test-device-0000001"]),
      new Set(["sms:fixture", "whatsapp:fixture", "push:fixture"]),
    ),
    aiClient(gateway + "/ai", keyForTest, "local-contract"),
  );
  try {
    const origin = "http://127.0.0.1:3191";
    let cookie = "";
    const post = (path: string, data: any) =>
      fetch(origin + "/api/" + path, {
        method: "POST",
        headers: { origin, cookie, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    const login = await post("login", { email, password });
    cookie = login.headers.get("set-cookie")!.split(";")[0];
    await post("contacts", {
      email,
      name: "Reader",
      proof: "test",
      list: "Pilot",
    });
    assert.equal(
      (
        await post("drafts", {
          subject: "invalid",
          bucket: "Pilot",
          blocks: [
            { kind: "button", text: "Unsafe", url: "javascript:void(0)" },
          ],
        })
      ).status,
      400,
    );
    const draft = {
      blocks: [
        { kind: "heading", text: "Hi {{name}}" },
        { kind: "button", text: "Read", url: "https://example.invalid/visit" },
      ],
      scheduled_at: new Date(Date.now() + 3600000).toISOString(),
      subject: "News",
      body: "Hi {{name}}",
      bucket: "Pilot",
    };
    assert.equal((await post("drafts", draft)).status, 204);
    assert.equal((await post("test-mail", { id: 1 })).status, 204);
    process.env.BMC_DAILY_LIMIT = "1";
    assert.equal((await post("test-mail", { id: 1 })).status, 429);
    process.env.BMC_DAILY_LIMIT = "100";
    const review = async () => (await post("review", { id: 1 })).json();
    const first = await review();
    assert.deepEqual(first.emails, [email]);
    assert.equal(
      (await post("drafts", { ...draft, id: 1, revision: 1 })).status,
      204,
    );
    assert.equal(
      (await post("drafts", { ...draft, id: 1, revision: 1 })).status,
      409,
    );
    const approve = { ...draft, id: 1, digest: (await review()).digest };
    assert.equal(
      (await (await post("queue", { ...approve, digest: first.digest })).json())
        .count,
      0,
    );
    assert.equal((await post("review-policy", { required: true })).status, 204);
    assert.equal((await (await post("queue", approve)).json()).count, 0);
    process.env.BMC_REQUIRE_REVIEW = "true";
    assert.equal(
      (await post("review-policy", { required: false })).status,
      409,
    );
    delete process.env.BMC_REQUIRE_REVIEW;
    assert.equal(
      (await post("review-policy", { required: false })).status,
      204,
    );
    console.log("Tenant and environment approval policy PASS");
    for (const n of [1, 0])
      assert.equal((await (await post("queue", approve)).json()).count, n);
    assert.equal((await post("drafts", approve)).status, 409);
    await post("pause", { id: 1, paused: true });
    await dispatch(db, mail);
    assert.equal(messages.length, 1);
    await post("pause", { id: 1, paused: false });
    await dispatch(db, mail);
    assert.equal(messages.length, 1);
    await db.exec("update deliveries set due=now()");
    await dispatch(db, {
      ...mail,
      send: async () => {
        throw { responseCode: 451 };
      },
    });
    const state = async () =>
      (await db.query<any>("select status from deliveries")).rows[0].status;
    assert.equal(await state(), "queued");
    await db.exec(
      "update deliveries set due=now();update contacts set name='Changed'",
    );
    if (process.argv.includes("--native"))
      await worker(
        "postgresql://bmc_test@127.0.0.1:"+(process.env.BMC_CHECK_PORT||"55439")+"/"+process.env.BMC_CHECK_DB,
        mail,
        new AbortController().signal,
        true,
      );
    else await dispatch(db, mail);
    assert.equal(await state(), "accepted");
    assert.match(messages[1], /Hi Reader/);
    assert.match(messages[1].replaceAll("=\n", ""), /example.invalid\/visit/);
    assert.match(messages[1], /<h2/);
    assert.match(messages[1], /List-Unsubscribe-Post/);
    const delivery = (await db.query<any>("select id from deliveries")).rows[0]
      .id;
    assert.ok(messages[1].includes(delivery));
    const key = (process.env.BMC_FEEDBACK_KEY = randomUUID());
    async function hook(kind: string, secret: string = key) {
      const body = JSON.stringify({ kind, event: kind, delivery }),
        time = String(Date.now());
      return (
        await fetch(origin + "/hooks/delivery", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-event-time": time,
            "x-event-signature": createHmac("sha256", secret)
              .update(time + "." + body)
              .digest("hex"),
          },
          body,
        })
      ).status;
    }
    assert.equal(await hook("delivered", "bad"), 401);
    assert.equal(await hook("delivered"), 204);
    assert.equal(await hook("delivered"), 204);
    assert.equal(await hook("complaint"), 204);
    assert.equal(
      (await db.query<any>("select blocked from contacts where id=1")).rows[0]
        .blocked,
      true,
    );
    const overview = await (
      await fetch(origin + "/api/overview", { headers: { cookie } })
    ).json();
    assert.equal(overview.feedbackRows.length, 2);
    assert.equal(
      (await db.query("select * from provider_events")).rows.length,
      2,
    );
    await db.exec("update deliveries set status='submitting'");
    await db.exec(readFileSync("recovery.sql", "utf8"));
    await dispatch(db, mail);
    assert.equal(await state(), "unknown");
    await db.exec(
      "update deliveries set status='queued',due=now();update contacts set blocked=true",
    );
    await dispatch(db, mail);
    assert.equal(await state(), "excluded");
    assert.equal(messages.length, 2);
    await db.exec(
      "update deliveries set status='queued',due=now();update contacts set blocked=false",
    );
    assert.equal((await (await post("cancel", { id: 1 })).json()).count, 1);
    await dispatch(db, mail);
    assert.equal(await state(), "cancelled");
    assert.equal(messages.length, 2);
    const member = {
      email: "member@example.invalid",
      password: randomUUID(),
      role: "viewer",
    };
    assert.equal((await post("team", member)).status, 204);
    assert.equal(
      (await post("departments", { label: "Insights", scope: "reports" }))
        .status,
      204,
    );
    assert.equal(
      (await post("team", { id: 2, role: "viewer", department: "Insights" }))
        .status,
      204,
    );
    const adminCookie = cookie;
    cookie = (await post("login", member)).headers
      .get("set-cookie")!
      .split(";")[0];
    for (const path of [
      "export",
      "contacts",
      "team",
      "queue",
      "pause",
      "drafts",
    ])
      assert.equal((await post(path, {})).status, 403);
    const get = (path: string) =>
      fetch(origin + "/api/" + path, { headers: { cookie } });
    assert.equal((await get("contacts")).status, 403);
    assert.equal((await get("delivery")).status, 403);
    assert.equal((await get("reports")).status, 200);
    const viewerCookie = cookie;
    cookie = adminCookie;
    assert.equal(
      (await post("team", { id: 2, role: "editor", department: "" })).status,
      204,
    );
    cookie = viewerCookie;
    assert.equal((await post("contacts", {})).status, 401);
    cookie = (await post("login", member)).headers
      .get("set-cookie")!
      .split(";")[0];
    assert.equal((await post("queue", approve)).status, 403);
    assert.equal(
      (await post("contacts", { email: "two@example.invalid", name: "=test" }))
        .status,
      200,
    );
    cookie = adminCookie;
    assert.match((await (await post("export", {})).json()).csv, /'=test/);
    assert.equal((await post("team", { id: 2, role: "disabled" })).status, 204);
    assert.equal((await post("login", member)).status, 401);
    assert.equal(
      (await db.query("select * from consent_history where contact=1")).rows
        .length,
      3,
    );
    process.env.BMC_MFA_KEY = randomBytes(32).toString("hex");
    const { seed } = await (
      await post("security", { password, action: "begin" })
    ).json();
    const generator = new TOTP({ secret: seed });
    const token = generator.generate();
    const { code } = await (
      await post("security", { password, action: "confirm", token })
    ).json();
    assert.equal(code.length, 48);
    assert.equal((await post("login", { email, password })).status, 401);
    assert.equal((await post("login", { email, password, token })).status, 401);
    assert.equal(
      (
        await post("login", {
          email,
          password,
          token: generator.generate({ timestamp: Date.now() + 30000 }),
        })
      ).status,
      204,
    );
    const reset = { email, password: randomUUID(), code };
    assert.equal((await post("recover", reset)).status, 204);
    assert.equal((await post("recover", reset)).status, 403);
    assert.equal((await post("contacts", {})).status, 401);
    assert.equal((await post("login", reset)).status, 204);
    cookie = (await post("login", reset)).headers
      .get("set-cookie")!
      .split(";")[0];
    await post("contacts", {
      email: "new@example.invalid",
      list: "Primary",
      lists: "East|Launch",
      tags: "HCP|VIP",
      proof: "fixture",
    });
    const filters = {
      op: "all",
      children: [
        { op: "list", value: "East" },
        {
          op: "any",
          children: [
            { op: "tag", value: "VIP" },
            { op: "name", value: "none" },
          ],
        },
        { op: "tag", value: "Excluded", exclude: true },
      ],
    };
    assert.equal(
      (
        await post("segments", {
          label: "Target",
          domain: "",
          bucket: "Launch",
          rules: filters,
        })
      ).status,
      204,
    );
    const count = async () =>
      (
        await (
          await fetch(origin + "/api/segments", { headers: { cookie } })
        ).json()
      )[0].eligible;
    assert.equal(await count(), 1);
    await post("contacts", { csv: "email,blocked\nnew@example.invalid,true" });
    assert.equal(await count(), 0);
    assert.equal(
      (
        await post("workflows", {
          label: "Delayed tag",
          delay: 60,
          action: "tag",
          value: "Qualified",
        })
      ).status,
      204,
    );
    await post("contacts", { email: "run@example.invalid" });
    await post("contacts", { email: "blocked@example.invalid", blocked: true });
    await db.exec("update workflow_runs set due=now()");
    await processRuns(db);
    await processRuns(db);
    assert.deepEqual(
      (
        await db.query<any>(
          "select tags from contacts where email='run@example.invalid'",
        )
      ).rows[0].tags,
      ["Qualified"],
    );
    assert.deepEqual(
      (
        await db.query<any>("select state from workflow_runs order by id")
      ).rows.map((x) => x.state),
      ["completed", "excluded"],
    );
    mail.allow.add("b@example.invalid");
    await post("contacts", {
      email: "b@example.invalid",
      list: "Pilot",
      proof: "fixture",
    });
    assert.equal(
      (
        await post("drafts", {
          subject: "First",
          alternative: "Second",
          body: "Two versions",
          bucket: "Pilot",
        })
      ).status,
      204,
    );
    const ab = await (await post("review", { id: 2 })).json();
    assert.equal(ab.emails.length, 2);
    assert.deepEqual(
      ab.emails,
      (await (await post("review", { id: 2 })).json()).emails,
    );
    assert.equal(
      (await (await post("queue", { id: 2, digest: ab.digest })).json()).count,
      2,
    );
    const reports = await (
      await fetch(origin + "/api/reports", { headers: { cookie } })
    ).json();
    assert.deepEqual(
      reports
        .filter((x: any) => x.draft === 2)
        .map((x: any) => [x.variant, x.subject, x.recipients]),
      [
        ["A", "First", 1],
        ["B", "Second", 1],
      ],
    );
    const current = cookie;
    assert.equal((await post("team", { id: 2, role: "editor" })).status, 204);
    cookie = (await post("login", member)).headers
      .get("set-cookie")!
      .split(";")[0];
    const content = {
      subject: "Team review",
      body: "Review me",
      bucket: "Pilot",
    };
    assert.equal((await post("drafts", content)).status, 204);
    const target = { id: 3, revision: 1 };
    assert.equal((await post("submit", target)).status, 204);
    const decision = { ...target, decision: "approved", comment: "Fixture" };
    assert.equal((await post("decide", decision)).status, 403);
    const author = cookie;
    cookie = current;
    const queueThird = async () =>
      (
        await (
          await post("queue", {
            id: 3,
            digest: (await (await post("review", { id: 3 })).json()).digest,
          })
        ).json()
      ).count;
    assert.equal(await queueThird(), 0);
    assert.equal((await post("decide", decision)).status, 204);
    cookie = author;
    assert.equal(
      (await post("drafts", { ...content, ...target, body: "Edited" })).status,
      204,
    );
    cookie = current;
    assert.equal(await queueThird(), 0);
    assert.equal((await post("decide", decision)).status, 409);
    assert.equal((await post("review-policy", { required: true })).status, 204);
    assert.equal((await post("review-stages", { stages: 2 })).status, 204);
    cookie = author;
    const revised = { ...decision, revision: 2 };
    assert.equal((await post("submit", revised)).status, 204);
    cookie = current;
    assert.equal((await post("review-stages", { stages: 1 })).status, 204);
    assert.equal((await post("decide", revised)).status, 204);
    assert.equal((await post("decide", revised)).status, 409);
    assert.equal(await queueThird(), 0);
    const second = {
      email: randomUUID() + "@example.invalid",
      role: "reviewer",
      password: randomUUID(),
    };
    assert.equal((await post("team", second)).status, 204);
    cookie = (await post("login", second)).headers
      .get("set-cookie")!
      .split(";")[0];
    assert.equal((await post("review-stages", { stages: 1 })).status, 403);
    assert.equal(
      (await (await get("drafts")).json())[0].first_comment,
      "Fixture",
    );
    assert.equal((await post("decide", revised)).status, 204);
    cookie = current;
    assert.equal((await (await get("drafts")).json())[0].decision, "approved");
    assert.equal(
      (await post("review-policy", { required: false })).status,
      204,
    );
    console.log("Two-stage review and policy snapshot PASS");
    const signup = "optin@example.invalid";
    mail.allow.add(signup);
    assert.equal(
      (
        await post("forms", {
          title: "Opt in",
          description: "New contacts",
          bucket: "Web",
          notice: "Request news",
        })
      ).status,
      204,
    );
    const [form] = (await db.query<any>("select id from lead_forms")).rows;
    const submit = () =>
      fetch(origin + "/forms/" + form.id, {
        method: "POST",
        body: new URLSearchParams({
          email: signup,
          name: "Opt in",
          consent: "yes",
        }),
      });
    const before = messages.length;
    assert.equal((await submit()).status, 200);
    await submit();
    assert.equal(messages.length, before + 1);
    let url = messages
      .at(-1)!
      .replaceAll("=\n", "")
      .match(/\/confirm\/[a-f0-9]{64}/)?.[0];
    assert.ok(url);
    assert.deepEqual(await (await get("confirmations")).json(), []);
    await db.query(
      "update confirmations set expires=now() where confirmed is null",
    );
    const [retry] = await (await get("confirmations")).json();
    assert.equal((await post("confirmations", retry)).status, 204);
    assert.equal((await post("confirmations", retry)).status, 409);
    assert.equal((await fetch(origin + url, { method: "POST" })).status, 410);
    url = messages
      .at(-1)!
      .replaceAll("=\n", "")
      .match(/\/confirm\/[a-f0-9]{64}/)?.[0];
    assert.ok(url);
    console.log("Confirmation rotation and retry PASS");
    const contact = async (email: string) =>
      (await db.query<any>("select * from contacts where email=$1", [email]))
        .rows[0];
    await fetch(origin + url);
    assert.equal((await contact(signup)).proof, "");
    assert.equal((await fetch(origin + url, { method: "POST" })).status, 200);
    assert.equal((await fetch(origin + url, { method: "POST" })).status, 410);
    const confirmed = await contact(signup);
    assert.ok(confirmed.proof);
    const retained = await contact("two@example.invalid");
    const merge = {
      source: confirmed.id,
      target: retained.id,
      reason: "Confirmed duplicate",
    };
    assert.equal((await post("merge", merge)).status, 204);
    assert.equal((await post("merge", merge)).status, 409);
    assert.equal((await contact(signup)).blocked, true);
    assert.equal((await contact(retained.email)).proof, "");
    assert.ok((await contact(retained.email)).lists.includes("Web"));
    const steps = [
      {
        action: "task",
        delay: 0,
        condition: "Start",
        unless: false,
        value: "Call",
      },
      {
        action: "tag",
        delay: 0,
        condition: "Start",
        unless: true,
        value: "Never",
      },
      {
        action: "task",
        delay: 0,
        condition: "",
        unless: false,
        value: "Finish",
      },
    ];
    assert.equal(
      (
        await post("workflows", {
          label: "Sequence",
          action: "tag",
          value: "Start",
          delay: 0,
          steps,
        })
      ).status,
      204,
    );
    await post("contacts", { email: "sequence@example.invalid" });
    const original = (await (await get("workflows")).json()).items.find(
      (x: any) => x.label === "Sequence",
    );
    const revisionBody = {
      revise: original.id,
      revision: 1,
      label: "Sequence",
      delay: 0,
      action: "tag",
      value: "Revised",
      steps: [
        { ...steps[0], otherwise: { action: "tag", value: "Alternate" } },
      ],
    };
    assert.equal((await post("workflows", revisionBody)).status, 204);
    assert.equal((await post("workflows", revisionBody)).status, 409);
    for (let i = 0; i < 6; i++) await processRuns(db);
    const seq = await contact("sequence@example.invalid");
    assert.deepEqual(seq.tags, ["Start"]);
    assert.deepEqual(
      (
        await db.query<any>(
          "select title from followups where contact=$1 order by position",
          [seq.id],
        )
      ).rows.map((x) => x.title),
      ["Call", "Finish"],
    );
    assert.deepEqual(
      (
        await db.query<any>(
          "select result from run_events e join workflow_runs r on r.id=e.run join workflows w on w.id=r.workflow where w.label='Sequence' order by e.position",
        )
      ).rows.map((x) => x.result),
      ["executed", "executed", "skipped", "executed"],
    );
    const ch = async (action: string, data: any) =>
      post("channels", { ...data, action });
    const listChannels = async () => (await get("channels")).json();
    for (const channel of ["sms", "whatsapp", "push"]) {
      const address =
        channel === "push" ? "test-device-0000001" : "+12025550101";
      assert.equal(
        (
          await ch("register", {
            channel,
            address,
            proof: "fixture",
            contact: seq.id,
          })
        ).status,
        204,
      );
      const dest = (await listChannels()).destinations.find(
        (x: any) => x.channel === channel,
      );
      assert.equal(
        (
          await ch("prepare", {
            destination: dest.id,
            template: "fixture",
            parameters: [],
          })
        ).status,
        204,
      );
      const id = (await listChannels()).requests[0].id;
      assert.equal((await ch("approve", { id })).status, 409);
      assert.equal((await ch("submit", { id })).status, 409);
      await db.query("update users set role=$1 where id=2", ["reviewer"]);
      cookie = author;
      assert.equal((await ch("approve", { id })).status, 204);
      cookie = current;
      assert.equal(
        (await ch("submit", { id })).status,
        channel === "sms" ? 204 : 502,
      );
      assert.equal((await ch("submit", { id })).status, 409);
      assert.equal(
        (await listChannels()).requests[0].status,
        channel === "sms" ? "accepted" : "unknown",
      );
    }
    console.log(
      "Channel consent, approval, acceptance, ambiguity and duplicate prevention PASS",
    );
    assert.equal(requests.length, 3);
    assert.equal(
      (
        await post("assistant", {
          kind: "email",
          brief: "private@example.invalid",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("assistant", {
          kind: "analysis",
          brief: "private@example.invalid",
        })
      ).status,
      204,
    );
    assert.equal(requests.length, 4);
    assert.ok(!JSON.stringify(requests[3]).includes("@"));
    assert.equal((await (await get("assistant")).json()).history.length, 1);
    assert.equal((await fetch(origin + "/ready")).status, 204);
    const admin = randomUUID() + "@example.invalid";
    const tenant = await provision(db, "Independent", admin, randomUUID());
    await assert.rejects(
      provision(db, "Duplicate", admin.toUpperCase(), randomUUID()),
    );
    const product = { code: "ERP_TEST", label: "Imported", revision: 2 };
    assert.equal(await syncProducts(db, tenant, [product]), 1);
    assert.equal(await syncProducts(db, tenant, [product]), 0);
    await assert.rejects(
      syncProducts(db, tenant, [
        { ...product, code: "ROLLBACK" },
        { ...product, revision: 1 },
      ]),
    );
    assert.equal(
      (await db.query("select code from catalog where tenant=$1", [tenant]))
        .rows.length,
      1,
    );
    assert.equal(
      await syncProducts(db, tenant, [
        { ...product, label: "Updated", revision: 3 },
      ]),
      1,
    );
    assert.ok(
      !(await (await get("catalog")).json()).some(
        (p: any) => p.code === product.code,
      ),
    );
    console.log(
      "Readiness, provisioning, ERP replay, rollback and isolation PASS",
    );
    await post("contacts", { email: "revised@example.invalid" });
    await processRuns(db);
    assert.ok(
      (await contact("revised@example.invalid")).tags.includes("Revised"),
    );
    await processRuns(db);
    assert.ok(
      (await contact("revised@example.invalid")).tags.includes("Alternate"),
    );
    assert.equal(
      (
        await post("workflows", {
          ...revisionBody,
          revision: 2,
          steps: [{ ...steps[0], otherwise: { action: "tag", value: "" } }],
        })
      ).status,
      400,
    );
    console.log("Workflow revision pinning and alternate branch PASS");
    const area = { kind: "territory", code: "ZONE", label: "Area" };
    assert.equal((await post("catalog", area)).status, 204);
    assert.equal(
      (await post("link", { ...area, contact: seq.id, remove: false })).status,
      204,
    );
    assert.equal(
      (
        await post("departments", {
          label: "Area",
          scope: "audience",
          territory: "MISSING",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await post("departments", {
          label: "Area",
          scope: "audience",
          territory: area.code,
        })
      ).status,
      204,
    );
    const regional = {
      email: randomUUID() + "@example.invalid",
      password: randomUUID(),
      department: "Area",
      role: "editor",
    };
    assert.equal((await post("team", regional)).status, 204);
    cookie = (await post("login", regional)).headers
      .get("set-cookie")!
      .split(";")[0];
    assert.deepEqual(
      (await (await get("contacts")).json()).map((c: any) => c.id),
      [seq.id],
    );
    assert.deepEqual(await (await get("history/1")).json(), []);
    for (const route of ["catalog", "deals", "segments", "reports"])
      assert.equal((await get(route)).status, 403);
    for (const route of ["contacts", "link", "export", "review-policy"])
      assert.equal((await post(route, {})).status, 403);
    assert.equal(
      (await post("contact", { contact: 1, list: "Hidden" })).status,
      404,
    );
    assert.equal(
      (await post("contact", { contact: seq.id, list: "Visible" })).status,
      204,
    );
    const regionalCookie = cookie;
    cookie = current;
    assert.equal(
      (await post("link", { ...area, contact: seq.id, remove: true })).status,
      204,
    );
    cookie = regionalCookie;
    assert.deepEqual(await (await get("contacts")).json(), []);
    assert.equal(
      (await post("contact", { contact: seq.id, list: "Removed" })).status,
      404,
    );
    console.log("Territory permissions and revocation PASS");
    console.log("HTTP channel and AI contracts PASS");
    console.log("Durable conditional sequence PASS");
    console.log("Confirmation and merge provenance PASS");
    console.log("Revision-bound reviews PASS");
    console.log("Experiment and reporting PASS");
    console.log("Automation runtime PASS");
    console.log("Nested segments and import suppression PASS");
    console.log("MFA and single-use recovery PASS");
    console.log("Local SMTP and queue PASS");
  } finally {
    await stop();
    receiver.close();
    smtp.close();
  }
}
run();

import { randomBytes } from "node:crypto";
import { TOTP } from "otpauth";

import { createHmac } from "node:crypto";

import { worker } from "./worker";

import { processRuns } from "./workflow";

import http from "node:http";
import { aiClient } from "./insights";
import { gatewayClient } from "./channels";
