# Tỷ Phú Ba Miền — cờ tỷ phú tỉnh thành Việt Nam, chơi online trên iPhone

Game web (PWA) cho 2–4 người, mỗi người một điện thoại. Không cần tài khoản, không cần App Store.

## Cách chơi
1. Mở link game bằng Safari, nhập tên, bấm **Tạo phòng mới**.
2. Bấm **Gửi link mời** (hoặc đọc mã 4 ký tự) cho bạn bè. Họ mở link, nhập tên là vào phòng.
3. Đủ 2–4 người thì chủ phòng chọn số vòng và bấm **Bắt đầu**.
4. Muốn có icon như app: trong Safari bấm nút Chia sẻ → **Thêm vào Màn hình chính**.

Thiếu người: chủ phòng bấm **+ Thêm người máy** (tối đa 4 người tính cả máy). Trong ván có nút thả biểu cảm và nút bật/tắt âm thanh.

Lỡ thoát hay tắt máy: mở lại game, bấm **Quay lại phòng XXXX**. Nếu một người mất mạng tới lượt, người kế tiếp sẽ thấy nút **chơi thay lượt này**.

## Kỹ thuật
- Bàn cờ nghiêng 3D (đổi được sang góc nhìn phẳng), nhân vật SVG đi từng ô, xúc xắc 3D bằng CSS.
- File tĩnh: `index.html`, `style.css`, `game.js` (luật chơi), `app.js` (giao diện + mạng), `mqtt.min.js` (mqtt.js 5.18), icon, manifest.
- Đồng bộ giữa các máy qua máy chủ MQTT công cộng miễn phí (broker.emqx.io và broker.hivemq.com, gửi song song cả hai). Trạng thái ván lưu dạng retained message, chỉ người đến lượt mới ghi.
- Thử nội bộ với broker riêng: thêm `?broker=ws://localhost:8888` vào link.

## Đăng lên GitHub Pages (miễn phí)
1. Tạo repo **Public** mới trên github.com (ví dụ `ky-lan-ai`).
2. **Add file → Upload files**, kéo toàn bộ file trong thư mục này vào, Commit.
3. **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**.
4. Khoảng 1 phút sau link sẽ là `https://<tên-github>.github.io/ky-lan-ai/`.

## Ô Ăn Quan (oanquan.html)
Trang đầu có menu chọn trò. Ô Ăn Quan cho 2 người: chơi với máy (dễ/khó), 2 người chung 1 điện thoại, hoặc online (tạo phòng, gửi link mời). Luật nằm trong `oaq.js`, giao diện trong `oanquan.html`.
