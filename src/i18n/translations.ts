export type Language = 'en' | 'ur' | 'ar' | 'zh';

export interface Translations {
  appName: string;
  tagline: string;
  screenshotsDisabled: string;
  screenshotsBlockedDetail: string;
  callProtected: string;
  callProtectedDetail: string;
  e2eeNotice: string;
  globalAvailable: string;
  signInTitle: string;
  signInSubtitle: string;
  countryLabel: string;
  searchCountries: string;
  phoneLabel: string;
  sendCode: string;
  sendingCode: string;
  verifyTitle: string;
  verifySubtitle: string;
  previewOtpNote: string;
  verifyBtn: string;
  twoStepTitle: string;
  twoStepSubtitle: string;
  changeNumber: string;
  resendCode: string;
  profileSetupTitle: string;
  profileSetupSubtitle: string;
  displayName: string;
  usernameLabel: string;
  aboutLabel: string;
  uploadPhoto: string;
  continueToApp: string;
  chats: string;
  contacts: string;
  starred: string;
  settings: string;
  all: string;
  unread: string;
  groups: string;
  locked: string;
  searchPlaceholder: string;
  newChat: string;
  newGroup: string;
  joinByInvite: string;
  inviteCode: string;
  joinGroup: string;
  noChats: string;
  selectChatPrompt: string;
  selectChatDesc: string;
  online: string;
  lastSeen: string;
  typing: string;
  messagePlaceholder: string;
  recording: string;
  photo: string;
  video: string;
  document: string;
  voiceNote: string;
  location: string;
  viewOnce: string;
  viewOnceOpened: string;
  tapToViewOnce: string;
  send: string;
  cancel: string;
  reply: string;
  edit: string;
  edited: string;
  star: string;
  unstar: string;
  forward: string;
  deleteForEveryone: string;
  download: string;
  saveDisabled: string;
  copyDisabled: string;
  deletedMessage: string;
  forwarded: string;
  chatInfo: string;
  safetyNumber: string;
  verifySafetyDesc: string;
  keyChangedWarning: string;
  mediaProtection: string;
  mediaProtectionDesc: string;
  disableCopy: string;
  disableCopyDesc: string;
  lockThisChat: string;
  lockThisChatDesc: string;
  disappearingMessages: string;
  disappearingOff: string;
  sharedMedia: string;
  noSharedMedia: string;
  members: string;
  admin: string;
  makeAdmin: string;
  removeMember: string;
  addMember: string;
  inviteLink: string;
  regenerateInvite: string;
  revokeInvite: string;
  groupName: string;
  groupDescription: string;
  createGroup: string;
  startChat: string;
  blockUser: string;
  unblockUser: string;
  reportUser: string;
  blockedBanner: string;
  voiceCall: string;
  videoCall: string;
  groupCall: string;
  incomingCall: string;
  calling: string;
  connecting: string;
  accept: string;
  decline: string;
  endCall: string;
  mute: string;
  unmute: string;
  cameraOn: string;
  cameraOff: string;
  recordingBlockedNotice: string;
  turnRelayActive: string;
  captureWarningBoth: string;
  mediaFallbackNote: string;
  profile: string;
  appearance: string;
  lightMode: string;
  darkMode: string;
  systemMode: string;
  language: string;
  privacySecurity: string;
  strictBlur: string;
  strictBlurDesc: string;
  screenWatermark: string;
  screenWatermarkDesc: string;
  appLockPin: string;
  appLockPinDesc: string;
  twoStepPin: string;
  twoStepPinDesc: string;
  chatLockPin: string;
  chatLockPinDesc: string;
  activeDevices: string;
  remoteLogout: string;
  clearAllChats: string;
  panicWipe: string;
  panicWipeDesc: string;
  setPin: string;
  changePin: string;
  removePin: string;
  unlockWithPin: string;
  unlockBiometric: string;
  lockNow: string;
  wrongPin: string;
  pinPlaceholder: string;
  save: string;
  saved: string;
  logout: string;
  nativeGuideTitle: string;
  nativeGuideDesc: string;
  shieldTriggeredTitle: string;
  shieldTriggeredDesc: string;
  dismissShield: string;
  globalCountriesCount: string;
  noContactsFound: string;
  noStarred: string;
}

