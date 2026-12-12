# Tesla Media Hub — Self-Hosted Docker & Cloudflare Tunnel Architecture

เอกสารออกแบบระบบสำหรับสร้าง **Tesla Media Hub** แบบ Self-Hosted บน Docker และเปิดให้รถ Tesla เข้าถึงจากภายนอกผ่าน **Cloudflare Tunnel (HTTPS)** โดยออกแบบมาเพื่อรองรับการเปิดใช้งานขณะรถเคลื่อนที่ (**ไม่จำเป็นต้องเข้าเกียร์ P**) และรองรับทั้งการเปิด YouTube โดยตรงและการส่งคลิปผ่าน QR Code จากมือถือผู้โดยสาร

---

## 1. สถาปัตยกรรมระบบ (Self-Hosted Infrastructure)

ระบบทั้งหมดรันอยู่ภายในเครือข่าย Local ของคุณผ่าน **Docker Compose** และเชื่อมต่อออกสู่อินเทอร์เน็ตอย่างปลอดภัยด้วย **Cloudflare Tunnel (`cloudflared`)** เพื่อให้ได้ Public Domain ที่เป็น **HTTPS** โดยไม่ต้องทำ Port Forwarding

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Home Server / Local Machine (Docker)                 │
│                                                                         │
│  ┌────────────────┐    ┌────────────────────────┐    ┌───────────────┐  │
│  │  cloudflared   │───►│   Web App & Backend    │───►│   MongoDB     │  │
│  │ (HTTPS Tunnel) │    │  (Next.js / Node.js)   │    │  (Local DB)   │  │
│  └───────┬────────┘    └───────────┬────────────┘    └───────────────┘  │
└──────────┼─────────────────────────┼────────────────────────────────────┘
           │ HTTPS (Public Domain)   │ WebSocket / SSE / REST API
           ▼                         ▼
┌─────────────────────┐   ┌───────────────────────────────────────────────┐
│  มือถือผู้โดยสาร     │   │             เบราว์เซอร์ในรถ Tesla              │
│  (สแกน QR Code)     │   │         [Fullscreen Overlay Mode]             │
│  - เลือกคลิป/วางลิงก์│   │                                               │
│  - ส่งขึ้นจอรถทันที  │   │  1. ปุ่ม Trigger Fullscreen (Bypass เกียร์ D) │
└─────────────────────┘   │  2. Embed Player + Floating Home Button       │
                          │  3. ปุ่มเปิด YouTube App/Web ตรง (Login ได้)   │
                          │  4. QR Code รับคำสั่งจากมือถือผู้โดยสาร        │
                          └───────────────────────────────────────────────┘
```

---

## 2. การตอบโจทย์ Requirement หลัก

### 2.1 การเปิดใช้งานขณะขับรถโดย "ไม่เข้าเกียร์ P" (Drive-Mode Passenger Flow)
เมื่อผู้โดยสารตอนหน้าต้องการเปิดใช้งานในขณะที่รถกำลังวิ่งอยู่ (เกียร์ D) ระบบออกแบบลำดับการทำงานดังนี้:

1. **เปิดเบราว์เซอร์ขณะรถวิ่ง:** เบราว์เซอร์ของ Tesla อนุญาตให้เปิดหน้าเว็บขณะเกียร์ D ได้ตามปกติ ผู้โดยสารกดเปิด Bookmark ของโดเมน Cloudflare Tunnel
2. **บังคับผ่านด่าน Fullscreen Trick ทันที:**
   * หน้าแรกของเว็บจะแสดงปุ่มขนาดใหญ่ **"เปิดโหมดเต็มจอ (Start Fullscreen)"** เพียงปุ่มเดียว (ซ่อนตัวเล่นวิดีโอไว้ก่อนเพื่อไม่ให้ผู้โดยสารเผลอกดเล่นในหน้าต่างปกติ ซึ่งจะถูกตัวรถสั่ง Pause)
   * เมื่อกดปุ่ม ระบบจะ Redirect ไปที่ `https://www.youtube.com/redirect?q=https://<YOUR_DOMAIN>/hub`
   * ผู้โดยสารกด **"Go to site"** บนหน้าแจ้งเตือนของ YouTube ➔ ตัวรถจะสลับเข้าสู่โหมด **Fullscreen Overlay** ซึ่งปลดล็อกข้อจำกัดการเล่นวิดีโอขณะเกียร์ D โดยไม่ต้องจอดเข้าเกียร์ P
