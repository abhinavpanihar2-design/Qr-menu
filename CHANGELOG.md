# Changelog

## 1.0.0
- Owner auth (signup, signin, remember me, forgot/reset password, change password).
- Subscriptions: Monthly ₹349 / Quarterly ₹749, Razorpay order + HMAC verification + webhook, stacking renewals, expiry lock (data retained), dev simulated-payment mode.
- Restaurant setup/settings, branches, staff (kitchen role).
- Menu, categories, ingredients, extras, per-dish ingredient links.
- 3D Food Builder (React Three Fiber): modular procedural burger, GLB upload + mesh mapping, live price, Customer View, Image Studio tabs.
- Image Studio: crop, resize, enhance, WebP/JPEG/PNG, originals kept, optional background removal (remove.bg key).
- Table QR codes (PNG download, print), public QR menu, customisation, cart, cash orders with server-side price validation.
- Kitchen board (polling), orders, customers, analytics, dashboard — all from the database.
- Fixes found during testing: duplicate-ingredient bug in burger loader; CSP blocking blob: images; extras naming.
