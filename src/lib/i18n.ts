export type Locale = 'en' | 'th';

export interface Dictionary {
  appName: string;
  tagline: string;
  // Entry Gate (/)
  gateTitle: string;
  gateSubtitle: string;
  startFullscreenBtn: string;
  gateNoteTitle: string;
  gateStep1: string;
  gateStep2: string;
  gateStep3: string;
  gateDirectPreview: string;
  // Hub (/hub)
  hubHomeBtn: string;
  gateExitBtn: string;
  directYoutubeTitle: string;
  directYoutubeDesktop: string;
  directYoutubeMobile: string;
  directYoutubeNote: string;
  companionTitle: string;
  roomCodeLabel: string;
  scanQrHint: string;
  newRoomBtn: string;
  copyLinkBtn: string;
  copiedLinkBtn: string;
  liveConnected: string;
  reconnecting: string;
  pasteUrlPlaceholder: string;
  playNowBtn: string;
  addToQueueBtn: string;
  expandCinemaBtn: string;
  nowPlayingLabel: string;
  standbyTitle: string;
  canvasTapToPlay: string;
  canvasLoading: string;
  canvasEngineBadge: string;
  canvasFallbackNotice: string;
  canvasPlay: string;
  canvasPause: string;
  canvasBack10: string;
  canvasForward10: string;
  canvasSeek: string;
  standbySubtitle: string;
  upNextTitle: string;
  emptyQueueTitle: string;
  emptyQueueSubtitle: string;
  clearQueueBtn: string;
  pauseBtn: string;
  resumeBtn: string;
  nextBtn: string;
  addedByPrefix: string;
  tapToStartHint: string;
  // Remote (/remote)
  remoteTitle: string;
  remoteSubtitle: string;
  enterRoomTitle: string;
  enterRoomPlaceholder: string;
  joinRoomBtn: string;
  switchRoomBtn: string;
  pasteClipboardBtn: string;
  yourNameLabel: string;
  yourNamePlaceholder: string;
  sentPlayingToast: string;
  sentQueuedToast: string;
  roomNotFoundError: string;
  invalidUrlError: string;
  clipboardDeniedError: string;
  idleOnScreen: string;
  statusPlaying: string;
  statusPaused: string;
  statusIdle: string;
  // Device OAuth & My YouTube
  signInPhoneBtn: string;
  signOutBtn: string;
  deviceModalTitle: string;
  deviceStep1: string;
  deviceStep2: string;
  deviceStep3: string;
  deviceWaiting: string;
  deviceExpired: string;
  deviceDenied: string;
  deviceNotConfigured: string;
  deviceRefreshBtn: string;
  myYoutubeTitle: string;
  tabSubscriptions: string;
  tabLiked: string;
  tabPlaylists: string;
  tabSearch: string;
  searchPlaceholder: string;
  searchBtn: string;
  backToPlaylistsBtn: string;
  videosCountSuffix: string;
  noVideosFound: string;
  copyCodeBtn: string;
  copiedCodeBtn: string;
  openDeviceLinkBtn: string;
  iphoneShortcutBtn: string;
  shortcutModalTitle: string;
  shortcutModalSubtitle: string;
  shortcutApiUrlLabel: string;
  shortcutStep1: string;
  shortcutStep2: string;
  shortcutStep3: string;
  shortcutStep4: string;
  shortcutOpenAppBtn: string;
  shortcutTipNote: string;
  remoteYoutubeConnectTitle: string;
  remoteYoutubeConnectSubtitle: string;
}

