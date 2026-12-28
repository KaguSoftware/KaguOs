import { type IntakeSection } from "@/lib/intake/schema";
import { UNIT_OPTIONS, DAYS, ALLERGENS, hoursFields } from "@/lib/intake/choices";

/* ── Pack: touch-padel ────────────────────────────────────────────────────── */
/**
 * A faithful port of the Touch Padel input form. Question for question, in the
 * same order, with the same conditional reveals and the same Arabic — the one
 * thing deliberately NOT carried over is its styling, which was its own dark
 * teal theme; this renders in the KaguOs system like everything else.
 *
 * Two structural departures, both forced and both harmless:
 *
 *  - The rate-rule court picker was a <select> populated from the courts the
 *    client had just typed in. Nothing here can build a dropdown out of another
 *    card's rows, so it is a text field that says "as written above". The
 *    original's own CSV export resolved it to the court NAME anyway.
 *  - Sub-recipes nested a list of ingredients inside each sub-recipe row. Rows
 *    here don't nest, so it is split in two — one table naming each batch and
 *    its yield, one listing what goes into it. That is exactly the shape the
 *    original's export flattened them into.
 */
export const PADEL_SECTIONS: IntakeSection[] = [
  {
    key: "decisions",
    num: "01",
    title: "Decisions",
    titleAr: "القرارات والتأكيدات",
    due: "week1",
    blurb:
      "Everything Kagu needs from Touch to build on time. The four-week clock runs on these inputs — a week's delay here is a week off the end.",
    blurbAr:
      "كل ما تحتاجه كاغو من Touch للبناء في الوقت المحدد. مدة البناء أربعة أسابيع، وأي تأخير هنا يعني أسبوعاً أقل في النهاية.",
    cards: [
      {
        key: "filler",
        title: "Who is filling this form?",
        titleAr: "من يملأ هذا النموذج؟",
        due: "week1",
        kind: "fields",
        fields: [
          { key: "name", label: "Full name", labelAr: "الاسم الكامل", kind: "text", required: true, span: 4, placeholder: "Mustafa …", placeholderAr: "مصطفى …" },
          { key: "role", label: "Role at Touch", labelAr: "الصفة", kind: "text", span: 4, placeholder: "Owner / Manager", placeholderAr: "مالك / مدير" },
          { key: "contact", label: "WhatsApp / email", labelAr: "واتساب أو إيميل", kind: "text", required: true, span: 4, placeholder: "+964 …", placeholderAr: "+964 …" },
        ],
      },
      {
        key: "currency",
        title: "1 · Currency — Iraqi dinar only",
        titleAr: "العملة — الدينار العراقي فقط",
        hint: "The system trades in a single currency: whole IQD, no decimals. Dual currency (USD alongside IQD) is outside this scope and would be quoted separately.",
        hintAr:
          "النظام يعمل بعملة واحدة: الدينار العراقي بأرقام صحيحة. العملة المزدوجة خارج النطاق وتُسعّر كإضافة.",
        due: "week1",
        kind: "fields",
        flag: { key: "mode", values: ["discuss"], note: "flagged for the call", noteAr: "مؤشَّر لمناقشته في المكالمة" },
        fields: [
          {
            key: "mode",
            label: "Currency",
            labelAr: "العملة",
            kind: "choice",
            required: true,
            options: [
              { value: "confirmed", label: "IQD single currency — confirmed", labelAr: "مؤكد" },
              { value: "discuss", label: "Need to discuss on the call", labelAr: "نناقشه في المكالمة" },
            ],
          },
        ],
      },
      {
        key: "tax",
        title: "2 · Tax",
        titleAr: "الضريبة",
        hint: "Default is 0% on everything until your accountant decides otherwise. If any item group carries tax, we need the rate per group, in writing, from the accountant.",
        hintAr:
          "الافتراضي ٠٪ على كل شيء. إن وجدت ضريبة نحتاج النسبة لكل مجموعة أصناف كتابياً من المحاسب.",
        due: "week1",
        kind: "fields",
        flag: { key: "mode", values: ["pending"], note: "waiting on accountant", noteAr: "بانتظار المحاسب" },
        fields: [
          {
            key: "mode",
            label: "Tax",
            labelAr: "الضريبة",
            kind: "choice",
            required: true,
            options: [
              { value: "zero", label: "0% across the board", labelAr: "صفر على الكل" },
              { value: "rates", label: "Some groups carry tax — rates below", labelAr: "توجد ضريبة" },
              { value: "pending", label: "Waiting on accountant", labelAr: "بانتظار المحاسب" },
            ],
          },
          {
            key: "rates",
            label: "Rates per item group",
            labelAr: "النسبة لكل مجموعة",
            kind: "long",
            required: true,
            span: 12,
            placeholder: "e.g. Food 0% · Drinks 5% — as stated by the accountant",
            placeholderAr: "مثلاً: طعام ٠٪ · مشروبات ٥٪ — كما حددها المحاسب",
            showWhen: { key: "mode", values: ["rates"] },
          },
        ],
      },
      {
        key: "kurdish",
        title: "3 · Kurdish as a third language?",
        titleAr: "الكردية لغة ثالثة؟",
        hint: "This phase delivers English and Arabic. Kurdish is a change request — inexpensive once the framework exists, but it must be raised now, before content is written.",
        hintAr:
          "المرحلة تشمل الإنجليزية والعربية فقط. الكردية طلب تغيير يجب طرحه الآن قبل كتابة المحتوى.",
        due: "week1",
        kind: "fields",
        flag: { key: "needed", values: ["yes"], note: "change request to quote", noteAr: "طلب تغيير يحتاج تسعيراً" },
        fields: [
          {
            key: "needed",
            label: "Kurdish",
            labelAr: "الكردية",
            kind: "choice",
            required: true,
            options: [
              { value: "no", label: "Not needed", labelAr: "غير مطلوبة" },
              { value: "yes", label: "Needed — quote it as a change request", labelAr: "مطلوبة — سعّروها" },
            ],
          },
        ],
      },
      {
        key: "domain",
        title: "4 · Domain name",
        titleAr: "اسم النطاق",
        hint: "Registered in Touch's name, with DNS access for Kagu — without it the website cannot go live on your domain.",
        hintAr:
          "مسجل باسم Touch مع صلاحية DNS لكاغو — بدونه لا يمكن إطلاق الموقع على نطاقكم.",
        due: "week1",
        kind: "fields",
        flag: { key: "status", values: ["help"], note: "needs Kagu's help", noteAr: "يحتاج مساعدة كاغو" },
        fields: [
          { key: "name", label: "Exact domain", labelAr: "النطاق بالضبط", kind: "text", required: true, span: 6, placeholder: "touchpadel.com", placeholderAr: "touchpadel.com" },
          {
            key: "status",
            label: "Status",
            labelAr: "الحالة",
            kind: "choice",
            required: true,
            span: 6,
            options: [
              { value: "registered", label: "Already registered", labelAr: "مسجل" },
              { value: "willreg", label: "Registering this week", labelAr: "هذا الأسبوع" },
              { value: "help", label: "Need Kagu's help", labelAr: "نحتاج مساعدة" },
            ],
          },
        ],
      },
      {
        key: "pitr",
        title: "5 · Database recovery (PITR) — a hosting cost, billed to Touch",
        titleAr: "استرجاع قاعدة البيانات — تكلفة على حساب Touch",
        hint: "Option A — point-in-time recovery: restore to any minute in the last 7 days; a paid add-on (~$100/mo) on top of the ~$25/mo Pro plan. Recommended once real trading data exists. Option B — daily backups only (included in Pro): restore to the previous day at worst.",
        hintAr:
          "الخيار أ: استرجاع لأي دقيقة خلال ٧ أيام (~١٠٠$ شهرياً إضافة على خطة برو ~٢٥$). الخيار ب: نسخ يومي فقط (ضمن برو) — الاسترجاع ليوم السابق في أسوأ حال.",
        due: "week1",
        kind: "fields",
        fields: [
          {
            key: "mode",
            label: "Recovery",
            labelAr: "الاسترجاع",
            kind: "choice",
            required: true,
            options: [
              { value: "pitr", label: "Option A — PITR on (~$100/mo)", labelAr: "الاسترجاع الكامل" },
              { value: "daily", label: "Option B — daily backups only", labelAr: "النسخ اليومي فقط" },
            ],
          },
        ],
      },
      {
        key: "downpay",
        title: "6 · Down payment",
        titleAr: "الدفعة الأولى",
        hint: "The four-week build begins on receipt, not before.",
        hintAr: "مدة البناء تبدأ عند الاستلام، لا قبله.",
        due: "week1",
        kind: "fields",
        flag: { key: "status", values: ["question"], note: "the client has a question", noteAr: "لدى العميل سؤال" },
        fields: [
          {
            key: "status",
            label: "Down payment",
            labelAr: "الدفعة",
            kind: "choice",
            required: true,
            options: [
              { value: "sent", label: "Sent", labelAr: "أُرسلت" },
              { value: "scheduled", label: "Scheduled — date below", labelAr: "مجدولة" },
              { value: "question", label: "Have a question", labelAr: "لدينا سؤال" },
            ],
          },
          {
            key: "date",
            label: "Date",
            labelAr: "التاريخ",
            kind: "date",
            required: true,
            span: 4,
            showWhen: { key: "status", values: ["scheduled"] },
          },
          {
            key: "note",
            label: "Note",
            labelAr: "ملاحظة",
            kind: "text",
            span: 8,
            showWhen: { key: "status", values: ["scheduled", "question"] },
          },
        ],
      },
      {
        key: "approver",
        title: "7 · Named approver, available weekly",
        titleAr: "المخوّل المعتمد — متاح أسبوعياً",
        hint: "One person who signs phase acceptance every week. Without them, acceptance cannot be signed and the schedule slips.",
        hintAr:
          "شخص واحد يوقّع قبول المراحل أسبوعياً — بدونه يتأخر الجدول.",
        due: "week1",
        kind: "fields",
        fields: [
          { key: "name", label: "Name", labelAr: "الاسم", kind: "text", required: true, span: 4, placeholder: "Mustafa …", placeholderAr: "مصطفى …" },
          { key: "contact", label: "WhatsApp / email", labelAr: "واتساب / إيميل", kind: "text", required: true, span: 4, placeholder: "+964 …", placeholderAr: "+964 …" },
          { key: "slot", label: "Weekly slot that suits them", labelAr: "الموعد الأسبوعي المناسب", kind: "text", span: 4, placeholder: "e.g. Fridays 6pm", placeholderAr: "مثلاً: الجمعة ٦ مساءً" },
        ],
      },
    ],
  },

  {
    key: "setup",
    num: "02",
    title: "Setup checklist",
    titleAr: "تجهيزات الأسابيع ١–٣",
    due: "week2",
    blurb: "The things that have to exist in the real world before software can use them.",
    blurbAr: "الأشياء التي يجب أن تكون جاهزة على أرض الواقع قبل أن يستخدمها البرنامج.",
    cards: [
      {
        key: "hosting",
        title: "Hosting account — funded, in Touch's name",
        titleAr: "حساب الاستضافة ممول باسم Touch",
        hint: "Week 1. Create the project in the Frankfurt region — the closest well-supported region to Iraq; changing region later means a migration. Only hosting and the domain are billed to Touch.",
        hintAr:
          "الأسبوع الأول. أنشئوا المشروع في منطقة فرانكفورت — تغييرها لاحقاً يعني ترحيل قاعدة البيانات.",
        due: "week1",
        kind: "fields",
        flag: { key: "status", values: ["help"], note: "needs a walkthrough", noteAr: "يحتاج شرحاً خطوة بخطوة" },
        fields: [
          {
            key: "status",
            label: "Account",
            labelAr: "الحساب",
            kind: "choice",
            required: true,
            options: [
              { value: "done", label: "Account created & funded", labelAr: "جاهز" },
              { value: "week", label: "Doing it this week", labelAr: "هذا الأسبوع" },
              { value: "help", label: "Need Kagu to walk us through it", labelAr: "نحتاج مساعدة" },
            ],
          },
          { key: "email", label: "Billing email on the account", labelAr: "إيميل الفوترة", kind: "text", span: 6, placeholder: "billing@touchpadel.com", placeholderAr: "billing@touchpadel.com" },
          {
            key: "region",
            label: "Frankfurt region",
            labelAr: "منطقة فرانكفورت",
            kind: "choice",
            required: true,
            span: 6,
            options: [
              { value: "ok", label: "Understood & agreed", labelAr: "موافقون" },
              { value: "ask", label: "We have a question", labelAr: "لدينا سؤال" },
            ],
          },
        ],
      },
      {
        key: "fonts",
        title: "Brand font licences — Next Art (Latin) + Frutiger LT Arabic",
        titleAr: "ملفات ترخيص الخطوط",
        hint: "Week 1. We need the actual licensed font files, not screenshots. Until then we build with free stand-ins and swap later.",
        hintAr:
          "نحتاج ملفات الخطوط المرخصة نفسها، لا صوراً. حتى تصلنا نستخدم بدائل مجانية ثم نستبدلها.",
        due: "week1",
        kind: "fields",
        fields: [
          {
            key: "status",
            label: "Fonts",
            labelAr: "الخطوط",
            kind: "choice",
            required: true,
            options: [
              { value: "have", label: "We have the files — sending them", labelAr: "لدينا الملفات" },
              { value: "buy", label: "Buying the licences this week", labelAr: "سنشتريها هذا الأسبوع" },
              { value: "standins", label: "Use free stand-ins for now", labelAr: "بدائل مجانية حالياً" },
            ],
          },
        ],
      },
      {
        key: "printer",
        title: "Receipt printer",
        titleAr: "طابعة الفواتير",
        hint: "Order Week 1, installed by Week 3. Spec: 80mm thermal · 203 dpi · ESC/POS with GS v 0 raster (Arabic prints as rendered images — raster is not optional) · USB + Ethernet on the same unit · auto-cutter. Examples: Epson TM-T20III (Ethernet) or Xprinter XP-80C. Not: 58mm, Bluetooth-only, or label printers.",
        hintAr:
          "حراري ٨٠ ملم · ٢٠٣ dpi · ESC/POS مع دعم الصور النقطية (ضروري للعربية) · USB + إيثرنت معاً · قاطع تلقائي. لا تشتروا: ٥٨ ملم أو بلوتوث فقط أو طابعات ملصقات.",
        due: "week2",
        kind: "fields",
        flag: { key: "status", values: ["help"], note: "needs help choosing", noteAr: "يحتاج مساعدة في الاختيار" },
        fields: [
          { key: "model", label: "Model you are buying", labelAr: "الموديل", kind: "text", span: 5, placeholder: "Epson TM-T20III (Ethernet)", placeholderAr: "Epson TM-T20III (Ethernet)" },
          {
            key: "status",
            label: "Status",
            labelAr: "الحالة",
            kind: "choice",
            required: true,
            span: 7,
            options: [
              { value: "arrived", label: "Arrived", labelAr: "وصلت" },
              { value: "ordered", label: "Ordered", labelAr: "مطلوبة" },
              { value: "soon", label: "Ordering this week", labelAr: "سنطلبها هذا الأسبوع" },
              { value: "help", label: "Need help choosing", labelAr: "نحتاج مساعدة" },
            ],
          },
        ],
      },
      {
        key: "venue",
        title: "Power & network at the venue",
        titleAr: "الكهرباء والشبكة في المحل",
        hint: "Per the contract, Touch provides: a UPS covering the till, printer, router and switch (most interruptions in Iraq are power — the till keeps trading through an outage only if it stays powered); a fixed local address for the till so the kitchen screen and printer never lose it; till and printer wired by Ethernet; and a business internet line wired to the till.",
        hintAr:
          "حسب العقد على Touch توفير: UPS يغطي الكاشير والطابعة والراوتر والسويتش · عنوان ثابت لجهاز الكاشير على الشبكة المحلية · توصيل الكاشير والطابعة بكيبل إيثرنت · خط إنترنت تجاري موصول بالكاشير.",
        due: "week2",
        kind: "fields",
        flag: { key: "staticIp", values: ["who"], note: "router manager unknown — tell Kagu", noteAr: "مدير الراوتر غير معروف — أبلغوا كاغو" },
        fields: [
          {
            key: "ups",
            label: "UPS",
            labelAr: "مزود الطاقة",
            kind: "choice",
            required: true,
            span: 6,
            options: [
              { value: "have", label: "Have one", labelAr: "موجود" },
              { value: "buying", label: "Buying one", labelAr: "سنشتريه" },
              { value: "help", label: "Need advice", labelAr: "نحتاج نصيحة" },
            ],
          },
          {
            key: "staticIp",
            label: "Fixed IP for the till",
            labelAr: "عنوان ثابت للكاشير",
            kind: "choice",
            required: true,
            span: 6,
            options: [
              { value: "done", label: "Arranged", labelAr: "تم" },
              { value: "will", label: "Will arrange by Week 3", labelAr: "قبل الأسبوع ٣" },
              { value: "who", label: "Don't know who manages the router", labelAr: "لا نعرف من يدير الراوتر" },
            ],
          },
          { key: "routerOwner", label: "Who manages the venue router?", labelAr: "من يدير الراوتر؟", kind: "text", span: 6, placeholder: "Name / company + phone", placeholderAr: "الاسم / الشركة + رقم الهاتف" },
          { key: "hardwareDate", label: "Hardware all in place by", labelAr: "الأجهزة جاهزة بتاريخ", kind: "date", span: 6 },
        ],
      },
      {
        key: "training",
        title: "Staff availability for training — Week 5",
        titleAr: "تفرّغ الموظفين للتدريب — الأسبوع ٥",
        due: "week3",
        kind: "fields",
        fields: [
          {
            key: "status",
            label: "Training",
            labelAr: "التدريب",
            kind: "choice",
            required: true,
            options: [
              { value: "yes", label: "Staff will be available", labelAr: "سيكونون متاحين" },
              { value: "tight", label: "Tight — let's plan dates early", labelAr: "نحدد المواعيد مبكراً" },
            ],
          },
        ],
      },
    ],
  },

  {
    key: "courts",
    num: "03",
    title: "Courts, hours & rates",
    titleAr: "الملاعب والأوقات والأسعار",
    due: "week1",
    cards: [
      {
        key: "list",
        title: "Courts",
        titleAr: "الملاعب",
        hint: "One row per court. Durations in minutes, separated by ; — e.g. 60;90;120.",
        hintAr: "صف لكل ملعب. مدد الحجز بالدقائق مفصولة بـ ;",
        due: "week1",
        kind: "table",
        addLabel: "Add court",
        addLabelAr: "أضف ملعباً",
        minRows: 1,
        emptyHint: "No courts yet",
        emptyHintAr: "لا ملاعب بعد",
        columns: [
          { key: "en", label: "Court name (EN)", labelAr: "اسم الملعب EN", kind: "text", required: true, span: 4, placeholder: "Court 1", placeholderAr: "Court 1" },
          { key: "ar", label: "Court name (AR)", labelAr: "اسم الملعب AR", kind: "text", required: true, span: 4, rtl: true, placeholder: "ملعب ١" },
          {
            key: "io",
            label: "Type",
            labelAr: "النوع",
            kind: "choice",
            required: true,
            span: 2,
            options: [
              { value: "indoor", label: "indoor", labelAr: "داخلي" },
              { value: "outdoor", label: "outdoor", labelAr: "خارجي" },
            ],
          },
          { key: "dur", label: "Durations (min)", labelAr: "المدد", kind: "text", required: true, span: 2, placeholder: "60;90;120", placeholderAr: "60;90;120" },
        ],
      },
      {
        key: "hours",
        title: "Opening hours",
        titleAr: "ساعات العمل",
        hint: "24h clock. 24:00 means a midnight close. Mark a day Closed for full closing days.",
        hintAr: "بنظام ٢٤ ساعة. 24:00 تعني الإغلاق منتصف الليل.",
        due: "week1",
        kind: "fields",
        fields: hoursFields(),
      },
      {
        key: "policy",
        title: "Closures & cancellation",
        titleAr: "الإغلاقات والإلغاء",
        due: "week1",
        kind: "fields",
        fields: [
          { key: "closedDays", label: "Known holiday closures", labelAr: "إغلاقات الأعياد المعروفة", kind: "text", span: 6, placeholder: "e.g. Eid al-Fitr day 1, Eid al-Adha day 1", placeholderAr: "مثلاً: أول أيام عيد الفطر، أول أيام عيد الأضحى" },
          { key: "cancelHours", label: "Cancellation — hours before start", labelAr: "مهلة الإلغاء (ساعات)", kind: "number", required: true, span: 3, placeholder: "6", placeholderAr: "6" },
          { key: "cancelNote", label: "Cancellation note", labelAr: "ملاحظة", kind: "text", span: 3, placeholder: "After that, no cancellation", placeholderAr: "بعدها لا يُسمح بالإلغاء" },
        ],
      },
      {
        key: "rates",
        title: "Rate rules — one row per price rule",
        titleAr: "قواعد الأسعار — صف لكل قاعدة",
        hint: "Prices can differ by court, day, time window and duration. Every open hour of every court must be covered by some rule — start with your default off-peak price on All days / All courts, then add the exceptions (e.g. Fri–Sat evenings). Whole dinars: 45000 = 45,000 IQD.",
        hintAr:
          "تختلف الأسعار حسب الملعب واليوم والفترة والمدة. يجب أن تغطي القواعد كل ساعات العمل — ابدأوا بالسعر الافتراضي لكل الأيام والملاعب ثم أضيفوا الاستثناءات. أرقام صحيحة بالدينار فقط.",
        due: "week1",
        kind: "table",
        addLabel: "Add rate rule",
        addLabelAr: "أضف قاعدة سعر",
        minRows: 1,
        emptyHint: "No rules yet",
        emptyHintAr: "لا قواعد بعد",
        columns: [
          { key: "court", label: "Court — name as above, or “All courts”", labelAr: "الملعب", kind: "text", required: true, span: 3, placeholder: "All courts", placeholderAr: "كل الملاعب" },
          {
            key: "days",
            label: "Days",
            labelAr: "الأيام",
            kind: "multi",
            required: true,
            span: 9,
            options: [
              { value: "all", label: "All days", labelAr: "كل الأيام" },
              ...DAYS.map((d) => ({ value: d.key, label: d.en.slice(0, 3), labelAr: d.ar })),
            ],
          },
          { key: "ws", label: "From (24h)", labelAr: "من", kind: "text", required: true, span: 2, placeholder: "17:00", placeholderAr: "17:00" },
          { key: "we", label: "To (24h)", labelAr: "إلى", kind: "text", required: true, span: 2, placeholder: "23:00", placeholderAr: "23:00" },
          { key: "dur", label: "Duration (min)", labelAr: "المدة", kind: "number", required: true, span: 2, placeholder: "90", placeholderAr: "90" },
          { key: "price", label: "Price (whole IQD)", labelAr: "السعر بالدينار", kind: "number", required: true, span: 3, placeholder: "45000", placeholderAr: "45000" },
        ],
      },
    ],
  },

  {
    key: "menu",
    num: "04",
    title: "Menu",
    titleAr: "القائمة الكاملة",
    due: "week1",
    blurb:
      "One row per item + size. Modifiers get their own rows. Every text field needs BOTH English and Arabic — an empty Arabic means the app shows English in the Arabic interface, which fails acceptance.",
    blurbAr:
      "صف لكل منتج + حجم، وصف مستقل لكل خيار إضافي. كل حقل نصي يحتاج الإنجليزية والعربية معاً.",
    cards: [
      {
        key: "items",
        title: "Menu rows",
        titleAr: "صفوف القائمة",
        hint: "Prices are whole IQD: 7000 = 7,000 IQD. One size only? Use Regular / عادي. For a modifier (e.g. Oat milk +1000), duplicate the item's row and fill the modifier fields — delta 0 if free.",
        hintAr:
          "الأسعار أرقام صحيحة بالدينار. لمنتج بحجم واحد اكتبوا «عادي». للإضافات: كرروا صف المنتج واملأوا حقول الإضافة (السعر الإضافي ٠ إن كانت مجانية).",
        due: "week1",
        kind: "table",
        addLabel: "Add menu row",
        addLabelAr: "أضف صفاً",
        minRows: 1,
        emptyHint: "No menu rows yet",
        emptyHintAr: "لا صفوف بعد",
        columns: [
          { key: "cat_en", label: "Category (EN)", labelAr: "القسم EN", kind: "text", required: true, span: 3, placeholder: "Hot Drinks", placeholderAr: "Hot Drinks" },
          { key: "cat_ar", label: "Category (AR)", labelAr: "القسم AR", kind: "text", required: true, span: 3, rtl: true, placeholder: "مشروبات ساخنة" },
          { key: "item_en", label: "Item (EN)", labelAr: "المنتج EN", kind: "text", required: true, span: 3, placeholder: "Cappuccino", placeholderAr: "Cappuccino" },
          { key: "item_ar", label: "Item (AR)", labelAr: "المنتج AR", kind: "text", required: true, span: 3, rtl: true, placeholder: "كابتشينو" },
          { key: "desc_en", label: "Description (EN, optional)", labelAr: "الوصف EN", kind: "text", span: 6, placeholder: "Double shot with steamed milk", placeholderAr: "Double shot with steamed milk" },
          { key: "desc_ar", label: "Description (AR)", labelAr: "الوصف AR", kind: "text", span: 6, rtl: true, placeholder: "جرعتان مع حليب مبخر" },
          { key: "size_en", label: "Size (EN)", labelAr: "الحجم EN", kind: "text", required: true, span: 2, placeholder: "Regular", placeholderAr: "Regular" },
          { key: "size_ar", label: "Size (AR)", labelAr: "الحجم AR", kind: "text", required: true, span: 2, rtl: true, placeholder: "عادي" },
          { key: "price", label: "Price (IQD)", labelAr: "السعر", kind: "number", required: true, span: 2, placeholder: "7000", placeholderAr: "7000" },
          { key: "mg_en", label: "Modifier group (EN)", labelAr: "مجموعة الخيارات EN", kind: "text", span: 3, placeholder: "Milk", placeholderAr: "Milk" },
          { key: "mg_ar", label: "Modifier group (AR)", labelAr: "مجموعة الخيارات AR", kind: "text", span: 3, rtl: true, placeholder: "الحليب" },
          { key: "mo_en", label: "Modifier option (EN)", labelAr: "الخيار EN", kind: "text", span: 3, placeholder: "Oat milk", placeholderAr: "Oat milk" },
          { key: "mo_ar", label: "Modifier option (AR)", labelAr: "الخيار AR", kind: "text", span: 3, rtl: true, placeholder: "حليب الشوفان" },
          { key: "mdelta", label: "+ price (IQD, 0 = free)", labelAr: "السعر الإضافي", kind: "number", span: 2, placeholder: "1000", placeholderAr: "1000" },
          { key: "alg", label: "Allergens", labelAr: "مسببات الحساسية", kind: "multi", span: 10, options: ALLERGENS },
        ],
      },
    ],
  },

  {
    key: "recipes",
    num: "05",
    title: "Recipes & ingredients",
    titleAr: "الوصفات والمكونات",
    due: "week2",
    cards: [
      {
        key: "warning",
        title: "The contract names this the single largest risk of the phase.",
        titleAr: "العقد يسمي هذا البند أكبر خطر في المرحلة كلها",
        hint: "Stock tracking, margin reporting and batch expiry all depend on it. The one rule: measured quantities — a number and a unit (g, ml, pc), weighed in the kitchen, not estimated at a desk. “A scoop” and “some milk” are useless. No kitchen scale? A $10 scale this week is the cheapest fix in the entire project.",
        hintAr:
          "القاعدة الوحيدة: كميات مقاسة — رقم ووحدة (غرام، مليلتر، قطعة) موزونة في المطبخ. «ملعقة» و«قليل من الحليب» غير مقبولة. إن لم يوجد ميزان مطبخ، شراؤه هذا الأسبوع أرخص حل في المشروع كله.",
        due: "week2",
        kind: "note",
        tone: "warning",
      },
      {
        key: "lines",
        title: "Recipes — per product + size",
        titleAr: "الوصفات لكل منتج وحجم",
        hint: "One row per ingredient in each product+size. Item and size must match the Menu section exactly. An ingredient can also be a sub-recipe name from the next block.",
        hintAr:
          "صف لكل مكون في كل منتج وحجم. الاسم والحجم مطابقان لقسم القائمة. يمكن أن يكون المكون اسم وصفة فرعية.",
        due: "week2",
        kind: "table",
        addLabel: "Add recipe line",
        addLabelAr: "أضف سطراً",
        emptyHint: "No recipe lines yet",
        emptyHintAr: "لا أسطر بعد",
        columns: [
          { key: "item", label: "Item (EN) — as in Menu", labelAr: "المنتج كما في القائمة", kind: "text", required: true, span: 3, placeholder: "Cappuccino", placeholderAr: "Cappuccino" },
          { key: "item_ar", label: "Item (AR)", labelAr: "المنتج AR", kind: "text", span: 2, rtl: true, placeholder: "كابتشينو" },
          { key: "size", label: "Size — as in Menu", labelAr: "الحجم", kind: "text", required: true, span: 2, placeholder: "Large", placeholderAr: "كبير" },
          { key: "ing", label: "Ingredient or sub-recipe", labelAr: "المكون أو الوصفة الفرعية", kind: "text", required: true, span: 3, placeholder: "Espresso beans", placeholderAr: "حبوب إسبريسو" },
          { key: "qty", label: "Qty", labelAr: "الكمية", kind: "number", required: true, span: 1, placeholder: "18", placeholderAr: "18" },
          { key: "unit", label: "Unit", labelAr: "الوحدة", kind: "choice", required: true, span: 1, options: UNIT_OPTIONS },
        ],
      },
      {
        key: "subs",
        title: "Sub-recipes — batch preparations",
        titleAr: "الوصفات الفرعية — تحضيرات الدفعات",
        hint: "Things you prepare in batches and use inside other recipes: garlic sauce, syrup, dough. Name each batch and how much one batch yields; what goes into it goes in the table below.",
        hintAr:
          "ما تحضرونه دفعات ويُستخدم داخل وصفات أخرى: صلصة الثوم، القطر، العجين. سمّوا كل دفعة وكمية إنتاجها، ومكوناتها في الجدول التالي.",
        due: "week2",
        kind: "table",
        addLabel: "Add sub-recipe",
        addLabelAr: "أضف وصفة فرعية",
        emptyHint: "No sub-recipes",
        emptyHintAr: "لا وصفات فرعية",
        columns: [
          { key: "en", label: "Sub-recipe name (EN)", labelAr: "الاسم EN", kind: "text", required: true, span: 4, placeholder: "Garlic sauce", placeholderAr: "Garlic sauce" },
          { key: "ar", label: "Sub-recipe name (AR)", labelAr: "الاسم AR", kind: "text", required: true, span: 4, rtl: true, placeholder: "صلصة الثوم" },
          { key: "yq", label: "Batch yield — qty", labelAr: "إنتاج الدفعة", kind: "number", required: true, span: 2, placeholder: "800", placeholderAr: "800" },
          { key: "yu", label: "Yield unit", labelAr: "وحدة الإنتاج", kind: "choice", required: true, span: 2, options: UNIT_OPTIONS },
        ],
      },
      {
        key: "subLines",
        title: "What goes into one batch",
        titleAr: "مكونات الدفعة الواحدة",
        hint: "One row per ingredient of a sub-recipe. Sub-recipes may contain only raw ingredients — no sub-recipe inside a sub-recipe in this phase.",
        hintAr:
          "صف لكل مكون في الوصفة الفرعية. لا وصفة فرعية داخل وصفة فرعية في هذه المرحلة.",
        due: "week2",
        kind: "table",
        addLabel: "Add ingredient line",
        addLabelAr: "أضف مكوناً",
        emptyHint: "Nothing yet",
        emptyHintAr: "لا شيء بعد",
        columns: [
          { key: "sub", label: "Sub-recipe (EN) — as above", labelAr: "الوصفة الفرعية", kind: "text", required: true, span: 4, placeholder: "Garlic sauce", placeholderAr: "Garlic sauce" },
          { key: "ing", label: "Ingredient", labelAr: "المكون", kind: "text", required: true, span: 4, placeholder: "Garlic", placeholderAr: "ثوم" },
          { key: "qty", label: "Qty", labelAr: "الكمية", kind: "number", required: true, span: 2, placeholder: "100", placeholderAr: "100" },
          { key: "unit", label: "Unit", labelAr: "الوحدة", kind: "choice", required: true, span: 2, options: UNIT_OPTIONS },
        ],
      },
      {
        key: "ings",
        title: "Ingredients — everything you buy",
        titleAr: "المكونات — كل ما تشترونه",
        hint: "Pack size + pack cost is how the system computes the real cost of every drink and dish sold. Shelf life (days it keeps after opening/delivery) drives expiry warnings on stock batches.",
        hintAr:
          "حجم العبوة وتكلفتها هما أساس حساب التكلفة الحقيقية لكل صنف. مدة الصلاحية تشغّل تنبيهات انتهاء الدفعات.",
        due: "week2",
        kind: "table",
        addLabel: "Add ingredient",
        addLabelAr: "أضف مكوناً",
        emptyHint: "No ingredients yet",
        emptyHintAr: "لا مكونات بعد",
        columns: [
          { key: "en", label: "Ingredient (EN)", labelAr: "المكون EN", kind: "text", required: true, span: 4, placeholder: "Espresso beans", placeholderAr: "Espresso beans" },
          { key: "ar", label: "Ingredient (AR)", labelAr: "المكون AR", kind: "text", required: true, span: 4, rtl: true, placeholder: "حبوب إسبريسو" },
          { key: "pack", label: "Pack size (with unit)", labelAr: "حجم العبوة", kind: "text", required: true, span: 4, placeholder: "1000 g", placeholderAr: "1000 غرام" },
          { key: "cost", label: "Pack cost (whole IQD)", labelAr: "تكلفة العبوة", kind: "number", required: true, span: 3, placeholder: "25000", placeholderAr: "25000" },
          { key: "supplier", label: "Supplier", labelAr: "المورد", kind: "text", required: true, span: 6, placeholder: "Al-Rasheed Foods", placeholderAr: "الرشيد للمواد الغذائية" },
          { key: "shelf", label: "Shelf life (days)", labelAr: "الصلاحية بالأيام", kind: "number", required: true, span: 3, placeholder: "90", placeholderAr: "90" },
        ],
      },
    ],
  },

  {
    key: "staff",
    num: "06",
    title: "Staff",
    titleAr: "الموظفون",
    due: "week3",
    cards: [
      {
        key: "list",
        title: "Each staff member and their intended role",
        titleAr: "كل موظف ودوره",
        hint: "Accounts and training PINs are created from this list.",
        hintAr: "تُنشأ الحسابات ورموز التدريب من هذه القائمة.",
        due: "week3",
        kind: "table",
        addLabel: "Add staff member",
        addLabelAr: "أضف موظفاً",
        minRows: 1,
        emptyHint: "No staff yet",
        emptyHintAr: "لا موظفين بعد",
        columns: [
          { key: "name", label: "Name", labelAr: "الاسم", kind: "text", required: true, span: 5 },
          {
            key: "role",
            label: "Role",
            labelAr: "الدور",
            kind: "choice",
            required: true,
            span: 4,
            options: [
              { value: "till", label: "Till", labelAr: "كاشير" },
              { value: "kitchen", label: "Kitchen", labelAr: "مطبخ" },
              { value: "manager", label: "Manager", labelAr: "مدير" },
              { value: "admin", label: "Admin", labelAr: "إدارة" },
            ],
          },
          { key: "note", label: "Note (optional)", labelAr: "ملاحظة", kind: "text", span: 3 },
        ],
      },
    ],
  },

  {
    key: "tables",
    num: "07",
    title: "Tables & floor layout",
    titleAr: "الطاولات ومخطط الأرضية",
    due: "week2",
    blurb:
      "The QR code artwork for every table is generated from this list — late layout means late QR printing means late table ordering.",
    blurbAr:
      "رموز QR للطاولات تُنتج من هذه القائمة — تأخر المخطط يعني تأخر الطباعة والطلب من الطاولة.",
    cards: [
      {
        key: "floor",
        title: "The floor",
        titleAr: "الأرضية",
        due: "week2",
        kind: "fields",
        fields: [
          { key: "count", label: "Number of tables", labelAr: "عدد الطاولات", kind: "number", required: true, span: 3, placeholder: "12", placeholderAr: "12" },
          { key: "scheme", label: "Numbering scheme", labelAr: "طريقة الترقيم", kind: "text", required: true, span: 5, placeholder: "1–12, or A1–A6 inside + B1–B6 terrace", placeholderAr: "1–12، أو A1–A6 في الداخل + B1–B6 في التراس" },
          { key: "layout", label: "Floor layout — link, or “via WhatsApp”", labelAr: "رابط المخطط أو «واتساب»", kind: "text", span: 4, placeholder: "Drive link / via WhatsApp", placeholderAr: "رابط درايف / عبر واتساب" },
          { key: "owner", label: "Who delivers the layout", labelAr: "من يسلّم المخطط", kind: "text", required: true, span: 6 },
          { key: "date", label: "By date", labelAr: "بتاريخ", kind: "date", required: true, span: 6 },
        ],
      },
    ],
  },

  {
    key: "brand",
    num: "08",
    title: "Branding & content",
    titleAr: "العلامة والمحتوى",
    due: "week2",
    blurb:
      "Files can't be attached inside this form — send them on WhatsApp or paste a Drive/Dropbox link here so nothing gets lost. Without branding by Week 1, interfaces ship in placeholder styling.",
    blurbAr:
      "الملفات (الشعار، الصور، الخطوط) لا تُرفق داخل هذا النموذج — أرسلوها عبر واتساب أو ضعوا رابط درايف هنا.",
    cards: [
      {
        key: "assets",
        title: "Where everything is",
        titleAr: "أين توجد الملفات",
        due: "week1",
        kind: "fields",
        fields: [
          { key: "logo", label: "Logo files — link, or “via WhatsApp”", labelAr: "ملفات الشعار", kind: "text", required: true, span: 6, placeholder: "Drive link / via WhatsApp", placeholderAr: "رابط درايف / عبر واتساب" },
          { key: "colors", label: "Brand colours", labelAr: "ألوان العلامة", kind: "text", span: 6, placeholder: "#0A84FF, black … or “in the logo file”", placeholderAr: "#0A84FF، أسود … أو «موجودة في ملف الشعار»" },
          { key: "photos", label: "Photography — link, “via WhatsApp”, or “none yet”", labelAr: "الصور", kind: "text", span: 6, placeholder: "Drive link / none yet", placeholderAr: "رابط درايف / لا توجد صور بعد" },
          { key: "fontsLink", label: "Font licence files — link, or “via WhatsApp”", labelAr: "ملفات الخطوط", kind: "text", span: 6, placeholder: "Drive link / via WhatsApp", placeholderAr: "رابط درايف / عبر واتساب" },
          { key: "copyOwner", label: "English + Arabic website copy — who provides it", labelAr: "من يقدم النصوص بالإنجليزية والعربية", kind: "text", required: true, span: 6, placeholder: "Name — or “Kagu drafts, we review”", placeholderAr: "اسم الشخص — أو «كاغو تكتب ونحن نراجع»" },
          { key: "copyDate", label: "Copy by date (Week 2)", labelAr: "بتاريخ", kind: "date", span: 6 },
        ],
      },
    ],
  },

  {
    key: "review",
    num: "09",
    title: "Anything else",
    titleAr: "أي شيء آخر",
    due: "week1",
    cards: [
      {
        key: "notes",
        title: "Anything else we should know?",
        titleAr: "هل من شيء آخر يجب أن نعرفه؟",
        due: "week1",
        kind: "fields",
        fields: [
          { key: "body", label: "In your own words", labelAr: "بكلماتكم", kind: "long", span: 12, placeholder: "Questions, concerns, special cases …", placeholderAr: "أسئلة، ملاحظات، حالات خاصة …" },
        ],
      },
    ],
  },
];
