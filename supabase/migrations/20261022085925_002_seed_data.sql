
/*
# Avron Insights — Seed Data
Inserts departments, doctors, default OPD form and 11 questions. All idempotent.
*/

-- DEPARTMENTS
INSERT INTO departments (id, name, name_hi, name_gu, code) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'General OPD', 'सामान्य OPD', 'સામાન્ય OPD', 'GOPD'),
  ('d1000000-0000-0000-0000-000000000002', 'Cardiology', 'हृदयरोग विभाग', 'હૃદયરોગ વિભાગ', 'CARD'),
  ('d1000000-0000-0000-0000-000000000003', 'Orthopedics', 'अस्थि रोग विभाग', 'અસ્થિ રોગ વિભાગ', 'ORTH'),
  ('d1000000-0000-0000-0000-000000000004', 'Pediatrics', 'बाल रोग विभाग', 'બાળ રોગ વિભાગ', 'PEDS'),
  ('d1000000-0000-0000-0000-000000000005', 'Gynecology', 'स्त्री रोग विभाग', 'સ્ત્રી રોગ વિભાગ', 'GYNE'),
  ('d1000000-0000-0000-0000-000000000006', 'Neurology', 'तंत्रिका विभाग', 'ન્યુરોલૉજી', 'NEUR'),
  ('d1000000-0000-0000-0000-000000000007', 'Oncology', 'कैंसर विभाग', 'ઓન્કોલૉજી', 'ONCO'),
  ('d1000000-0000-0000-0000-000000000008', 'Emergency', 'आपातकालीन', 'ઈમર્જન્સી', 'EMRG'),
  ('d1000000-0000-0000-0000-000000000009', 'Radiology', 'रेडियोलॉजी', 'રેડિયોલૉજી', 'RADI'),
  ('d1000000-0000-0000-0000-000000000010', 'Pharmacy', 'फार्मेसी', 'ફાર્મસી', 'PHAR')
ON CONFLICT (code) DO NOTHING;

-- DOCTORS
INSERT INTO doctors (id, name, department_id, specialization) VALUES
  ('dc000000-0000-0000-0000-000000000001', 'Dr. Priya Sharma', 'd1000000-0000-0000-0000-000000000001', 'General Medicine'),
  ('dc000000-0000-0000-0000-000000000002', 'Dr. Ramesh Patel', 'd1000000-0000-0000-0000-000000000002', 'Interventional Cardiology'),
  ('dc000000-0000-0000-0000-000000000003', 'Dr. Anita Mehta', 'd1000000-0000-0000-0000-000000000003', 'Joint Replacement'),
  ('dc000000-0000-0000-0000-000000000004', 'Dr. Vikram Desai', 'd1000000-0000-0000-0000-000000000004', 'Neonatology'),
  ('dc000000-0000-0000-0000-000000000005', 'Dr. Sonal Joshi', 'd1000000-0000-0000-0000-000000000005', 'High-Risk Pregnancy'),
  ('dc000000-0000-0000-0000-000000000006', 'Dr. Deepak Nair', 'd1000000-0000-0000-0000-000000000006', 'Epilepsy & Stroke'),
  ('dc000000-0000-0000-0000-000000000007', 'Dr. Kavita Shah', 'd1000000-0000-0000-0000-000000000007', 'Medical Oncology'),
  ('dc000000-0000-0000-0000-000000000008', 'Dr. Arjun Verma', 'd1000000-0000-0000-0000-000000000008', 'Emergency Medicine')
ON CONFLICT DO NOTHING;

-- DEFAULT FORM
INSERT INTO feedback_forms (id, title, description, is_active, is_draft, version)
VALUES (
  'f0000000-0000-0000-0000-000000000001',
  'OPD Patient Feedback',
  'Standard outpatient department feedback form for Avron Hospital',
  true, false, 1
)
ON CONFLICT (id) DO NOTHING;

