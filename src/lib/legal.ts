/**
 * The public legal and support pages: /privacy, /terms, /support and
 * /delete-account.
 *
 * ── Why these exist ─────────────────────────────────────────────────────────
 *
 * Both app stores require them before KaguOs can ship as a native app: a
 * privacy-policy URL (Apple and Google), terms that forbid abusive content
 * (Apple guideline 1.2), a support URL (Apple), and a public page explaining
 * how to delete an account (Google Play). They are public — no session —
 * because store reviewers and people deciding whether to sign in must be able
 * to read them; see PUBLIC_PATHS in lib/supabase/proxy.ts.
 *
 * ── Why the copy lives here and not in lib/i18n.ts ──────────────────────────
 *
 * Same reasoning as the intake packs: this is long-form document content, not
 * chrome. Keeping each document's English and Arabic side by side means a
 * reworded clause is edited in one place. The Arabic is a translation; the
 * English version governs (said on every Arabic page).
 *
 * ⚠️ Keep the facts true. If a processor, region or retention rule changes,
 * update the policy in the same change — the store listings link here.
 */
import type { Locale } from "@/lib/locale";

export const LEGAL = {
  company: "Kagu Software",
  email: "contact@kagusoftware.com",
  address:
    "Koza Mah. 1638. Sk. Koza Park Ak Koza Burgazada A Blok No. 2 A İç Kapı No: 177, Esenyurt / İstanbul, Türkiye",
  /** Bump when a document's substance changes. */
  updated: "2026-11-20",
} as const;

export type LegalSection = {
  heading: string;
  paragraphs?: string[];
  list?: string[];
};

export type LegalDoc = {
  title: string;
  intro: string;
  sections: LegalSection[];
};

export type LegalKey = "privacy" | "terms" | "support" | "deleteAccount";

const { company, email, address } = LEGAL;

