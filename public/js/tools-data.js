/* DTAhub central registry. Single source of truth for the site AND the build script.
   To add a tool: create public/tools/<id>.html, add one entry in TOOLS below, run `node scripts/build.mjs`. */
(function (root) {
  var SITE = "https://dtahub.satish910887.workers.dev";

  /* Original line icons (24x24, stroke). */
  var ICONS = {
    pdf: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
    text: '<path d="M5 5h14M12 5v14M9 19h6"/>',
    dev: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
    seo: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    "pdf-merge": '<rect x="4" y="3" width="11" height="14" rx="2"/><path d="M9 21h9a2 2 0 0 0 2-2V8M7.5 8h4M7.5 12h4"/>',
    "pdf-split": '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5 20 17M8 16.5 20 7"/>',
    "image-to-pdf": '<rect x="3" y="4" width="13" height="13" rx="2"/><circle cx="7.5" cy="8.5" r="1.4"/><path d="m3 14 4-4 3 3 2-2M19 8v11m0 0-3-3m3 3 3-3"/>',
    "image-compress": '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
    "image-resize": '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m9 15 6-6M11.5 9H15v3.5"/>',
    "image-convert": '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
    "word-counter": '<path d="M4 6h16M4 12h10M4 18h16"/>',
    "case-converter": '<path d="m3 18 5-12 5 12M5 14h6M15 18v-6a3 3 0 0 1 6 0v6M15 15h6"/>',
    "typing-helper": '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    "json-formatter": '<path d="M9 4H8a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2h1M15 4h1a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2h-1"/>',
    base64: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    "qr-code": '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2M14 20h2M20 14v2"/>',
    emi: '<path d="m3 10 9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
    age: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    gst: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    "csv-json": '<path d="M4 6h16M4 12h16M4 18h16"/><path d="M9 4v16M15 4v16"/>',
    "timestamp-converter": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    "jwt-decoder": '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>',
    "hindi-font-converter": '<path d="M4 7h7M7.500 4v3M5 12c1.500 3 4 4.500 6.500 5M10.500 8c-.5 3.500-3 6-6.500 7.500"/><path d="m13 20 4-10 4 10M14.200 17h5.600"/>',
    "url-encoder": '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
    "pdf-to-image": '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M14 3l5 5v3"/><rect x="12" y="13" width="9" height="8" rx="1.500"/><path d="m12.500 20 3-3 2 2 1.500-1.500L21 20"/>',
    "exam-photo": '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="9.500" r="2.500"/><path d="M7.500 17c.8-2.600 2.600-3.800 4.500-3.800s3.700 1.200 4.500 3.800"/>',
    "number-to-words": '<path d="M7 5h10M7 9.500h10M7 5c5.500 0 5.500 4.500 0 4.500h-.5l6.500 9.500"/>',
    percentage: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
    "meta-tags": '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
    password: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
    career: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    drag: '<circle cx="9" cy="6" r="1.300"/><circle cx="15" cy="6" r="1.300"/><circle cx="9" cy="12" r="1.300"/><circle cx="15" cy="12" r="1.300"/><circle cx="9" cy="18" r="1.300"/><circle cx="15" cy="18" r="1.300"/>',
    "unit-converter": '<path d="M4 8h13m-3-3 3 3-3 3M20 16H7m3-3-3 3 3 3"/>',
    "image-editor": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v4M16 4v4M3 12h18"/><circle cx="12" cy="15" r="1.800"/>',
    "pdf-organize": '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    "text-diff": '<path d="M4 7h7M4 12h7M4 17h7M15 7h5M17.500 4.500v5M15 17h5"/>',
    "regex-tester": '<path d="M5 18v-4M3 16h4M12 5v8M8.500 7l7 4M15.500 7l-7 4M17 18h3"/>',
    "hash-generator": '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
    "fd-calculator": '<path d="M3 9l9-5 9 5M5 9v9M19 9v9M3 20h18"/><circle cx="12" cy="13" r="2.500"/>',
    "doc-scanner": '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8 9h8M8 12h8M8 15h5"/>',
    "pdf-fill": '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="m9 17 1.500-3.500 5-5 2 2-5 5z"/>',
    "sip": '<path d="M4 19V5M4 19h16"/><path d="m7 15 4-4 3 3 5-6"/><path d="M15 8h4v4"/>',
    "lorem-ipsum": '<path d="M5 6h14M5 10h14M5 14h9M5 18h6"/>',
    "color-palette": '<path d="M12 3a9 9 0 1 0 0 18c1.400 0 2-1 1.500-2-.5-1.100.2-2.500 1.700-2.500H17a4 4 0 0 0 4-4C21 6.500 17 3 12 3z"/><circle cx="8" cy="11" r="1.200"/><circle cx="12" cy="7.500" r="1.200"/><circle cx="16" cy="11" r="1.200"/>',
    "invoice-maker": '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    "cover-letter": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    "resume-maker": '<path d="M6 3h9l4 4v14H6z"/><circle cx="12" cy="11" r="2.2"/><path d="M8.500 17c.6-1.800 2-2.600 3.500-2.600s2.900.8 3.500 2.600"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>',
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    upload: '<path d="M12 16V5m0 0-4 4m4-4 4 4M5 20h14"/>',
    print: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>',
    up: '<path d="m6 14 6-6 6 6"/>',
    down: '<path d="m6 10 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
    star: '<path d="m12 3.5 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.9l6.1-.8z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5S9.500 6 12 3.5z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
    shield: '<path d="M12 3 5 6v5.500c0 4.200 2.800 7.500 7 9.500 4.200-2 7-5.300 7-9.500V6z"/><path d="m9 12 2.200 2.200L15.500 10"/>',
    bolt: '<path d="M13 3 5 13.500h6L10 21l8-10.500h-6z"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
    gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M12 9v11M4 13h16M12 9c-3 0-4.500-1-4.500-2.500S9 4 12 9zm0 0c3 0 4.500-1 4.500-2.500S15 4 12 9z"/>',
    download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };

  var CATS = [
    { id: "pdf", icon: "pdf", hue: 350, en: "PDF Tools", hi: "PDF टूल्स", short: { en: "PDF", hi: "PDF" },
      den: "Merge, split and create PDFs", dhi: "PDF जोड़ें, अलग करें और बनाएं",
      intro: { en: "Merge, split and create PDF files right in your browser. No upload, no sign-up.", hi: "PDF जोड़ें, अलग करें और बनाएं, सीधे आपके ब्राउज़र में। न अपलोड, न साइन-अप।" },
      body: {
        en: "PDF is the standard format for forms, applications, bills and certificates. DTAhub PDF tools run entirely on your device: your documents are read by your own browser and never sent to our servers. Combine several files into one, pull out only the pages you need, or turn your photos into a clean PDF in seconds. They are free, work on slow connections and are designed to be easy on a phone.",
        hi: "फॉर्म, एप्लीकेशन, बिल और सर्टिफिकेट के लिए PDF सबसे आम फॉर्मेट है। DTAhub के PDF टूल्स पूरी तरह आपके डिवाइस पर चलते हैं: आपके दस्तावेज़ आपका अपना ब्राउज़र पढ़ता है और हमारे सर्वर पर कभी नहीं जाते। कई फाइलें एक में जोड़ें, सिर्फ ज़रूरी पेज निकालें या फोटो से साफ PDF बनाएं। ये मुफ्त हैं, धीमे इंटरनेट पर भी चलते हैं और फोन पर आसानी से इस्तेमाल होते हैं।" },
      related: ["image", "career"] },
    { id: "image", icon: "image", hue: 165, en: "Image Tools", hi: "इमेज टूल्स", short: { en: "Image", hi: "इमेज" },
      den: "Compress, resize and convert photos", dhi: "फोटो छोटी करें, रीसाइज़ और कन्वर्ट करें",
      intro: { en: "Compress, resize and convert photos privately. Your images never leave your phone.", hi: "फोटो को प्राइवेट तरीके से छोटा करें, रीसाइज़ करें और कन्वर्ट करें। आपकी इमेज फोन से बाहर नहीं जाती।" },
      body: {
        en: "Photos taken on modern phones are large, and many websites, forms and chat apps accept only small files. The image tools on DTAhub shrink file size, change dimensions and switch between JPG, PNG and WebP using your browser's own image engine. Nothing is uploaded, so your personal photos stay private, and the tools are light enough for low-end phones.",
        hi: "आजकल के फोन की फोटो बड़ी होती हैं, जबकि कई वेबसाइट, फॉर्म और चैट ऐप छोटी फाइल ही लेते हैं। DTAhub के इमेज टूल्स ब्राउज़र के अपने इमेज इंजन से फाइल साइज़ घटाते हैं, माप बदलते हैं और JPG, PNG, WebP के बीच बदलते हैं। कुछ भी अपलोड नहीं होता, इसलिए आपकी निजी फोटो प्राइवेट रहती हैं।" },
      related: ["pdf", "text"] },
    { id: "text", icon: "text", hue: 45, en: "Text Tools", hi: "टेक्स्ट टूल्स", short: { en: "Text", hi: "टेक्स्ट" },
      den: "Count, convert, type Hindi and lorem text", dhi: "गिनें, बदलें, हिंदी में लिखें और नमूना टेक्स्ट",
      intro: { en: "Word counter, case converter and a Hindi typing helper for everyday writing.", hi: "रोज़मर्रा की लिखाई के लिए शब्द गिनती, केस कन्वर्टर और हिंदी टाइपिंग हेल्पर।" },
      body: {
        en: "Whether you are writing an essay, a social media post or an application, small text utilities save time. Count words and reading time, change the letter case of any English text, or type Hindi using English letters and copy the Devanagari result. Everything works offline once the page has loaded and your text is never stored.",
        hi: "चाहे निबंध लिखना हो, सोशल मीडिया पोस्ट या आवेदन, छोटे टेक्स्ट टूल्स समय बचाते हैं। शब्द और पढ़ने का समय गिनें, अंग्रेज़ी टेक्स्ट का केस बदलें, या अंग्रेज़ी अक्षरों से हिंदी लिखकर देवनागरी नतीजा कॉपी करें। पेज खुलने के बाद सब कुछ ऑफलाइन भी चलता है और आपका टेक्स्ट कहीं सेव नहीं होता।" },
      related: ["career", "dev"] },
    { id: "dev", icon: "dev", hue: 200, en: "Developer Tools", hi: "डेवलपर टूल्स", short: { en: "Developer", hi: "डेवलपर" },
      den: "JSON, Base64, QR and colour tools", dhi: "JSON, Base64, QR और रंग के टूल",
      intro: { en: "Format JSON, encode Base64 and create QR codes. Fast, private and ad-free.", hi: "JSON फॉर्मेट करें, Base64 एनकोड करें और QR कोड बनाएं। तेज़, प्राइवेट और बिना विज्ञापन।" },
      body: {
        en: "Developers and students reach for the same small utilities again and again. DTAhub keeps them together: validate and beautify JSON, encode or decode Base64 (including Hindi and other Unicode text) and generate downloadable QR codes. Your data is processed in the browser, so it is safe to paste real examples.",
        hi: "डेवलपर और छात्र बार-बार वही छोटी यूटिलिटी इस्तेमाल करते हैं। DTAhub इन्हें एक जगह रखता है: JSON जांचें और सुंदर बनाएं, Base64 एनकोड या डिकोड करें (हिंदी और दूसरे यूनिकोड टेक्स्ट समेत) और डाउनलोड होने वाले QR कोड बनाएं। डेटा ब्राउज़र में ही प्रोसेस होता है।" },
      related: ["text", "seo"] },
    { id: "calc", icon: "calc", hue: 280, en: "Calculators", hi: "कैलकुलेटर", short: { en: "Calculator", hi: "कैलकुलेटर" },
      den: "EMI, SIP, GST, age, percentage and units", dhi: "EMI, SIP, GST, उम्र, प्रतिशत और इकाइयां",
      intro: { en: "EMI with a chart, GST, age and percentage calculators, instant and free.", hi: "चार्ट के साथ EMI, GST, उम्र और प्रतिशत कैलकुलेटर, तुरंत और मुफ्त।" },
      body: {
        en: "Everyday money and date calculations should not need a spreadsheet. Work out your loan EMI with a principal versus interest chart, add or remove GST with the CGST and SGST split, find your exact age in years, months and days, or solve common percentage questions. Results update as you type. They are a general aid, so double-check important financial decisions.",
        hi: "रोज़ के पैसे और तारीख के हिसाब के लिए स्प्रेडशीट की ज़रूरत नहीं होनी चाहिए। मूलधन बनाम ब्याज चार्ट के साथ लोन की EMI निकालें, CGST-SGST के साथ GST जोड़ें या हटाएं, साल-महीने-दिन में सही उम्र जानें, या प्रतिशत के आम सवाल हल करें। टाइप करते ही नतीजा बदलता है। ये सामान्य मदद के लिए हैं, ज़रूरी आर्थिक फैसले दोबारा जांच लें।" },
      related: ["text", "seo"] },
    { id: "seo", icon: "seo", hue: 110, en: "SEO & Utility", hi: "SEO और यूटिलिटी", short: { en: "SEO & Utility", hi: "SEO और यूटिलिटी" },
      den: "Meta tags and strong passwords", dhi: "मेटा टैग और मज़बूत पासवर्ड",
      intro: { en: "Create meta tags for your pages and generate strong random passwords.", hi: "अपने पेजों के लिए मेटा टैग बनाएं और मज़बूत रैंडम पासवर्ड जनरेट करें।" },
      body: {
        en: "Good meta tags help search engines and social apps show your page properly, and strong passwords keep your accounts safe. Generate SEO, Open Graph and Twitter Card tags in one place, and create random passwords with your browser's secure random generator. Nothing you type is stored or sent anywhere.",
        hi: "अच्छे मेटा टैग सर्च इंजन और सोशल ऐप को आपका पेज सही दिखाने में मदद करते हैं, और मज़बूत पासवर्ड आपके अकाउंट सुरक्षित रखते हैं। SEO, Open Graph और Twitter Card टैग एक जगह बनाएं और ब्राउज़र के सुरक्षित रैंडम जनरेटर से पासवर्ड बनाएं। आप जो टाइप करते हैं वो कहीं सेव या भेजा नहीं जाता।" },
      related: ["dev", "text"] },
    { id: "career", icon: "career", hue: 30, en: "Resume & Career", hi: "रिज़्यूमे और करियर", short: { en: "Career", hi: "करियर" },
      den: "Resume, cover letter and invoice makers", dhi: "रिज़्यूमे, कवर लेटर और इनवॉइस मेकर",
      intro: { en: "Build a clean, professional resume with a live preview and save it as a PDF. Private, free and no sign-up.", hi: "लाइव प्रीव्यू के साथ साफ, प्रोफेशनल रिज़्यूमे बनाएं और PDF में सेव करें। प्राइवेट, मुफ्त और बिना साइन-अप।" },
      body: {
        en: "A good resume is short, clear and easy for both people and software to read. The DTAhub resume maker gives you six original templates, a live A4 preview and a checklist that points out what is missing. Your details are saved only on your own device and the PDF keeps real, selectable text, which is what most applicant tracking systems need.",
        hi: "अच्छा रिज़्यूमे छोटा, साफ और इंसानों व सॉफ्टवेयर दोनों के लिए पढ़ने में आसान होता है। DTAhub का रिज़्यूमे मेकर छह ओरिजिनल टेम्पलेट, लाइव A4 प्रीव्यू और एक चेकलिस्ट देता है जो बताती है क्या छूट गया है। आपकी जानकारी सिर्फ आपके अपने डिवाइस पर सेव रहती है और PDF में असली, चुनने लायक टेक्स्ट रहता है, जो ज़्यादातर रिक्रूटमेंट सिस्टम को चाहिए।" },
      related: ["text", "pdf"] }
  ];

  /* kind decides the generic "how to use" steps shown on the tool page. */
  var KINDS = {
    file: { en: ["Tap the box (or drag a file onto it) and choose your file.", "Adjust the options if you need to.", "Download the result. Your file never leaves your device."],
            hi: ["बॉक्स पर टैप करें (या फाइल खींचकर डालें) और अपनी फाइल चुनें।", "ज़रूरत हो तो विकल्प बदलें।", "नतीजा डाउनलोड करें। आपकी फाइल डिवाइस से बाहर नहीं जाती।"] },
    text: { en: ["Type or paste your text into the box.", "Tap the action button for the result.", "Copy the result with one tap."],
            hi: ["बॉक्स में टेक्स्ट लिखें या पेस्ट करें।", "नतीजे के लिए एक्शन बटन दबाएं।", "एक टैप में नतीजा कॉपी करें।"] },
    builder: { en: ["Fill in your details section by section. Everything is saved on your device as you type.", "Pick a template, colour and font and watch the live preview.", "Check the checklist, then tap Download PDF and choose Save as PDF."],
               hi: ["अपनी जानकारी सेक्शन-दर-सेक्शन भरें। टाइप करते ही सब आपके डिवाइस पर सेव होता है।", "टेम्पलेट, रंग और फॉन्ट चुनें और लाइव प्रीव्यू देखें।", "चेकलिस्ट देखें, फिर Download PDF दबाकर Save as PDF चुनें।"] },
    doc: { en: ["Fill in the details. They are saved on your device as you type.", "Check the live preview on the page.", "Tap Download PDF and choose Save as PDF."],
           hi: ["जानकारी भरें। टाइप करते ही वह आपके डिवाइस पर सेव होती है।", "पेज पर लाइव प्रीव्यू देखें।", "Download PDF दबाकर Save as PDF चुनें।"] },
    gen: { en: ["Pick your options or enter a value.", "The result updates instantly.", "Tap a result to copy it."],
           hi: ["अपने विकल्प चुनें या मान डालें।", "नतीजा तुरंत बदलता है।", "कॉपी करने के लिए नतीजे पर टैप करें।"] },
    calc: { en: ["Enter your numbers or dates.", "Results update instantly as you type.", "Change any value to compare scenarios."],
            hi: ["अपने अंक या तारीखें डालें।", "टाइप करते ही नतीजा तुरंत बदलता है।", "अलग स्थितियां देखने के लिए कोई भी मान बदलें।"] }
  };

  var D = "2026-11-13";
  var TOOLS = [
    { id: "resume-maker", cat: "career", kind: "builder", noReset: 1, pop: 0, featured: 1, added: "2026-11-14",
      en: "Resume Maker", hi: "रिज़्यूमे मेकर", den: "Build a resume and save as PDF", dhi: "रिज़्यूमे बनाएं, PDF में सेव करें",
      about: { en: "Resume Maker lets you build a professional resume with six original templates (including an ATS-simple and an Indian fresher CV), a live A4 preview, your own accent colour and font, an optional photo, drag-and-drop ordering of sections and saved versions for different jobs. The checklist flags a missing summary, thin experience or a resume that runs past two pages. The PDF keeps real selectable text so applicant tracking systems can read it.", hi: "Resume Maker से आप छह ओरिजिनल टेम्पलेट (ATS-सिंपल और भारतीय फ्रेशर CV समेत), लाइव A4 प्रीव्यू, अपना रंग और फॉन्ट, वैकल्पिक फोटो, सेक्शन को खींचकर क्रम बदलने और अलग-अलग नौकरियों के लिए सेव वर्ज़न की सुविधा के साथ प्रोफेशनल रिज़्यूमे बना सकते हैं। चेकलिस्ट बताती है कि समरी छूटी है, अनुभव कम है या रिज़्यूमे दो पेज से लंबा है। PDF में असली चुनने लायक टेक्स्ट रहता है ताकि रिक्रूटमेंट सिस्टम उसे पढ़ सकें।" },
      tip: { en: "Keep it to one or two pages, start each point with an action word and add numbers where you can. Use Export to keep a backup file.", hi: "एक या दो पेज रखें, हर पॉइंट किसी एक्शन शब्द से शुरू करें और जहां हो सके अंक जोड़ें। बैकअप के लिए Export से फाइल सेव रखें।" },
      related: ["cover-letter", "word-counter", "image-compress"] },
    { id: "cover-letter", cat: "career", kind: "doc", noReset: 1, pop: 30, added: "2026-11-14",
      en: "Cover Letter Maker", hi: "कवर लेटर मेकर", den: "Cover letter with colour, font, copy and PDF", dhi: "रंग, फॉन्ट, कॉपी और PDF वाला कवर लेटर",
      about: { en: "Cover Letter Maker turns a few short answers into a clean one-page letter. It fills your name and contact details from your saved resume, offers three tones, and lets you edit the final text before you save it as a PDF. It uses a template, not artificial intelligence, so read and personalise the letter before you send it.", hi: "Cover Letter Maker कुछ छोटे जवाबों से साफ एक पेज का पत्र बना देता है। यह आपका नाम और संपर्क सेव किए रिज़्यूमे से भर देता है, तीन अंदाज़ देता है और PDF बनाने से पहले आप पूरा टेक्स्ट बदल सकते हैं। यह टेम्पलेट से बनता है, कृत्रिम बुद्धिमत्ता से नहीं, इसलिए भेजने से पहले पत्र पढ़कर अपने हिसाब से बदलें।" },
      tip: { en: "Name the company and the role, and mention one real result you achieved. Keep the letter under one page.", hi: "कंपनी और पद का नाम लिखें और अपनी एक असली उपलब्धि बताएं। पत्र एक पेज से छोटा रखें।" },
      related: ["resume-maker","word-counter","pdf-merge"] },
    { id: "invoice-maker", cat: "career", kind: "doc", noReset: 1, pop: 31, added: "2026-11-14",
      en: "Invoice Maker", hi: "इनवॉइस मेकर", den: "GST invoice with logo, UPI QR and PDF", dhi: "लोगो, UPI QR और PDF वाला GST इनवॉइस",
      about: { en: "Invoice Maker creates a clean invoice with your details, your client, line items, optional GST per item and a discount. It totals everything, writes the amount in words and lets you save the invoice as a PDF. Your details stay on your device. It does not file GST returns or replace an accountant.", hi: "Invoice Maker आपकी जानकारी, ग्राहक, आइटम, हर आइटम पर वैकल्पिक GST और छूट के साथ साफ इनवॉइस बनाता है। यह सब जोड़ता है, राशि शब्दों में लिखता है और इनवॉइस को PDF में सेव करने देता है। आपकी जानकारी आपके डिवाइस पर ही रहती है। यह GST रिटर्न नहीं भरता और अकाउंटेंट की जगह नहीं लेता।" },
      tip: { en: "Number your invoices in order and check the GST rate and your GSTIN with your accountant.", hi: "इनवॉइस को क्रम से नंबर दें और GST दर और अपना GSTIN अपने अकाउंटेंट से जांच लें।" },
      related: ["gst","percentage","resume-maker"] },
    { id: "unit-converter", cat: "calc", kind: "calc", pop: 32, added: "2026-11-14",
      en: "Unit Converter", hi: "यूनिट कन्वर्टर", den: "12 unit types, pin favourites", dhi: "12 तरह की इकाइयां, पसंदीदा पिन",
      about: { en: "Unit Converter covers length, weight, area, volume, temperature, speed, data size, pressure, energy, power, angle and time, with Indian units such as tola, quintal and gaj. Choose decimal places, see every unit at once, copy the table and pin the conversions you use often.", hi: "Unit Converter लंबाई, वज़न, क्षेत्रफल, आयतन, तापमान, गति, डेटा साइज़, दबाव, ऊर्जा, शक्ति, कोण और समय की इकाइयां बदलता है, जिनमें तोला, क्विंटल और गज जैसी भारतीय इकाइयां भी हैं। दशमलव स्थान चुनें, सभी इकाइयां एक साथ देखें, तालिका कॉपी करें और अक्सर इस्तेमाल होने वाले कन्वर्ज़न पिन करें।" },
      tip: { en: "Pin a conversion you repeat often. Long-press a pin to remove it.", hi: "जो कन्वर्ज़न बार-बार करते हैं उसे पिन करें। हटाने के लिए पिन को देर तक दबाएं।" },
      related: ["percentage","age","emi"] },
    { id: "sip", cat: "calc", kind: "calc", pop: 33, added: "2026-11-14",
      en: "SIP Calculator", hi: "SIP कैलकुलेटर", den: "SIP with step-up, goal and inflation", dhi: "SIP: स्टेप-अप, लक्ष्य और महंगाई",
      about: { en: "SIP Calculator estimates the future value of a monthly investment with monthly compounding. Add a yearly step-up, a starting lumpsum, an inflation rate to see value in today's money, or a goal amount to find the monthly SIP you need. A chart and share link are included.", hi: "SIP Calculator मासिक निवेश का भविष्य का मूल्य मासिक चक्रवृद्धि मानकर निकालता है। सालाना बढ़ोतरी, शुरुआती एकमुश्त राशि, महंगाई (आज के पैसे में मूल्य देखने के लिए) या लक्ष्य राशि (ज़रूरी मासिक SIP जानने के लिए) जोड़ें। चार्ट और शेयर लिंक भी मिलता है।" },
      tip: { en: "Set a goal amount to see the monthly SIP needed to reach it.", hi: "लक्ष्य राशि डालकर जानें कि उसे पाने के लिए हर महीने कितना SIP चाहिए।" },
      related: ["emi","percentage","gst"] },
    { id: "image-editor", big: 1, cat: "image", kind: "file", pop: 40, added: "2026-11-15",
      en: "Image Editor", hi: "इमेज एडिटर", den: "Add or remove text, handwriting, retouch, curves, frames", dhi: "टेक्स्ट जोड़ें/हटाएं, हैंडराइटिंग, रीटच, कर्व्स, फ्रेम",
      about: { en: "Image Editor crops with a draggable box and fixed shapes such as 1:1 or 16:9, rotates, flips and straightens, adjusts exposure, contrast, highlights, shadows, warmth and more, and applies filters and effects. Draw with a pen, arrows, boxes and ovals, add text in any language, and hide faces, numbers or text with a block blur that is baked into the saved file. The Text tools tab adds text in many fonts, removes text from a photo with a brush or a box (the paper or background around it is filled in), and writes new words in your own handwriting: teach it from a photo of your own writing, then add a line or replace a word in the same hand. Compare before and after, undo and redo any step, then save as PNG, JPG or WebP, or copy the image. Pro tools add curves, a colour mix for eight hues, clarity, a retouch brush (heal spots, smooth skin, lighten, darken), round or band focus blur, background removal for plain backgrounds, frames with round corners, fonts and emoji stickers. Everything runs on your device.", hi: "Image Editor ड्रैग होने वाले बॉक्स और 1:1 या 16:9 जैसे आकारों से क्रॉप करता है, घुमाता, पलटता और सीधा करता है, एक्सपोज़र, कॉन्ट्रास्ट, हाइलाइट, शैडो, गर्माहट जैसे सुधार और फिल्टर-इफेक्ट लगाता है। पेन, तीर, बॉक्स और गोले से ड्रॉ करें, किसी भी भाषा में टेक्स्ट जोड़ें, और चेहरे, नंबर या टेक्स्ट को ब्लॉक ब्लर से छुपाएं जो सेव की गई फाइल में भी रहता है। टेक्स्ट टूल टैब कई फॉन्ट में टेक्स्ट जोड़ता है, ब्रश या बॉक्स से फोटो का टेक्स्ट हटाता है (आसपास का कागज़ या बैकग्राउंड भर दिया जाता है), और आपकी अपनी हैंडराइटिंग में नए शब्द लिखता है: अपनी लिखावट की फोटो से सिखाएं, फिर उसी हैंडराइटिंग में लाइन जोड़ें या कोई शब्द बदलें। पहले-बाद की तुलना करें, कोई भी स्टेप undo/redo करें, फिर PNG, JPG या WebP में सेव करें या इमेज कॉपी करें। सब कुछ आपके डिवाइस पर चलता है।" },
      tip: { en: "Double-tap a slider to set it back to zero. To change a handwritten word, teach a few lines of your own writing first, then box the old word, type the new one and tap Replace.", hi: "किसी स्लाइडर को दो बार टैप करके वापस शून्य करें। हाथ से लिखा शब्द बदलने के लिए पहले अपनी लिखावट की कुछ लाइनें सिखाएं, फिर पुराने शब्द पर बॉक्स बनाएं, नया शब्द टाइप करें और Replace दबाएं।" },
      related: ["image-resize","image-compress","image-convert"] },
    { id: "pdf-organize", big: 1, cat: "pdf", kind: "file", pop: 41, added: "2026-11-15",
      en: "Organize PDF Pages", hi: "PDF के पेज व्यवस्थित करें", den: "Visual page editor with numbers and watermark", dhi: "पेज एडिटर, नंबर और वॉटरमार्क के साथ",
      about: { en: "Organize PDF Pages shows every page as a thumbnail. Move pages left or right, rotate, duplicate, delete or add blank pages, then undo any step. Optionally add page numbers, a watermark in any language (Hindi included) and a title, then download the PDF or save the pages as JPG images in a ZIP. Everything runs in your browser.", hi: "PDF के पेज व्यवस्थित करें हर पेज को थंबनेल में दिखाता है। पेज बाएं-दाएं ले जाएं, घुमाएं, कॉपी करें, हटाएं या खाली पेज जोड़ें, और कोई भी स्टेप वापस करें। चाहें तो पेज नंबर, किसी भी भाषा (हिंदी भी) में वॉटरमार्क और शीर्षक जोड़ें, फिर PDF डाउनलोड करें या पेज JPG इमेज की ZIP में सेव करें। सब कुछ आपके ब्राउज़र में चलता है।" },
      tip: { en: "Rotate and reorder first, then add page numbers, so they follow the final order.", hi: "पहले घुमाएं और क्रम तय करें, फिर पेज नंबर जोड़ें, ताकि नंबर आखिरी क्रम के हिसाब से लगें।" },
      related: ["pdf-merge","pdf-split","image-to-pdf"] },
    { id: "text-diff", cat: "text", kind: "text", pop: 42, added: "2026-11-15",
      en: "Text Diff Checker", hi: "टेक्स्ट अंतर जांचें", den: "Line and word diff, similarity, .diff file", dhi: "लाइन और शब्द अंतर, समानता, .diff फाइल",
      about: { en: "Text Diff Checker compares two versions of a text and highlights added and removed lines or words. You can ignore case or extra spaces. It uses its own comparison method and runs fully in your browser.", hi: "टेक्स्ट अंतर जांचें दो टेक्स्ट की तुलना करके जुड़ी और हटी लाइनें या शब्द हाइलाइट करता है। आप केस या अतिरिक्त स्पेस नज़रअंदाज़ कर सकते हैं। यह अपना तुलना तरीका इस्तेमाल करता है और पूरी तरह आपके ब्राउज़र में चलता है।" },
      tip: { en: "Use line mode for code and lists, word mode for sentences.", hi: "कोड और लिस्ट के लिए लाइन मोड, वाक्यों के लिए शब्द मोड चुनें।" },
      related: ["word-counter","case-converter","json-formatter"] },
    { id: "regex-tester", cat: "dev", kind: "text", pop: 43, added: "2026-11-15",
      en: "Regex Tester", hi: "रेगेक्स टेस्टर", den: "Test regular expressions live", dhi: "रेगुलर एक्सप्रेशन लाइव टेस्ट करें",
      about: { en: "Regex Tester runs a regular expression on your sample text and highlights every match, with numbered and named groups. Toggle flags and try a replacement with $1 style references. It uses your browser's own JavaScript engine.", hi: "रेगेक्स टेस्टर आपके नमूना टेक्स्ट पर रेगुलर एक्सप्रेशन चलाकर हर मैच हाइलाइट करता है, नंबर वाले और नाम वाले ग्रुप के साथ। फ्लैग बदलें और $1 जैसे संदर्भ से रिप्लेस आज़माएं। यह आपके ब्राउज़र का अपना JavaScript इंजन इस्तेमाल करता है।" },
      tip: { en: "Start simple and add parts one at a time. Anchors ^ and $ need the m flag for each line.", hi: "सरल पैटर्न से शुरू करें और एक-एक हिस्सा जोड़ें। हर लाइन के लिए ^ और $ के साथ m फ्लैग चाहिए।" },
      related: ["json-formatter","base64","text-diff"] },
    { id: "hash-generator", cat: "dev", kind: "gen", pop: 44, added: "2026-11-15",
      en: "Hash and UUID Generator", hi: "हैश और UUID जनरेटर", den: "SHA, HMAC, CRC32, verify, UUID, tokens", dhi: "SHA, HMAC, CRC32, मिलान, UUID, टोकन",
      about: { en: "Hash and UUID Generator creates SHA-1, SHA-256, SHA-384 and SHA-512 hashes of text or a file, with optional HMAC, and makes UUID v4 values and random tokens. It uses your browser's secure crypto functions, so nothing leaves your device.", hi: "हैश और UUID जनरेटर टेक्स्ट या फाइल के SHA-1, SHA-256, SHA-384 और SHA-512 हैश बनाता है, वैकल्पिक HMAC के साथ, और UUID v4 व रैंडम टोकन भी देता है। यह ब्राउज़र के सुरक्षित क्रिप्टो फ़ंक्शन इस्तेमाल करता है, कुछ भी डिवाइस से बाहर नहीं जाता।" },
      tip: { en: "Prefer SHA-256 or higher. Do not use plain hashes to store passwords.", hi: "SHA-256 या ऊपर वाले चुनें। पासवर्ड सेव करने के लिए सादे हैश इस्तेमाल न करें।" },
      related: ["password","base64","json-formatter"] },
    { id: "fd-calculator", cat: "calc", kind: "calc", pop: 45, added: "2026-11-15",
      en: "FD and RD Calculator", hi: "FD और RD कैलकुलेटर", den: "FD and RD with TDS and chart", dhi: "FD और RD: TDS और चार्ट",
      about: { en: "FD and RD Calculator shows maturity value and interest for fixed and recurring deposits with quarterly, monthly, half-yearly, yearly or simple interest. Add the senior-citizen rate, an estimated TDS deduction and inflation, then see a growth chart, a year-wise table, a CSV download and a share link.", hi: "FD और RD कैलकुलेटर फिक्स्ड और रिकरिंग डिपॉज़िट की मैच्योरिटी राशि और ब्याज तिमाही, मासिक, छमाही, सालाना या साधारण ब्याज से निकालता है। वरिष्ठ नागरिक दर, अनुमानित TDS और महंगाई जोड़ें, फिर ग्रोथ चार्ट, साल-वार तालिका, CSV और शेयर लिंक पाएं।" },
      tip: { en: "TDS and inflation here are estimates, so confirm the exact rules with your bank.", hi: "यहां TDS और महंगाई अनुमान हैं, इसलिए सही नियम अपने बैंक से पूछ लें।" },
      related: ["sip","emi","percentage"] },
    { id: "doc-scanner", big: 1, cat: "pdf", kind: "file", featured: 1, pop: 50, added: "2026-11-15",
      en: "Document Scanner", hi: "डॉक्यूमेंट स्कैनर", den: "Photos of paper to clean scans and PDF", dhi: "कागज़ की फोटो से साफ स्कैन और PDF",
      about: { en: "Document Scanner turns phone photos of paper into straight, clean scans. Drag the four corners to the page edges (or use auto-detect), pick a look such as clean colour, grey or black and white, and save many pages as one PDF. There is no watermark, no sign-up, and your photos never leave your device.", hi: "डॉक्यूमेंट स्कैनर फोन से खींची कागज़ की फोटो को सीधे और साफ स्कैन में बदलता है। चारों कोनों को पन्ने के किनारों पर खींचें (या अपने आप ढूंढने दें), साफ रंगीन, ग्रे या ब्लैक एंड व्हाइट लुक चुनें, और कई पन्नों की एक PDF बनाएं। कोई वॉटरमार्क या साइन-अप नहीं, और फोटो आपके डिवाइस से बाहर नहीं जाती।" },
      tip: { en: "Take the photo in good light with the page flat. Dark table behind a white page works best for auto-detect.", hi: "अच्छी रोशनी में पन्ना सीधा रखकर फोटो खींचें। सफेद पन्ने के पीछे गहरी मेज़ हो तो अपने आप किनारे सबसे अच्छे मिलते हैं।" },
      related: ["image-to-pdf","pdf-merge","pdf-organize"] },
    { id: "pdf-fill", big: 1, cat: "pdf", kind: "file", featured: 1, pop: 49, added: "2026-11-15",
      en: "PDF Editor: Fill, Sign, Annotate", hi: "PDF एडिटर: भरें, साइन करें, मार्क करें", den: "Fill forms, sign, highlight, redact, stamp", dhi: "फॉर्म भरें, साइन, हाइलाइट, रिडैक्ट, स्टैंप",
      about: { en: "PDF Editor opens any PDF and lets you fill its form fields directly, type text anywhere, add ticks, dates, stamps, images and your own drawn signature, highlight, white out or black out areas, draw boxes, ovals, lines, arrows and freehand, and add a watermark or page numbers to every page. Redact can permanently remove the text underneath. Rotated pages work, edits can be undone, and Hindi text is supported. Your file is processed on your device and is never uploaded.", hi: "PDF एडिटर कोई भी PDF खोलकर उसके फॉर्म फील्ड सीधे भरने देता है, कहीं भी टेक्स्ट, टिक, तारीख, स्टैंप, इमेज और अपना बनाया हस्ताक्षर लगाने देता है, हाइलाइट, सफेदी या काला करने, बॉक्स, गोला, लाइन, तीर और फ्री-हैंड बनाने, और हर पन्ने पर वॉटरमार्क या पेज नंबर जोड़ने देता है। काला करें (Redact) नीचे का टेक्स्ट हमेशा के लिए हटा सकता है। घुमाए हुए पन्ने चलते हैं, बदलाव वापस किए जा सकते हैं और हिंदी टेक्स्ट भी चलता है। फाइल आपके डिवाइस पर ही प्रोसेस होती है, अपलोड नहीं होती।" },
      tip: { en: "Zoom in on your phone for exact placement. Use the move handle on a selected item to drag it.", hi: "सही जगह रखने के लिए फोन पर ज़ूम करें। चुनी हुई चीज़ को खींचने के लिए उसके मूव हैंडल का उपयोग करें।" },
      related: ["pdf-organize","pdf-merge","doc-scanner"] },
    { id: "lorem-ipsum", cat: "text", kind: "gen", pop: 34, added: "2026-11-14",
      en: "Lorem Ipsum Generator", hi: "लोरेम इप्सम जनरेटर", den: "Latin, Hindi and English dummy text", dhi: "लैटिन, हिंदी और अंग्रेज़ी डमी टेक्स्ट",
      about: { en: "Lorem Ipsum Generator makes placeholder text for designs and layouts in Latin, Hindi or plain English. Choose paragraphs, sentences or words, and copy it as plain text, HTML paragraphs, an HTML list or a Markdown list, or download a text file. The Hindi text is original sample text, not copied from anywhere.", hi: "Lorem Ipsum Generator डिज़ाइन और लेआउट के लिए लैटिन, हिंदी या सादी अंग्रेज़ी में डमी टेक्स्ट बनाता है। पैराग्राफ, वाक्य या शब्द चुनें, और उसे सादे टेक्स्ट, HTML पैराग्राफ, HTML लिस्ट या Markdown लिस्ट के रूप में कॉपी करें, या टेक्स्ट फाइल डाउनलोड करें। हिंदी टेक्स्ट मौलिक नमूना है, कहीं से कॉपी नहीं किया गया।" },
      tip: { en: "Choose the HTML format to paste straight into a web page.", hi: "सीधे वेब पेज में डालने के लिए HTML फॉर्मेट चुनें।" },
      related: ["word-counter","case-converter","typing-helper"] },
    { id: "color-palette", cat: "dev", kind: "gen", pop: 35, added: "2026-11-14",
      en: "Colour Palette Generator", hi: "कलर पैलेट जनरेटर", den: "Schemes, contrast check, photo colours, export", dhi: "स्कीम, कंट्रास्ट जांच, फोटो के रंग, एक्सपोर्ट",
      about: { en: "Colour Palette Generator builds complementary, split complementary, analogous, triadic, tetradic, monochromatic and tint-and-shade palettes from one colour. It checks text contrast against WCAG AA and AAA, picks the main colours from a photo on your device, and exports the palette as CSS or SCSS variables, a Tailwind config or JSON.", hi: "Colour Palette Generator एक रंग से कॉम्प्लिमेंटरी, स्प्लिट कॉम्प्लिमेंटरी, एनालॉगस, ट्रायडिक, टेट्राडिक, मोनोक्रोमैटिक और हल्के-गहरे रंगों के पैलेट बनाता है। यह टेक्स्ट कंट्रास्ट को WCAG AA और AAA से जांचता है, आपके डिवाइस की फोटो से मुख्य रंग निकालता है, और पैलेट को CSS या SCSS वेरिएबल, Tailwind config या JSON में एक्सपोर्ट करता है।" },
      tip: { en: "For readable body text aim for a contrast ratio of at least 4.5 to 1.", hi: "पढ़ने लायक टेक्स्ट के लिए कंट्रास्ट कम से कम 4.5 से 1 रखें।" },
      related: ["meta-tags","qr-code","json-formatter"] },
    { id: "pdf-merge", big: 1, cat: "pdf", kind: "file", pop: 1, featured: 1, added: D,
      en: "Merge PDF", hi: "PDF जोड़ें", den: "Merge with page ranges", dhi: "पेज रेंज के साथ PDF जोड़ें",
      about: { en: "Merge PDF joins several PDF files into one. See each file's page count, choose which pages of a file to include, reorder by dragging or with arrows, sort by name or size and name the output. A damaged or protected file is flagged before merging.", hi: "Merge PDF कई PDF फाइलों को एक में जोड़ता है। हर फाइल के पेज की संख्या देखें, चुनें कि किसी फाइल के कौन से पेज जोड़ने हैं, खींचकर या तीर से क्रम बदलें, नाम या साइज़ से सॉर्ट करें और आउटपुट का नाम दें। खराब या सुरक्षित फाइल जोड़ने से पहले ही बता दी जाती है।" },
      tip: { en: "Type a range like 1-3, 5 next to a file to include only those pages.", hi: "किसी फाइल के आगे 1-3, 5 जैसी रेंज लिखें तो सिर्फ वही पेज जुड़ेंगे।" },
      related: ["pdf-split", "image-to-pdf", "image-compress"] },
    { id: "pdf-split", big: 1, cat: "pdf", kind: "file", pop: 5, added: D,
      en: "Split PDF", hi: "PDF अलग करें", den: "Split by range, page, N or ZIP", dhi: "रेंज, पेज, N या ZIP से अलग करें",
      about: { en: "Split PDF extracts pages into one PDF, makes a separate PDF for each range, splits every page or every N pages into a ZIP, or keeps only odd or even pages. Tap page thumbnails to select pages instead of typing ranges.", hi: "Split PDF चुने हुए पेज को एक PDF में निकालता है, हर रेंज की अलग PDF बनाता है, हर पेज या हर N पेज को ZIP में अलग करता है, या सिर्फ ऑड या ईवन पेज रखता है। रेंज लिखने की जगह पेज के थंबनेल पर टैप करके पेज चुनें।" },
      tip: { en: "Use Separate PDF for each range to cut a long file into chapters.", hi: "लंबी फाइल को चैप्टर में काटने के लिए हर रेंज की अलग PDF वाला मोड इस्तेमाल करें।" },
      related: ["pdf-merge", "image-to-pdf"] },
    { id: "image-to-pdf", big: 1, cat: "pdf", kind: "file", pop: 3, added: D,
      en: "Image to PDF", hi: "इमेज से PDF", den: "Photos to PDF with page options", dhi: "फोटो से PDF, पेज विकल्पों के साथ",
      about: { en: "Image to PDF turns photos into one PDF. Reorder by dragging or with arrows, rotate each photo, and choose A4, Letter, A5 or the photo's own size, portrait or landscape, margin, fit or fill, and quality. Name the file and download it. Nothing is uploaded.", hi: "Image to PDF फोटो को एक PDF में बदलता है। खींचकर या तीर से क्रम बदलें, हर फोटो घुमाएं, और A4, Letter, A5 या फोटो का अपना साइज़, पोर्ट्रेट या लैंडस्केप, मार्जिन, फिट या फिल और क्वालिटी चुनें। फाइल का नाम दें और डाउनलोड करें। कुछ अपलोड नहीं होता।" },
      tip: { en: "Choose Small file quality if the PDF has to stay under an upload limit.", hi: "PDF को अपलोड सीमा में रखना हो तो छोटी फाइल वाली क्वालिटी चुनें।" },
      related: ["pdf-merge", "image-compress", "image-resize"] },
    { id: "image-compress", big: 1, cat: "image", kind: "file", pop: 2, featured: 1, added: D,
      en: "Compress Image", hi: "इमेज छोटी करें", den: "Batch compress to a target size", dhi: "टारगेट साइज़ में बैच कंप्रेस",
      about: { en: "Compress Image shrinks JPG, PNG and WebP photos right on your device. Set a quality, or set a target size in KB for forms that need 100 KB or 200 KB. Compress many photos at once, limit the longest side, compare the size change and download a ZIP.", hi: "Compress Image JPG, PNG और WebP फोटो को आपके डिवाइस पर ही छोटा करता है। क्वालिटी चुनें, या 100 KB या 200 KB वाले फॉर्म के लिए KB में टारगेट साइज़ तय करें। कई फोटो एक साथ कंप्रेस करें, सबसे लंबी साइड सीमित करें, साइज़ का फर्क देखें और ZIP डाउनलोड करें।" },
      tip: { en: "Choose Target size and type 100 for forms that cap uploads at 100 KB.", hi: "जिन फॉर्म में 100 KB की सीमा है वहां टारगेट साइज़ चुनकर 100 लिखें।" },
      related: ["image-resize", "image-convert", "image-to-pdf"] },
    { id: "image-resize", big: 1, cat: "image", kind: "file", pop: 6, added: D,
      en: "Resize Image", hi: "इमेज रीसाइज़", den: "Presets, cm/inch, batch resize", dhi: "प्रीसेट, cm/inch, बैच रीसाइज़",
      about: { en: "Resize Image changes the width and height of one or many photos by exact pixels, percentage, centimetres, millimetres or inches with a DPI setting. Pick presets for Instagram, YouTube, WhatsApp or passport photos, choose stretch, fit or fill with a background colour, set the JPG or WebP quality, and download a ZIP.", hi: "Resize Image एक या कई फोटो की चौड़ाई-ऊंचाई सटीक पिक्सेल, प्रतिशत, सेंटीमीटर, मिलीमीटर या इंच में DPI के साथ बदलता है। Instagram, YouTube, WhatsApp या पासपोर्ट फोटो के प्रीसेट चुनें, स्ट्रेच, फिट या फिल मोड और बैकग्राउंड रंग तय करें, JPG या WebP की क्वालिटी चुनें, और ZIP डाउनलोड करें।" },
      tip: { en: "For printing, pick cm or inch and set 300 DPI.", hi: "प्रिंट के लिए cm या inch चुनें और 300 DPI रखें।" },
      related: ["image-compress", "image-convert"] },
    { id: "image-convert", big: 1, cat: "image", kind: "file", pop: 8, added: D,
      en: "Image Converter", hi: "इमेज कन्वर्टर", den: "Batch convert, watermark and ZIP", dhi: "बैच कन्वर्ट, वॉटरमार्क और ZIP",
      about: { en: "Image Converter changes photos between JPG, PNG, WebP and AVIF when your browser supports it. Convert many files at once, choose the quality, pick a background colour for transparent areas when saving as JPG, and download everything as a ZIP. Add an optional text watermark in any language, and note that converting removes hidden photo data such as GPS location.", hi: "Image Converter फोटो को JPG, PNG, WebP और AVIF (अगर आपका ब्राउज़र सपोर्ट करे) के बीच बदलता है। कई फाइलें एक साथ बदलें, क्वालिटी चुनें, JPG में सेव करते समय पारदर्शी हिस्से का बैकग्राउंड रंग चुनें, और सब कुछ ZIP में डाउनलोड करें। किसी भी भाषा में वैकल्पिक टेक्स्ट वॉटरमार्क जोड़ें; कन्वर्ट करने पर फोटो का छिपा डेटा, जैसे GPS लोकेशन, हट जाता है।" },
      tip: { en: "WebP is usually much smaller than JPG at the same look.", hi: "WebP आमतौर पर उसी क्वालिटी में JPG से काफी छोटा होता है।" },
      related: ["image-compress", "image-resize", "image-to-pdf"] },
    { id: "word-counter", cat: "text", kind: "text", pop: 4, added: D,
      en: "Word Counter", hi: "शब्द गिनें", den: "Counts, keywords and limits", dhi: "गिनती, कीवर्ड और सीमाएं",
      about: { en: "Word Counter shows words, characters, sentences, paragraphs, lines, unique words, average and longest word, reading and speaking time, and your top keywords with their share of the text. It understands Hindi as well as English, can check your text against limits such as 280 characters for a tweet, remove extra spaces and blank lines, and copy the text or the counts.", hi: "Word Counter शब्द, अक्षर, वाक्य, पैराग्राफ, लाइनें, अलग शब्द, औसत और सबसे लंबा शब्द, पढ़ने और बोलने का समय, और मुख्य कीवर्ड उनके प्रतिशत के साथ दिखाता है। यह हिंदी और अंग्रेज़ी दोनों समझता है, और टेक्स्ट को ट्वीट के 280 अक्षर जैसी सीमाओं से मिला सकता है, फालतू स्पेस और खाली लाइनें हटा सकता है, और टेक्स्ट या आंकड़े कॉपी कर सकता है।" },
      tip: { en: "Pick a limit to watch the bar turn red when you go over.", hi: "सीमा चुनें और सीमा पार होते ही बार को लाल होते देखें।" },
      related: ["case-converter", "typing-helper", "meta-tags"] },
    { id: "case-converter", cat: "text", kind: "text", pop: 9, added: D,
      en: "Case Converter", hi: "केस बदलें", den: "Cases for writing and code", dhi: "लेखन और कोड के लिए केस",
      about: { en: "Case Converter changes text to UPPERCASE, lowercase, Title Case, Sentence case, tOGGLE and aLtErNaTiNg, plus camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case and URL slugs. Clean-up tools trim and remove extra spaces, blank or duplicate lines, and sort or reverse lines.", hi: "Case Converter टेक्स्ट को UPPERCASE, lowercase, Title Case, Sentence case, tOGGLE और aLtErNaTiNg में बदलता है, साथ में camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case और URL स्लग भी। सफाई के टूल फालतू स्पेस, खाली या डुप्लिकेट लाइनें हटाते हैं और लाइनें सॉर्ट या उलटते हैं।" },
      tip: { en: "Pasted a list? Use Remove duplicate lines, then Sort lines.", hi: "लिस्ट पेस्ट की है? पहले डुप्लिकेट लाइनें हटाएं, फिर लाइनें सॉर्ट करें।" },
      related: ["word-counter", "typing-helper", "meta-tags"] },
    { id: "typing-helper", cat: "text", kind: "text", pop: 7, featured: 1, added: D,
      en: "Hindi Typing Helper", hi: "हिंदी टाइपिंग", den: "Roman to Hindi with WhatsApp share", dhi: "रोमन से हिंदी, WhatsApp शेयर के साथ",
      about: { en: "Hindi Typing Helper turns English letters into Devanagari as you type, for example namaste becomes नमस्ते. It handles long vowels, ट ड ण, ड़ ढ़, anusvara and common Hinglish words like mein, nahi and kya, can switch to Hindi digits, and lets you copy the text, share it on WhatsApp or download it. It works offline and your text stays on your device.", hi: "Hindi Typing Helper टाइप करते ही अंग्रेज़ी अक्षरों को देवनागरी में बदलता है, जैसे namaste से नमस्ते। यह दीर्घ स्वर, ट ड ण, ड़ ढ़, अनुस्वार और mein, nahi, kya जैसे आम हिंग्लिश शब्द संभालता है, हिंदी अंक में बदल सकता है, और टेक्स्ट कॉपी, WhatsApp पर शेयर या डाउनलोड करने देता है। यह ऑफलाइन चलता है और आपका टेक्स्ट आपके डिवाइस पर रहता है।" },
      tip: { en: "Use capital T, D, N for ट ड ण, and R and Rh for ड़ and ढ़.", hi: "ट ड ण के लिए बड़े T, D, N, और ड़ ढ़ के लिए R और Rh इस्तेमाल करें।" },
      related: ["word-counter", "case-converter"] },
    { id: "hindi-font-converter", cat: "text", kind: "text", pop: 8, featured: 0, added: "2026-11-22",
      en: "Hindi Font Converter: Kruti Dev and Unicode", hi: "हिंदी फॉन्ट कन्वर्टर: कृतिदेव और यूनिकोड", den: "Kruti Dev to Unicode and back", dhi: "कृतिदेव से यूनिकोड और वापस",
      about: { en: "Hindi Font Converter turns old Kruti Dev 010 text, the kind that looks like random English letters without the font, into proper Unicode Hindi that works on websites, WhatsApp, Google Docs and search. It also converts Unicode Hindi back to Kruti Dev for offices and printers that still need it. It handles half letters, matras, the short i matra, reph, common conjuncts like क्ष, त्र and ज्ञ, and Hindi digits. It supports the Kruti Dev 010 layout, so other legacy fonts such as Chanakya may not convert correctly. Please proofread names and numbers. It runs on your device.", hi: "हिंदी फॉन्ट कन्वर्टर पुराने Kruti Dev 010 टेक्स्ट को, जो फॉन्ट के बिना अंग्रेज़ी अक्षरों की गड़बड़ जैसा दिखता है, सही यूनिकोड हिंदी में बदलता है, जो वेबसाइट, WhatsApp, Google Docs और सर्च में चलता है। यह यूनिकोड हिंदी को वापस Kruti Dev में भी बदलता है, उन दफ्तरों और प्रिंटर के लिए जिन्हें अब भी यही चाहिए। यह आधे अक्षर, मात्राएं, छोटी इ की मात्रा, रेफ, क्ष, त्र और ज्ञ जैसे आम संयुक्ताक्षर और हिंदी अंक संभालता है। यह Kruti Dev 010 लेआउट के लिए है, इसलिए Chanakya जैसे दूसरे पुराने फॉन्ट सही नहीं बदल सकते। कृपया नाम और संख्याएं जांच लें। यह आपके डिवाइस पर ही चलता है।" },
      tip: { en: "Paste text copied from a Kruti Dev document. Check names and numbers after converting.", hi: "Kruti Dev दस्तावेज़ से कॉपी किया टेक्स्ट पेस्ट करें। बदलने के बाद नाम और संख्याएं जांच लें।" },
      related: ["typing-helper", "word-counter", "case-converter"] },
    { id: "json-formatter", cat: "dev", kind: "text", pop: 10, added: D,
      en: "JSON Formatter", hi: "JSON फॉर्मेटर", den: "Format, tree view, fix and CSV", dhi: "फॉर्मेट, ट्री व्यू, फिक्स और CSV",
      about: { en: "JSON Formatter validates, beautifies and minifies JSON with 2, 4 or tab indent and optional key sorting. Errors show the line and column, Try to fix repairs common mistakes, and the tree view lets you collapse nodes and tap a key to copy its JSONPath. Convert to CSV, load a file and download the result.", hi: "JSON Formatter JSON को वैलिडेट, सुंदर और मिनिफाई करता है, 2, 4 या टैब इंडेंट और कीज़ सॉर्ट के विकल्प के साथ। गलती होने पर लाइन और कॉलम दिखते हैं, Try to fix आम गलतियां ठीक करता है, और ट्री व्यू में नोड बंद कर सकते हैं और किसी की पर टैप करके उसका JSONPath कॉपी कर सकते हैं। CSV में बदलें, फाइल खोलें और नतीजा डाउनलोड करें।" },
      tip: { en: "Tap any key in Tree view to copy its JSONPath.", hi: "ट्री व्यू में किसी भी की पर टैप करके उसका JSONPath कॉपी करें।" },
      related: ["base64", "qr-code"] },
    { id: "base64", cat: "dev", kind: "text", pop: 12, added: D,
      en: "Base64 Tool", hi: "Base64 टूल", den: "Text, files and images to Base64", dhi: "टेक्स्ट, फाइल और इमेज से Base64",
      about: { en: "Base64 Tool encodes and decodes text safely, including Hindi and emoji, with URL-safe output, optional padding removal and 76-character line wrapping. Turn any file or image into Base64 or a data URI, or decode Base64 back into a file with the type detected for you.", hi: "Base64 Tool हिंदी और इमोजी समेत टेक्स्ट को सुरक्षित तरीके से एनकोड-डिकोड करता है, URL-सेफ आउटपुट, पैडिंग हटाने और 76 अक्षर पर लाइन तोड़ने के विकल्प के साथ। किसी भी फाइल या इमेज को Base64 या data URI में बदलें, या Base64 को वापस फाइल में डिकोड करें, फाइल का प्रकार अपने आप पहचाना जाता है।" },
      tip: { en: "Tick URL-safe when the result goes into a link or a token.", hi: "नतीजा लिंक या टोकन में डालना हो तो URL-सेफ चुनें।" },
      related: ["json-formatter", "password"] },
    { id: "qr-code", cat: "dev", kind: "text", pop: 11, featured: 1, added: D,
      en: "QR Code Generator", hi: "QR कोड बनाएं", den: "QR for WiFi, UPI, vCard with logo", dhi: "WiFi, UPI, vCard QR, लोगो के साथ",
      about: { en: "QR Code Generator makes QR codes for links and text, WiFi, UPI payments, contacts, email, SMS, WhatsApp and map locations. Choose colours, square, dot or rounded style, margin and error correction, add a logo in the middle, and download PNG or SVG.", hi: "QR Code Generator लिंक और टेक्स्ट, WiFi, UPI पेमेंट, संपर्क, ईमेल, SMS, WhatsApp और मैप लोकेशन के QR कोड बनाता है। रंग, चौकोर, डॉट या गोल स्टाइल, मार्जिन और एरर करेक्शन चुनें, बीच में लोगो लगाएं, और PNG या SVG डाउनलोड करें।" },
      tip: { en: "Keep the QR dark on a light background, and test-scan before printing.", hi: "QR को हल्के बैकग्राउंड पर गहरा रखें, और प्रिंट से पहले स्कैन करके जांच लें।" },
      related: ["base64", "meta-tags", "password"] },
    { id: "emi", cat: "calc", kind: "calc", pop: 2, featured: 1, added: D,
      en: "EMI Calculator", hi: "EMI कैलकुलेटर", den: "Loan EMI, prepayment and chart", dhi: "लोन EMI, प्रीपेमेंट और चार्ट",
      about: { en: "EMI Calculator finds your monthly loan instalment, total interest and total payment, with a balance chart and a year-by-year table. Add a monthly extra payment or a one-time prepayment to see how much interest you save and how many months sooner the loan ends, and compare tenures side by side.", hi: "EMI Calculator आपकी मासिक किस्त, कुल ब्याज और कुल भुगतान निकालता है, साथ में बैलेंस चार्ट और साल-दर-साल तालिका देता है। हर महीने अतिरिक्त भुगतान या एकमुश्त प्रीपेमेंट डालकर देखें कि कितना ब्याज बचेगा और लोन कितने महीने पहले खत्म होगा, और अलग-अलग अवधि की तुलना करें।" },
      tip: { en: "Use the extra-payment box to see how small prepayments cut years off a loan.", hi: "अतिरिक्त भुगतान वाला बॉक्स इस्तेमाल करें और देखें कि छोटे प्रीपेमेंट से लोन के कई साल कम हो जाते हैं।" },
      related: ["gst", "percentage", "age"] },
    { id: "age", cat: "calc", kind: "calc", pop: 13, added: D,
      en: "Age Calculator", hi: "उम्र कैलकुलेटर", den: "Exact age, zodiac, compare two", dhi: "सही उम्र, राशि, दो की तुलना",
      about: { en: "Age Calculator gives your exact age in years, months and days, total months, weeks, days and hours, the weekday you were born, your Sun sign and a countdown to your next birthday. It handles 29 February births, can find age on any date, can compare two people, and can copy a one-line summary of the result.", hi: "Age Calculator आपकी सही उम्र साल, महीने और दिन में बताता है, साथ में कुल महीने, हफ्ते, दिन और घंटे, जन्म का वार, सूर्य राशि और अगले जन्मदिन तक का काउंटडाउन। यह 29 फरवरी के जन्म को संभालता है, किसी भी तारीख की उम्र बताता है और दो लोगों की तुलना कर सकता है, और नतीजे का एक लाइन का सारांश कॉपी कर सकता है।" },
      tip: { en: "Change the second date to find age on a form's cut-off date.", hi: "फॉर्म की कट-ऑफ तारीख की उम्र जानने के लिए दूसरी तारीख बदलें।" },
      related: ["percentage", "emi", "gst"] },
    { id: "gst", cat: "calc", kind: "calc", pop: 14, added: D,
      en: "GST Calculator", hi: "GST कैलकुलेटर", den: "GST, IGST and multi-item bills", dhi: "GST, IGST और आइटम वाले बिल",
      about: { en: "GST Calculator adds or removes GST at 0.25, 3, 5, 12, 18, 28 percent or any custom rate, and splits it into CGST and SGST for same-state sales or IGST for other-state sales. It can round the total, and an itemised bill handles many items at different rates with a CSV download.", hi: "GST Calculator 0.25, 3, 5, 12, 18, 28 प्रतिशत या अपनी दर पर GST जोड़ता या हटाता है, और एक ही राज्य की बिक्री के लिए CGST-SGST या दूसरे राज्य के लिए IGST में बांटता है। कुल राशि राउंड हो सकती है, और आइटम वाला बिल अलग-अलग दरों के कई आइटम संभालकर CSV डाउनलोड देता है।" },
      tip: { en: "For mixed-rate invoices, use the itemised bill so each rate is totalled separately.", hi: "अलग-अलग दर वाले बिल के लिए आइटम वाला बिल इस्तेमाल करें, ताकि हर दर का टैक्स अलग जुड़े।" },
      related: ["percentage", "emi", "age"] },
    { id: "percentage", cat: "calc", kind: "calc", pop: 15, added: D,
      en: "Percentage Calculator", hi: "प्रतिशत कैलकुलेटर", den: "6 percentage modes with working", dhi: "6 तरह के प्रतिशत, हल के साथ",
      about: { en: "Percentage Calculator has seven modes: X percent of Y, X is what percent of Y, percentage change, add or subtract a percentage, find the whole from a part, percentage difference, and a shopping discount mode that shows what you pay and save, with an optional extra discount. Each answer shows how it was worked out and can be copied, and recent calculations are kept on your device.", hi: "Percentage Calculator में सात मोड हैं: Y का X%, X, Y का कितना %, प्रतिशत बदलाव, प्रतिशत जोड़ें-घटाएं, हिस्से से पूरी संख्या, और प्रतिशत अंतर, साथ में डिस्काउंट मोड जो बताता है कि आप कितना देंगे और कितना बचाएंगे (एक्स्ट्रा डिस्काउंट भी जोड़ सकते हैं)। हर जवाब के साथ दिखता है कि वह कैसे निकला, और हाल की गणनाएं आपके डिवाइस पर रहती हैं।" },
      tip: { en: "Read the small working line under each answer to check the formula used.", hi: "हर जवाब के नीचे की छोटी पंक्ति पढ़कर देखें कि कौन सा फॉर्मूला लगा।" },
      related: ["gst", "emi", "age"] },
    { id: "csv-json", cat: "dev", kind: "text", pop: 18, added: "2026-11-21",
      en: "CSV ⇄ JSON Converter", hi: "CSV ⇄ JSON कन्वर्टर", den: "CSV to JSON and JSON to CSV", dhi: "CSV से JSON और JSON से CSV",
      about: { en: "CSV and JSON Converter changes a spreadsheet style CSV into JSON and a JSON list back into CSV. It detects commas, semicolons, tabs or pipes, handles quoted cells and line breaks inside cells, can turn numbers and true or false into real values, and lets you copy the result or download it as a file. It runs on your device, so your data is never uploaded.", hi: "CSV और JSON कन्वर्टर स्प्रेडशीट जैसी CSV को JSON में और JSON की सूची को वापस CSV में बदलता है। यह कॉमा, सेमीकोलन, टैब या पाइप पहचान लेता है, कोट वाले सेल और सेल के अंदर की नई पंक्तियाँ संभालता है, संख्या और true या false को असली मान बना सकता है, और नतीजा कॉपी या फाइल के रूप में डाउनलोड करने देता है। यह आपके डिवाइस पर चलता है, इसलिए आपका डेटा कभी अपलोड नहीं होता।" },
      tip: { en: "Check the first row: it becomes the JSON key names.", hi: "पहली पंक्ति देखें: वही JSON के की-नाम बनती है।" },
      related: ["json-formatter", "base64", "word-counter"] },
    { id: "timestamp-converter", cat: "dev", kind: "calc", pop: 19, added: "2026-11-21",
      en: "Unix Timestamp Converter", hi: "Unix टाइमस्टैम्प कन्वर्टर", den: "Unix time to date and back", dhi: "Unix समय से तारीख और वापस",
      about: { en: "Unix Timestamp Converter turns a Unix time in seconds or milliseconds into a readable date, and a date back into Unix time. See the result in UTC, India time and several other time zones at once, with the ISO 8601 form and how long ago or from now it is. Tap any value to copy it. It runs on your device.", hi: "Unix टाइमस्टैम्प कन्वर्टर सेकंड या मिलीसेकंड वाले Unix समय को पढ़ने लायक तारीख में और तारीख को वापस Unix समय में बदलता है। नतीजा UTC, भारतीय समय और कई दूसरे टाइम ज़ोन में एक साथ देखें, ISO 8601 रूप और अभी से कितना पहले या बाद का है यह भी। किसी भी मान पर टैप करके कॉपी करें। यह आपके डिवाइस पर चलता है।" },
      tip: { en: "A 13-digit number is usually milliseconds, a 10-digit one is seconds.", hi: "13 अंकों की संख्या आम तौर पर मिलीसेकंड होती है, 10 अंकों की सेकंड।" },
      related: ["age", "json-formatter", "hash-generator"] },
    { id: "jwt-decoder", cat: "dev", kind: "text", pop: 20, added: "2026-11-21",
      en: "JWT Decoder", hi: "JWT डिकोडर", den: "Read a token's header and payload", dhi: "टोकन का हेडर और पेलोड पढ़ें",
      about: { en: "JWT Decoder reads the header and payload of a JSON Web Token and shows the issue, start and expiry times in plain dates, with a clear expired or not expired status. It decodes on your device and never sends the token anywhere. It does not verify the signature, so a decoded token is not proof that the token is genuine.", hi: "JWT डिकोडर JSON Web Token का हेडर और पेलोड पढ़ता है और जारी होने, शुरू होने और खत्म होने के समय सीधी तारीखों में दिखाता है, साथ में साफ बताता है कि टोकन खत्म हो चुका है या नहीं। यह आपके डिवाइस पर डिकोड करता है और टोकन कहीं नहीं भेजता। यह सिग्नेचर नहीं जाँचता, इसलिए डिकोड हुआ टोकन असली होने का सबूत नहीं है।" },
      tip: { en: "Never paste a live production token into any website you do not trust.", hi: "जिस वेबसाइट पर भरोसा न हो वहाँ चालू प्रोडक्शन टोकन कभी पेस्ट न करें।" },
      related: ["base64", "json-formatter", "hash-generator"] },
    { id: "url-encoder", cat: "dev", kind: "text", pop: 21, added: "2026-11-21",
      en: "URL Encoder & Decoder", hi: "URL एनकोडर और डिकोडर", den: "Encode or decode links and values", dhi: "लिंक और मान एनकोड या डिकोड करें",
      about: { en: "URL Encoder and Decoder converts text into the percent form that web addresses need, and back again. Use value mode for one query value, full link mode to keep the link structure, and decode to read a link full of percent codes. For a link it also lists the host, path and every query parameter. It runs on your device.", hi: "URL एनकोडर और डिकोडर टेक्स्ट को वेब एड्रेस के लिए ज़रूरी प्रतिशत वाले रूप में बदलता है और वापस भी। एक क्वेरी मान के लिए value मोड, लिंक का ढांचा बनाए रखने के लिए full link मोड, और प्रतिशत कोड से भरे लिंक को पढ़ने के लिए decode चुनें। लिंक के लिए यह होस्ट, पाथ और हर क्वेरी पैरामीटर भी दिखाता है। यह आपके डिवाइस पर चलता है।" },
      tip: { en: "Use value mode for one parameter, and full link mode for a whole address.", hi: "एक पैरामीटर के लिए value मोड और पूरे एड्रेस के लिए full link मोड चुनें।" },
      related: ["base64", "qr-code", "meta-tags"] },
    { id: "pdf-to-image", big: 1, cat: "pdf", kind: "file", pop: 6, added: "2026-11-21",
      en: "PDF to Image", hi: "PDF से इमेज", den: "PDF pages to JPG, PNG or WebP", dhi: "PDF के पेज JPG, PNG या WebP में",
      about: { en: "PDF to Image converts pages of a PDF into JPG, PNG or WebP pictures. Choose which pages you want, pick the detail level from small screen to print quality, and download one page or all pages together as a ZIP. It is handy for sharing a page on WhatsApp, putting a page in a slide, or uploading a page where PDFs are not accepted. Conversion happens on your device, so your PDF is never uploaded.", hi: "PDF to Image किसी PDF के पेज को JPG, PNG या WebP तस्वीरों में बदलता है। जो पेज चाहिए चुनें, छोटी स्क्रीन से लेकर प्रिंट क्वालिटी तक डिटेल चुनें, और एक पेज या सारे पेज ZIP में डाउनलोड करें। यह WhatsApp पर पेज भेजने, स्लाइड में लगाने, या वहाँ अपलोड करने के काम आता है जहाँ PDF नहीं लेते। बदलाव आपके डिवाइस पर होता है, इसलिए आपकी PDF कभी अपलोड नहीं होती।" },
      tip: { en: "Use 150 DPI for screens and 300 DPI for printing.", hi: "स्क्रीन के लिए 150 DPI और प्रिंट के लिए 300 DPI रखें।" },
      related: ["pdf-split", "image-to-pdf", "pdf-merge"] },
    { id: "exam-photo", big: 1, cat: "image", kind: "file", pop: 3, added: "2026-11-21",
      en: "Exam Photo & Signature Resizer", hi: "एग्ज़ाम फोटो और सिग्नेचर रीसाइज़र", den: "Exact pixels and KB range for online forms", dhi: "ऑनलाइन फॉर्म के लिए सटीक पिक्सेल और KB",
      about: { en: "Exam Photo and Signature Resizer makes a photo or signature match the exact pixel size and KB range that an online form asks for, such as 200 by 230 pixels and 20 to 50 KB. Pick a starting preset or enter your own width, height and size limits in pixels, centimetres or millimetres. The tool finds the best JPG quality that fits, can clean up a signature photographed on paper, and shows a clear pass or fail for the size. Everything runs on your phone or computer, so your face and signature are never uploaded.", hi: "एग्ज़ाम फोटो और सिग्नेचर रीसाइज़र आपकी फोटो या सिग्नेचर को ऑनलाइन फॉर्म में माँगे गए सटीक पिक्सेल साइज़ और KB रेंज में बदलता है, जैसे 200×230 पिक्सेल और 20 से 50 KB। शुरुआत के लिए प्रीसेट चुनें या पिक्सेल, सेंटीमीटर या मिलीमीटर में अपनी चौड़ाई, ऊंचाई और साइज़ सीमा डालें। टूल सही बैठने वाली सबसे अच्छी JPG क्वालिटी खुद ढूंढता है, कागज़ पर खींची सिग्नेचर को साफ कर सकता है, और साइज़ ठीक है या नहीं यह साफ दिखाता है। सब कुछ आपके फोन या कंप्यूटर पर चलता है, इसलिए आपका चेहरा और सिग्नेचर कभी अपलोड नहीं होते।" },
      tip: { en: "Presets are only typical examples. Always type the exact numbers from your form's notice.", hi: "प्रीसेट सिर्फ आम उदाहरण हैं। हमेशा अपने फॉर्म की सूचना के सटीक अंक ही डालें।" },
      related: ["image-resize", "image-compress", "image-editor"] },
    { id: "number-to-words", cat: "calc", kind: "calc", pop: 14, added: "2026-11-21",
      en: "Rupees in Words", hi: "रुपये शब्दों में", den: "Amount in words, English and Hindi", dhi: "राशि शब्दों में, अंग्रेज़ी और हिंदी",
      about: { en: "Rupees in Words turns any amount into words in English and Hindi, in the style used on cheques and invoices, for example Rupees One Lakh Twenty Five Thousand and Fifty Paise Only. It uses the Indian system with lakh and crore, or the international system with million and billion, handles paise, and formats the number with the right commas. Copy the result with one tap. It runs on your device.", hi: "Rupees in Words किसी भी राशि को अंग्रेज़ी और हिंदी में शब्दों में बदलता है, चेक और इनवॉइस वाले अंदाज़ में, जैसे एक लाख पच्चीस हज़ार रुपये और पचास पैसे मात्र। यह लाख-करोड़ वाला भारतीय तरीका या मिलियन-बिलियन वाला अंतरराष्ट्रीय तरीका इस्तेमाल करता है, पैसे संभालता है, और संख्या में सही कॉमा लगाता है। एक टैप में नतीजा कॉपी करें। सब कुछ आपके डिवाइस पर चलता है।" },
      tip: { en: "Check the wording against the figures on a cheque before you sign it.", hi: "चेक पर दस्तखत से पहले शब्द और अंक एक बार मिला लें।" },
      related: ["gst", "invoice-maker", "percentage"] },
    { id: "meta-tags", cat: "seo", kind: "text", pop: 16, added: D,
      en: "Meta Tag Generator", hi: "मेटा टैग जनरेटर", den: "SEO score, Google and social previews", dhi: "SEO स्कोर, Google और सोशल प्रीव्यू",
      about: { en: "Meta Tag Generator builds title, description, canonical, robots, Open Graph, X (Twitter) and optional JSON-LD tags. It checks your title and description length, shows how the page may look in Google and when shared, and lets you copy the tags or download a ready HTML snippet. Everything runs in your browser.", hi: "Meta Tag Generator टाइटल, विवरण, canonical, robots, Open Graph, X (Twitter) और वैकल्पिक JSON-LD टैग बनाता है। यह टाइटल और विवरण की लंबाई जांचता है, दिखाता है कि पेज Google में और शेयर करने पर कैसा दिख सकता है, और आप टैग कॉपी या तैयार HTML स्निपेट डाउनलोड कर सकते हैं। सब कुछ आपके ब्राउज़र में चलता है।" },
      tip: { en: "Keep titles to about 60 characters and descriptions to about 160 so they are not cut off.", hi: "टाइटल लगभग 60 और विवरण लगभग 160 अक्षर रखें ताकि वे कटें नहीं।" },
      related: ["word-counter", "qr-code", "password"] },
    { id: "password", cat: "seo", kind: "text", pop: 17, added: D,
      en: "Password Generator", hi: "पासवर्ड जनरेटर", den: "Passwords and passphrases", dhi: "पासवर्ड और पासफ्रेज़",
      about: { en: "Password Generator creates strong random passwords up to 64 characters, or easy-to-remember passphrases from words. Choose character types, avoid look-alike characters, make several at once and see a strength meter with an estimated time to crack. Everything runs on your device.", hi: "Password Generator 64 अक्षर तक के मज़बूत रैंडम पासवर्ड बनाता है, या शब्दों से याद रखने में आसान पासफ्रेज़। अक्षर के प्रकार चुनें, मिलते-जुलते अक्षर हटाएं, एक साथ कई बनाएं और स्ट्रेंथ मीटर के साथ तोड़ने का अनुमानित समय देखें। सब कुछ आपके डिवाइस पर चलता है।" },
      tip: { en: "Longer beats complex: a 6-word passphrase is strong and easy to type.", hi: "लंबा, जटिल से बेहतर है: 6 शब्द का पासफ्रेज़ मज़बूत भी है और टाइप करना आसान भी।" },
      related: ["base64", "qr-code", "meta-tags"] }
  ];

  var STATIC_PAGES = {
    "/": { title: "DTAhub – Your Everyday Digital Toolkit | Free Online Tools", desc: "DTAhub is your everyday digital toolkit: free PDF, image, text, developer tools and calculators that run privately in your browser. No sign-up." },
    "/blog/": { title: "Guides and How-tos", desc: "Simple step-by-step guides for PDF, image and everyday online tools from DTAhub." },
    "/share.html": { title: "Open a file", desc: "Choose what to do with a photo or PDF you shared to DTAhub. The file stays on your device and is never uploaded." },
    "/settings.html": { title: "Settings", desc: "Choose language, theme and animations, and clear the favourites and data DTAhub keeps on your device." },
    "/contact.html": { title: "Contact, Feedback and Tool Requests", desc: "Send feedback, report a problem or request a new free tool for DTAhub." },
    "/about.html": { title: "About DTAhub", desc: "DTAhub is a free, private toolkit of everyday tools in Hindi and English. Files stay on your device." },
    "/privacy.html": { title: "Privacy Policy", desc: "How DTAhub handles your data: files are processed in your browser and are never uploaded." },
    "/terms.html": { title: "Terms of Use", desc: "Terms of use for DTAhub free online tools." }
  };


  var FAQ = [
    { q: { en: "Is DTAhub really free?", hi: "क्या DTAhub सच में मुफ्त है?" },
      a: { en: "Yes. Every tool is free to use, with no sign-up, no watermark and no hidden limits.", hi: "हां। हर टूल मुफ्त है, न साइन-अप, न वॉटरमार्क और न कोई छिपी सीमा।" } },
    { q: { en: "Are my files uploaded to a server?", hi: "क्या मेरी फाइलें किसी सर्वर पर अपलोड होती हैं?" },
      a: { en: "No. PDF, image, text and calculator tools run inside your own browser. Your files and text never leave your device.", hi: "नहीं। PDF, इमेज, टेक्स्ट और कैलकुलेटर टूल्स आपके अपने ब्राउज़र में चलते हैं। आपकी फाइलें और टेक्स्ट डिवाइस से बाहर नहीं जाते।" } },
    { q: { en: "Do I need to create an account?", hi: "क्या मुझे अकाउंट बनाना पड़ेगा?" },
      a: { en: "No. Your theme, language, favourites and recently used tools are saved only on your own device.", hi: "नहीं। आपका थीम, भाषा, पसंदीदा और हाल में इस्तेमाल किए टूल्स सिर्फ आपके अपने डिवाइस पर सेव रहते हैं।" } },
    { q: { en: "Can I use DTAhub offline or install it as an app?", hi: "क्या मैं DTAhub ऑफलाइन चला सकता हूं या ऐप की तरह इंस्टॉल कर सकता हूं?" },
      a: { en: "Yes. Open the site once, then use Install app from the menu (or your browser's Add to Home screen). Pages you have opened keep working without internet.", hi: "हां। साइट एक बार खोलें, फिर मेनू में Install app (या ब्राउज़र का Add to Home screen) चुनें। जो पेज आप खोल चुके हैं वे बिना इंटरनेट भी चलते हैं।" } },
    { q: { en: "Will my resume be readable by hiring software?", hi: "क्या मेरा रिज़्यूमे हायरिंग सॉफ्टवेयर पढ़ पाएगा?" },
      a: { en: "Yes. The PDF from the Resume Maker keeps real text instead of a picture, so applicant tracking systems can read it. Classic and Minimal are the safest templates.", hi: "हां। Resume Maker की PDF में तस्वीर की जगह असली टेक्स्ट रहता है, इसलिए रिक्रूटमेंट सिस्टम उसे पढ़ सकते हैं। Classic और Minimal सबसे सुरक्षित टेम्पलेट हैं।" } },
    { q: { en: "How can I request a new tool?", hi: "नया टूल कैसे मांगूं?" },
      a: { en: "Use the Contact page and choose Tool request. We read every suggestion.", hi: "Contact पेज पर जाकर Tool request चुनें। हम हर सुझाव पढ़ते हैं।" } }
  ];
  var CARD_ESC = function (s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };

  var api = { FAQ: FAQ, esc: CARD_ESC, SITE: SITE, ICONS: ICONS, CATS: CATS, TOOLS: TOOLS, KINDS: KINDS, STATIC_PAGES: STATIC_PAGES };
  api.icon = function (key, size) {
    return '<svg class="ic" width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[key] || "") + "</svg>";
  };
  api.tool = function (id) { for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i].id === id) return TOOLS[i]; };
  api.cat = function (id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; };
  api.toolUrl = function (t) { return "/tools/" + t.id; };
  api.LAUNCH = D;
  api.catUrl = function (c) { return "/category/" + c.id + "/"; };

  api.cardHTML = function (t, isNew) {
    var c = api.cat(t.cat), e = CARD_ESC;
    var q = (t.en + " " + t.hi + " " + t.den + " " + t.dhi + " " + t.id + " " + c.en).toLowerCase();
    return '<article class="card reveal" style="--h:' + (c.hue || 45) + '" data-id="' + t.id + '" data-cat="' + t.cat + '" data-q="' + e(q) + '">' +
      '<div class="card-top"><span class="ico">' + api.icon(t.id, 22) + '</span><h3><a class="stretch" href="' + api.toolUrl(t) + '"><span data-en="' + e(t.en) + '" data-hi="' + e(t.hi) + '">' + e(t.en) + "</span></a></h3></div>" +
      '<p data-en="' + e(t.den) + '" data-hi="' + e(t.dhi) + '">' + e(t.den) + "</p>" +
      '<div class="meta"><span class="tag" data-en="' + e(c.short.en) + '" data-hi="' + e(c.short.hi) + '">' + e(c.short.en) + "</span>" +
      '<span class="tag free" data-en="Free" data-hi="मुफ्त">Free</span>' + (isNew ? '<span class="tag" data-en="New" data-hi="नया">New</span>' : "") +
      '<span class="card-open"><span data-en="Open" data-hi="खोलें">Open</span>' + api.icon("arrow", 16) + "</span></div>" +
      '<button class="fav" type="button" aria-pressed="false" data-fav="' + t.id + '" aria-label="Favourite">' + api.icon("star", 18) + "</button></article>";
  };
  api.catCardHTML = function (c) {
    var n = TOOLS.filter(function (t) { return t.cat === c.id; }).length, e = CARD_ESC;
    return '<a class="ccard reveal" style="--h:' + (c.hue || 45) + '" href="' + api.catUrl(c) + '"><span class="ico">' + api.icon(c.icon, 22) + '</span><span><b data-en="' + e(c.en) + '" data-hi="' + e(c.hi) + '">' + e(c.en) + '</b><small data-en="' + e(c.den) + '" data-hi="' + e(c.dhi) + '">' + e(c.den) + " </small><small><span data-en=\"" + n + " tools\" data-hi=\"" + n + " टूल्स\">" + n + " tools</span></small></span></a>";
  };


  /* Search words per tool: synonyms, Hinglish spellings and Hindi words people really type ("photo chhota karo", "pdf jodo").
     Only describe what the tool really does. Used by DTAcore.search through api.searchTools / api.searchAll. */
  var KW = {
    "resume-maker": "cv curriculum vitae biodata bio data resume banao naukri job fresher ats template profile रिज़्यूमे बायोडाटा सीवी नौकरी",
    "cover-letter": "application letter job application covering letter apply naukri ka letter patra आवेदन पत्र कवर लेटर",
    "invoice-maker": "bill billing receipt tax invoice gst bill banao gst invoice quotation challan बिल रसीद इनवॉइस जीएसटी बिल",
    "unit-converter": "convert units length weight area volume temperature speed kg lb km mile feet meter inch gaj bigha tola quintal celsius fahrenheit napna maap इकाई नाप कन्वर्टर",
    "sip": "mutual fund investment returns invest monthly compounding lumpsum wealth goal inflation step up systematic investment plan म्यूचुअल फंड निवेश रिटर्न",
    "image-editor": "photo editor edit photo crop rotate flip brightness contrast filter retouch blur background remove bg remove background sticker draw text frame curves photo edit karo foto फोटो एडिट क्रॉप ब्राइटनेस remove text from image erase text delete text text remover add text on photo write on photo handwriting handwritten text edit handwriting same handwriting change word text hatao likhavat text jodo टेक्स्ट हटाएं टेक्स्ट जोड़ें हैंडराइटिंग लिखावट हस्तलेख",
    "pdf-organize": "reorder pages rotate pdf pages delete pages remove page rearrange pages page numbers watermark pdf page badlo pages hatao pdf ke pages sort pages पेज क्रम हटाएं घुमाएं",
    "text-diff": "compare text compare two texts difference changes diff compare files similar match what changed तुलना अंतर",
    "regex-tester": "regular expression regexp pattern match test regex find replace",
    "hash-generator": "md5 sha1 sha256 sha512 checksum uuid guid token hmac crc32 hash verify file hash हैश",
    "fd-calculator": "fixed deposit recurring deposit bank interest maturity tds rd fd rate fd ka byaj एफडी आरडी ब्याज मैच्योरिटी",
    "doc-scanner": "scan document camera scanner paper to pdf scan karo cam scanner aadhaar scan photo to scan enhance black white clean scan receipt scan स्कैन स्कैनर दस्तावेज़",
    "pdf-fill": "edit pdf fill form sign pdf signature esign annotate highlight redact whiteout stamp text on pdf pdf edit karo pdf par sign hastakshar form bharo पीडीएफ एडिट साइन फॉर्म भरें हस्ताक्षर",
    "lorem-ipsum": "dummy text placeholder text sample text filler random text nakli text नमूना टेक्स्ट",
    "color-palette": "colours colors hex rgb hsl color picker palette scheme contrast wcag gradient shades photo colours रंग कलर पैलेट",
    "pdf-merge": "combine join pdf files merge pdfs one pdf jodo pdf jodna pdf ek karo multiple pdf ek pdf mein pdf join पीडीएफ जोड़ें मर्ज एक में",
    "pdf-split": "extract pages separate pdf cut pdf split pages divide pdf pdf todo alag karo pages nikalo pdf todna पीडीएफ अलग करें पेज निकालें तोड़ें",
    "image-to-pdf": "jpg to pdf png to pdf photo to pdf picture to pdf images to pdf photo se pdf banao jpg pdf convert फोटो से पीडीएफ इमेज टू पीडीएफ",
    "image-compress": "reduce photo size compress photo shrink image kb mb size kam photo chhota karo chhoti chota choti image chhoti karna size reduce 20kb 50kb 100kb 200kb jpg compress photo ka size kam karo फोटो छोटी करें साइज़ कम कंप्रेस",
    "image-resize": "change dimensions pixels width height cm inch scale photo resize passport size resize karo image size badlo photo ki size फोटो रीसाइज़ पिक्सेल",
    "image-convert": "jpg png webp convert format change image format jpeg to png png to jpg webp to jpg photo format badlo फोटो फॉर्मेट बदलें",
    "word-counter": "count words characters sentences paragraphs reading time letters counter word count character count shabd ginti शब्द गिनती अक्षर",
    "case-converter": "uppercase lowercase title case sentence case camel snake kebab capital small letters capitalize badhe akshar chhote akshar केस",
    "typing-helper": "hindi typing type hindi english to hindi roman hindi hinglish to hindi transliterate devanagari hindi likho hindi mein likhna हिंदी टाइपिंग",
    "hindi-font-converter": "kruti dev krutidev unicode mangal devlys chanakya font converter old hindi font kruti dev to unicode unicode to kruti dev हिंदी फॉन्ट कृति देव",
    "json-formatter": "json beautify validate format pretty print minify tree viewer fix json lint json to csv",
    "base64": "base64 encode decode encoding image to base64 file to base64 data uri",
    "qr-code": "qr code generator wifi qr upi qr payment qr vcard contact qr link qr barcode qr banao क्यूआर कोड यूपीआई",
    "emi": "loan emi home loan car loan personal loan interest calculator monthly installment prepayment amortization byaj loan kist लोन ईएमआई किस्त ब्याज",
    "age": "age calculator date of birth dob birthday zodiac how old umar kitni umar janam tithi उम्र जन्मतिथि आयु",
    "gst": "gst calculator tax cgst sgst igst add gst remove gst inclusive exclusive tax calculator जीएसटी टैक्स",
    "percentage": "percent percentage calculator marks percentage discount increase decrease change kitna percent pratishat प्रतिशत छूट",
    "csv-json": "csv to json json to csv convert spreadsheet excel data table",
    "timestamp-converter": "unix timestamp epoch date time convert time zone milliseconds seconds",
    "jwt-decoder": "jwt token decode json web token header payload bearer auth",
    "url-encoder": "url encode decode percent encoding query string link encode urlencode",
    "pdf-to-image": "pdf to jpg pdf to png pdf pages to photo convert pdf into images pdf se photo pdf ko image mein extract pages as images पीडीएफ से फोटो",
    "exam-photo": "passport size photo signature resize exam form photo online form photo 20kb 50kb 100kb photo size kb pixels hastakshar signature photo form photo parikshaa परीक्षा फोटो हस्ताक्षर",
    "number-to-words": "amount in words rupees in words cheque number to words figure to words rashi shabdon mein ankon mein rupaye likho check likhna रुपये शब्दों में",
    "meta-tags": "seo meta tag open graph twitter card title description og tags social preview google snippet",
    "password": "strong password generator random password passphrase secure pin pasword paswrd सुरक्षित पासवर्ड"
  };
  api.KW = KW;
  /* Tools that can open a file handed over from another tool, the home page or the Android share menu.
     "img"/"pdf" is the kind of file, a trailing + means several files at once. Order = how useful it usually is.
     scripts/hand-test.mjs checks this against each tool page's main file box. */
  api.TAKES = {
    "image-compress": "img+", "exam-photo": "img", "image-resize": "img+", "image-editor": "img", "image-convert": "img+", "image-to-pdf": "img+", "doc-scanner": "img+",
    "pdf-organize": "pdf", "pdf-fill": "pdf", "pdf-split": "pdf", "pdf-to-image": "pdf", "pdf-merge": "pdf+"
  };
  /* one line saying what the tool does with that file */
  api.HINT = {
    "image-compress": ["Make it smaller (KB or MB)", "साइज़ छोटा करें (KB या MB)"], "exam-photo": ["Exact pixels and KB for a form", "फॉर्म के लिए सही पिक्सेल और KB"],
    "image-resize": ["Change width and height", "चौड़ाई और ऊंचाई बदलें"], "image-editor": ["Crop, rotate, adjust colours", "क्रॉप, रोटेट, रंग ठीक करें"],
    "image-convert": ["Change to JPG, PNG or WebP", "JPG, PNG या WebP में बदलें"], "image-to-pdf": ["Put it in a PDF", "PDF में डालें"],
    "doc-scanner": ["Clean scan of a paper", "कागज़ की साफ़ स्कैन"], "pdf-organize": ["Reorder, rotate or delete pages", "पेज आगे-पीछे, घुमाएं या हटाएं"],
    "pdf-fill": ["Fill, sign or mark it up", "भरें, साइन करें या मार्क करें"], "pdf-split": ["Split into parts", "हिस्सों में बांटें"],
    "pdf-to-image": ["Save the pages as images", "पेज इमेज के रूप में सेव करें"], "pdf-merge": ["Join with other PDFs", "दूसरी PDF से जोड़ें"]
  };
  /* ids of the tools that suit a file: kind "img" or "pdf", many = more than one file, except = the tool the person is already in */
  api.handoffTools = function (kind, many, except) {
    return Object.keys(api.TAKES).filter(function (id) {
      var t = api.TAKES[id]; return id !== except && t.slice(0, 3) === kind && (!many || t.charAt(3) === "+");
    });
  };
  /* The catalogue the search runs over: every tool (name, ids, description, search words, category) and every category. Built once, on first use. */
  var SX = null;
  function sx() {
    if (SX) return SX;
    var core = root.DTAcore || (typeof require === "function" ? require("./dta-core.js") : null); if (!core) return null;
    var docs = [];
    TOOLS.forEach(function (t, i) {
      var c = api.cat(t.cat);
      docs.push({ id: t.id, type: "tool", name: t.en + " " + t.hi, boost: t.featured ? 1 : Math.max(0, 1 - (t.pop || 50) / 60),
        f: [[10, t.en], [10, t.hi], [8, t.id.replace(/-/g, " ")], [7, KW[t.id] || ""], [4, t.den], [4, t.dhi], [3, c.en + " " + c.hi + " " + c.short.en]] });
    });
    CATS.forEach(function (c) {
      docs.push({ id: c.id, type: "cat", name: c.en + " " + c.hi, f: [[10, c.en], [10, c.hi], [4, c.den], [4, c.dhi], [3, c.short.en]] });
    });
    SX = { core: core, idx: core.search.build(docs), guides: null };
    return SX;
  }
  /* Guides come from kb-blog.js (loaded on demand by the search box); call this with its list. */
  api.setGuides = function (list) {
    var s = sx(); if (!s || !list) return;
    s.idx = s.idx.filter(function (e) { return e.d.type !== "guide"; });
    var docs = list.map(function (g) { return { id: g.slug, type: "guide", name: g.en + " " + g.hi, f: [[10, g.en], [10, g.hi], [4, g.desc || ""]] }; });
    s.idx = s.idx.concat(s.core.search.build(docs).map(function (e, i) { e.i = 1000 + i; return e; }));
    s.guides = list;
  };
  /* ranked results of any type: [{ type: "tool"|"cat"|"guide", id, score, partial, item }] */
  api.searchAll = function (q, o) {
    var s = sx(); if (!s) return [];
    var r = s.core.search.run(s.idx, q, o);
    return r.map(function (x) {
      var item = x.doc.type === "tool" ? api.tool(x.id) : x.doc.type === "cat" ? api.cat(x.id) : (s.guides || []).filter(function (g) { return g.slug === x.id; })[0];
      return { type: x.doc.type, id: x.id, score: x.score, partial: x.partial, item: item };
    }).filter(function (x) { return x.item; });
  };
  api.searchTools = function (q, limit) {
    return api.searchAll(q, { type: "tool", limit: limit }).map(function (x) { return x.item; });
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.DTA = api; root.CATS = CATS; root.TOOLS = TOOLS; }
})(typeof window !== "undefined" ? window : globalThis);
