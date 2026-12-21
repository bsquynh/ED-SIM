# ED-SIM · ACLS Branching Clinical Simulator & 9:16 Video Pipeline

Một bộ dữ liệu JSON duy nhất (`cases/*.json`) tạo ra 2 đầu ra đồng bộ:
1. **Web App tương tác** (React + Vite + Tailwind) — mô phỏng monitor ECG thời gian thực, âm thanh Web Audio API, đếm ngược, sơ đồ nhánh, Debrief và xuất `selected_path.json`.
2. **Pipeline xuất Video ngắn 9:16 (1080×1920)** (Python `edge-tts` + Remotion) — tự động tạo giọng đọc 2 vai (nữ báo tình huống, nam đặt câu hỏi/giải thích) và render MP4 dọc.

## Cấu trúc thư mục

```text
ED-SIM/
├── cases/
│   ├── index.json                  # Danh sách các ca lâm sàng hiển thị trên Web
│   ├── bradycardia_chb.json        # Ca Block nhĩ thất độ 3 (State Machine JSON)
│   └── sample_selected_path.json   # Mẫu nhánh đã đi để test TTS & Remotion
├── public/assets/scenes/
│   ├── bradycardia.jpg             # Có thể đặt thêm bradycardia.mp4 để tự ưu tiên video lặp
│   ├── pacing.jpg
│   ├── arrest.jpg
│   └── stable.jpg
├── scripts/
│   ├── extract_scenes.py           # Tách ảnh base64 từ file HTML gốc
│   ├── validate_case.py            # Kiểm tra dead link, node mồ côi, đường sống/thất bại
│   └── generate_audio.py           # Tạo 2 giọng đọc edge-tts + audio_manifest.json
├── shared/
│   ├── types.ts                    # Kiểu dữ liệu dùng chung Web & Remotion
│   └── ecgEngine.ts                # Thuật toán vẽ 8 dạng sóng ECG dùng chung
├── web/                            # React + Vite + Tailwind Web App
└── video/                          # Remotion 9:16 Video Renderer
```

## 1. Kiểm tra đồ thị ca lâm sàng

```bash
python scripts/validate_case.py
# hoặc kiểm tra 1 file cụ thể:
python scripts/validate_case.py cases/bradycardia_chb.json
```

## 2. Chạy Web App tương tác

```bash
cd web
npm install
npm run dev
```

Mở `http://localhost:5173`. Sau khi hoàn tất ca lâm sàng, nhấn **Tải `selected_path.json`** ở màn hình Debrief.

## 3. Xuất Audio TTS & Render Video 9:16 (Remotion)

```bash
# Bước 1: Tạo giọng đọc 2 vai (nữ tình huống + nam câu hỏi/giải thích)
python scripts/generate_audio.py \
  --case cases/bradycardia_chb.json \
  --path cases/sample_selected_path.json \
  --out public/assets/audio/bradycardia_chb

# Bước 2: Cài dependency Remotion & render MP4 1080x1920
cd video
npm install
npm run render -- \
  --case ../cases/bradycardia_chb.json \
  --path ../cases/sample_selected_path.json \
  --audio ../public/assets/audio/bradycardia_chb/audio_manifest.json \
  --out ../out/bradycardia_chb_9x16.mp4
```

## 4. Thay hình nền / clip 3D AI cho nhân vật

Đặt file ảnh (`.jpg`/`.png`) hoặc clip lặp ngắn (`.mp4`) vào `public/assets/scenes/` với cùng tên scene (`bradycardia`, `pacing`, `arrest`, `stable`, ...):
- Nếu có `<scene>.mp4`, Web tự phát `<video autoplay loop muted playsinline>` và Remotion tự dùng `<OffthreadVideo>`.
- Nếu chưa có `.mp4`, hệ thống tự fallback sang `.jpg`/`.png`.
- Các hiệu ứng sinh lý tích hợp sẵn: Ken Burns zoom/pan nhẹ, nhịp nhún CPR 110 lần/phút + viền đỏ nhấp nháy ở nhánh ngưng tim, flash trắng + rung khung hình 250ms khi sốc điện/phá rung, và crossfade 300ms khi chuyển cảnh.
