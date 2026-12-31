import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const STAFF_PASSWORD = Deno.env.get("STAFF_ACCESS_PASSWORD") ?? "AvronStaff";

function passwordMatches(input: string): boolean {
  if (input.length !== STAFF_PASSWORD.length) return false;
  let diff = 0;
  for (let i = 0; i < input.length; i++) {
    diff |= input.charCodeAt(i) ^ STAFF_PASSWORD.charCodeAt(i);
  }
  return diff === 0;
}

type Question = {
  id: string;
  form_id: string;
  order_index: number;
  type: string;
  required: boolean;
  text_en: string;
  section: string | null;
  description_en: string | null;
  options_en: string[] | null;
  conditional_on_question_id: string | null;
  conditional_on_value: string | null;
  is_active: boolean;
};

type IncomingAnswer = { questionId: string; value: string | string[] | number | null };

const CHOICE_TYPES = ["single", "multi", "dropdown"];

function isVisible(q: Question, answers: Map<string, string | string[] | number | null>, all: Question[]): boolean {
  if (!q.conditional_on_question_id) return true;
  const parent = all.find((p) => p.id === q.conditional_on_question_id);
  if (!parent || !isVisible(parent, answers, all)) return false;
  const v = answers.get(parent.id);
  if (Array.isArray(v)) return v.includes(q.conditional_on_value ?? "");
  return String(v ?? "") === (q.conditional_on_value ?? "");
}

function validateAnswer(q: Question, value: string | string[] | number | null): string | null {
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) return null;
  switch (q.type) {
    case "rating":
    case "star":
      return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5 ? null : "Invalid rating";
    case "scale":
      return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10 ? null : "Invalid scale value";
    case "yn":
      return value === "Yes" || value === "No" ? null : "Invalid yes/no value";
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : "Invalid date";
    case "text":
    case "long_text":
    case "department":
    case "designation":
      return typeof value === "string" && value.length <= 4000 ? null : "Answer is too long";
    default:
      if (CHOICE_TYPES.includes(q.type)) {
        const options = q.options_en ?? [];
        const values = Array.isArray(value) ? value : [String(value)];
        if (q.type !== "multi" && values.length !== 1) return "Choose one option";
        return values.every((v) => options.includes(v)) ? null : "Invalid option";
      }
      return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const body = await req.json();
    if (!passwordMatches(String(body?.password ?? ""))) {
      return json({ error: "Incorrect staff access password" }, 401);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (body.action === "list") {
      const { data: forms, error: fe } = await admin
        .from("feedback_forms")
        .select("id,title,description,template_type")
        .eq("audience_type", "STAFF")
        .eq("status", "published")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      if (fe) throw fe;

      const formIds = (forms ?? []).map((f) => f.id);
      const { data: questions, error: qe } = formIds.length
        ? await admin.from("feedback_questions").select("*").in("form_id", formIds).eq("is_active", true).order("order_index")
        : { data: [], error: null };
      if (qe) throw qe;

      return json({
        forms: (forms ?? []).map((f) => ({
          ...f,
          questions: (questions ?? []).filter((q: Question) => q.form_id === f.id),
        })),
      });
    }

    if (body.action === "submit") {
      const formId = String(body.formId ?? "");
      const incoming: IncomingAnswer[] = Array.isArray(body.answers) ? body.answers : [];
      const isAnonymous = body.isAnonymous === true;
      const employeeName = isAnonymous ? null : (String(body.employeeName ?? "").trim().slice(0, 120) || null);

      const { data: form, error: formErr } = await admin
        .from("feedback_forms")
        .select("id,title,active_version_id")
        .eq("id", formId)
        .eq("audience_type", "STAFF")
        .eq("status", "published")
        .eq("is_active", true)
        .maybeSingle();
      if (formErr) throw formErr;
      if (!form) return json({ error: "This form is no longer available" }, 404);

      const { data: questions, error: qe } = await admin
        .from("feedback_questions")
        .select("*")
        .eq("form_id", formId)
        .eq("is_active", true)
        .order("order_index");
      if (qe) throw qe;

      const answerMap = new Map<string, string | string[] | number | null>();
      for (const a of incoming) {
        if (typeof a?.questionId === "string") answerMap.set(a.questionId, a.value ?? null);
      }

      const rows: { q: Question; value: string | string[] | number | null }[] = [];
      for (const q of (questions ?? []) as Question[]) {
        if (q.type === "section") continue;
        if (!isVisible(q, answerMap, questions as Question[])) continue;
        const value = answerMap.get(q.id) ?? null;
        const empty = value === null || value === "" || (Array.isArray(value) && value.length === 0);
        if (q.required && empty) return json({ error: `Please answer: ${q.text_en}` }, 400);
        const problem = validateAnswer(q, value);
        if (problem) return json({ error: `${q.text_en}: ${problem}` }, 400);
        rows.push({ q, value });
      }

      const { data: response, error: re } = await admin
        .from("feedback_responses")
        .insert({
          form_id: formId,
          form_version_id: form.active_version_id,
          patient_id: `staff-${crypto.randomUUID()}`,
          patient_name: isAnonymous ? "Anonymous Staff" : (employeeName ?? "Staff Member"),
          visit_type: "staff",
          visit_date: new Date().toISOString().split("T")[0],
          visit_category: "STAFF",
          audience_type: "STAFF",
          language: "en",
          status: "pending",
          session_id: `staff-${crypto.randomUUID()}`,
          employee_name: employeeName,
          employee_id_ref: null,
          is_anonymous_response: isAnonymous,
          submitter_department_id: null,
        })
        .select("id")
        .single();
      if (re) throw re;

      const answerRows = rows.map(({ q, value }) => ({
        response_id: response.id,
        question_id: q.id,
        question_snapshot: q,
        answer_value: Array.isArray(value) ? null : (value === null ? null : String(value)),
        answer_values: Array.isArray(value) ? value : null,
        rating_value: typeof value === "number" ? value : null,
        is_na: false,
      }));
      if (answerRows.length > 0) {
        const { error: ae } = await admin.from("feedback_answers").insert(answerRows);
        if (ae) throw ae;
      }

      return json({ ok: true, responseId: response.id });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (cause) {
    console.error("staff-feedback failed", cause);
    return json({ error: "Could not complete the request. Please try again." }, 500);
  }
});
