/*
# Avron Hospital content update: IPD/OPD feedback forms, doctors, departments

1. Purpose
- Replaces the placeholder OPD question set and creates the full IPD question set
  with real Avron Hospital section-based questionnaires (English / Hindi / Gujarati).
- Adds a complaint question (is_complaint = true) to BOTH forms so complaints are
  created automatically on submission (voice note step already exists for both).
- Replaces the 8 placeholder doctors with the 19 real Avron consultants and adds
  the departments they belong to.

2. Departments
- New: Pulmonology & Critical Care, Infectious Diseases, General Medicine, Urology,
  Rheumatology, Dental & Maxillofacial Surgery, Internal Medicine, Gastroenterology,
  Internal Medicine & Critical Care (idempotent on unique code).
- Existing departments (Oncology, Neurology, Orthopedics, etc.) are reused.

3. Doctors
- All current doctors are set is_active = false (never deleted; historical
  references stay intact), then the 19 real doctors are upserted with fixed ids
  and is_active = true.

4. Feedback questions
- Old OPD questions are set is_active = false (kept for history).
- New IPD questions (fixed ids c1000000-...): sections A-F, four-level
  (Excellent/Good/Average/Poor) ratings, a Yes/No recommendation question,
  a suggestions/comments box and a complaint question.
- New OPD questions (fixed ids c0000000-...): facilities, doctor consultation,
  food/diet (health check-up patients only), overall experience, recommendation,
  suggestions and a complaint question.

5. Security
- No RLS changes: existing grants/policies on departments, doctors and
  feedback_questions continue to apply.
*/

-- ── 1. Departments ──────────────────────────────────────────────
INSERT INTO departments (id, name, code, is_active) VALUES
  ('d2000000-0000-0000-0000-000000000001', 'Pulmonology & Critical Care', 'PULM', true),
  ('d2000000-0000-0000-0000-000000000002', 'Infectious Diseases', 'IDCD', true),
  ('d2000000-0000-0000-0000-000000000003', 'General Medicine', 'GENM', true),
  ('d2000000-0000-0000-0000-000000000004', 'Urology', 'UROL', true),
  ('d2000000-0000-0000-0000-000000000005', 'Rheumatology', 'RHEU', true),
  ('d2000000-0000-0000-0000-000000000006', 'Dental & Maxillofacial Surgery', 'DENT', true),
  ('d2000000-0000-0000-0000-000000000007', 'Internal Medicine', 'IMED', true),
  ('d2000000-0000-0000-0000-000000000008', 'Gastroenterology', 'GAST', true),
  ('d2000000-0000-0000-0000-000000000009', 'Internal Medicine & Critical Care', 'IMCC', true)
ON CONFLICT (code) DO NOTHING;

-- ── 2. Doctors ──────────────────────────────────────────────────
UPDATE doctors SET is_active = false;

