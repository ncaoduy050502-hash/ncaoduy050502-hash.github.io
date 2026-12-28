# Trình phát nhạc

Trang web nghe nhạc cá nhân: dán link YouTube, xếp hàng chờ, tạo playlist. Video phát bằng trình phát chính thức của YouTube.

- Trang gồm các file tĩnh. Thư viện nằm trong trình duyệt của người dùng, không có trong kho mã này.
- File nhạc người dùng chọn được cất ngay trong trình duyệt của họ (IndexedDB), không gửi đi đâu.
- Nối nhiều máy: các máy của chủ trang ghép với nhau bằng mã 6 số rồi nhắn cho nhau qua một dự án Firebase. Khóa web của Firebase trong mã là loại công khai, quyền đọc ghi do luật bảo mật của dự án quyết định. Ai mở trang cũng nghe được nhạc của riêng mình, nhưng chỉ máy được ghép mới vào được nhóm.
- `web/may.js` được tạo tự động từ mã của trình phát trên laptop, đừng sửa tay.
- Đưa lên mạng: bật GitHub Pages cho nhánh main, hoặc kéo cả thư mục vào một dịch vụ chứa web tĩnh.
