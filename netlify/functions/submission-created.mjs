// Runs automatically each time Netlify accepts a form submission (spam is filtered out first).
// Adds the sign-up to the "Student Leads" board on monday.com.
// Needs one environment variable in Netlify: MONDAY_API_TOKEN (a monday.com API token).

const BOARD_ID = "18444323876";
const GROUP_ID = "topics"; // "Student Interest Submissions"
const FORM_NAME = "scholarship-interest";

const COLUMNS = {
  firstName: "text_mma28jgw",
  lastName: "text_mma2fqj2",
  email: "email_mma2atxd",
  institution: "text_mma2vk73",
  educationLevel: "color_mma2wk8v",
  attendingIbs: "color_mma2mevc",
  submittedAt: "date_mma2r9na",
};

// These must match the answer choices on the monday.com board exactly.
const EDUCATION_LEVELS = [
  "High School",
  "Trade / Technical School",
  "Two-Year College / Community College",
  "Four-Year College / University",
  "Graduate School",
  "Other",
];
const IBS_ANSWERS = ["Yes", "No", "Not sure yet"];

const clean = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const pick = (v, allowed) => (allowed.includes(clean(v)) ? clean(v) : null);

export function buildItem(payload) {
  const d = payload.data || {};
  const first = clean(d.first_name, 100);
  const last = clean(d.last_name, 100);
  const email = clean(d.email, 254);

  const when = new Date(payload.created_at || Date.now());
  const iso = (isNaN(when) ? new Date() : when).toISOString(); // UTC

  const values = {
    [COLUMNS.firstName]: first,
    [COLUMNS.lastName]: last,
    [COLUMNS.institution]: clean(d.institution),
    [COLUMNS.submittedAt]: { date: iso.slice(0, 10), time: iso.slice(11, 19) },
  };
  if (email) values[COLUMNS.email] = { email, text: email };

  const education = pick(d.education_level, EDUCATION_LEVELS);
  const ibs = pick(d.attending_ibs, IBS_ANSWERS);
  if (education) values[COLUMNS.educationLevel] = { label: education };
  if (ibs) values[COLUMNS.attendingIbs] = { label: ibs };

  return { name: clean(`${first} ${last}`) || email || "Website sign-up", values };
}

export default async (req) => {
  const body = await req.json().catch(() => null);
  const payload = body?.payload;
  if (!payload) return new Response("No payload", { status: 400 });
  if (payload.form_name && payload.form_name !== FORM_NAME) return new Response("Ignored", { status: 200 });

  const token = process.env.MONDAY_API_TOKEN;
  if (!token) {
    console.error("MONDAY_API_TOKEN is not set; submission was not sent to monday.com");
    return new Response("Not configured", { status: 500 });
  }

  const item = buildItem(payload);
  const query = `mutation ($board: ID!, $group: String!, $name: String!, $values: JSON!) {
    create_item(board_id: $board, group_id: $group, item_name: $name, column_values: $values) { id }
  }`;

  const res = await fetch("https://api.monday.com/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token, "API-Version": "2025-04" },
    body: JSON.stringify({
      query,
      variables: { board: BOARD_ID, group: GROUP_ID, name: item.name, values: JSON.stringify(item.values) },
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || out.errors || !out.data?.create_item?.id) {
    console.error("monday.com rejected the submission", res.status, JSON.stringify(out.errors || out));
    return new Response("monday.com error", { status: 502 });
  }
  console.log("Added to monday.com Student Leads, item", out.data.create_item.id);
  return new Response("OK", { status: 200 });
};