INSERT INTO doctors (id, name, specialization, department_id, is_active) VALUES
  ('dd000000-0000-0000-0000-000000000001', 'Dr. Gopal Raval', 'Pulmonology, Critical Care & Sleep Medicine', 'd2000000-0000-0000-0000-000000000001', true),
  ('dd000000-0000-0000-0000-000000000002', 'Dr. HOC Abhishek Kakroo', 'Medical Oncology & Hematology', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000003', 'Dr. HOC Bhavin Shah', 'Medical Oncology & Hematology', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000004', 'Dr. HOC Jay Dadhania', 'Medical Oncology', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000005', 'Dr. HOC Kalpesh Prajapati', 'Medical Oncology & Hematology', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000006', 'Dr. HOC Mansi Shah', 'Medical Oncology', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000007', 'Dr. HOC Sandip Shah', 'Medical Oncology, Hematology & BMT', 'd1000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000008', 'Dr. IDC Ketan Patel', 'Infectious Disease Control (IDC)', 'd2000000-0000-0000-0000-000000000002', true),
  ('dd000000-0000-0000-0000-000000000009', 'Dr. Paras J. Shah', 'General Physician', 'd2000000-0000-0000-0000-000000000003', true),
  ('dd000000-0000-0000-0000-000000000010', 'Dr. Ravi J Jain', 'Urologist & Genito-Urinary Surgeon', 'd2000000-0000-0000-0000-000000000004', true),
  ('dd000000-0000-0000-0000-000000000011', 'Dr. Sanjeev Mehta', 'Pediatric Neurology & Epileptology', 'd1000000-0000-0000-0000-000000000006', true),
  ('dd000000-0000-0000-0000-000000000012', 'Dr. Sanket Shah', 'Rheumatologist', 'd2000000-0000-0000-0000-000000000005', true),
  ('dd000000-0000-0000-0000-000000000013', 'Dr. Saurabh B Shah', 'Orthopedics & Joint Replacement', 'd1000000-0000-0000-0000-000000000003', true),
  ('dd000000-0000-0000-0000-000000000014', 'Dr. Shaswat Diwan', 'Oral & Maxillofacial Surgeon', 'd2000000-0000-0000-0000-000000000006', true),
  ('dd000000-0000-0000-0000-000000000015', 'Dr. Snehal K Trivedi', 'Diabetologist & Consulting Physician', 'd2000000-0000-0000-0000-000000000007', true),
  ('dd000000-0000-0000-0000-000000000016', 'Dr. Umang U Rathi', 'Clinical Gastroenterology & Hepatology', 'd2000000-0000-0000-0000-000000000008', true),
  ('dd000000-0000-0000-0000-000000000017', 'Dr. Vimal Ranka', 'Consulting Physician & Critical Care', 'd2000000-0000-0000-0000-000000000009', true),
  ('dd000000-0000-0000-0000-000000000018', 'Dr. Vipul M Patel', 'General Physician', 'd2000000-0000-0000-0000-000000000003', true),
  ('dd000000-0000-0000-0000-000000000019', 'Dr. Yakshat R Shah', 'Orthopedics & Joint Replacement', 'd1000000-0000-0000-0000-000000000003', true)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      specialization = EXCLUDED.specialization,
      department_id = EXCLUDED.department_id,
      is_active = true;

-- ── 3. IPD form questions (form b27a0756-7fae-4a6b-a7a1-1560420b8686) ──
INSERT INTO feedback_questions
  (id, form_id, order_index, type, required, text_en, text_hi, text_gu, section, section_hi, section_gu, is_active, is_complaint)
VALUES
  -- Section A: Communication & Information
  ('c1000000-0000-0000-0000-000000000001', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 1, 'four_level', true,
   'Were you informed clearly about your diagnosis and treatment plan?',
   'क्या आपको आपके निदान और उपचार योजना के बारे में स्पष्ट जानकारी दी गई थी?',
   'શું તમને તમારા નિદાન અને સારવાર પ્લાન વિશે સ્પષ્ટ માહિતી આપવામાં આવી હતી?',
   'Communication & Information', 'संवाद और जानकारी', 'વાતચીત અને માહિતી', true, false),
  ('c1000000-0000-0000-0000-000000000002', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 2, 'four_level', true,
   'Did the doctor/nurse explain your procedures/medicines in understandable language?',
   'क्या डॉक्टर/नर्स ने आपकी प्रक्रियाएँ/दवाएँ सरल और समझने योग्य भाषा में समझाईं?',
   'શું ડોક્ટર/નર્સે તમારી પ્રક્રિયાઓ/દવાઓ સરળ અને સમજાય તેવી ભાષામાં સમજાવી હતી?',
   'Communication & Information', 'संवाद और जानकारी', 'વાતચીત અને માહિતી', true, false),
  ('c1000000-0000-0000-0000-000000000003', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 3, 'four_level', true,
   'Were your questions and concerns addressed respectfully?',
   'क्या आपके प्रश्नों और चिंताओं का सम्मानपूर्वक समाधान किया गया?',
   'શું તમારા પ્રશ્નો અને ચિંતાઓનું આદરપૂર્વક નિરાકરણ કરવામાં આવ્યું હતું?',
   'Communication & Information', 'संवाद और जानकारी', 'વાતચીત અને માહિતી', true, false),
  ('c1000000-0000-0000-0000-000000000004', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 4, 'four_level', true,
   'Were you informed about expected costs and billing in advance?',
   'क्या आपको अनुमानित खर्च और बिलिंग के बारे में पहले से जानकारी दी गई थी?',
   'શું તમને અંદાજિત ખર્ચ અને બિલિંગ વિશે અગાઉથી જાણ કરવામાં આવી હતી?',
   'Communication & Information', 'संवाद और जानकारी', 'વાતચીત અને માહિતી', true, false),
  -- Section B: Respect, Privacy & Dignity
  ('c1000000-0000-0000-0000-000000000005', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 5, 'four_level', true,
   'Were you treated with dignity and respect by hospital staff?',
   'क्या अस्पताल स्टाफ ने आपके साथ गरिमा और सम्मान से व्यवहार किया?',
   'શું હોસ્પિટલ સ્ટાફ દ્વારા તમારી સાથે ગરિમા અને માન-સન્માન સાથે વ્યવહાર કરવામાં આવ્યો હતો?',
   'Respect, Privacy & Dignity', 'सम्मान, गोपनीयता और गरिमा', 'માન, પ્રાઇવસી અને ગરિમા', true, false),
  ('c1000000-0000-0000-0000-000000000006', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 6, 'four_level', true,
   'Was your privacy maintained during examination and treatment?',
   'क्या जांच और उपचार के दौरान आपकी गोपनीयता बनाए रखी गई?',
   'શું તપાસ અને સારવાર દરમિયાન તમારી પ્રાઇવસી / ગોપનીયતા જાળવવામાં આવી હતી?',
   'Respect, Privacy & Dignity', 'सम्मान, गोपनीयता और गरिमा', 'માન, પ્રાઇવસી અને ગરિમા', true, false),
  ('c1000000-0000-0000-0000-000000000007', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 7, 'four_level', true,
   'Did staff respect your cultural or personal preferences?',
   'क्या स्टाफ ने आपकी सांस्कृतिक या व्यक्तिगत पसंदों का सम्मान किया?',
   'શું સ્ટાફે તમારી સાંસ્કૃતિક અથવા વ્યક્તિગત પસંદગીઓનું સન્માન કર્યું હતું?',
   'Respect, Privacy & Dignity', 'सम्मान, गोपनीयता और गरिमा', 'માન, પ્રાઇવસી અને ગરિમા', true, false),
  -- Section C: Facilities & Environment
  ('c1000000-0000-0000-0000-000000000008', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 8, 'four_level', true,
   'Cleanliness of wards, toilets, and surroundings',
   'वार्ड, शौचालय और आसपास की सफाई',
   'વોર્ડ, ટોયલેટ અને આસપાસની સ્વચ્છતા',
   'Facilities & Environment', 'सुविधाएँ और वातावरण', 'સુવિધાઓ અને વાતાવરણ', true, false),
  ('c1000000-0000-0000-0000-000000000009', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 9, 'four_level', true,
   'Comfort of waiting and patient areas',
   'प्रतीक्षा और मरीज़ क्षेत्रों की आरामदायकता',
   'વેઇટિંગ અને પેશન્ટ એરિયાની આરામદાયકતા',
   'Facilities & Environment', 'सुविधाएँ और वातावरण', 'સુવિધાઓ અને વાતાવરણ', true, false),
  ('c1000000-0000-0000-0000-000000000010', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 10, 'four_level', true,
   'Availability of drinking water/food services',
   'पीने के पानी/भोजन सेवा की उपलब्धता',
   'પીવાના પાણી / ભોજન સેવાની ઉપલબ્ધતા',
   'Facilities & Environment', 'सुविधाएँ और वातावरण', 'સુવિધાઓ અને વાતાવરણ', true, false),
  -- Section D: Timeliness & Coordination
  ('c1000000-0000-0000-0000-000000000011', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 11, 'four_level', true,
   'Waiting time for consultation / admission / discharge',
   'परामर्श / भर्ती / छुट्टी के लिए प्रतीक्षा समय',
   'કન્સલ્ટેશન / એડમિશન / ડિસ્ચાર્જ માટેનો વેઇટિંગ ટાઇમ',
   'Timeliness & Coordination', 'समय पालन और समन्वय', 'સમયપાલન અને સંકલન', true, false),
  ('c1000000-0000-0000-0000-000000000012', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 12, 'four_level', true,
   'Coordination between doctors, nurses, and support staff',
   'डॉक्टरों, नर्सों और सहायक स्टाफ के बीच समन्वय',
   'ડોક્ટરો, નર્સો અને સપોર્ટ સ્ટાફ વચ્ચેનું સંકલન',
   'Timeliness & Coordination', 'समय पालन और समन्वय', 'સમયપાલન અને સંકલન', true, false),
  ('c1000000-0000-0000-0000-000000000013', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 13, 'four_level', true,
   'Information about next follow-up or home care',
   'अगली फॉलो-अप या होम केयर के बारे में जानकारी',
   'આગામી ફોલો-અપ અથવા હોમ કેર વિશેની માહિતી',
   'Timeliness & Coordination', 'समय पालन और समन्वय', 'સમયપાલન અને સંકલન', true, false),
  -- Section E: Overall Experience
  ('c1000000-0000-0000-0000-000000000014', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 14, 'four_level', true,
   'Overall experience with the hospital',
   'अस्पताल के साथ समग्र अनुभव',
   'હોસ્પિટલ સાથેનો એકંદર અનુભવ',
   'Overall Experience', 'समग्र अनुभव', 'એકંદર અનુભવ', true, false),
  ('c1000000-0000-0000-0000-000000000015', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 15, 'yn', true,
   'Would you recommend this hospital to others?',
   'क्या आप इस अस्पताल की अन्य लोगों को सिफारिश करेंगे?',
   'શું તમે આ હોસ્પિટલની ભલામણ અન્ય લોકોને કરશો?',
   'Overall Experience', 'समग्र अनुभव', 'એકંદર અનુભવ', true, false),
  -- Section F: Suggestions / Comments & Sign-off
  ('c1000000-0000-0000-0000-000000000016', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 16, 'text', false,
   'Suggestions / Comments',
   'सुझाव / टिप्पणियाँ',
   'સૂચનો / ટિપ્પણી',
   'Suggestions & Comments', 'सुझाव और टिप्पणी', 'સૂચનો અને ટિપ્પણી', true, false),
  ('c1000000-0000-0000-0000-000000000017', 'b27a0756-7fae-4a6b-a7a1-1560420b8686', 17, 'text', false,
   'Do you have any complaints or concerns you would like us to address?',
   'क्या कोई शिकायत या चिंता है जिसे आप चाहेंगे कि हम उसे सुधारें?',
   'કોઈ ફરિયાદ અથવા ચિંતા જે તમે ઇચ્છો છો કે અમે તેને સંબોધિત કરીએ?',
   'Suggestions & Comments', 'सुझाव और टिप्पणी', 'સૂચનો અને ટિપ્પણી', true, true)
ON CONFLICT (id) DO UPDATE
  SET form_id = EXCLUDED.form_id,
      order_index = EXCLUDED.order_index,
      type = EXCLUDED.type,
      required = EXCLUDED.required,
      text_en = EXCLUDED.text_en,
      text_hi = EXCLUDED.text_hi,
      text_gu = EXCLUDED.text_gu,
      section = EXCLUDED.section,
      section_hi = EXCLUDED.section_hi,
      section_gu = EXCLUDED.section_gu,
      is_active = true,
      is_complaint = EXCLUDED.is_complaint;

-- ── 4. OPD form questions (form f0000000-0000-0000-0000-000000000001) ──
UPDATE feedback_questions SET is_active = false
WHERE form_id = 'f0000000-0000-0000-0000-000000000001'
  AND id::text NOT LIKE 'c0000000-%';

INSERT INTO feedback_questions
  (id, form_id, order_index, type, required, text_en, text_hi, text_gu, description_en, section, section_hi, section_gu, is_active, is_complaint)
VALUES
  -- OPD Facilities
  ('c0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 1, 'four_level', true,
   'Hospital cleanliness', 'अस्पताल की सफाई', 'હોસ્પિટલની સાફ-સફાઈ', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001', 2, 'four_level', true,
   'OPD facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001', 3, 'four_level', true,
   'Behaviour of the OPD reception executive', 'OPD रिसेप्शन कर्मचारी का व्यवहार', 'રિસેપ્શનના કર્મચારીનો વ્યવહાર', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001', 4, 'four_level', true,
   'Was your appointment on schedule?', 'क्या आपको अपॉइंटमेंट समय पर मिला?', 'એપોઇન્ટમેન્ટ સમય પ્રમાણે મળી કે કેમ', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000005', 'f0000000-0000-0000-0000-000000000001', 5, 'four_level', true,
   'Waiting area and other facilities', 'प्रतीक्षा क्षेत्र और अन्य सुविधाएँ', 'OPD માં બેસવા માટે તેમજ અન્ય સગવડ', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000006', 'f0000000-0000-0000-0000-000000000001', 6, 'four_level', true,
   'OPD ambience', 'OPD का माहौल', 'OPD નું વાતાવરણ', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  ('c0000000-0000-0000-0000-000000000007', 'f0000000-0000-0000-0000-000000000001', 7, 'four_level', true,
   'Payment process explanation', 'बिल भुगतान की प्रक्रिया', 'બિલ ભરવાની પ્રક્રિયા', NULL,
   'OPD Facilities', 'OPD सुविधाएँ', 'OPD ની સગવડો', true, false),
  -- Doctor Consultation
  ('c0000000-0000-0000-0000-000000000008', 'f0000000-0000-0000-0000-000000000001', 8, 'four_level', true,
   'Doctor consultation', 'डॉक्टर से परामर्श', 'ડોક્ટર સાથેનો પરામર્શ', NULL,
   'Doctor Consultation', 'डॉक्टर सेवा', 'ડોક્ટરને બતાવવા માટેની સેવા', true, false),
  ('c0000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000001', 9, 'four_level', true,
   'Doctor''s further advice', 'डॉक्टर की सलाह-सूचन', 'ડોક્ટર તરફથી સલાહ-સૂચન', NULL,
   'Doctor Consultation', 'डॉक्टर सेवा', 'ડોક્ટરને બતાવવા માટેની સેવા', true, false),
  ('c0000000-0000-0000-0000-000000000010', 'f0000000-0000-0000-0000-000000000001', 10, 'four_level', true,
   'Doctor''s treatment', 'डॉक्टर द्वारा दी गई चिकित्सा', 'ડોક્ટર તરફથી મળેલ સારવાર', NULL,
   'Doctor Consultation', 'डॉक्टर सेवा', 'ડોક્ટરને બતાવવા માટેની સેવા', true, false),
  -- Food / Diet (health check-up patients only)
  ('c0000000-0000-0000-0000-000000000011', 'f0000000-0000-0000-0000-000000000001', 11, 'four_level', false,
   'Canteen service (Food / Diet)', 'कैंटीन सेवा (भोजन / आहार)', 'કેન્ટીનની સેવા (ફૂડ / ડાયેટ)',
   'Only for patients who visited for a health check-up',
   'Food / Diet', 'भोजन / आहार', 'કેન્ટીનની સેવા', true, false),
  -- Overall Experience
  ('c0000000-0000-0000-0000-000000000012', 'f0000000-0000-0000-0000-000000000001', 12, 'four_level', true,
   'Overall experience with the hospital', 'अस्पताल के साथ समग्र अनुभव', 'હોસ્પિટલ સાથેનો એકંદર અનુભવ', NULL,
   'Overall Experience', 'समग्र अनुभव', 'એકંદર અનુભવ', true, false),
  ('c0000000-0000-0000-0000-000000000013', 'f0000000-0000-0000-0000-000000000001', 13, 'yn', true,
   'Would you recommend this hospital to others?', 'क्या आप इस अस्पताल की अन्य लोगों को सिफारिश करेंगे?', 'શું તમે આ હોસ્પિટલની ભલામણ અન્ય લોકોને કરશો?', NULL,
   'Overall Experience', 'समग्र अनुभव', 'એકંદર અનુભવ', true, false),
  ('c0000000-0000-0000-0000-000000000014', 'f0000000-0000-0000-0000-000000000001', 14, 'text', false,
   'Suggestions / Comments', 'सुझाव / टिप्पणियाँ', 'સૂचનો / ટિપ્પણી', NULL,
   'Suggestions & Comments', 'सुझाव और टिप्पणी', 'સૂચનો અને ટિપ્પણી', true, false),
  ('c0000000-0000-0000-0000-000000000015', 'f0000000-0000-0000-0000-000000000001', 15, 'text', false,
   'Do you have any complaints or concerns you would like us to address?', 'क्या कोई शिकायत या चिंता है जिसे आप चाहेंगे कि हम उसे सुधारें?', 'કોઈ ફરિયાદ અથવા ચિંતા જે તમે ઇચ્છો છો કે અમે તેને સંબોધિત કરીએ?', NULL,
   'Suggestions & Comments', 'सुझाव और टिप्पणी', 'સૂચનો અને ટિપ્પણી', true, true)
ON CONFLICT (id) DO UPDATE
  SET form_id = EXCLUDED.form_id,
      order_index = EXCLUDED.order_index,
      type = EXCLUDED.type,
      required = EXCLUDED.required,
      text_en = EXCLUDED.text_en,
      text_hi = EXCLUDED.text_hi,
      text_gu = EXCLUDED.text_gu,
      description_en = EXCLUDED.description_en,
      section = EXCLUDED.section,
      section_hi = EXCLUDED.section_hi,
      section_gu = EXCLUDED.section_gu,
      is_active = true,
      is_complaint = EXCLUDED.is_complaint;
