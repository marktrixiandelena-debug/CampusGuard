# QR phone-to-desktop photo demo

Standalone prototype. Use dummy photos only. Sessions and images live in relay memory and never touch CampusGuard or a database.

## Start on Windows

1. Connect the computer and phone to the same trusted private Wi-Fi network.
2. From the repository root run:

   ```powershell
   cd prototypes/phone-photo-relay
   npm ci
   npm start
   ```

   Requires Node.js 20 or later. The relay selects a private IPv4 address and opens the default browser. If it picks the wrong adapter, run `ipconfig` and use `npm start -- --lan-host 192.168.1.23` with your adapter address.
3. If the browser did not open, visit http://127.0.0.1:4174 on the desktop. Click **Capture with Phone** and scan the QR with the phone's camera. Use **Copy Link** to share the pairing URL manually.
4. On the phone, take or upload a dummy photo, review it, then click **Send to Desktop**. The desktop updates automatically. Clear or restart to remove the desktop preview.
5. Press Ctrl+C to stop the relay and clear its memory. Use `npm start -- --lan-host 127.0.0.1` to test both pages locally on one computer.

The phone uses the browser's native camera picker. If it only offers files, take a dummy picture with the phone's camera app and upload it. Use JPEG, PNG, or WebP up to 5 MB. A link expires after five minutes and accepts one successful upload.

## Troubleshooting

- If port 4174 is already in use, stop the older relay or run `npm start -- --port 4175`. Use the printed desktop address and allow the selected port on the private network.

- The phone needs the computer's LAN IP, while desktop controls use 127.0.0.1. Recheck the active adapter after changing networks.
- If the phone cannot connect, check that TCP 4174 is reachable on the Windows **Private** firewall profile. Guest Wi-Fi or client isolation can block transfers between devices.
- Local HTTP is unencrypted. Keep the relay on a trusted LAN and stop it after testing. Do not forward its port or use real personnel, visitor, or evidence photos.

Run `npm test` for relay regression tests.