3. **เริ่มรับชมและควบคุม:** เมื่อเข้ามาที่หน้า `/hub` ในโหมดเต็มจอแล้ว ผู้โดยสารสามารถเปิดดูวิดีโอและเปลี่ยนคลิปได้ต่อเนื่องตลอดการเดินทาง

### 2.2 รองรับทั้ง 2 รูปแบบในหน้า Dashboard เดียว (Dual-Mode Playback)
หน้า `/hub` บนจอรถจะมีตัวเลือกให้ผู้โดยสารใช้งานได้ทั้ง 2 รูปแบบควบคู่กัน:

| รูปแบบที่รองรับ | วิธีการทำงาน | จุดเด่น / ข้อควรรู้ |
| :--- | :--- | :--- |
| **1. เปิดผ่าน YouTube โดยตรง** (`Direct YouTube Mode`) | ปุ่มทางลัดเปิดไปยัง `https://www.youtube.com` หรือ `https://m.youtube.com` ภายในหน้าต่าง Fullscreen Overlay เดิม | • **Login บัญชี YouTube ส่วนตัวได้เต็มรูปแบบ** (ดู Subscriptions, ประวัติ, Watch Later)<br>• ค้นหาคลิปได้เองตามปกติ<br>• *ข้อจำกัด:* เมื่อเข้าหน้าเว็บ YouTube แล้ว ปุ่มลอยกลับหน้า Hub ของเราจะถูกแทนที่ (หากต้องการกลับหน้า Hub ให้กดปุ่ม Back ของเบราว์เซอร์หรือเปิด Bookmark) |
| **2. ส่งคลิปผ่าน QR Code** (`Companion Remote Mode`) | หน้าจอรถสร้าง Room ID สุ่ม 4 หลักและแสดง **QR Code** ให้ผู้โดยสารใช้มือถือสแกนเพื่อส่งลิงก์ YouTube ขึ้นจอรถผ่าน Embed Player (`youtube.com/embed/{ID}`) | • **ไม่หลุดออกจากหน้าเว็บของเรา** มีปุ่มลอย **Home** มุมซ้ายบนตลอดเวลา<br>• พิมพ์ค้นหาหรือก๊อปลิงก์จากแอป YouTube บนมือถือที่ล็อกอินบัญชีไว้แล้วส่งขึ้นจอได้สะดวกกว่าพิมพ์บนจอรถ<br>• รองรับระบบคิว (Queue) เปิดคลิปต่อเนื่องอัตโนมัติ |

---

## 3. โครงสร้าง Docker Compose (พร้อมใช้งาน)

คุณสามารถรันระบบทั้งหมดด้วย `docker-compose.yml` เพียงไฟล์เดียว ประกอบด้วย 3 Containers:

```yaml
version: '3.8'

services:
  # 1. Web App (Frontend + Backend API + WebSocket/SSE)
  app:
    build: .
    container_name: tesla-media-hub
    restart: unless-stopped
    environment:
      - NODE_ENV=production
      - PORT=3000
      - MONGODB_URI=mongodb://mongo:27017/tesla_hub
      - PUBLIC_URL=https://hub.yourdomain.com
    depends_on:
      - mongo
    networks:
      - tesla-net

  # 2. Local Database (เก็บ Room Sync, Queue และประวัติการดู)
  mongo:
    image: mongo:7
    container_name: tesla-hub-mongo
    restart: unless-stopped
    volumes:
      - ./mongo-data:/data/db
    networks:
      - tesla-net

  # 3. Cloudflare Tunnel (เปิด Public HTTPS โดยไม่ต้องเปิด Port Router)
  cloudflared:
    image: cloudflare/cloudflared:latest
    container_name: tesla-hub-tunnel
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      - TUNNEL_TOKEN=${CLOUDFLARE_TUNNEL_TOKEN}
    depends_on:
      - app
    networks:
      - tesla-net

networks:
  tesla-net:
    driver: bridge
```

