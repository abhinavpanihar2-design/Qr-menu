# Testing report

Environment: Ubuntu, Node 22, PostgreSQL 16, headless Chromium (software WebGL).

## Backend API E2E (`npm test`) — 23/23 passed
Signup validation; signup/login; paid routes blocked without subscription (402/401); plan prices ₹349/₹749 server-side; declined payment does not activate; unpaid/pending does not activate; forged signature rejected; quarterly activation (3 months, idempotent); renewal stacking; restaurant setup + 10 default categories; ingredient CRUD + duplicate rejection; 3D burger create/update with stable ids and mesh mappings; image upload (original kept), Image Studio crop/resize/enhance, path-traversal rejected, background removal reports unavailable without key, non-image/fake uploads rejected; GLB validation; tables + QR PNG; public menu; cash order with server-side pricing, tax, invalid-extra / zero-qty / bad-phone / unavailable-item rejection, order tracking token; kitchen transitions incl. invalid ones; staff role limits; cross-restaurant isolation; dashboard/analytics/customers from real data; expired subscription (data kept, QR closed, renewal reopens); password change.

## Browser E2E (`tests/ui_test.py`) — passed, no console errors
Auth page first; validation; signup → plans; dashboard blocked pre-payment; declined payment page; quarterly success; restaurant setup; Burger builder; **removing Cheese changes rendered 3D pixels; adding Extra Cheese changes them**; live total ₹299→₹329; save + reload persistence; Customer View/Image Studio tabs; table + QR; public mobile menu; customer removes onion + adds extra patty (₹359); cash order #1001; kitchen shows "No: Onion / Extra: Extra Patty"; status update visible to guest; dashboard/analytics/subscription; logout.

## Not tested
- **Real Razorpay Checkout** (no keys available). Server signature logic is tested with forged and dev flows; test with Razorpay test keys before launch.
- Scanning a printed QR with a physical phone camera (QR is PNG, level-H error correction, 4-module quiet zone; URL correctness tested).
- Background removal (needs remove.bg key), uploading a real third-party GLB with complex materials (only header/structure validation tested), real email delivery, multi-device load, Safari/Firefox, GPU rendering performance.