-- QUESTIONS
INSERT INTO feedback_questions (id, form_id, order_index, type, required, text_en, text_hi, text_gu, section, section_hi, section_gu) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 1, 'smiley', true,
    'How would you rate your overall experience at Avron Hospital?',
    'अवरोन अस्पताल में आपके समग्र अनुभव को आप कैसे रेट करेंगे?',
    'અવ્રોન હૉસ્પિટલ ખાતે તમારા એકંદર અનુભવને તમે કેવી રીતે રેટ કરો છો?',
    'Overall Experience', 'समग्र अनुभव', 'એકંદર અનુભવ'),
  ('b0000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001', 2, 'smiley', true,
    'How satisfied were you with your doctor''s behaviour and communication?',
    'आप अपने डॉक्टर के व्यवहार और संचार से कितने संतुष्ट थे?',
    'તમારા ડૉક્ટરના વર્તન અને વાતચીત અંગે તમે કેટલા સંતુષ્ટ હતા?',
    'Medical Care', 'चिकित्सा देखभाल', 'તબીબી સંભાળ'),
  ('b0000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001', 3, 'smiley', true,
    'How would you rate the nursing care and staff behaviour?',
    'नर्सिंग देखभाल और स्टाफ के व्यवहार को आप कैसे रेट करेंगे?',
    'નર્સિંગ સંભાળ અને સ્ટાફના વર્તનને તમે કેવી રીતે રેટ કરો છો?',
    'Medical Care', 'चिकित्सा देखभाल', 'તબીબી સંભાળ'),
  ('b0000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001', 4, 'smiley', true,
    'How clean and hygienic was the hospital?',
    'अस्पताल कितना स्वच्छ और स्वास्थ्यकर था?',
    'હૉસ્પિટલ કેટલી સ્વચ્છ અને આરોગ્યપ્રદ હતી?',
    'Facilities', 'सुविधाएं', 'સુવિધાઓ'),
  ('b0000000-0000-0000-0000-000000000005', 'f0000000-0000-0000-0000-000000000001', 5, 'smiley', true,
    'How was your experience at the reception and registration desk?',
    'स्वागत और पंजीकरण काउंटर पर आपका अनुभव कैसा था?',
    'સ્વાગત અને નોંધણી કાઉન્ટર પર તમારો અનુભવ કેવો હતો?',
    'Facilities', 'सुविधाएं', 'સુવિધાઓ'),
  ('b0000000-0000-0000-0000-000000000006', 'f0000000-0000-0000-0000-000000000001', 6, 'smiley', true,
    'How satisfied were you with the waiting time?',
    'प्रतीक्षा समय से आप कितने संतुष्ट थे?',
    'રાહ જોવાના સમય અંગે તમે કેટલા સંતુષ્ટ હતા?',
    'Facilities', 'सुविधाएं', 'સુવિધાઓ'),
  ('b0000000-0000-0000-0000-000000000007', 'f0000000-0000-0000-0000-000000000001', 7, 'smiley', false,
    'How would you rate your billing experience?',
    'बिलिंग अनुभव को आप कैसे रेट करेंगे?',
    'તમારા બિલિંગ અનુભવને તમે કેવી રીતે રેટ કરો છો?',
    'Facilities', 'सुविधाएं', 'સુવિધાઓ'),
  ('b0000000-0000-0000-0000-000000000008', 'f0000000-0000-0000-0000-000000000001', 8, 'smiley', true,
    'Were you given adequate information and guidance about your treatment?',
    'क्या आपको अपने उपचार के बारे में पर्याप्त जानकारी और मार्गदर्शन दिया गया था?',
    'શું તમને તમારી સારવાર વિશે પૂરતી માહિતી અને માર્ગદર્શન આપવામાં આવ્યું હતું?',
    'Information', 'जानकारी', 'માહિતી'),
  ('b0000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000001', 9, 'scale', true,
    'On a scale of 0-10, how likely are you to recommend Avron Hospital to family or friends?',
    '0 से 10 के पैमाने पर, आप Avron अस्पताल को परिवार या मित्रों को कितनी संभावना से अनुशंसित करेंगे?',
    '0 થી 10 ના સ્કેલ પર, તમે Avron હૉસ્પિટલ ને પરિવાર અથવા મિત્રોને ભલામણ કરવાની કેટલી સંભાવના છે?',
    'Recommendation', 'सिफारिश', 'ભલામણ'),
  ('b0000000-0000-0000-0000-000000000010', 'f0000000-0000-0000-0000-000000000001', 10, 'text', false,
    'Do you have any suggestions or areas for improvement?',
    'क्या आपके पास कोई सुझाव या सुधार के क्षेत्र हैं?',
    'શું તમારી પાસે કોઈ સૂચનો અથવા સુધારા માટેના ક્ષેત્રો છે?',
    'Feedback', 'प्रतिक्रिया', 'પ્રતિભાવ'),
  ('b0000000-0000-0000-0000-000000000011', 'f0000000-0000-0000-0000-000000000001', 11, 'text', false,
    'Any complaints or concerns you would like us to address?',
    'कोई शिकायत या चिंता जो आप चाहते हैं कि हम उसका समाधान करें?',
    'કોઈ ફરિયાદ અથવા ચિંતા જે તમે ઇચ્છો છો કે અમે તેને સંબોધીએ?',
    'Feedback', 'प्रतिक्रिया', 'પ્રતિભાવ')
ON CONFLICT (id) DO NOTHING;

-- Form version snapshot
INSERT INTO feedback_form_versions (id, form_id, version_number, snapshot)
VALUES (
  'e0000000-0000-0000-0000-000000000001',
  'f0000000-0000-0000-0000-000000000001',
  1,
  '{"form_id": "f0000000-0000-0000-0000-000000000001", "title": "OPD Patient Feedback", "version": 1}'::jsonb
)
ON CONFLICT (form_id, version_number) DO NOTHING;

UPDATE feedback_forms
SET active_version_id = 'e0000000-0000-0000-0000-000000000001'
WHERE id = 'f0000000-0000-0000-0000-000000000001'
  AND active_version_id IS NULL;