const EN: Translations = {
  appName: 'SecureChat',
  tagline: 'Private messaging built for zero exposure.',
  screenshotsDisabled: 'Screenshots are disabled in SecureChat',
  screenshotsBlockedDetail: 'Capture shortcuts, screen recording previews, print export, and app-switcher snapshots are blocked across every screen.',
  callProtected: '🔒 Protected call, recording disabled',
  callProtectedDetail: 'Encrypted DTLS-SRTP WebRTC transport with optional TURN IP masking and no recording controls anywhere.',
  e2eeNotice: 'Messages, media, voice notes, and calls are end-to-end encrypted.',
  globalAvailable: 'Available in every country with zero restrictions',
  signInTitle: 'Sign in with your phone',
  signInSubtitle: 'Choose any country code to receive a one-time verification code.',
  countryLabel: 'Country / Region',
  searchCountries: 'Search country or dial code...',
  phoneLabel: 'Phone number',
  sendCode: 'Send verification code',
  sendingCode: 'Sending code...',
  verifyTitle: 'Enter verification code',
  verifySubtitle: 'We sent a 6-digit code to',
  previewOtpNote: 'Preview verification code (SMS gateway not configured):',
  verifyBtn: 'Verify and continue',
  twoStepTitle: 'Two-step verification',
  twoStepSubtitle: 'Enter your extra account PIN to complete sign-in.',
  changeNumber: 'Change number',
  resendCode: 'Resend code',
  profileSetupTitle: 'Create your identity',
  profileSetupSubtitle: 'Set a display name and optional @username to hide your phone number.',
  displayName: 'Display name',
  usernameLabel: 'Username (optional)',
  aboutLabel: 'About',
  uploadPhoto: 'Add photo',
  continueToApp: 'Open SecureChat',
  chats: 'Chats',
  contacts: 'Contacts',
  starred: 'Starred',
  settings: 'Settings',
  all: 'All',
  unread: 'Unread',
  groups: 'Groups',
  locked: 'Locked',
  searchPlaceholder: 'Search chats, @usernames, or phones...',
  newChat: 'New chat',
  newGroup: 'New group',
  joinByInvite: 'Join via invite',
  inviteCode: 'Paste group invite code',
  joinGroup: 'Join group',
  noChats: 'No conversations yet',
  selectChatPrompt: 'Select a conversation',
  selectChatDesc: 'Zero-tracking, end-to-end encrypted messaging and protected voice or video calls worldwide.',
  online: 'Online',
  lastSeen: 'Last seen',
  typing: 'typing...',
  messagePlaceholder: 'Write an encrypted message...',
  recording: 'Recording voice note',
  photo: 'Photo',
  video: 'Video',
  document: 'Document',
  voiceNote: 'Voice note',
  location: 'Location',
  viewOnce: 'View once',
  viewOnceOpened: 'Opened',
  tapToViewOnce: 'Tap to open view-once media',
  send: 'Send',
  cancel: 'Cancel',
  reply: 'Reply',
  edit: 'Edit',
  edited: 'edited',
  star: 'Star',
  unstar: 'Unstar',
  forward: 'Forward',
  deleteForEveryone: 'Delete for everyone',
  download: 'Download',
  saveDisabled: 'Saving & forwarding disabled',
  copyDisabled: 'Text copy disabled in this chat',
  deletedMessage: 'This message was deleted',
  forwarded: 'Forwarded',
  chatInfo: 'Chat details',
  safetyNumber: 'Safety number & QR code',
  verifySafetyDesc: 'Scan or compare this fingerprint with your contact to verify end-to-end encryption keys.',
  keyChangedWarning: 'Security code changed — verify before sharing sensitive info.',
  mediaProtection: 'Disable saving & forwarding',
  mediaProtectionDesc: 'Hide downloads, block forwarding, and protect images, videos, and files.',
  disableCopy: 'Disable text selection & copy',
  disableCopyDesc: 'Block copying or selecting sensitive messages inside this chat.',
  lockThisChat: 'Lock this chat',
  lockThisChatDesc: 'Move to the Locked section protected by your separate Chat Lock PIN.',
  disappearingMessages: 'Disappearing messages',
  disappearingOff: 'Off',
  sharedMedia: 'Shared media & files',
  noSharedMedia: 'No media or documents shared yet.',
  members: 'Members',
  admin: 'Admin',
  makeAdmin: 'Make admin',
  removeMember: 'Remove',
  addMember: 'Add member',
  inviteLink: 'Group invite code',
  regenerateInvite: 'Reset code',
  revokeInvite: 'Revoke',
  groupName: 'Group name',
  groupDescription: 'Description (optional)',
  createGroup: 'Create group',
  startChat: 'Start conversation',
  blockUser: 'Block user',
  unblockUser: 'Unblock user',
  reportUser: 'Report spam or abuse',
  blockedBanner: 'This contact is blocked. Unblock to send messages.',
  voiceCall: 'Voice call',
  videoCall: 'Video call',
  groupCall: 'Group call',
  incomingCall: 'Incoming call',
  calling: 'Calling...',
  connecting: 'Connecting securely...',
  accept: 'Accept',
  decline: 'Decline',
  endCall: 'End call',
  mute: 'Mute',
  unmute: 'Unmute',
  cameraOn: 'Camera on',
  cameraOff: 'Camera off',
  recordingBlockedNotice: 'Screen recording and screenshots are blocked. No call audio or video is ever recorded or stored.',
  turnRelayActive: 'TURN relay IP protection enabled',
  captureWarningBoth: 'Screen capture or sharing attempt detected on this call!',
  mediaFallbackNote: 'Camera or microphone permission unavailable in this browser. Signaling and encryption stay active.',
  profile: 'Profile',
  appearance: 'Appearance',
  lightMode: 'Light',
  darkMode: 'Dark',
  systemMode: 'System',
  language: 'Language',
  privacySecurity: 'Privacy & controls',
  strictBlur: 'Blur preview when unfocused',
  strictBlurDesc: 'Instantly hide chats when switching windows or opening the app switcher.',
  screenWatermark: 'Anti-capture privacy watermark',
  screenWatermarkDesc: 'Render a faint identity watermark over protected screens and calls.',
  appLockPin: 'App lock PIN',
  appLockPinDesc: 'Require a PIN (auto-locked after 5 failed attempts) to open SecureChat.',
  twoStepPin: 'Two-step verification',
  twoStepPinDesc: 'Require an extra PIN every time you sign in with OTP.',
  chatLockPin: 'Separate chat lock PIN',
  chatLockPinDesc: 'Protect hidden/locked chats behind a dedicated PIN.',
  activeDevices: 'Active devices & login alerts',
  remoteLogout: 'Sign out device',
  clearAllChats: 'Clear all chats',
  panicWipe: 'Panic wipe',
  panicWipeDesc: 'Immediately erase chats, media, encryption keys, and active sessions.',
  setPin: 'Set PIN',
  changePin: 'Change PIN',
  removePin: 'Remove PIN',
  unlockWithPin: 'Enter PIN to unlock SecureChat',
  unlockBiometric: 'Use biometrics',
  lockNow: 'Lock app',
  wrongPin: 'Incorrect PIN. Please try again.',
  pinPlaceholder: '4–6 digits',
  save: 'Save changes',
  saved: 'Saved',
  logout: 'Sign out',
  nativeGuideTitle: 'Setup, folder structure & native security guide',
  nativeGuideDesc: 'See which protections run in the browser and native Android/iOS code (FLAG_SECURE, Keystore, Secure Enclave, SQLCipher, Root detection).',
  shieldTriggeredTitle: 'Screenshots are disabled in SecureChat',
  shieldTriggeredDesc: 'Screen content was hidden because a screenshot shortcut, print action, recording trigger, or app switch was detected.',
  dismissShield: 'Return to SecureChat',
  globalCountriesCount: '190+ countries & territories supported',
  noContactsFound: 'No matching contacts found.',
  noStarred: 'No starred messages yet.',
};