const en: Record<LegalKey, LegalDoc> = {
  privacy: {
    title: "Privacy policy",
    intro: `This policy explains what personal data ${company} ("we") processes through KaguOs — the website and the iOS and Android apps — why, and what rights you have. KaguOs is a private workspace: accounts are created by ${company} for its team and its clients, and nobody can sign up on their own.`,
    sections: [
      {
        heading: "Who is responsible",
        paragraphs: [
          `${company} is the data controller. Contact: ${email}, ${address}.`,
          "We process personal data under the Turkish Personal Data Protection Law No. 6698 (KVKK) and, where it applies to you, the EU General Data Protection Regulation (GDPR).",
        ],
      },
      {
        heading: "What we process",
        list: [
          "Account data: your name, email address, a hashed password, your role and which areas of KaguOs you can open, and preferences such as colour, text size and language.",
          "Content you create: messages and images you send in chat, tasks, notes, comments, uploaded files and the answers you give in client input forms.",
          "Business records: project plans and progress, invoices, payment plans, contracts and ledger entries. These may include the names and contact details of people you work with.",
          "Device data for notifications: if you allow notifications in the app, a push token that identifies your device to Apple or Google, and the device platform.",
          "Technical data: sign-in session cookies, and anonymous performance measurements (page load speed) collected by Vercel Speed Insights. We do not use advertising or cross-app tracking, and we do not sell data.",
        ],
      },
      {
        heading: "Why we process it",
        list: [
          "To provide KaguOs to you and your organisation — signing in, showing the projects and information you have access to, and delivering messages and notifications (performance of a contract, KVKK art. 5/2-c; GDPR art. 6(1)(b)).",
          "To keep financial and contractual records we are legally required to keep (legal obligation, KVKK art. 5/2-ç; GDPR art. 6(1)(c)).",
          "To keep the service secure and working well, and to handle reports of abuse (legitimate interest, KVKK art. 5/2-f; GDPR art. 6(1)(f)).",
        ],
      },
      {
        heading: "Who processes it for us",
        paragraphs: [
          "We use these service providers. Each only processes data on our instructions:",
        ],
        list: [
          "Supabase — database, file storage, sign-in and live updates. Data is stored in Tokyo, Japan.",
          "Vercel — hosting the website and app content, and Speed Insights.",
          "Resend — sending account and notification emails.",
          "Expo, Apple (APNs) and Google (Firebase Cloud Messaging) — delivering push notifications to your phone.",
        ],
      },
      {
        heading: "International transfers",
        paragraphs: [
          "Because our providers operate outside Türkiye, your data is transferred abroad (including to Japan and the United States). We rely on the safeguards these providers offer, such as standard contractual clauses, and on your explicit consent where KVKK art. 9 requires it.",
        ],
      },
      {
        heading: "How long we keep it",
        list: [
          "Account data and content: for as long as your account exists. When you delete your account, your profile, your messages and your notifications are deleted straight away, and files you uploaded are removed.",
          "Shared work records (for example a task or project you contributed to) stay with the organisation, but are no longer linked to you.",
          "Invoices, contracts and ledger entries: for the period Turkish commercial and tax law requires (generally 10 years).",
          "Push tokens: until you sign out, turn off notifications, or the token stops working.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "You can ask to know whether we process your data, get a copy, have it corrected or deleted, learn who it was shared with, object to processing, and claim compensation for unlawful processing (KVKK art. 11; GDPR art. 15–21). You can delete your account yourself at any time — see the delete-account page.",
          `Send requests to ${email}. We answer within 30 days. You can also complain to the Turkish Personal Data Protection Authority (KVKK Kurumu) or, in the EU, your local data protection authority.`,
        ],
      },
      {
        heading: "Security",
        paragraphs: [
          "Data travels over encrypted connections, access is limited by role at the database level, and passwords are stored only as hashes. The app can be locked with Face ID or fingerprint.",
        ],
      },
      {
        heading: "Children",
        paragraphs: ["KaguOs is a business tool and is not meant for anyone under 18."],
      },
      {
        heading: "Changes",
        paragraphs: [
          "If we change this policy we update the date on this page, and tell account holders about significant changes.",
        ],
      },
    ],
  },

  terms: {
    title: "Terms of use",
    intro: `These terms apply to everyone who uses KaguOs — the website and the iOS and Android apps — provided by ${company}. By signing in you accept them.`,
    sections: [
      {
        heading: "Accounts",
        paragraphs: [
          `KaguOs is private. Accounts are created by ${company} for its team and clients. Keep your password to yourself and tell us at ${email} if you think someone else has used your account.`,
        ],
      },
      {
        heading: "Acceptable use",
        paragraphs: [
          "There is no tolerance for objectionable content or abusive users. You must not use KaguOs to post or send content that is unlawful, harassing, hateful, threatening, sexually explicit, or that infringes someone else's rights, and you must not try to access areas or data you have not been given.",
          "Any message can be reported from its menu, and any person can be blocked from their conversation menu. We review reports within 24 hours, remove content that breaks these terms, and may suspend or delete the account of whoever posted it.",
        ],
      },
      {
        heading: "Your content",
        paragraphs: [
          "You keep the rights to what you upload. You allow us to store and show it to the people your organisation has given access, only to run the service.",
        ],
      },
      {
        heading: "Client work",
        paragraphs: [
          "Project plans, progress, invoices and payment plans shown in the client portal are for information. The binding terms of a project are those in your contract with us.",
        ],
      },
      {
        heading: "Availability",
        paragraphs: [
          "We work to keep KaguOs running but cannot promise it will be uninterrupted or error-free. To the extent the law allows, we are not liable for indirect losses arising from its use.",
        ],
      },
      {
        heading: "Ending use",
        paragraphs: [
          "You can delete your account at any time from Account in the app or website. We may suspend or close accounts that break these terms or when a working relationship ends.",
        ],
      },
      {
        heading: "Law",
        paragraphs: [
          "These terms are governed by the laws of the Republic of Türkiye. The courts and enforcement offices of İstanbul have jurisdiction.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [`${company}, ${address}. ${email}.`],
      },
    ],
  },

  support: {
    title: "Support",
    intro: `Need help with KaguOs? Email ${email} and we'll get back to you within one working day.`,
    sections: [
      {
        heading: "I can't sign in",
        paragraphs: [
          `Accounts are created by ${company} — there is no public sign-up. If you've forgotten your password or think you should have an account, email ${email} from the address you were invited with.`,
        ],
      },
      {
        heading: "I'm not getting notifications",
        paragraphs: [
          "In the app, open Account and check that notifications are on. Then check your phone's Settings → Notifications → KaguOs. On the website, notifications work while KaguOs is open in a tab.",
        ],
      },
      {
        heading: "How do I report a message or block someone?",
        paragraphs: [
          "Open the message's ⋯ menu and choose Report. To block someone, open your conversation with them and choose Block from the menu at the top.",
        ],
      },
      {
        heading: "How do I delete my account?",
        paragraphs: ["Open Account and choose Delete account. The delete-account page explains exactly what is removed."],
      },
      {
        heading: "Contact",
        paragraphs: [`${company}`, address, email],
      },
    ],
  },

  deleteAccount: {
    title: "Delete your account",
    intro: `You can delete your KaguOs account yourself at any time, from the app or the website. This page explains how, and what happens to your data. KaguOs is provided by ${company}.`,
    sections: [
      {
        heading: "In the app or on the website",
        list: [
          "Sign in and open Account (team members: from the menu; clients: “Your account”).",
          "Scroll to Delete account.",
          "Enter your password and confirm. You are signed out immediately.",
        ],
      },
      {
        heading: "Can't sign in?",
        paragraphs: [
          `Email ${email} from the address on the account and ask us to delete it. We confirm it is you and delete it within 30 days, usually much sooner.`,
        ],
      },
      {
        heading: "What is deleted",
        list: [
          "Your profile: name, email, password, preferences and access.",
          "Messages you sent, your notifications and reminders, and your read markers.",
          "Files and images you uploaded.",
          "Push tokens for your devices.",
        ],
      },
      {
        heading: "What is kept",
        list: [
          "Shared work you contributed to — such as tasks, projects or comments in a team area — stays with the organisation, but your name is no longer attached to it.",
          "Invoices, contracts and ledger entries that Turkish commercial and tax law requires us to keep (generally 10 years). These are kept only for that purpose.",
        ],
      },
    ],
  },
};

const ar: Record<LegalKey, LegalDoc> = {
  privacy: {
    title: "سياسة الخصوصية",
    intro: `توضّح هذه السياسة البيانات الشخصية التي تعالجها ${company} („نحن“) عبر KaguOs — الموقع وتطبيقَي iOS وAndroid — وسبب معالجتها والحقوق التي تملكها. KaguOs مساحة عمل خاصة: تُنشئ ${company} الحسابات لفريقها وعملائها، ولا يمكن لأحد التسجيل بنفسه.`,
    sections: [
      {
        heading: "الجهة المسؤولة",
        paragraphs: [
          `${company} هي المسؤولة عن البيانات. للتواصل: ${email}، ${address}.`,
          "نعالج البيانات الشخصية وفق قانون حماية البيانات الشخصية التركي رقم 6698 (KVKK)، ووفق اللائحة الأوروبية العامة لحماية البيانات (GDPR) حيثما تنطبق عليك.",
        ],
      },
      {
        heading: "البيانات التي نعالجها",
        list: [
          "بيانات الحساب: اسمك وبريدك الإلكتروني وكلمة مرور مشفّرة بالتجزئة ودورك والأقسام التي يمكنك فتحها، وتفضيلات مثل اللون وحجم النص واللغة.",
          "المحتوى الذي تنشئه: الرسائل والصور التي ترسلها في المحادثة، والمهام والملاحظات والتعليقات والملفات المرفوعة وإجاباتك في نماذج مدخلات العميل.",
          "السجلات التجارية: خطط المشاريع وتقدّمها والفواتير وخطط الدفع والعقود وقيود الدفتر، وقد تتضمن أسماء وبيانات اتصال أشخاص تعمل معهم.",
          "بيانات الجهاز للإشعارات: إذا سمحت بالإشعارات في التطبيق، رمز إشعارات يعرّف جهازك لدى Apple أو Google، ونوع نظام الجهاز.",
          "بيانات تقنية: ملفات تعريف الارتباط الخاصة بجلسة الدخول، وقياسات أداء مجهولة الهوية (سرعة تحميل الصفحات) تجمعها Vercel Speed Insights. لا نستخدم الإعلانات ولا التتبّع عبر التطبيقات، ولا نبيع البيانات.",
        ],
      },
      {
        heading: "لماذا نعالجها",
        list: [
          "لتقديم KaguOs لك ولمؤسستك — تسجيل الدخول وعرض المشاريع والمعلومات المتاحة لك وإيصال الرسائل والإشعارات (تنفيذ عقد، المادة 5/2-ج من KVKK؛ المادة 6(1)(ب) من GDPR).",
          "للاحتفاظ بالسجلات المالية والتعاقدية التي يُلزمنا القانون بها (التزام قانوني، المادة 5/2-ç من KVKK؛ المادة 6(1)(ج) من GDPR).",
          "للحفاظ على أمان الخدمة وحسن عملها ومعالجة بلاغات الإساءة (مصلحة مشروعة، المادة 5/2-f من KVKK؛ المادة 6(1)(و) من GDPR).",
        ],
      },
      {
        heading: "من يعالجها نيابةً عنا",
        paragraphs: ["نستعين بمزوّدي الخدمات التالين، ولا يعالج أيٌّ منهم البيانات إلا وفق تعليماتنا:"],
        list: [
          "Supabase — قاعدة البيانات وتخزين الملفات وتسجيل الدخول والتحديثات الفورية. تُخزَّن البيانات في طوكيو، اليابان.",
          "Vercel — استضافة الموقع ومحتوى التطبيق، وSpeed Insights.",
          "Resend — إرسال رسائل البريد الخاصة بالحساب والإشعارات.",
          "Expo وApple (APNs) وGoogle (Firebase Cloud Messaging) — إيصال الإشعارات إلى هاتفك.",
        ],
      },
      {
        heading: "النقل الدولي",
        paragraphs: [
          "لأن مزوّدينا يعملون خارج تركيا، تُنقل بياناتك إلى الخارج (بما في ذلك اليابان والولايات المتحدة). نعتمد على الضمانات التي يوفرها هؤلاء المزوّدون، مثل البنود التعاقدية القياسية، وعلى موافقتك الصريحة حيث تشترطها المادة 9 من KVKK.",
        ],
      },
      {
        heading: "مدة الاحتفاظ",
        list: [
          "بيانات الحساب والمحتوى: طالما بقي حسابك موجودًا. عند حذف حسابك تُحذف فورًا بيانات ملفك الشخصي ورسائلك وإشعاراتك، وتُزال الملفات التي رفعتها.",
          "سجلات العمل المشتركة (مثل مهمة أو مشروع شاركت فيه) تبقى لدى المؤسسة، لكنها لم تعد مرتبطة بك.",
          "الفواتير والعقود وقيود الدفتر: للمدة التي يشترطها القانون التجاري والضريبي التركي (10 سنوات عمومًا).",
          "رموز الإشعارات: حتى تسجّل الخروج أو توقف الإشعارات أو يتوقف الرمز عن العمل.",
        ],
      },
      {
        heading: "حقوقك",
        paragraphs: [
          "يحق لك أن تعرف ما إذا كنا نعالج بياناتك، وأن تحصل على نسخة منها، وأن تطلب تصحيحها أو حذفها، وأن تعرف الجهات التي شُوركت معها، وأن تعترض على المعالجة، وأن تطالب بالتعويض عن أي معالجة غير مشروعة (المادة 11 من KVKK؛ المواد 15–21 من GDPR). يمكنك حذف حسابك بنفسك في أي وقت — راجع صفحة حذف الحساب.",
          `أرسل طلباتك إلى ${email}، ونردّ خلال 30 يومًا. ويمكنك أيضًا تقديم شكوى إلى هيئة حماية البيانات الشخصية التركية (KVKK Kurumu)، أو إلى سلطة حماية البيانات المحلية في الاتحاد الأوروبي.`,
        ],
      },
      {
        heading: "الأمان",
        paragraphs: [
          "تنتقل البيانات عبر اتصالات مشفّرة، ويُقيَّد الوصول حسب الدور على مستوى قاعدة البيانات، ولا تُخزَّن كلمات المرور إلا مشفّرة بالتجزئة. ويمكن قفل التطبيق ببصمة الوجه أو الإصبع.",
        ],
      },
      {
        heading: "الأطفال",
        paragraphs: ["KaguOs أداة عمل وليست مخصّصة لمن هم دون 18 عامًا."],
      },
      {
        heading: "التغييرات",
        paragraphs: [
          "إذا غيّرنا هذه السياسة نحدّث التاريخ في هذه الصفحة، ونُبلغ أصحاب الحسابات بالتغييرات الجوهرية.",
        ],
      },
    ],
  },

  terms: {
    title: "شروط الاستخدام",
    intro: `تنطبق هذه الشروط على كل من يستخدم KaguOs — الموقع وتطبيقَي iOS وAndroid — الذي تقدّمه ${company}. بتسجيل الدخول فإنك توافق عليها.`,
    sections: [
      {
        heading: "الحسابات",
        paragraphs: [
          `KaguOs خاص. تُنشئ ${company} الحسابات لفريقها وعملائها. احتفظ بكلمة مرورك لنفسك، وأبلغنا على ${email} إذا ظننت أن شخصًا آخر استخدم حسابك.`,
        ],
      },
      {
        heading: "الاستخدام المقبول",
        paragraphs: [
          "لا تسامح إطلاقًا مع المحتوى المسيء أو المستخدمين المسيئين. لا يجوز لك استخدام KaguOs لنشر أو إرسال محتوى غير قانوني أو مضايق أو يحضّ على الكراهية أو يتضمن تهديدًا أو محتوى جنسيًا صريحًا أو ينتهك حقوق الآخرين، ولا محاولة الوصول إلى أقسام أو بيانات لم يُمنح لك الوصول إليها.",
          "يمكن الإبلاغ عن أي رسالة من قائمتها، وحظر أي شخص من قائمة المحادثة معه. نراجع البلاغات خلال 24 ساعة، ونزيل المحتوى المخالف لهذه الشروط، وقد نعلّق حساب من نشره أو نحذفه.",
        ],
      },
      {
        heading: "محتواك",
        paragraphs: [
          "تحتفظ بحقوق ما ترفعه، وتسمح لنا بتخزينه وعرضه على من منحتهم مؤسستك حق الوصول، لغرض تشغيل الخدمة فقط.",
        ],
      },
      {
        heading: "أعمال العملاء",
        paragraphs: [
          "خطط المشاريع وتقدّمها والفواتير وخطط الدفع المعروضة في بوابة العميل هي للاطلاع. الشروط الملزمة لأي مشروع هي تلك الواردة في عقدك معنا.",
        ],
      },
      {
        heading: "توفّر الخدمة",
        paragraphs: [
          "نعمل على إبقاء KaguOs متاحًا، لكن لا يمكننا ضمان عمله دون انقطاع أو أخطاء. وفي الحدود التي يسمح بها القانون، لا نتحمّل المسؤولية عن الخسائر غير المباشرة الناشئة عن استخدامه.",
        ],
      },
      {
        heading: "إنهاء الاستخدام",
        paragraphs: [
          "يمكنك حذف حسابك في أي وقت من صفحة الحساب في التطبيق أو الموقع. وقد نعلّق أو نغلق الحسابات التي تخالف هذه الشروط أو عند انتهاء علاقة العمل.",
        ],
      },
      {
        heading: "القانون الواجب التطبيق",
        paragraphs: [
          "تخضع هذه الشروط لقوانين الجمهورية التركية، وتختص محاكم ودوائر التنفيذ في إسطنبول.",
        ],
      },
      {
        heading: "التواصل",
        paragraphs: [`${company}، ${address}. ${email}.`],
      },
    ],
  },

  support: {
    title: "الدعم",
    intro: `تحتاج مساعدة في KaguOs؟ راسلنا على ${email} وسنردّ عليك خلال يوم عمل واحد.`,
    sections: [
      {
        heading: "لا أستطيع تسجيل الدخول",
        paragraphs: [
          `تُنشئ ${company} الحسابات — لا يوجد تسجيل عام. إذا نسيت كلمة المرور أو تعتقد أنه يجب أن يكون لديك حساب، راسل ${email} من البريد الذي دُعيت به.`,
        ],
      },
      {
        heading: "لا تصلني الإشعارات",
        paragraphs: [
          "في التطبيق، افتح الحساب وتأكد من تفعيل الإشعارات، ثم افحص الإعدادات ← الإشعارات ← KaguOs في هاتفك. على الموقع، تعمل الإشعارات ما دام KaguOs مفتوحًا في علامة تبويب.",
        ],
      },
      {
        heading: "كيف أبلّغ عن رسالة أو أحظر شخصًا؟",
        paragraphs: [
          "افتح قائمة ⋯ الخاصة بالرسالة واختر إبلاغ. لحظر شخص، افتح المحادثة معه واختر حظر من القائمة في الأعلى.",
        ],
      },
      {
        heading: "كيف أحذف حسابي؟",
        paragraphs: ["افتح الحساب واختر حذف الحساب. توضّح صفحة حذف الحساب بالضبط ما الذي يُزال."],
      },
      {
        heading: "التواصل",
        paragraphs: [`${company}`, address, email],
      },
    ],
  },

  deleteAccount: {
    title: "حذف حسابك",
    intro: `يمكنك حذف حسابك في KaguOs بنفسك في أي وقت، من التطبيق أو الموقع. توضّح هذه الصفحة الطريقة وما يحدث لبياناتك. تقدّم ${company} خدمة KaguOs.`,
    sections: [
      {
        heading: "من التطبيق أو الموقع",
        list: [
          "سجّل الدخول وافتح الحساب (أعضاء الفريق: من القائمة؛ العملاء: „حسابك“).",
          "انتقل إلى حذف الحساب.",
          "أدخل كلمة المرور وأكّد. سيتم تسجيل خروجك فورًا.",
        ],
      },
      {
        heading: "لا تستطيع تسجيل الدخول؟",
        paragraphs: [
          `راسل ${email} من البريد المسجّل في الحساب واطلب حذفه. نتحقق من هويتك ونحذفه خلال 30 يومًا، وغالبًا أسرع بكثير.`,
        ],
      },
      {
        heading: "ما الذي يُحذف",
        list: [
          "ملفك الشخصي: الاسم والبريد وكلمة المرور والتفضيلات وصلاحيات الوصول.",
          "الرسائل التي أرسلتها وإشعاراتك وتذكيراتك وعلامات القراءة.",
          "الملفات والصور التي رفعتها.",
          "رموز الإشعارات الخاصة بأجهزتك.",
        ],
      },
      {
        heading: "ما الذي يُحتفظ به",
        list: [
          "العمل المشترك الذي ساهمت فيه — مثل المهام أو المشاريع أو التعليقات في قسم للفريق — يبقى لدى المؤسسة، لكن اسمك لا يعود مرتبطًا به.",
          "الفواتير والعقود وقيود الدفتر التي يُلزمنا القانون التجاري والضريبي التركي بالاحتفاظ بها (10 سنوات عمومًا)، ولهذا الغرض فقط.",
        ],
      },
    ],
  },
};

export function legalDoc(key: LegalKey, locale: Locale): LegalDoc {
  return (locale === "ar" ? ar : en)[key];
}