const en: Dictionary = {
  appName: 'Tesla Media Hub',
  tagline: 'In-car passenger entertainment & mobile remote',
  gateTitle: 'Passenger Theater for Every Drive',
  gateSubtitle:
    'Launch into Tesla Fullscreen Overlay mode so your passenger can watch YouTube and queue videos smoothly while on the road.',
  startFullscreenBtn: 'Start Fullscreen Mode',
  gateNoteTitle: 'Tesla Browser Notes',
  gateStep1: 'Tap "Start Fullscreen Mode" (uses YouTube Redirect on older Tesla firmware).',
  gateStep2: 'On newer Tesla firmware (2026+), tap "Open Hub directly" and use Theater View while Parked.',
  gateStep3: 'Note: Newer Tesla firmware locks front-screen video when shifting to Drive (D); audio & passenger queueing still work.',
  gateDirectPreview: 'Open Hub directly (Recommended for Tesla 2026+ / Preview)',
  hubHomeBtn: 'Home',
  gateExitBtn: 'Entry Gate',
  directYoutubeTitle: 'Direct YouTube (Login Supported)',
  directYoutubeDesktop: 'Open YouTube.com',
  directYoutubeMobile: 'Open m.youtube.com',
  directYoutubeNote:
    'Opens inside the same Fullscreen window so you can sign in. Use browser Back or your bookmark to return here.',
  companionTitle: 'Companion QR Remote',
  roomCodeLabel: 'Room Code',
  scanQrHint: 'Scan with passenger phone to send videos & control queue',
  newRoomBtn: 'New Room',
  copyLinkBtn: 'Copy Remote URL',
  copiedLinkBtn: 'Copied!',
  liveConnected: 'Live Sync',
  reconnecting: 'Reconnecting...',
  pasteUrlPlaceholder: 'Paste YouTube link or 11-char video ID...',
  playNowBtn: 'Play Now',
  addToQueueBtn: 'Add to Queue',
  expandCinemaBtn: 'Theater View',
  nowPlayingLabel: 'Now Playing',
  standbyTitle: 'Ready for Takeoff',
  canvasTapToPlay: 'Tap to play with sound',
  canvasLoading: 'Loading video…',
  canvasEngineBadge: 'Canvas player',
  canvasFallbackNotice: 'Canvas player unavailable for this video, using the YouTube player',
  canvasPlay: 'Play',
  canvasPause: 'Pause',
  canvasBack10: 'Back 10 seconds',
  canvasForward10: 'Forward 10 seconds',
  canvasSeek: 'Seek',
  standbySubtitle:
    'Scan the QR code on the right with a passenger phone, or paste any YouTube link below to start playing.',
  upNextTitle: 'Up Next Queue',
  emptyQueueTitle: 'Queue is empty',
  emptyQueueSubtitle: 'Videos added by passengers will auto-play next.',
  clearQueueBtn: 'Clear',
  pauseBtn: 'Pause',
  resumeBtn: 'Play',
  nextBtn: 'Next',
  addedByPrefix: 'By',
  tapToStartHint: 'If playback pauses on first load, tap the video once to start audio.',
  remoteTitle: 'Passenger Remote',
  remoteSubtitle: 'Send YouTube links straight to the Tesla screen',
  enterRoomTitle: 'Enter 4-Digit Room Code',
  enterRoomPlaceholder: 'e.g. 4829',
  joinRoomBtn: 'Connect to Car',
  switchRoomBtn: 'Switch Room',
  pasteClipboardBtn: 'Paste',
  yourNameLabel: 'Name',
  yourNamePlaceholder: 'Passenger',
  sentPlayingToast: 'Playing on Tesla screen!',
  sentQueuedToast: 'Added to Up Next queue!',
  roomNotFoundError: 'Room not found. Check the 4-digit code on the car screen.',
  invalidUrlError: 'Please paste a valid YouTube link or 11-character video ID.',
  clipboardDeniedError: 'Clipboard access blocked — please paste into the box manually.',
  idleOnScreen: 'Nothing playing right now',
  statusPlaying: 'Playing',
  statusPaused: 'Paused',
  statusIdle: 'Idle',
  signInPhoneBtn: 'Sign in with Phone',
  signOutBtn: 'Sign out',
  deviceModalTitle: 'Sign in with your phone',
  deviceStep1: "Scan the code with your phone's camera, or go to google.com/device",
  deviceStep2: 'Enter the code',
  deviceStep3: 'Choose your Google account and tap Allow',
  deviceWaiting: 'Waiting for approval on your phone...',
  deviceExpired: 'Code expired. Generate a new code to continue.',
  deviceDenied: 'Sign-in was cancelled on your phone.',
  deviceNotConfigured:
    'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable phone sign-in.',
  deviceRefreshBtn: 'New Code',
  myYoutubeTitle: 'My YouTube',
  tabSubscriptions: 'Subscriptions',
  tabLiked: 'Liked',
  tabPlaylists: 'Playlists',
  tabSearch: 'Search',
  searchPlaceholder: 'Search YouTube videos...',
  searchBtn: 'Search',
  backToPlaylistsBtn: 'All Playlists',
  videosCountSuffix: 'videos',
  noVideosFound: 'No videos found.',
  copyCodeBtn: 'Copy Code',
  copiedCodeBtn: 'Copied!',
  openDeviceLinkBtn: 'Open google.com/device',
  iphoneShortcutBtn: 'iPhone 1-Tap Share',
  shortcutModalTitle: 'Share from YouTube App (iPhone)',
  shortcutModalSubtitle:
    'Create a 1-tap Apple Shortcut so you can send videos directly from the YouTube app Share menu without copying links.',
  shortcutApiUrlLabel: 'Your Room API URL',
  shortcutStep1: 'Open the Apple Shortcuts app and create a new Shortcut named "Send to Tesla".',
  shortcutStep2:
    'Tap (i) / Details and turn ON "Show in Share Sheet", then set Share Sheet Types to "URLs".',
  shortcutStep3:
    'Add action "Get Contents of URL" with the API URL above, Method = POST, Request Body = JSON.',
  shortcutStep4:
    'Add 2 JSON text fields: key "url" = Shortcut Input, and key "mode" = play (or queue).',
  shortcutOpenAppBtn: 'Open Shortcuts App',
  shortcutTipNote:
    'Note: If you start a new Room Code later, remember to update the 4-digit room number in the Shortcut URL.',
  remoteYoutubeConnectTitle: 'Browse Your YouTube',
  remoteYoutubeConnectSubtitle:
    'Sign in with Google to search videos and browse Subscriptions, Liked Videos, and Playlists right here.',
};