const UR: Translations = {
  ...EN,
  appName: 'سیکیور چیٹ',
  tagline: 'مکمل رازداری کے ساتھ عالمی پیغام رسانی۔',
  screenshotsDisabled: 'SecureChat میں اسکرین شاٹس بند ہیں',
  screenshotsBlockedDetail: 'چیٹس، میڈیا، پروفائل، سیٹنگز اور کالز میں اسکرین شاٹس اور ریکارڈنگ بلاک ہیں۔',
  callProtected: '🔒 محفوظ کال، ریکارڈنگ بند ہے',
  callProtectedDetail: 'انکرپٹڈ کال کے دوران اسکرین ریکارڈنگ کا کوئی آپشن موجود نہیں۔',
  e2eeNotice: 'پیغامات، میڈیا، وائس نوٹس اور کالز مکمل طور پر انکرپٹڈ ہیں۔',
  globalAvailable: 'تمام ممالک میں بغیر کسی پابندی کے دستیاب',
  signInTitle: 'فون نمبر سے سائن ان کریں',
  signInSubtitle: 'تصدیقی کوڈ حاصل کرنے کے لیے اپنا ملکی کوڈ منتخب کریں۔',
  countryLabel: 'ملک / علاقہ',
  searchCountries: 'ملک یا کوڈ تلاش کریں...',
  phoneLabel: 'فون نمبر',
  sendCode: 'تصدیقی کوڈ بھیجیں',
  sendingCode: 'کوڈ بھیجا جا رہا ہے...',
  verifyTitle: 'تصدیقی کوڈ درج کریں',
  verifySubtitle: 'ہم نے 6 ہندسوں کا کوڈ بھیجا ہے',
  previewOtpNote: 'پیش نظارہ تصدیقی کوڈ (ایس ایم ایس گیٹ وے منسلک نہیں):',
  verifyBtn: 'تصدیق کریں',
  twoStepTitle: 'دو مرحلوں والی تصدیق',
  twoStepSubtitle: 'سائن ان مکمل کرنے کے لیے اپنا اضافی پن درج کریں۔',
  changeNumber: 'نمبر تبدیل کریں',
  resendCode: 'دوبارہ کوڈ بھیجیں',
  profileSetupTitle: 'اپنا پروفائل بنائیں',
  profileSetupSubtitle: 'نام اور اختیاری یوزر نیم منتخب کریں تاکہ فون نمبر چھپایا جا سکے۔',
  displayName: 'نام',
  usernameLabel: 'یوزر نیم (اختیاری)',
  aboutLabel: 'تعارف',
  uploadPhoto: 'تصویر لگائیں',
  continueToApp: 'سیکیور چیٹ کھولیں',
  chats: 'چیٹس',
  contacts: 'رابطے',
  starred: 'پسندیدہ',
  settings: 'سیٹنگز',
  all: 'تمام',
  unread: 'نہ پڑھے گئے',
  groups: 'گروپس',
  locked: 'مقفل',
  searchPlaceholder: 'چیٹس، یوزر نیم یا نمبر تلاش کریں...',
  newChat: 'نئی چیٹ',
  newGroup: 'نیا گروپ',
  joinByInvite: 'دعوت سے شامل ہوں',
  inviteCode: 'گروپ انوائٹ کوڈ لکھیں',
  joinGroup: 'گروپ میں شامل ہوں',
  noChats: 'ابھی کوئی چیٹ موجود نہیں',
  selectChatPrompt: 'کوئی گفتگو منتخب کریں',
  selectChatDesc: 'بغیر اشتہارات اور ٹریکنگ کے محفوظ اینڈ ٹو اینڈ انکرپٹڈ گفتگو۔',
  online: 'آن لائن',
  lastSeen: 'آخری بار آن لائن',
  typing: 'لکھ رہے ہیں...',
  messagePlaceholder: 'محفوظ پیغام لکھیں...',
  recording: 'وائس نوٹ ریکارڈ ہو رہا ہے',
  photo: 'تصویر',
  video: 'ویڈیو',
  document: 'دستاویز',
  voiceNote: 'وائس نوٹ',
  location: 'مقام',
  viewOnce: 'صرف ایک بار دیکھیں',
  viewOnceOpened: 'دیکھ لیا گیا',
  tapToViewOnce: 'ایک بار دیکھنے کے لیے ٹیپ کریں',
  send: 'بھیجیں',
  cancel: 'منسوخ',
  reply: 'جواب دیں',
  edit: 'ترمیم',
  edited: 'تبدیل شدہ',
  star: 'اسٹار لگائیں',
  unstar: 'اسٹار ہٹائیں',
  forward: 'آگے بھیجیں',
  deleteForEveryone: 'سب کے لیے حذف کریں',
  download: 'ڈاؤن لوڈ',
  saveDisabled: 'محفوظ کرنا اور فارورڈ کرنا بند ہے',
  copyDisabled: 'اس چیٹ میں کاپی کرنا بند ہے',
  deletedMessage: 'یہ پیغام حذف کر دیا گیا ہے',
  forwarded: 'آگے بھیجا گیا',
  chatInfo: 'چیٹ کی تفصیلات',
  safetyNumber: 'حفاظتی نمبر اور QR کوڈ',
  verifySafetyDesc: 'انکرپشن کی تصدیق کے لیے QR کوڈ یا نمبر ملائیں۔',
  keyChangedWarning: 'سیکیورٹی کوڈ تبدیل ہو گیا ہے — تصدیق کریں۔',
  mediaProtection: 'میڈیا محفوظ اور فارورڈ کرنا بند کریں',
  disableCopy: 'ٹیکسٹ کاپی کرنا بند کریں',
  lockThisChat: 'یہ چیٹ مقفل کریں',
  disappearingMessages: 'غائب ہونے والے پیغامات',
  disappearingOff: 'بند',
  sharedMedia: 'مشترکہ میڈیا اور فائلیں',
  noSharedMedia: 'ابھی کوئی میڈیا شیئر نہیں ہوا۔',
  members: 'اراکین',
  admin: 'ایڈمن',
  addMember: 'رکن شامل کریں',
  groupName: 'گروپ کا نام',
  createGroup: 'گروپ بنائیں',
  startChat: 'گفتگو شروع کریں',
  blockUser: 'بلاک کریں',
  unblockUser: 'ان بلاک کریں',
  reportUser: 'رپورٹ کریں',
  blockedBanner: 'یہ رابطہ بلاک ہے۔ پیغام بھیجنے کے لیے ان بلاک کریں۔',
  voiceCall: 'وائس کال',
  videoCall: 'ویڈیو کال',
  groupCall: 'گروپ کال',
  incomingCall: 'آنے والی کال',
  calling: 'کال ملائی جا رہی ہے...',
  connecting: 'محفوظ رابطہ قائم ہو رہا ہے...',
  accept: 'قبول کریں',
  decline: 'مسترد کریں',
  endCall: 'کال بند کریں',
  mute: 'خاموش',
  unmute: 'آواز چلائیں',
  cameraOn: 'کیمرہ آن',
  cameraOff: 'کیمرہ بند',
  recordingBlockedNotice: 'کالز کے دوران ریکارڈنگ اور اسکرین شاٹس بند ہیں۔',
  captureWarningBoth: 'کال کے دوران اسکرین کیپچر کی کوشش پکڑی گئی!',
  profile: 'پروفائل',
  appearance: 'ظاہری شکل',
  lightMode: 'روشن',
  darkMode: 'تاریک',
  systemMode: 'سسٹم',
  language: 'زبان',
  privacySecurity: 'رازداری اور کنٹرولز',
  strictBlur: 'ایپ چھوڑنے پر اسکرین چھپائیں',
  screenWatermark: 'حفاظتی واٹر مارک',
  appLockPin: 'ایپ لاک پن',
  twoStepPin: 'دو مرحلوں والی تصدیق',
  chatLockPin: 'چیٹ لاک الگ پن',
  activeDevices: 'فعال آلات اور لاگ ان الرٹس',
  remoteLogout: 'آلہ سائن آؤٹ کریں',
  clearAllChats: 'تمام چیٹس صاف کریں',
  panicWipe: 'ہنگامی صفایا (Panic Wipe)',
  setPin: 'پن سیٹ کریں',
  changePin: 'پن تبدیل کریں',
  removePin: 'پن ختم کریں',
  unlockWithPin: 'سیکیور چیٹ کھولنے کے لیے پن درج کریں',
  lockNow: 'ایپ لاک کریں',
  wrongPin: 'غلط پن۔ دوبارہ کوشش کریں۔',
  save: 'محفوظ کریں',
  saved: 'محفوظ ہو گیا',
  logout: 'سائن آؤٹ',
  nativeGuideTitle: 'سیٹ اپ اور نیٹو سیکیورٹی گائیڈ',
  shieldTriggeredTitle: 'SecureChat میں اسکرین شاٹس بند ہیں',
  shieldTriggeredDesc: 'اسکرین کیپچر یا ایپ سوئچ کی وجہ سے مواد چھپا دیا گیا ہے۔',
  dismissShield: 'واپس جائیں',
  noStarred: 'ابھی کوئی پسندیدہ پیغام نہیں۔',
};

