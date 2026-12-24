import type { LanguageCode, WorkspaceMode } from './types';

export interface LanguageMeta {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  rtl: boolean;
}

export const LANGUAGES: LanguageMeta[] = [
  { code: 'en', label: 'EN', nativeLabel: 'English', rtl: false },
  { code: 'ar', label: 'العربية', nativeLabel: 'العربية', rtl: true },
  { code: 'ta', label: 'தமிழ்', nativeLabel: 'தமிழ்', rtl: false },
  { code: 'hi', label: 'हिन्दी', nativeLabel: 'हिन्दी', rtl: false },
  { code: 'ur', label: 'اردو', nativeLabel: 'اردو', rtl: true },
  { code: 'tl', label: 'TL', nativeLabel: 'Tagalog', rtl: false },
];

export function isRtlLanguage(lang: LanguageCode): boolean {
  return lang === 'ar' || lang === 'ur';
}

export interface DemoPreset {
  id: 'dubai_wbgt' | 'uae_flood' | 'us_fema';
  mode: WorkspaceMode;
  shortTitle: string;
  prompt: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'dubai_wbgt',
    mode: 'heat',
    shortTitle: 'Dubai Outdoor Shift · Live WBGT',
    prompt:
      'Check live WBGT heat stress and nearby cooling shelters for an 8-hour outdoor construction shift in Dubai today.',
  },
  {
    id: 'uae_flood',
    mode: 'relief',
    shortTitle: 'UAE Flood Insurance Rejection · Audit',
    prompt: `Please audit this UAE motor insurance flood rejection letter and prepare a verified appeal packet:

Insurer: Al-Bahr Gulf Motor Insurance PJSC (Dubai, UAE)
Policy #: UAE-COMP-2024-88412 (Comprehensive Motor Insurance)
Claim #: CLM-DXB-042024-9918
Date of Loss: April 16, 2024 — Heavy Rainstorm & Flash Flooding, Al Quoz, Dubai

Notice of Claim Rejection:
Following inspection of your vehicle damaged during the April 2024 Dubai rainfall event, your comprehensive claim is hereby REJECTED. Our technical committee determined that water ingress resulted from a Natural Disaster ("Act of God") and alleged driver negligence by entering waterlogged streets. You may submit an internal complaint within 30 calendar days before escalating to Sanadak.`,
  },
  {
    id: 'us_fema',
    mode: 'relief',
    shortTitle: 'US FEMA Letter · Info Request Check',
    prompt: `Please audit this FEMA disaster assistance determination letter and tell me if I am permanently denied:

Agency: Federal Emergency Management Agency (FEMA) — Individual Assistance Program
FEMA Registration #: 642918305
Disaster #: DR-4829-FL
Notice Date: October 28, 2026

Determination Notice — Not Eligible At This Time:
We reviewed your application for Housing Assistance and determined you are currently ineligible because FEMA could not verify occupancy of the damaged primary residence at the time of the disaster, and we have not yet received your homeowners insurance settlement or denial letter. You have 60 days from the date of this letter to submit proof of occupancy (such as a utility bill, lease agreement, or government ID) and your insurance determination letter for reconsideration.`,
  },
];

export interface UiStrings {
  emptyHeading: string;
  composerPlaceholderHeat: string;
  composerPlaceholderRelief: string;
  newSession: string;
  modeHeat: string;
  modeRelief: string;
  recentSessions: string;
  searchSessions: string;
  noSessions: string;
  impactTrigger: string;
  geminiConnected: string;
  demoFallback: string;
  demoFallbackShort: string;
  traceDrawerTitle: string;
  disclaimerFooter: string;
  attachFile: string;
  send: string;
  stop: string;
  copy: string;
  copied: string;
  retry: string;
  edit: string;
  approveDownloadPdf: string;
  editNotes: string;
  reject: string;
  safeInShade: string;
  needWater: string;
  emergencyCall: string;
  lightMode: string;
  darkMode: string;
}

