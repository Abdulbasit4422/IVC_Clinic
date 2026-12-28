/* The only file you need to edit. */
window.CLINIC_CONFIG = {
  // Paste the web app URL from Google Apps Script between the quotes. It ends in /exec
  // While this is empty the app runs in practice mode with made-up patients.
  apiUrl: 'https://script.google.com/macros/s/AKfycbwFjH16kyrX7GSOl19eVow6ZDrBFV-mXIlHbCT1_Ip1W68FN-aEi_ykuWiXCCRg1KlMJA/exec',  // Paste your /exec web app URL here

  event: '117th Islamic Vacation Course',
  centre: 'Ogunmakin, Ogun State',

  // Patients up to and including this age are sent to the Kiddie Clinic by default.
  kiddieMaxAge: 12,

  // Choices offered on the forms. Edit freely.
  categories: ['Kiddies', 'Secondary school', 'Undergraduate', 'Adult / worker', 'Organiser / volunteer', 'Visitor'],
  states: ['Abia', 'Akwa Ibom', 'Anambra', 'Bayelsa', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Imo', 'Lagos', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Rivers', 'Other'],
  conditions: ['Asthma', 'Sickle cell disease', 'Peptic ulcer', 'Hypertension', 'Diabetes', 'Epilepsy', 'G6PD deficiency'],
  diagnoses: ['Malaria', 'Upper respiratory infection', 'Peptic ulcer disease', 'Gastroenteritis', 'Typhoid fever', 'Muscle or joint pain', 'Headache', 'Allergic reaction', 'Asthma attack', 'Exhaustion / dehydration', 'Skin infection', 'Wound or injury', 'Conjunctivitis', 'Menstrual pain', 'Urinary tract infection', 'Sickle cell crisis'],
  // type: 'posneg' (positive / negative), 'number' (with a unit) or 'text'
  tests: [
    { name: 'Malaria RDT', type: 'posneg' }, { name: 'Malaria parasite (film)', type: 'text' }, { name: 'Random blood sugar', type: 'number', unit: 'mg/dL' },
    { name: 'PCV', type: 'number', unit: '%' }, { name: 'Full blood count', type: 'text', image: true }, { name: 'Urinalysis', type: 'text' }, { name: 'Widal test', type: 'text' },
    { name: 'Pregnancy test (urine)', type: 'posneg' }, { name: 'Blood group', type: 'text' }, { name: 'Genotype', type: 'text' }, { name: 'Stool microscopy', type: 'text' }
  ],
  // Shown on the daily report, to spot an outbreak early.
  watch: ['Gastroenteritis', 'Malaria', 'Upper respiratory infection', 'Typhoid fever', 'Conjunctivitis', 'Skin infection'],

  // Treatment modalities for the physiotherapy unit.
  physioModalities: [
    'Manual therapy / Joint mobilisation', 'Soft tissue massage', 'Therapeutic exercise',
    'TENS', 'Ultrasound therapy', 'Heat therapy', 'Cold therapy / Ice pack',
    'Strapping / Taping', 'Gait training / Crutch walking',
    'Postural education', 'Breathing exercises', 'Home exercise program'
  ]
};
