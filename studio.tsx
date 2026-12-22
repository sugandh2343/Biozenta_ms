import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Studio({
  reviewer,
  rows,
  admin,
  write,
}: {
  reviewer: boolean;
  rows: any[];
  admin: boolean;
  write: boolean;
}) {
  const [drafts, set] = useState<any[]>([]),
    [d, edit] = useState<any>(),
    [error, warn] = useState("");
  const [step,setStep]=useState(0);
  const [templates, library] = useState<any[]>([]),
    [label, name] = useState("");
  const loadTemplates = () =>
    api("templates")
      .then(library)
      .catch((e) => warn(e.message));
  const [segments, options] = useState<any[]>([]);
  const [delivery, report] = useState<any>({ results: [] });
  const refresh = () => {
    if (!reviewer)
      api("delivery")
        .then(report)
        .catch((e) => warn(e.message));
    return api("drafts")
      .then(set)
      .catch((e) => warn(e.message));
  };
  useEffect(() => {
    refresh();
    if (reviewer) return;
    loadTemplates();
    api("segments")
      .then(options)
      .catch((e) => warn(e.message));
  }, []);
  const segment = segments.find((x) => x.id === d?.segment_id);
  const eligible = rows.filter(
    (c) =>
      (d?.segment_id
        ? segment &&
          matches(segment.rules, c) &&
          (!segment.bucket ||
            [c.bucket, ...c.lists].includes(segment.bucket)) &&
          (!segment.domain || c.email.split("@")[1] === segment.domain)
        : [c.bucket, ...c.lists].includes(d?.bucket)) &&
      c.proof &&
      !c.blocked,
  );
  return (
    <main>
      <small>MARKETING / EMAIL</small>
      <h1>Campaigns</h1>
      <button onClick={refresh}>
        {reviewer ? "Refresh reviews" : "Refresh outcomes"}
      </button>
      <nav hidden={!write}>
        <button
          onClick={() =>
            {setStep(0);edit({ bucket: rows[0]?.bucket, subject: "", body: "" })}
          }
        >
          New draft
        </button>
      </nav>
      {!reviewer && !delivery.ready && (
        <p>Drafts only. Email delivery is not enabled.</p>
      )}
      <strong>{error}</strong>
      {d && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if(step<2){setStep(step+1);return}
              await api("drafts", d);
              edit(null);
              warn("");
              await refresh();
            } catch (e: any) {
              warn(e.message);
            }
          }}
        >
          <nav className="wizard-progress" aria-label="Campaign creation steps">{["Audience & subject","Message design","Review & schedule"].map((label,i)=><button key={label} type="button" disabled={i>step} aria-current={i===step?"step":undefined} onClick={()=>setStep(i)}>{i+1} · {label}</button>)}</nav>
          <fieldset hidden={step!==0} disabled={step!==0}><legend>Campaign details</legend>
          <label>
            Template version
            <select
              value=""
              onChange={(e) => {
                const t = templates.find(
                  (v) => String(v.id) === e.target.value,
                );
                if (t) {
                  edit({
                    ...d,
                    subject: t.subject,
                    body: t.body,
                    blocks: t.blocks,
                  });
                  name(t.label);
                }
              }}
            >
              <option value="">Choose a saved version</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} · #{t.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            Recipient list or segment
            <select
              required
              value={d.segment_id ? "s" + d.segment_id : "l" + (d.bucket || "")}
              onChange={(e) => {
                const v = e.target.value,
                  s = segments.find((x) => "s" + x.id === v);
                edit({
                  ...d,
                  bucket: s ? s.label : v.slice(1),
                  segment_id: s?.id ?? null,
                });
              }}
            >
              <option value="">Choose audience</option>
              {Array.from(
                new Set(rows.flatMap((c) => [c.bucket, ...c.lists])),
              ).map((x) => (
                <option key={x} value={"l" + x}>
                  {x}
                </option>
              ))}
              {segments.map((x) => (
                <option key={x.id} value={"s" + x.id}>
                  Segment · {x.label}
                </option>
              ))}
            </select>{" "}
          </label>
          <label>
            Subject
            <input
              required
              maxLength={180}
              value={d.subject}
              onChange={(e) => edit({ ...d, subject: e.target.value })}
            />
          </label>
          <label>
            A/B comparison line (optional)
            <input
              maxLength={180}
              value={d.alternative || ""}
              onChange={(e) => edit({ ...d, alternative: e.target.value })}
            />
          </label>
          </fieldset>
          <fieldset hidden={step!==1} disabled={step!==1}><legend>Email content</legend>
          <Design draft={d} edit={edit} />
          {!d.blocks && (
            <label>
              Message · use {"{{name}}"} for personalization
              <textarea
                required
                maxLength={20000}
                rows={6}
                value={d.body}
                onChange={(e) => edit({ ...d, body: e.target.value })}
              />
            </label>
          )}
          <details>
            <summary>Save a reusable version</summary>
            <label>
              Template name
              <input
                value={label}
                maxLength={100}
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api("templates", { ...d, label });
                  await loadTemplates();
                  warn("Template version saved");
                } catch (e: any) {
                  warn(e.message);
                }
              }}
            >
              Save template
            </button>
          </details>
          {step===1&&<article className="live-preview"><small>LIVE EMAIL PREVIEW</small><h3>{d.subject||"Subject preview"}</h3>{d.blocks?<Preview blocks={d.blocks} name={eligible[0]?.name||"there"}/>:<p style={{whiteSpace:"pre-wrap"}}>{d.body||"Your message appears here."}</p>}</article>}
          </fieldset>
          <fieldset hidden={step!==2} disabled={step!==2}><legend>Final review</legend>
          <label>
            Schedule in local time (optional)
            <input
              type="datetime-local"
              value={
                d.scheduled_at
                  ? new Date(
                      Date.parse(d.scheduled_at) -
                        new Date(d.scheduled_at).getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 16)
                  : ""
              }
              onChange={(e) =>
                edit({
                  ...d,
                  scheduled_at: e.target.value
                    ? new Date(e.target.value).toISOString()
                    : null,
                })
              }
            />
          </label>
          <article>
            <small>PREVIEW · {eligible.length} ELIGIBLE</small>
            <h3>{d.subject}</h3>
            {d.blocks ? (
              <Preview blocks={d.blocks} name={eligible[0]?.name} />
            ) : (
              <p style={{ whiteSpace: "pre-wrap" }}>
                {d.body.replaceAll(
                  "{{name}}",
                  () => eligible[0]?.name || "there",
                )}
              </p>
            )}
          </article>
          </fieldset>
          <nav hidden={!write}>
            {step>0&&<button type="button" onClick={()=>setStep(step-1)}>Back</button>}<button>{step<2?"Continue":"Save draft"}</button>
            <button type="button" onClick={() => edit(null)}>
              Cancel
            </button>
          </nav>
        </form>
      )}
      {reviewer && !drafts.length && <article>No pending reviews.</article>}
      {drafts.map((x) => (
        <article key={x.id}>
          <small>
            {x.approved_by ? (x.paused ? "PAUSED" : "APPROVED") : "DRAFT"}
          </small>
          <h3>{x.subject}</h3>
          {x.decision && (
            <p>
              Content review · {x.decision} {x.comment}
              {x.stages === 2 && (
                <span>
                  {" "}
                  · Stage {x.first_comment ? 2 : 1} of 2{" "}
                  {x.first_comment && " · First approval — " + x.first_comment}
                </span>
              )}
            </p>
          )}
          {write &&
            !x.approved_by &&
            !x.decision &&
            x.own &&
            (!admin || delivery.requireReview) && (
              <button
                onClick={async () => {
                  try {
                    await api("submit", { id: x.id, revision: x.revision });
                    refresh();
                  } catch (e: any) {
                    warn(e.message);
                  }
                }}
              >
                Submit for review
              </button>
            )}
          {(admin || reviewer) &&
            x.decision === "pending" &&
            !x.already_reviewed &&
            !x.own && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api("decide", {
                      id: x.id,
                      revision: x.revision,
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                    });
                    refresh();
                  } catch (e: any) {
                    warn(e.message);
                  }
                }}
              >
                {x.blocks ? (
                  <Preview blocks={x.blocks} name="{{name}}" />
                ) : (
                  <p style={{ whiteSpace: "pre-wrap" }}>{x.body}</p>
                )}
                <p>
                  Audience · {x.bucket} · {x.eligible} eligible
                </p>
                <p>{x.alternative}</p>
                <label>
                  Review decision
                  <select name="decision">
                    <option value="changes">Request changes</option>
                    <option value="approved">Approve content</option>
                  </select>
                </label>
                <label>
                  Review comment
                  <input required maxLength={1000} name="comment" />
                </label>
                <button>Record decision</button>
              </form>
            )}

          {x.alternative && <p>Variant B · {x.alternative}</p>}
          {x.scheduled_at && (
            <p>Scheduled for {new Date(x.scheduled_at).toLocaleString()}</p>
          )}
          {admin &&
            delivery.results.some(
              (v: any) => v.draft === x.id && v.status === "queued",
            ) && (
              <button
                onClick={async () => {
                  if (confirm("Cancel remaining queued recipients?"))
                    try {
                      const result = await api("cancel", { id: x.id });
                      warn(result.count + " cancelled");
                      refresh();
                    } catch (e: any) {
                      warn(e.message);
                    }
                }}
              >
                Cancel remaining
              </button>
            )}
          <p>
            {x.bucket} · {x.eligible} eligible
          </p>
          <nav hidden={!write}>
            {!x.approved_by && (
              <button onClick={() => {setStep(0);edit(x)}}>Edit draft</button>
            )}
            <button
              onClick={() =>
                edit({
                  subject: x.subject,
                  alternative: x.alternative,
                  body: x.body,
                  blocks: x.blocks,
                  bucket: x.bucket,
                  segment_id: x.segment_id,
                })
              }
            >
              Duplicate
            </button>
            {admin && delivery.test && (
              <button
                onClick={async () => {
                  try {
                    await api("test-mail", { id: x.id });
                    warn("Test accepted by SMTP");
                  } catch {
                    warn("Test acceptance unconfirmed");
                  }
                }}
              >
                Send test to me
              </button>
            )}
            {x.approved_by &&
              admin &&
              delivery.results.some(
                (v: any) => v.draft === x.id && v.status === "queued",
              ) && (
                <button
                  onClick={async () => {
                    try {
                      await api("pause", { id: x.id, paused: !x.paused });
                      refresh();
                    } catch {
                      warn("Unable to update queue");
                    }
                  }}
                >
                  {x.paused ? "Resume" : "Pause"}
                </button>
              )}
          </nav>
          {x.approved_by && (
            <details>
              <summary>Recipient outcomes</summary>
              {delivery.details
                ?.filter((v: any) => v.draft === x.id)
                .map((v: any) => (
                  <p key={v.recipient}>
                    {v.recipient} · {v.status} · {v.attempts} attempts ·{" "}
                    {v.reason}
                  </p>
                ))}
              <small>
                Latest 500 records across campaigns. Acceptance does not confirm
                delivery.
              </small>
            </details>
          )}
          {delivery.results
            .filter((v: any) => v.draft === x.id)
            .map((v: any) => (
              <p key={v.status}>
                {v.status} · {v.total}
              </p>
            ))}
          {admin &&
            delivery.ready &&
            (x.decision === "approved" ||
              (!delivery.requireReview && !x.decision && x.own)) &&
            !x.approved_by &&
            !delivery.results.some((v: any) => v.draft === x.id) && (
              <button
                onClick={async () => {
                  try {
                    const review = await api("review", { id: x.id });
                    if (review.alternative && review.emails.length < 2)
                      return warn(
                        "A/B testing requires two eligible pilot recipients",
                      );
                    if (!review.emails.length)
                      return warn("No eligible allowlisted recipients");
                    if (
                      !confirm(
                        [
                          "Approve from " + review.from,
                          review.scheduled
                            ? new Date(review.scheduled).toLocaleString()
                            : "Send now",
                          review.alternative
                            ? "A: " +
                              review.subject +
                              " / B: " +
                              review.alternative
                            : review.subject,
                          review.body,
                          "Recipients (" + review.emails.length + ")",
                          ...review.emails,
                        ].join("\n"),
                      )
                    )
                      return;
                    const result = await api("queue", {
                      id: x.id,
                      digest: review.digest,
                    });
                    warn(
                      result.count
                        ? result.count + " queued"
                        : "Audience or draft changed. Review again.",
                    );
                    refresh();
                  } catch (e: any) {
                    warn(e.message);
                  }
                }}
              >
                Review pilot{" "}
              </button>
            )}
        </article>
      ))}
    </main>
  );
}

import { matches } from "./rules";

import { Design, Preview } from "./designer";