---

## 4. การออกแบบ Backend & Database Schema (MongoDB + No YouTube API)

ระบบไม่จำเป็นต้องใช้ YouTube Data API เพราะใช้วิธีแกะ `Video ID` จากลิงก์โดยตรง และใช้ **Server-Sent Events (SSE)** หรือ **WebSocket** จาก Node.js เพื่อดันคำสั่งจากมือถือไปยังหน้าจอรถแบบ Realtime

### 4.1 MongoDB Collection: `rooms`
ใช้จัดการห้องจับคู่ระหว่างหน้าจอรถกับมือถือผู้โดยสาร (ตั้ง TTL Index ให้ลบห้องอัตโนมัติเมื่อไม่ได้ใช้งานเกิน 24 ชั่วโมง):

```javascript
{
  "_id": ObjectId("..."),
  "roomCode": "4829", // รหัส 4 หลักที่แสดงใน QR Code
  "currentVideoId": "dQw4w9WgXcQ",
  "status": "PLAYING", // PLAYING | PAUSED | IDLE
  "queue": [
    {
      "videoId": "abc12345678",
      "addedBy": "Passenger",
      "addedAt": ISODate("2026-12-12T10:00:00Z")
    }
  ],
  "updatedAt": ISODate("2026-12-12T10:05:00Z") // ใช้ทำ TTL Index ลบข้อมูลเก่า
}
```

### 4.2 API Endpoints หลักที่ต้องมีใน App Container

* `GET /` — หน้า Entry Gate แสดงปุ่ม **"Start Fullscreen"** เพื่อทำ YouTube Redirect Trick
* `GET /hub` — หน้า Dashboard หลักบนจอรถ (แสดงปุ่มเปิด YouTube ตรง, ช่องวางลิงก์ Embed, และ QR Code)
* `GET /remote?room=4829` — หน้าเว็บสำหรับมือถือผู้โดยสาร (วางลิงก์ YouTube, กดเล่นทันที หรือเพิ่มลงคิว)
* `POST /api/room/:code/send` — รับลิงก์จากมือถือ ➔ แกะ `Video ID` ➔ บันทึกลง MongoDB ➔ Broadcast Event ไปยังจอรถ
* `GET /api/room/:code/stream` — Endpoint แบบ **SSE (Server-Sent Events)** ให้หน้าจอรถเปิดเชื่อมต่อค้างไว้เพื่อรับคำสั่งเปลี่ยนคลิปทันทีโดยไม่ต้อง Refresh หน้า

---

## 5. Checklist การตั้งค่า Cloudflare Tunnel

1. สร้าง Tunnel ใน **Cloudflare Zero Trust Dashboard** ➔ **Networks** ➔ **Tunnels**
2. คัดลอก `TUNNEL_TOKEN` มาใส่ในไฟล์ `.env` ข้างๆ `docker-compose.yml`
3. ตั้งค่า **Public Hostname** ใน Cloudflare ชี้ไปที่ Service ภายใน Docker:
   * **Subdomain:** `hub` (เช่น `https://hub.yourdomain.com`)
   * **Service Type:** `HTTP`
   * **URL:** `app:3000` (อ้างอิงชื่อ Service ใน Docker Network ได้เลย)
4. เปิดใช้งาน **Always Use HTTPS** บน Cloudflare เพื่อรับประกันว่าเบราว์เซอร์ Tesla จะเข้าผ่าน HTTPS เสมอ