const th: Dictionary = {
  appName: 'Tesla Media Hub',
  tagline: 'ศูนย์ความบันเทิงผู้โดยสารบนรถ Tesla และรีโมตมือถือ',
  gateTitle: 'เปิดโหมดเต็มจอสำหรับผู้โดยสาร',
  gateSubtitle:
    'สลับเข้าสู่โหมด Fullscreen Overlay ของรถ Tesla เพื่อให้ผู้โดยสารเปิดดู YouTube และส่งคลิปขึ้นจอได้ต่อเนื่องขณะรถวิ่ง',
  startFullscreenBtn: 'เปิดโหมดเต็มจอ (Start Fullscreen)',
  gateNoteTitle: 'ข้อควรรู้สำหรับเบราว์เซอร์ Tesla',
  gateStep1: 'กด "เปิดโหมดเต็มจอ" (ใช้ทริก YouTube Redirect สำหรับเฟิร์มแวร์รุ่นเก่า)',
  gateStep2: 'สำหรับเฟิร์มแวร์ใหม่ (2026+) กด "เข้าหน้า Hub โดยตรง" แล้วกดปุ่มขยายเต็มจอขณะจอด (P)',
  gateStep3: 'หมายเหตุ: เฟิร์มแวร์ Tesla รุ่นใหม่บล็อกภาพวิดีโอบนจอกลางเมื่อเข้าเกียร์ D (เหลือเสียง/ซับ และส่งคิวจากมือถือได้)',
  gateDirectPreview: 'เข้าหน้า Hub โดยตรง (แนะนำสำหรับรถอัปเดตใหม่ / ทดสอบ)',
  hubHomeBtn: 'หน้าหลัก Hub',
  gateExitBtn: 'หน้าเริ่มต้น',
  directYoutubeTitle: 'เปิดผ่าน YouTube โดยตรง (ล็อกอินบัญชีได้)',
  directYoutubeDesktop: 'เปิด YouTube.com',
  directYoutubeMobile: 'เปิด m.youtube.com',
  directYoutubeNote:
    'เปิดในหน้าต่างเต็มจอเดิมเพื่อดู Subscriptions / Watch Later กด Back ของเบราว์เซอร์หรือ Bookmark เพื่อกลับมาหน้านี้',
  companionTitle: 'ส่งคลิปผ่าน QR Code',
  roomCodeLabel: 'รหัสห้อง',
  scanQrHint: 'ให้ผู้โดยสารสแกน QR ด้วยมือถือเพื่อส่งคลิปและคุมคิว',
  newRoomBtn: 'สุ่มห้องใหม่',
  copyLinkBtn: 'คัดลอกลิงก์รีโมต',
  copiedLinkBtn: 'คัดลอกแล้ว!',
  liveConnected: 'เชื่อมต่อสด',
  reconnecting: 'กำลังเชื่อมต่อใหม่...',
  pasteUrlPlaceholder: 'วางลิงก์ YouTube หรือ Video ID 11 ตัวอักษร...',
  playNowBtn: 'เล่นทันที',
  addToQueueBtn: 'เพิ่มลงคิว',
  expandCinemaBtn: 'ขยายเต็มจอ',
  nowPlayingLabel: 'กำลังเล่น',
  standbyTitle: 'พร้อมรับคำสั่งจากผู้โดยสาร',
  canvasTapToPlay: 'แตะเพื่อเล่นพร้อมเสียง',
  canvasLoading: 'กำลังโหลดวิดีโอ…',
  canvasEngineBadge: 'ตัวเล่นแบบ Canvas',
  canvasFallbackNotice: 'วิดีโอนี้เล่นแบบ Canvas ไม่ได้ จึงใช้ตัวเล่น YouTube แทน',
  canvasPlay: 'เล่น',
  canvasPause: 'หยุดชั่วคราว',
  canvasBack10: 'ย้อนหลัง 10 วินาที',
  canvasForward10: 'ข้ามไป 10 วินาที',
  canvasSeek: 'กรอวิดีโอ',
  standbySubtitle:
    'สแกน QR Code ด้านขวาด้วยมือถือผู้โดยสาร หรือวางลิงก์ YouTube ด้านล่างเพื่อเริ่มเล่นทันที',
  upNextTitle: 'คิวถัดไป',
  emptyQueueTitle: 'ยังไม่มีคลิปในคิว',
  emptyQueueSubtitle: 'คลิปที่เพิ่มลงคิวจะเล่นต่อให้อัตโนมัติเมื่อคลิปปัจจุบันจบ',
  clearQueueBtn: 'ล้างคิว',
  pauseBtn: 'พักชั่วคราว',
  resumeBtn: 'เล่นต่อ',
  nextBtn: 'คลิปถัดไป',
  addedByPrefix: 'ส่งโดย',
  tapToStartHint: 'หากคลิปยังไม่เริ่มเล่นในครั้งแรก ให้แตะที่ตัววิดีโอ 1 ครั้งเพื่อเปิดเสียง',
  remoteTitle: 'รีโมตผู้โดยสาร',
  remoteSubtitle: 'ส่งลิงก์ YouTube ขึ้นจอรถ Tesla ได้ทันที',
  enterRoomTitle: 'กรอกรหัสห้อง 4 หลัก',
  enterRoomPlaceholder: 'เช่น 4829',
  joinRoomBtn: 'เชื่อมต่อกับรถ',
  switchRoomBtn: 'เปลี่ยนห้อง',
  pasteClipboardBtn: 'วางลิงก์',
  yourNameLabel: 'ชื่อผู้ส่ง',
  yourNamePlaceholder: 'Passenger',
  sentPlayingToast: 'ส่งเล่นขึ้นจอรถแล้ว!',
  sentQueuedToast: 'เพิ่มลงคิวถัดไปเรียบร้อย!',
  roomNotFoundError: 'ไม่พบห้องนี้ กรุณาตรวจสอบรหัส 4 หลักบนจอรถ',
  invalidUrlError: 'กรุณาวางลิงก์ YouTube หรือ Video ID ที่ถูกต้อง',
  clipboardDeniedError: 'ไม่สามารถอ่านคลิปบอร์ดได้ กรุณากดวางในช่องข้อความโดยตรง',
  idleOnScreen: 'ยังไม่มีวิดีโอที่กำลังเล่น',
  statusPlaying: 'กำลังเล่น',
  statusPaused: 'หยุดชั่วคราว',
  statusIdle: 'ว่าง',
  signInPhoneBtn: 'ล็อกอินผ่านมือถือ',
  signOutBtn: 'ออกจากระบบ',
  deviceModalTitle: 'เข้าสู่ระบบด้วยมือถือของคุณ',
  deviceStep1: 'สแกน QR ด้วยกล้องมือถือ หรือเปิดเว็บ google.com/device',
  deviceStep2: 'กรอกรหัสยืนยัน',
  deviceStep3: 'เลือกบัญชี Google แล้วกด Allow (อนุญาต)',
  deviceWaiting: 'กำลังรอการกดยืนยันจากมือถือ...',
  deviceExpired: 'รหัสหมดอายุแล้ว กดสร้างรหัสใหม่ได้เลย',
  deviceDenied: 'การเข้าสู่ระบบถูกยกเลิกบนมือถือ',
  deviceNotConfigured:
    'ยังไม่ได้ตั้งค่า Google OAuth — กรุณาใส่ GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET ในไฟล์ .env ก่อนครับ',
  deviceRefreshBtn: 'ขอรหัสใหม่',
  myYoutubeTitle: 'YouTube ของฉัน',
  tabSubscriptions: 'การติดตาม',
  tabLiked: 'วิดีโอที่ชอบ',
  tabPlaylists: 'เพลย์ลิสต์',
  tabSearch: 'ค้นหา',
  searchPlaceholder: 'ค้นหาวิดีโอ YouTube...',
  searchBtn: 'ค้นหา',
  backToPlaylistsBtn: 'กลับไปดูเพลย์ลิสต์ทั้งหมด',
  videosCountSuffix: 'วิดีโอ',
  noVideosFound: 'ไม่พบวิดีโอ',
  copyCodeBtn: 'คัดลอกรหัส',
  copiedCodeBtn: 'คัดลอกแล้ว!',
  openDeviceLinkBtn: 'เปิด google.com/device',
  iphoneShortcutBtn: 'ตั้งค่า Share บน iPhone',
  shortcutModalTitle: 'ส่งจากแอป YouTube ใน 1 แตะ (iPhone)',
  shortcutModalSubtitle:
    'ตั้งค่า Apple Shortcut ครั้งเดียว เพื่อให้กด Share จากแอป YouTube ขึ้นจอรถ Tesla ได้ทันทีโดยไม่ต้องก๊อปวางลิงก์',
  shortcutApiUrlLabel: 'API URL ของห้องนี้',
  shortcutStep1: 'เปิดแอป Shortcuts (คำสั่งลัด) บน iPhone แล้วกด + สร้างคำสั่งลัดใหม่ชื่อ "Send to Tesla"',
  shortcutStep2: 'กดปุ่ม (i) ด้านล่าง ➔ เปิด "Show in Share Sheet" (แสดงในแผ่นแชร์) ➔ เลือกรับเฉพาะ "URLs"',
  shortcutStep3: 'เพิ่มคำสั่ง "Get Contents of URL" ➔ วาง API URL ด้านบน ➔ เปลี่ยน Method เป็น POST ➔ Request Body เป็น JSON',
  shortcutStep4: 'เพิ่มค่า Text ใน JSON 2 ช่อง: คีย์ "url" = Shortcut Input และคีย์ "mode" = play (หรือ queue)',
  shortcutOpenAppBtn: 'เปิดแอป Shortcuts',
  shortcutTipNote:
    'หมายเหตุ: หากเปลี่ยนรหัสห้อง 4 หลักใหม่ในอนาคต อย่าลืมแก้เลขห้องใน URL ของ Shortcut ด้วยนะครับ',
  remoteYoutubeConnectTitle: 'ค้นหาและดู YouTube ของคุณ',
  remoteYoutubeConnectSubtitle:
    'ล็อกอิน Google เพื่อค้นหาคลิป หรือเลือกจาก Subscriptions, วิดีโอที่ชอบ และ Playlists บนหน้านี้ได้เลย',
};

export const DICTIONARIES: Record<Locale, Dictionary> = { en, th };
