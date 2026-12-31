import { createClient } from '@supabase/supabase-js';
import { format } from 'date-fns';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface ReportRow {
  [key: string]: string | number | null;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function getReportTitle(reportType: string): string {
  switch (reportType) {
    case 'responses': return 'Patient Responses';
    case 'complaints': return 'Complaints Report';
    case 'departments': return 'Department Analytics';
    case 'audit': return 'Audit Log';
    default: return 'Report';
  }
}

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'Server configuration error.' }, 503);
  }

  let body: { reportType: string; dateFrom: string; dateTo: string; dept?: string };
  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const { reportType, dateFrom, dateTo } = body;
  if (!reportType || !dateFrom || !dateTo) {
    return json({ error: 'Report type, date from, and date to are required.' }, 400);
  }

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return json({ error: 'Not authenticated.' }, 401);
  }

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) return json({ error: 'Not authenticated.' }, 401);

  if (!serviceRoleKey) return json({ error: 'Server missing service role key.' }, 503);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: profile } = await adminClient.from('profiles').select('role,is_active').eq('id', user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) {
    return json({ error: 'Not authorized.' }, 403);
  }

  const start = dateFrom;
  const end = dateTo;
  const reportTitle = getReportTitle(reportType);
  let headers: string[] = [];
  let rows: ReportRow[] = [];
  let summary: { label: string; value: string }[] = [];
  let deptLabel = 'All Departments';

  try {
    if (body.dept && body.dept !== 'all') {
      const { data: deptRow } = await adminClient.from('departments').select('name').eq('id', body.dept).maybeSingle();
      if (deptRow) deptLabel = deptRow.name;
    }

    if (reportType === 'responses') {
      let q = adminClient.from('feedback_responses')
        .select('id, response_number, patient_name, patient_id, department_name_raw, doctor_name_raw, visit_category, visit_from_date, visit_date, ward_type, room_number, submitted_at, language, overall_rating, recommendation_score, status, patient_visits(visit_number), feedback_answers(question_snapshot, answer_value, answer_values, rating_value, is_na), feedback_attachments(file_name)')
        .gte('submitted_at', start).lte('submitted_at', end).order('submitted_at', { ascending: false });
      if (body.dept && body.dept !== 'all') q = q.eq('department_id', body.dept);
      const { data, error } = await q;
      if (error) throw error;
      headers = ['ID', 'Patient Name', 'Patient ID', 'Department', 'Doctor', 'Visit Category', 'Visit Date', 'IPD No.', 'Ward', 'Bed', 'Submitted At', 'Language', 'Overall Rating', 'Rec Score', 'Status', 'Answer Details', 'Attachments'];
      rows = (data || []).map((r) => ({
        ID: r.response_number,
        'Patient Name': r.patient_name || '',
        'Patient ID': r.patient_id || '',
        Department: r.department_name_raw || '',
        Doctor: r.doctor_name_raw || '',
        'Visit Category': r.visit_category || '',
        'Visit Date': r.visit_from_date || r.visit_date || '',
        'IPD No.': r.visit_category === 'INPATIENT' ? ((r.patient_visits as unknown as { visit_number: string | null } | null)?.visit_number || '') : '',
        Ward: r.visit_category === 'INPATIENT' ? (r.ward_type || '') : '',
        Bed: r.visit_category === 'INPATIENT' ? (r.room_number || '') : '',
        'Submitted At': format(new Date(r.submitted_at), 'yyyy-MM-dd HH:mm'),
        Language: r.language,
        'Overall Rating': r.overall_rating != null ? String(r.overall_rating) : '',
        'Rec Score': r.recommendation_score != null ? String(r.recommendation_score) : '',
        Status: r.status,
        'Answer Details': ((r.feedback_answers as Array<{ question_snapshot?: { text_en?: string }; answer_value?: string | null; answer_values?: unknown; rating_value?: number | null; is_na?: boolean }> | null) || [])
          .map((a) => `${a.question_snapshot?.text_en || 'Question'}: ${a.is_na ? 'N/A' : a.rating_value != null ? a.rating_value : a.answer_value || (Array.isArray(a.answer_values) ? a.answer_values.join('; ') : '')}`)
          .join(' | '),
        Attachments: ((r.feedback_attachments as Array<{ file_name: string }> | null) || []).map((f) => f.file_name).join('; '),
      }));
      const ratings = (data || []).filter((r) => r.overall_rating != null);
      summary = [
        { label: 'Total Responses', value: String((data || []).length) },
        { label: 'Avg Rating', value: ratings.length > 0 ? (ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length).toFixed(2) : '—' },
      ];
    } else if (reportType === 'complaints') {
      const { data, error } = await adminClient.from('complaints')
        .select('id, description, category, status, priority, created_at, resolved_at, resolution_notes, feedback_responses(patient_name, department_name_raw)')
        .gte('created_at', start).lte('created_at', end).order('created_at', { ascending: false });
      if (error) throw error;
      headers = ['ID', 'Patient', 'Department', 'Description', 'Category', 'Priority', 'Status', 'Created At', 'Resolved At', 'Resolution Notes'];
      rows = (data || []).map((c) => {
        const resp = c.feedback_responses as { patient_name?: string; department_name_raw?: string } | null;
        return {
          ID: c.id.slice(0, 8),
          Patient: resp?.patient_name || '',
          Department: resp?.department_name_raw || '',
          Description: c.description || '',
          Category: c.category || '',
          Priority: c.priority,
          Status: c.status,
          'Created At': format(new Date(c.created_at), 'yyyy-MM-dd HH:mm'),
          'Resolved At': c.resolved_at ? format(new Date(c.resolved_at), 'yyyy-MM-dd HH:mm') : '',
          'Resolution Notes': c.resolution_notes || '',
        };
      });
      const allComplaints = data || [];
      summary = [
        { label: 'Total Complaints', value: String(allComplaints.length) },
        { label: 'Open', value: String(allComplaints.filter((c) => ['open', 'assigned'].includes(c.status)).length) },
        { label: 'In Progress', value: String(allComplaints.filter((c) => c.status === 'in_progress').length) },
        { label: 'Resolved', value: String(allComplaints.filter((c) => ['resolved', 'closed'].includes(c.status)).length) },
      ];
    } else if (reportType === 'departments') {
      const [{ data: depts }, { data: responses }] = await Promise.all([
        adminClient.from('departments').select('id,name').eq('is_active', true),
        adminClient.from('feedback_responses').select('department_id,overall_rating,recommendation_score').gte('submitted_at', start).lte('submitted_at', end),
      ]);
      headers = ['Department', 'Total Responses', 'Avg Rating', 'Avg Rec Score', 'Positive %', 'Negative %'];
      rows = (depts || []).map((d) => {
        const dr = (responses || []).filter((r) => r.department_id === d.id);
        const ratings = dr.filter((r) => r.overall_rating != null);
        const recScores = dr.filter((r) => r.recommendation_score != null);
        const pos = ratings.filter((r) => (r.overall_rating || 0) >= 4).length;
        const neg = ratings.filter((r) => (r.overall_rating || 0) <= 2).length;
        return {
          Department: d.name,
          'Total Responses': dr.length,
          'Avg Rating': ratings.length > 0 ? (ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length).toFixed(2) : '0',
          'Avg Rec Score': recScores.length > 0 ? (recScores.reduce((s, r) => s + (r.recommendation_score || 0), 0) / recScores.length).toFixed(2) : '0',
          'Positive %': ratings.length > 0 ? Math.round((pos / ratings.length) * 100) + '%' : '0%',
          'Negative %': ratings.length > 0 ? Math.round((neg / ratings.length) * 100) + '%' : '0%',
        };
      });
      summary = [{ label: 'Departments', value: String((depts || []).length) }];
    } else if (reportType === 'audit') {
      const { data, error } = await adminClient.from('audit_logs')
        .select('*').gte('changed_at', start).lte('changed_at', end).order('changed_at', { ascending: false });
      if (error) throw error;
      headers = ['ID', 'Table', 'Record ID', 'Action', 'Changed By', 'Changed By Name', 'Changed At', 'Reason'];
      rows = (data || []).map((a) => ({
        ID: a.id.slice(0, 8),
        Table: a.table_name,
        'Record ID': a.record_id || '',
        Action: a.action,
        'Changed By': a.changed_by || '',
        'Changed By Name': a.changed_by_name || '',
        'Changed At': format(new Date(a.changed_at), 'yyyy-MM-dd HH:mm'),
        Reason: a.reason || '',
      }));
      summary = [{ label: 'Total Records', value: String((data || []).length) }];
    } else {
      return json({ error: 'Unknown report type.' }, 400);
    }

    try {
      await adminClient.from('audit_logs').insert({
        table_name: 'feedback_responses',
        action: 'report_export',
        changed_by: user.id,
        reason: `${reportType} report ${dateFrom}..${dateTo}`,
      });
    } catch (auditErr) {
      console.error('Audit log insert (report_export) failed:', auditErr);
    }

    return json({ title: reportTitle, headers, rows, summary, deptLabel });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Report generation failed.';
    return json({ error: msg }, 500);
  }
}