const AR: Translations = {
  ...EN,
  appName: 'SecureChat',
  tagline: 'محادثات خاصة بأعلى درجات الأمان.',
  screenshotsDisabled: 'تم تعطيل لقطات الشاشة في SecureChat',
  screenshotsBlockedDetail: 'يتم حظر لقطات الشاشة وتسجيل الشاشة والطباعة في جميع شاشات التطبيق.',
  callProtected: '🔒 مكالمة محمية، التسجيل معطل',
  callProtectedDetail: 'اتصال مشفر بالكامل دون أي أدوات تسجيل.',
  e2eeNotice: 'الرسائل والوسائط والمكالمات مشفرة من طرف إلى طرف.',
  globalAvailable: 'متاح في جميع الدول دون أي قيود',
  signInTitle: 'تسجيل الدخول برقم الهاتف',
  signInSubtitle: 'اختر رمز دولتك لتلقي رمز التحقق لمرة واحدة.',
  countryLabel: 'الدولة / المنطقة',
  searchCountries: 'ابحث عن دولة أو رمز...',
  phoneLabel: 'رقم الهاتف',
  sendCode: 'إرسال رمز التحقق',
  verifyTitle: 'أدخل رمز التحقق',
  verifySubtitle: 'تم إرسال رمز مكون من 6 أرقام إلى',
  verifyBtn: 'تحقق ومتابعة',
  twoStepTitle: 'التحقق بخطوتين',
  twoStepSubtitle: 'أدخل رمز PIN الإضافي لإكمال تسجيل الدخول.',
  chats: 'المحادثات',
  contacts: 'جهات الاتصال',
  starred: 'المميزة',
  settings: 'الإعدادات',
  all: 'الكل',
  unread: 'غير مقروءة',
  groups: 'المجموعات',
  locked: 'مقفلة',
  searchPlaceholder: 'ابحث في المحادثات أو الأسماء...',
  newChat: 'محادثة جديدة',
  newGroup: 'مجموعة جديدة',
  online: 'متصل',
  lastSeen: 'آخر ظهور',
  typing: 'يكتب...',
  messagePlaceholder: 'اكتب رسالة مشفرة...',
  photo: 'صورة',
  video: 'فيديو',
  document: 'مستند',
  voiceNote: 'رسالة صوتية',
  location: 'الموقع',
  viewOnce: 'عرض مرة واحدة',
  send: 'إرسال',
  cancel: 'إلغاء',
  reply: 'رد',
  edit: 'تعديل',
  star: 'تمييز',
  forward: 'إعادة توجيه',
  deleteForEveryone: 'حذف لدى الجميع',
  chatInfo: 'معلومات المحادثة',
  safetyNumber: 'رقم الأمان ورمز QR',
  disappearingMessages: 'الرسائل ذاتية الاختفاء',
  voiceCall: 'مكالمة صوتية',
  videoCall: 'مكالمة فيديو',
  endCall: 'إنهاء المكالمة',
  appearance: 'المظهر',
  lightMode: 'فاتح',
  darkMode: 'داكن',
  systemMode: 'النظام',
  language: 'اللغة',
  privacySecurity: 'الخصوصية والأمان',
  appLockPin: 'قفل التطبيق',
  twoStepPin: 'التحقق بخطوتين',
  activeDevices: 'الأجهزة النشطة',
  clearAllChats: 'مسح جميع المحادثات',
  panicWipe: 'مسح فوري',
  save: 'حفظ التغييرات',
  logout: 'تسجيل الخروج',
  shieldTriggeredTitle: 'تم تعطيل لقطات الشاشة في SecureChat',
  dismissShield: 'العودة للتطبيق',
};