const STRINGS: Record<LanguageCode, UiStrings> = {
  en: {
    emptyHeading: 'Where do you need protection or relief today?',
    composerPlaceholderHeat: 'Ask for live WBGT & cooling shelters in any city, or paste a relief letter...',
    composerPlaceholderRelief: 'Paste an insurance rejection or FEMA letter, or attach a PDF / TXT...',
    newSession: 'New Session',
    modeHeat: 'Heat & Shelters',
    modeRelief: 'Relief Audit',
    recentSessions: 'Recent Sessions',
    searchSessions: 'Search sessions...',
    noSessions: 'No saved sessions yet.',
    impactTrigger: 'Impact & Verification',
    geminiConnected: 'Gemini Connected',
    demoFallback: 'Demo Mode — Set GEMINI_API_KEY in Environment',
    demoFallbackShort: 'Demo Mode',
    traceDrawerTitle: 'Agent Trace',
    disclaimerFooter: 'Not an emergency responder (call 999/112/911), doctor, or attorney.',
    attachFile: 'Attach PDF or TXT',
    send: 'Send',
    stop: 'Stop',
    copy: 'Copy',
    copied: 'Copied',
    retry: 'Retry',
    edit: 'Edit',
    approveDownloadPdf: 'Approve & Download PDF Packet',
    editNotes: 'Edit Notes',
    reject: 'Reject',
    safeInShade: 'Safe in Shade',
    needWater: 'Need Water',
    emergencyCall: 'Emergency 999/112/911',
    lightMode: 'Light',
    darkMode: 'Dark',
  },
  ar: {
    emptyHeading: 'أين تحتاج إلى الحماية أو الإغاثة اليوم؟',
    composerPlaceholderHeat: 'اطلب قياس الحرارة WBGT ومراكز التبريد لأي مدينة، أو الصق خطاب التأمين...',
    composerPlaceholderRelief: 'الصق خطاب رفض التأمين أو خطاب FEMA، أو أرفق ملف PDF / TXT...',
    newSession: 'جلسة جديدة',
    modeHeat: 'الحرارة والملاجئ',
    modeRelief: 'تدقيق الإغاثة',
    recentSessions: 'الجلسات الأخيرة',
    searchSessions: 'ابحث في الجلسات...',
    noSessions: 'لا توجد جلسات محفوظة بعد.',
    impactTrigger: 'الأثر والتحقق',
    geminiConnected: 'Gemini متصل',
    demoFallback: 'الوضع التجريبي — اضبط GEMINI_API_KEY في البيئة',
    demoFallbackShort: 'الوضع التجريبي',
    traceDrawerTitle: 'تتبع الوكيل',
    disclaimerFooter: 'ليس جهة طوارئ (اتصل 999/112/911)، ولا طبيباً، ولا محامياً.',
    attachFile: 'إرفاق PDF أو TXT',
    send: 'إرسال',
    stop: 'إيقاف',
    copy: 'نسخ',
    copied: 'تم النسخ',
    retry: 'إعادة المحاولة',
    edit: 'تعديل',
    approveDownloadPdf: 'اعتماد وتنزيل ملف PDF',
    editNotes: 'تعديل الملاحظات',
    reject: 'رفض',
    safeInShade: 'آمن في الظل',
    needWater: 'أحتاج إلى ماء',
    emergencyCall: 'طوارئ 999/112/911',
    lightMode: 'فاتح',
    darkMode: 'داكن',
  },
  ta: {
    emptyHeading: 'இன்று உங்களுக்கு எங்கு பாதுகாப்பு அல்லது நிவாரணம் தேவை?',
    composerPlaceholderHeat: 'எந்த நகரத்திற்கும் நேரடி WBGT & குளிர்விப்பு மையங்களைக் கேளுங்கள்...',
    composerPlaceholderRelief: 'காப்பீட்டு நிராகரிப்பு அல்லது FEMA கடிதத்தை ஒட்டவும் அல்லது PDF/TXT இணைக்கவும்...',
    newSession: 'புதிய அமர்வு',
    modeHeat: 'வெப்பம் & மையங்கள்',
    modeRelief: 'நிவாரணத் தணிக்கை',
    recentSessions: 'சமீபத்திய அமர்வுகள்',
    searchSessions: 'அமர்வுகளைத் தேடு...',
    noSessions: 'சேமிக்கப்பட்ட அமர்வுகள் இல்லை.',
    impactTrigger: 'தாக்கம் & சரிபார்ப்பு',
    geminiConnected: 'Gemini இணைக்கப்பட்டது',
    demoFallback: 'டெமோ முறை — GEMINI_API_KEY அமைக்கவும்',
    demoFallbackShort: 'டெமோ முறை',
    traceDrawerTitle: 'முகவர் தடம்',
    disclaimerFooter: 'அவசர உதவியாளர் அல்ல (999/112/911 அழைக்கவும்), மருத்துவர் அல்லது வழக்கறிஞர் அல்ல.',
    attachFile: 'PDF அல்லது TXT இணைக்கவும்',
    send: 'அனுப்பு',
    stop: 'நிறுத்து',
    copy: 'நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    retry: 'மீண்டும் முயற்சி',
    edit: 'திருத்து',
    approveDownloadPdf: 'ஒப்புதல் & PDF பதிவிறக்கம்',
    editNotes: 'குறிப்புகளைத் திருத்து',
    reject: 'நிராகரி',
    safeInShade: 'நிழலில் பாதுகாப்பாக',
    needWater: 'தண்ணீர் தேவை',
    emergencyCall: 'அவசரம் 999/112/911',
    lightMode: 'வெளிச்சம்',
    darkMode: 'இருள்',
  },
  hi: {
    emptyHeading: 'आज आपको सुरक्षा या राहत कहाँ चाहिए?',
    composerPlaceholderHeat: 'किसी भी शहर का लाइव WBGT व कूलिंग शेल्टर पूछें, या राहत पत्र पेस्ट करें...',
    composerPlaceholderRelief: 'बीमा अस्वीकृति या FEMA पत्र पेस्ट करें, या PDF / TXT संलग्न करें...',
    newSession: 'नया सत्र',
    modeHeat: 'गर्मी और आश्रय',
    modeRelief: 'राहत ऑडिट',
    recentSessions: 'हाल के सत्र',
    searchSessions: 'सत्र खोजें...',
    noSessions: 'अभी कोई सहेजा गया सत्र नहीं है।',
    impactTrigger: 'प्रभाव और सत्यापन',
    geminiConnected: 'Gemini कनेक्टेड',
    demoFallback: 'डेमो मोड — Environment में GEMINI_API_KEY सेट करें',
    demoFallbackShort: 'डेमो मोड',
    traceDrawerTitle: 'एजेंट ट्रेस',
    disclaimerFooter: 'आपातकालीन सेवा नहीं (999/112/911 पर कॉल करें), न डॉक्टर और न ही वकील।',
    attachFile: 'PDF या TXT संलग्न करें',
    send: 'भेजें',
    stop: 'रोकें',
    copy: 'कॉपी',
    copied: 'कॉपी हो गया',
    retry: 'पुनः प्रयास',
    edit: 'संपादित करें',
    approveDownloadPdf: 'स्वीकृत करें और PDF डाउनलोड करें',
    editNotes: 'नोट्स संपादित करें',
    reject: 'अस्वीकार करें',
    safeInShade: 'छाँव में सुरक्षित',
    needWater: 'पानी की ज़रूरत',
    emergencyCall: 'आपातकाल 999/112/911',
    lightMode: 'लाइट',
    darkMode: 'डार्क',
  },
  ur: {
    emptyHeading: 'آج آپ کو تحفظ یا ریلیف کہاں درکار ہے؟',
    composerPlaceholderHeat: 'کسی بھی شہر کا لائیو WBGT اور کولنگ شیلٹرز پوچھیں، یا ریلیف لیٹر پیسٹ کریں...',
    composerPlaceholderRelief: 'انشورنس مستردگی یا FEMA خط پیسٹ کریں، یا PDF / TXT منسلک کریں...',
    newSession: 'نیا سیشن',
    modeHeat: 'گرمی اور پناہ گاہیں',
    modeRelief: 'ریلیف آڈٹ',
    recentSessions: 'حالیہ سیشنز',
    searchSessions: 'سیشنز تلاش کریں...',
    noSessions: 'ابھی کوئی محفوظ سیشن نہیں ہے۔',
    impactTrigger: 'اثر اور تصدیق',
    geminiConnected: 'Gemini منسلک ہے',
    demoFallback: 'ڈیمو موڈ — ماحول میں GEMINI_API_KEY سیٹ کریں',
    demoFallbackShort: 'ڈیمو موڈ',
    traceDrawerTitle: 'ایجنٹ ٹریس',
    disclaimerFooter: 'ہنگامی سروس نہیں (999/112/911 پر کال کریں)، نہ ڈاکٹر اور نہ ہی وکیل۔',
    attachFile: 'PDF یا TXT منسلک کریں',
    send: 'بھیجیں',
    stop: 'روکیں',
    copy: 'کاپی',
    copied: 'کاپی ہو گیا',
    retry: 'دوبارہ کوشش',
    edit: 'ترمیم',
    approveDownloadPdf: 'منظور کریں اور PDF ڈاؤن لوڈ کریں',
    editNotes: 'نوٹس میں ترمیم',
    reject: 'مسترد کریں',
    safeInShade: 'سائے میں محفوظ',
    needWater: 'پانی درکار ہے',
    emergencyCall: 'ایمرجنسی 999/112/911',
    lightMode: 'لائٹ',
    darkMode: 'ڈارک',
  },
  tl: {
    emptyHeading: 'Saan mo kailangan ng proteksyon o tulong ngayon?',
    composerPlaceholderHeat: 'Magtanong ng live WBGT at cooling shelters sa anumang lungsod...',
    composerPlaceholderRelief: 'Mag-paste ng sulat mula sa insurance o FEMA, o mag-attach ng PDF / TXT...',
    newSession: 'Bagong Session',
    modeHeat: 'Init at Silungan',
    modeRelief: 'Audit ng Tulong',
    recentSessions: 'Mga Kamakailang Session',
    searchSessions: 'Maghanap ng session...',
    noSessions: 'Wala pang naka-save na session.',
    impactTrigger: 'Epekto at Beripikasyon',
    geminiConnected: 'Nakakonekta ang Gemini',
    demoFallback: 'Demo Mode — Itakda ang GEMINI_API_KEY sa Environment',
    demoFallbackShort: 'Demo Mode',
    traceDrawerTitle: 'Bakas ng Agent',
    disclaimerFooter: 'Hindi emergency responder (tumawag sa 999/112/911), doktor, o abogado.',
    attachFile: 'Mag-attach ng PDF o TXT',
    send: 'Ipadala',
    stop: 'Ihinto',
    copy: 'Kopyahin',
    copied: 'Nakopya',
    retry: 'Subukan muli',
    edit: 'I-edit',
    approveDownloadPdf: 'Aprubahan at I-download ang PDF',
    editNotes: 'I-edit ang Tala',
    reject: 'Tanggihan',
    safeInShade: 'Ligtas sa Lilim',
    needWater: 'Kailangan ng Tubig',
    emergencyCall: 'Emergency 999/112/911',
    lightMode: 'Maliwanag',
    darkMode: 'Madilim',
  },
};

export function getUiStrings(lang: LanguageCode): UiStrings {
  return STRINGS[lang] || STRINGS.en;
}