const ZH: Translations = {
  ...EN,
  appName: 'SecureChat',
  tagline: '零泄露、全球互通的隐私加密通信。',
  screenshotsDisabled: 'SecureChat 已禁止截屏',
  screenshotsBlockedDetail: '所有界面（聊天、媒体、资料、设置、通话）均已启用防截屏与防录屏保护。',
  callProtected: '🔒 受保护通话，已禁用录音录屏',
  callProtectedDetail: '全程 DTLS-SRTP 端到端加密传输，支持 TURN 隐藏 IP。',
  e2eeNotice: '消息、媒体、语音及通话均已端到端加密。',
  globalAvailable: '全球可用，无任何国家或地区限制',
  signInTitle: '使用手机号登录',
  signInSubtitle: '选择国家或地区区号以接收一次性验证码。',
  countryLabel: '国家 / 地区',
  searchCountries: '搜索国家或区号...',
  phoneLabel: '手机号',
  sendCode: '发送验证码',
  verifyTitle: '输入验证码',
  verifySubtitle: '验证码已发送至',
  verifyBtn: '验证并继续',
  twoStepTitle: '两步验证',
  twoStepSubtitle: '请输入您的额外账户 PIN 以完成登录。',
  chats: '聊天',
  contacts: '联系人',
  starred: '星标',
  settings: '设置',
  all: '全部',
  unread: '未读',
  groups: '群组',
  locked: '已锁定',
  searchPlaceholder: '搜索聊天、@用户名或号码...',
  newChat: '新建聊天',
  newGroup: '新建群组',
  online: '在线',
  lastSeen: '最近上线',
  typing: '正在输入...',
  messagePlaceholder: '输入加密消息...',
  photo: '照片',
  video: '视频',
  document: '文件',
  voiceNote: '语音',
  location: '位置',
  viewOnce: '阅后即焚',
  send: '发送',
  cancel: '取消',
  reply: '回复',
  edit: '编辑',
  star: '星标',
  forward: '转发',
  deleteForEveryone: '对所有人删除',
  chatInfo: '聊天详情',
  safetyNumber: '安全码与二维码',
  disappearingMessages: '限时消失消息',
  voiceCall: '语音通话',
  videoCall: '视频通话',
  endCall: '结束通话',
  appearance: '外观',
  lightMode: '浅色',
  darkMode: '深色',
  systemMode: '跟随系统',
  language: '语言',
  privacySecurity: '隐私与安全控制',
  appLockPin: '应用锁 PIN',
  twoStepPin: '两步验证',
  activeDevices: '活跃设备与登录提醒',
  clearAllChats: '清空所有聊天',
  panicWipe: '紧急一键擦除',
  save: '保存更改',
  logout: '退出登录',
  shieldTriggeredTitle: 'SecureChat 已禁止截屏',
  dismissShield: '返回 SecureChat',
};

export const TRANSLATIONS: Record<Language, Translations> = {
  en: EN,
  ur: UR,
  ar: AR,
  zh: ZH,
};

export function isRtlLang(lang: Language): boolean {
  return lang === 'ur' || lang === 'ar';
}
