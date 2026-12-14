# H&B Fashion — Authentication & Google OAuth Interview Guide

This document explains the authentication architecture of the **H&B Fashion** MERN e-commerce application, focusing on the **Google Login** integration alongside the existing email/password authentication, JWT session handling, protected routes, and cart flow.

---

## 1. Existing Authentication Architecture

### Frontend Flow
- **Auth State & Storage** (`frontend/src/Context/AuthContext.jsx`, `frontend/src/Context/useAuth.js`):
  - Stores `{ token, user }` in React state, initialized from `sessionStorage` (`token` and `user` keys).
  - Exposes `login(token, userData)`, `logout()`, `isAuthenticated`, `user`, and `token`.
  - Sanitizes `user` via `buildSafeUser` (`{ id, name, email, phone }`).
- **API Client** (`frontend/src/utils/authApi.js`):
  - `postAuth(endpoint, payload)` sends `POST` JSON requests to `${VITE_API_URL || 'http://localhost:5000'}/api/auth/${endpoint}` and normalizes network and API errors.
- **Signup & Login Pages** (`frontend/src/Pages/SIGNUP/Signup.jsx`, `frontend/src/Pages/LOGIN/Login.jsx`):
  - `Signup` calls `postAuth('signup', ...)` and navigates to `/login`.
  - `Login` calls `postAuth('login', { email, password })` and passes `{ token, user }` to `completeLogin(data)` -> `AuthContext.login(...)` -> navigates to the original protected route (`location.state?.from`) or `/`.
- **Protected Routes & Cart** (`frontend/src/Components/ProtectedRoute.jsx`, `frontend/src/App.jsx`, `frontend/src/Context/CartContext.jsx`):
  - `/checkout` and `/order-success` are wrapped in `<ProtectedRoute>`, redirecting unauthenticated users to `/login` with `state={{ from: location }}`.
  - `CartContext` manages cart state independently so items remain intact when a user signs in before checkout.

### Backend Flow
- **Express App & CORS** (`backend/src/app.js`):
  - Parses JSON (`1mb` limit), enforces a `CLIENT_URL` CORS allowlist, exposes `GET /api/health`, mounts `/api/auth` routes, and provides centralized 404/error handling.
- **User Model** (`backend/src/models/User.js`):
  - Fields: `name`, `email` (unique, lowercase, trimmed), `phone`, `authProvider` (`'local' | 'google'`, default `'local'`), `googleId` (`unique: true, sparse: true`), and `password` (`select: false`, required only when `authProvider === 'local'`).
  - `pre('save')` hook hashes `password` with `bcryptjs` (salt rounds = `10`) only when `password` is modified and non-empty.
- **Auth Controller & Routes** (`backend/src/controllers/authController.js`, `backend/src/routes/authRoutes.js`):
  - `POST /api/auth/signup`: validates inputs, checks duplicate email (`409`), creates a local user (`201`).
  - `POST /api/auth/login`: verifies email + `bcryptjs.compare` password (`401` on mismatch), signs JWT (`{ id: userId.toString() }`, `expiresIn: '1d'`), returns `{ success, message, token, user }` (`200`).

---

## 2. End-to-End Google OAuth Flow

```text
User clicks Google button (Login.jsx)
  │
  ▼
Google Identity Services (@react-oauth/google)
  │  User authenticates with Google in browser
  │  Google returns a signed JWT ID Token (`credential`)
  ▼
Frontend `handleGoogleSuccess` (Login.jsx)
  │  POST /api/auth/google  { credential }
  ▼
Backend `googleLogin` (authController.js)
  │  1. Validate `credential`, `GOOGLE_CLIENT_ID`, `JWT_SECRET`, DB status
  │  2. Verify ID token via `OAuth2Client.verifyIdToken({ idToken, audience })`
  │  3. Check `payload.sub`, `payload.email`, and `payload.email_verified === true`
  │  4. Look up user in MongoDB by `{ $or: [{ googleId }, { email }] }`
  │     - New user -> create with `authProvider: 'google'`, `googleId`, no password
  │     - Existing local user -> link `googleId` without modifying `password`
  │     - Existing Google user -> reuse account; reject if `googleId` conflicts
  │  5. Sign app JWT (`{ id }`, `JWT_SECRET`, `1d`)
  │  6. Return `{ success: true, message, token, user: { id, name, email, phone } }`
  ▼
Frontend `completeLogin(data)` (Login.jsx -> AuthContext.jsx)
  │  Save `token` and `user` to `sessionStorage` + React state
  │  Redirect to `location.state?.from` or `/`
```

---

## 3. ID Token Verification & OAuth Audience

- **What is the Google `credential`?**
  - `@react-oauth/google`'s `<GoogleLogin />` component uses Google Identity Services (GIS) to issue a signed **OpenID Connect ID Token** (a JWT signed with Google's RS256 private keys), NOT an OAuth access token.
- **How Backend Verification Works (`google-auth-library`)**:
  - `OAuth2Client` fetches and caches Google's public JWKS certificates, then `client.verifyIdToken({ idToken, audience: googleClientId })` validates:
    1. **Cryptographic signature** against Google's public keys.
    2. **Token expiration (`exp`)** and issuance timing.
    3. **Issuer (`iss`)** is `accounts.google.com` or `https://accounts.google.com`.
    4. **Audience (`aud`)** matches `process.env.GOOGLE_CLIENT_ID`.
- **Why OAuth Audience (`GOOGLE_CLIENT_ID` vs `VITE_GOOGLE_CLIENT_ID`) Matters**:
  - Both frontend (`VITE_GOOGLE_CLIENT_ID`) and backend (`GOOGLE_CLIENT_ID`) share the same Google OAuth 2.0 Web Client ID, but `GOOGLE_CLIENT_ID` is configured independently on the backend via `.env` so the server never trusts a client-supplied audience.
  - Verifying `audience` prevents **confused-deputy / token-substitution attacks**: a valid Google ID token minted for a *different* application cannot be replayed against H&B Fashion's `/api/auth/google` endpoint.

---

## 4. Application JWT Generation

- Once Google's ID token is verified, the backend does **not** use Google's ID token as the app's session token. Instead, it mints H&B Fashion's own JWT via `signAuthToken(user._id, jwtSecret)`:
  - **Payload**: `{ id: user._id.toString() }`
  - **Secret**: `process.env.JWT_SECRET`
  - **Expiration**: `expiresIn: '1d'`
- Using the exact same `signAuthToken` helper and `formatUserResponse` helper as `/api/auth/login` ensures:
  - Downstream protected APIs and `AuthContext` work identically regardless of whether the user signed in with email/password or Google.
  - Sessions have consistent expiration (`1d`) and user shape (`{ id, name, email, phone }`).

---

## 5. MongoDB User Creation & Account Linking

- **New Google User**:
  - Created with `authProvider: 'google'`, `googleId: payload.sub`, normalized `email`, and `name` derived strictly from verified token claims (with a safe 2–80 character fallback from the email local-part if Google omits `name`).
  - No `password` is set, which is allowed because `User.js` makes `password` required only when `this.authProvider === 'local'`.
  - `googleId` uses `unique: true, sparse: true` so multiple local users without a `googleId` (`undefined`) do not collide on a unique index.
- **Existing Google User**:
  - Found via `$or: [{ googleId }, { email: normalizedEmail }]` and logged in directly without creating a duplicate document.
- **Existing Email/Password (`local`) User**:
  - Found by verified `email`.
  - Because `password` has `select: false`, `user.password` is neither loaded nor modified, and `authProvider` stays `'local'`.
  - `user.googleId` is linked and saved so future logins work via **both** Google Login and original email/password login.
- **Conflict Guard**:
  - If an existing account already has a *different* `googleId`, login is rejected with `401` (`Google account verification failed`) to prevent account hijacking.

---

## 6. Key Security Decisions

1. **Zero Trust in Request Body Profile Data**: Only `req.body.credential` is read; `name`, `email`, and `googleId` are taken exclusively from Google's verified `ticket.getPayload()`.
2. **Email Verification Enforcement**: `payload.email_verified === true` is strictly required (`401` otherwise), preventing attackers from claiming unverified email addresses.
3. **No Sensitive Data Exposure**:
   - `User.js` sets `select: false` on `password`.
   - `formatUserResponse` returns only `{ id, name, email, phone }` (omitting `password`, `googleId`, `__v`).
   - Controllers never log `credential`, `password`, `JWT_SECRET`, or PII.
4. **Fail-Closed Configuration Checks**: Missing `GOOGLE_CLIENT_ID` or `JWT_SECRET` returns `500` rather than skipping verification or signing with a fallback secret.
5. **Client-Side Session Storage (`sessionStorage`)**: Tokens are stored in `sessionStorage` (scoped to the browser tab and cleared when the tab closes) rather than `localStorage`, reducing persistent cross-session exposure (while noting that XSS protection in React remains essential whenever tokens are readable by JS; `HttpOnly` cookies are the next hardening step for production).

---

## 7. Interview Questions & Follow-Up Answers

### Q1. Why do we send Google's `credential` to the backend instead of sending `email` and `name` from the React app?
**Answer:** Anything sent from the browser can be forged with `curl` or DevTools. If the backend trusted `{ email, name }` from the frontend, anyone could impersonate any user without owning their Google account. Sending the signed Google ID token allows the backend to cryptographically verify with Google's public keys that Google actually authenticated that user for our `GOOGLE_CLIENT_ID`.

**Follow-up:** *What happens if the frontend sends both `credential` and a spoofed `email` in the JSON body?*
**Answer:** In `googleLogin`, the controller only destructures `{ credential }` from `req.body`. All user identity fields (`sub`, `email`, `email_verified`, `name`) come exclusively from `ticket.getPayload()`, so spoofed body fields are completely ignored.

---

### Q2. What is the difference between a Google ID Token and an Access Token, and which one are we verifying?
**Answer:** An **ID Token** (OpenID Connect) is a signed JWT asserting *who the user is* (identity claims like `sub`, `email`, `email_verified`, `aud`, `exp`). An **Access Token** is an OAuth 2.0 bearer credential used to call Google APIs (like Drive or Calendar) on the user's behalf. `@react-oauth/google`'s `<GoogleLogin />` returns an ID Token (`credential`), which we verify locally/with Google certs via `OAuth2Client.verifyIdToken()`.

**Follow-up:** *Does `verifyIdToken` make a network call on every login?*
**Answer:** Not on every login. `OAuth2Client` fetches Google's public JWKS certificates and caches them in memory according to cache headers. Reusing the `OAuth2Client` instance across requests (via `getGoogleOAuthClient`) lets the backend verify tokens quickly using cached keys.

---

### Q3. Why must the backend verify the `audience` (`GOOGLE_CLIENT_ID`), and why isn't `VITE_GOOGLE_CLIENT_ID` enough?
**Answer:** `VITE_GOOGLE_CLIENT_ID` is bundled into public frontend JavaScript so the browser knows which OAuth client to request a token for. The backend must independently validate `audience: process.env.GOOGLE_CLIENT_ID` so an attacker cannot take a valid Google ID token issued for *another* website or mobile app and submit it to `/api/auth/google`.

---

### Q4. How do you handle a user who originally signed up with email/password and later clicks "Continue with Google" with the same email?
**Answer:** Because `googleLogin` requires `payload.email_verified === true`, we know Google verified ownership of that email. We look up the user in MongoDB by `{ $or: [{ googleId }, { email: normalizedEmail }] }`, link `user.googleId = googleId` on the existing document without touching `password` (which has `select: false`) or `authProvider`, and issue a JWT for that same `user._id`. That avoids duplicate accounts and preserves their existing password login.

**Follow-up:** *What if a user was created via Google (`password` is `undefined`) and later tries to log in on the email/password form?*
**Answer:** In `login`, `User.findOne(...).select('+password')` finds the user, checks `if (!user || !user.password)`, and returns `401 Invalid email or password`. Using a generic `401` message avoids enumerating whether the email exists or which auth provider it uses.

---

### Q5. Why is `googleId` marked `sparse: true` alongside `unique: true` in Mongoose?
**Answer:** Local signup users do not have a `googleId`. In MongoDB, a standard `unique` index treats missing (`null`) values as identical, which would allow at most **one** local user without a `googleId` before throwing an `E11000` duplicate key error. Adding `sparse: true` excludes documents where `googleId` is absent from the unique index while still guaranteeing uniqueness for all non-null `googleId` values.

---

### Q6. Why do we issue our own JWT instead of storing Google's ID token in `sessionStorage`?
**Answer:** Google's ID token has a short, Google-controlled lifetime (~1 hour), is signed with Google's keys, and does not contain our MongoDB `user._id`. Issuing our own JWT (`{ id: user._id.toString() }`, `expiresIn: '1d'`) decouples application session management from the identity provider, keeps `/api/auth/login` and `/api/auth/google` consistent, and lets our backend middleware verify requests synchronously with `JWT_SECRET`.

**Follow-up:** *What are the security tradeoffs of `sessionStorage` vs `HttpOnly` cookies?*
**Answer:** `sessionStorage` clears automatically when the browser tab closes and isn't sent automatically on cross-site requests (reducing CSRF surface), but it is accessible to JavaScript if an XSS vulnerability exists. For higher security in production, storing the JWT in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie protects the token from JavaScript access, paired with CSRF defenses.

---

# Part II — Order Management System (OMS Phase 1)

This section covers the first phase of the **H&B Fashion Order Management System (OMS)** with Cash on Delivery (COD), server-side price recalculation, JWT route protection, and user-scoped order retrieval.

---

## 8. Product Price Trust Limitation & Backend Catalog Approach

- **Existing Limitation**: H&B Fashion currently stores all 58 products (`homeProducts`, `menProducts`, `womenProducts`, `accessoriesProducts`, `shoesProducts`) in `frontend/src/data/products.js` with no MongoDB `Product` collection yet.
- **Risk if Left Unchecked**: If `/api/orders` trusted `price`, `subtotal`, or `totalAmount` from the browser, an attacker could intercept the request and place a ₹14,999 bridal lehenga order for ₹1.
- **Safest Practical Approach for Phase 1**:
  - Maintain an authoritative server-side product catalog (`backend/src/data/productCatalog.js`) mirroring `frontend/src/data/products.js` (`id`, `name`, `category`, `price`, `image`), verified by automated tests for 1:1 parity.
  - The frontend sends only `{ productId, quantity, selectedSize }`.
  - The backend looks up each `productId` via `getProductById`, rejects unknown IDs (`400`), validates integer quantities (`1–50`), and computes `unitPrice`, `lineTotal`, `subtotal`, `shippingCharge`, and `totalAmount` exclusively on the server.
  - **Future Evolution**: When a MongoDB `Product` model + admin catalog is introduced in a later phase, `getProductById` can swap to querying MongoDB without changing the checkout API contract.

---

## 9. Order Model (`backend/src/models/Order.js`)

| Field | Type / Rules | Purpose |
| :--- | :--- | :--- |
| `user` | `ObjectId` ref `'User'`, required, indexed | Associates the order with the authenticated customer |
| `orderNumber` | `String`, required, unique | Human-readable order code (`HB-YYYYMMDD-XXXXXX`) |
| `items` | Array of `orderItemSchema` (non-empty) | Snapshot of `productId`, `name`, `category`, `image`, `selectedSize`, `unitPrice`, integer `quantity >= 1`, `lineTotal` |
| `shippingAddress` | `shippingAddressSchema` | Validated `fullName`, `email`, `phone` (7–15 digits), `address`, `city`, `state`, `pincode` (6-digit Indian PIN code `/^[1-9][0-9]{5}$/`) |
| `subtotal` | `Number`, required, `min: 0` | Sum of server-calculated `lineTotal` values |
| `shippingCharge` | `Number`, required, `min: 0`, default `0` | Server-calculated shipping fee (`0` for standard COD in Phase 1) |
| `totalAmount` | `Number`, required, `min: 0` | `subtotal + shippingCharge` |
| `paymentMethod` | `enum: ['COD']`, default `'COD'` | Restricts Phase 1 to Cash on Delivery |
| `paymentStatus` | `enum: ['pending', 'paid', 'failed']`, default `'pending'` | Tracks payment state (`pending` on COD placement) |
| `orderStatus` | `enum: ['placed', 'confirmed', 'shipped', 'delivered', 'cancelled']`, default `'placed'` | Tracks fulfillment lifecycle |
| `timestamps` | `createdAt`, `updatedAt` | Automatic audit timestamps |

---

## 10. OMS Authentication & API Endpoints

### Authentication Middleware (`backend/src/middleware/authMiddleware.js`)
- `protect` checks database readiness (`503`), extracts `Authorization: Bearer <token>`, verifies the JWT with `JWT_SECRET`, loads the `User` from MongoDB (`req.user`), and rejects missing, malformed, expired, or orphaned tokens with `401`.

### Order Endpoints (`backend/src/routes/orderRoutes.js` & `backend/src/controllers/orderController.js`)
All `/api/orders` routes are wrapped with `router.use(protect)`.

1. **`POST /api/orders`** (`createOrder`)
   - Validates `paymentMethod === 'COD'` (`400` otherwise).
   - Validates `items` is non-empty (`400`), every `productId` exists in `productCatalog.js` (`400`), and `quantity` is a whole number `1..50` (`400`).
   - Validates `shippingAddress` fields (`400` on invalid/missing fields).
   - Recalculates `unitPrice`, `lineTotal`, `subtotal`, `shippingCharge`, and `totalAmount` on the server; ignores any client-supplied prices or statuses.
   - Saves the order with `user: req.user._id` and returns `201` with `{ success: true, message, order }`.

2. **`GET /api/orders/my`** (and `GET /api/orders`) (`getMyOrders`)
   - Queries `Order.find({ user: req.user._id }).sort({ createdAt: -1 })`.
   - Returns `200` with `{ success: true, orders }`, strictly scoped to the logged-in user.

3. **`GET /api/orders/:id`** (`getMyOrderById`)
   - Validates MongoDB `ObjectId` (`400` if invalid), returns `404` if not found, and enforces ownership (`order.user.toString() === req.user._id.toString()`), returning `403` if another user attempts to read it.

---

## 11. End-to-End Checkout & Order Flow

```text
ProtectedRoute (/checkout)
  │  Requires authenticated user & JWT token in AuthContext
  ▼
Checkout.jsx
  │  Pre-fills name, email, phone from AuthContext `user`
  │  User completes shipping address & confirms Cash on Delivery (COD)
  │  Disables submit button ("Placing Order...")
  │  POST /api/orders with Authorization: Bearer <token>
  │    Payload: { items: [{ productId, quantity, selectedSize }], shippingAddress, paymentMethod: 'COD' }
  ▼
Backend protect -> createOrder
  │  Verifies JWT -> looks up trusted catalog prices -> computes totals -> saves Order
  ▼
Response handling in Checkout.jsx
  ├─ Error (400 / 401 / 500 / network) -> displays alert; cart is NOT cleared
  └─ 201 Created -> clearCart() -> navigate('/order-success', { replace: true, state: { order } })
  ▼
OrderSuccess.jsx
  └─ Renders real orderNumber, status, COD payment method, shipping address, and itemized totals
```

---

## 12. OMS Security Decisions

1. **Server-Side Price & Total Authority**: Client `price`, `unitPrice`, `subtotal`, `shippingCharge`, `totalAmount`, `paymentStatus`, and `orderStatus` values are never trusted or persisted from `req.body`.
2. **Ownership Isolation**: `user` is always assigned from `req.user._id` (verified JWT), never from `req.body.user`. `GET /api/orders/my` filters by `req.user._id`, and `GET /api/orders/:id` rejects cross-user access with `403`.
3. **Cart Preservation on Failure**: `clearCart()` in `Checkout.jsx` executes only after `createOrder` resolves with a `201` response and valid `order` object.
4. **Order Item Snapshotting**: Storing `name`, `unitPrice`, `image`, and `lineTotal` inside each `Order` item preserves historical accuracy even if catalog prices change later.
5. **COD-Only Guardrail**: Explicitly rejecting non-`COD` `paymentMethod` values prevents bypassing payment verification before a payment gateway is integrated.

---

## 13. OMS Interview Questions & Follow-Up Answers

### Q1. Why do we snapshot `name` and `unitPrice` inside `Order.items` instead of only referencing `productId`?
**Answer:** Product prices, discounts, names, and availability change over time. If an order only referenced a live product document, a future price update would retroactively alter past order totals and invoices. Snapshotting `name`, `unitPrice`, and `lineTotal` at purchase time guarantees an immutable financial record.

**Follow-up:** *If prices are snapshotted, why do we still send `productId` from the frontend?*
**Answer:** `productId` lets the backend look up the authoritative price in the server catalog, keeps analytics/order history linked to the product, and prevents clients from forging arbitrary item names or prices.

---

### Q2. How did you prevent price tampering when products only existed on the frontend?
**Answer:** We created an authoritative server-side product catalog (`productCatalog.js`) mirroring the frontend product list and accepted only `{ productId, quantity, selectedSize }` from the client. All unit prices, line totals, and order totals are calculated on the backend, and automated tests verify both price-tampering rejection and frontend/backend catalog parity.

---

### Q3. Why is clearing the cart delayed until after the `POST /api/orders` response succeeds?
**Answer:** Clearing the cart optimistically before the API call causes data loss if validation fails (`400`), the JWT has expired (`401`), or the network/database fails (`500`/`503`). Waiting for the `201` confirmation ensures the user keeps their cart items and can retry immediately.

---

### Q4. How do you prevent IDOR (Insecure Direct Object Reference) on order endpoints?
**Answer:** Every order route runs through `protect`, which derives `req.user._id` from the verified JWT. `GET /api/orders/my` filters strictly by `{ user: req.user._id }`, and `GET /api/orders/:id` compares `order.user.toString()` against `req.user._id.toString()` and returns `403` on mismatch.

---

## 14. Indian PIN Code Validation Rule, Directory Lookup & Verification Results

- **Format Rule (`PINCODE_REGEX = /^[1-9][0-9]{5}$/`)**:
  - Must be a numeric **string** of **exactly 6 digits** (`[0-9]`) and **cannot start with `0`** (first digit `[1-9]`).
  - Checked in **three layers**: frontend Checkout (`Checkout.jsx` for immediate UX feedback), backend controller (`orderController.js`), and Mongoose schema (`Order.js`).
- **Directory Source for Actual Existence Check (`backend/src/services/pincodeService.js`)**:
  - **Source**: India Post directory REST endpoint `https://api.postalpincode.in/pincode/{pincode}` (called strictly from the backend before `Order.create`).
  - **Validation Flow**:
    1. Reject malformed/non-string/leading-zero PIN codes synchronously with HTTP `400` before making any external call.
    2. Check the in-memory TTL cache (24 hours, max 1,000 entries) for prior definitive `Success` / `Error` lookups.
    3. Query `api.postalpincode.in/pincode/{pincode}` using an `AbortController` `5000ms` timeout.
    4. Accept only when `Status === 'Success'` and `PostOffice` is a non-empty array.
    5. Reject non-existent 6-digit PIN codes such as `999999` (`Status === 'Error'`) with HTTP `400` (`PIN code <pincode> does not exist in the Indian postal directory.`) and save no order.
    6. **Fail-Closed Outage Handling**: On timeout (`AbortError`), network error, non-200 HTTP status, or malformed payload, do **not** cache and do **not** silently accept—return HTTP `503` (`Unable to verify PIN code at the moment. Please try again shortly.`) and abort order creation.
- **Known Limitations**:
  - `api.postalpincode.in` is a third-party directory wrapper around India Post data without a commercial SLA; rare newly issued PIN codes may lag, and sustained high traffic or upstream downtime returns `503` due to fail-closed verification.
  - For higher production resilience, the directory dataset can later be imported into a local MongoDB/Redis collection or backed by an enterprise postal API while keeping `verifyIndianPincode` unchanged.
- **Automated Test Results (`npm test` in `backend/`)**: **16/16 tests passed** (`9813.63ms`), including:
  - Rejected with `400` and `0` MongoDB inserts: 5-digit (`22600`), 7-digit (`2260011`), leading zero (`012345`), non-numeric (`22600A`), numeric type (`226001`), and **unassigned 6-digit PIN code (`999999`)** via live India Post directory verification.
  - Accepted with `201` and saved in MongoDB: valid Indian PIN code (`226001`).
  - Fail-closed `503` with `0` MongoDB inserts verified for both simulated request timeout and upstream `503` service unavailability.
- **Frontend Verification**: `npx eslint src/Pages/CHECKOUT/Checkout.jsx src/Pages/ORDER-SUCCESS/OrderSuccess.jsx src/utils/orderApi.js` passed (`exit code 0`), and `npm run build` passed (`68` modules transformed).

---

## 15. Login / Logout Redirect State Isolation

- **Root Cause Analysis**:
  1. `Header.jsx` (`handleLogout`) previously called `logout()` before `navigate('/')` (without `{ replace: true, state: null }`), and `Sign In` links called `navigate('/login')` without resetting navigation `state`.
  2. In React Router v7, `navigate()` runs inside `React.startTransition` while `AuthContext.logout()` updates `isAuthenticated` urgently—meaning logging out while on a `<ProtectedRoute>` (such as `/order-success` or `/checkout`) could trigger `ProtectedRoute` to render `<Navigate to="/login" replace state={{ from: location }} />` before `/` committed, leaving stale `state.from` on `/login`.
  3. `Login.jsx` also accepted any `location.state?.from` object without checking whether it came from an active `ProtectedRoute` redirect or clearing `state` on post-login navigation.
- **Final Redirect Behavior**:
  - **Normal Logout (`Header.jsx`, `AuthContext.jsx`, `ProtectedRoute.jsx`)**: `logout()` sets `isLoggingOut = true`, `handleLogout` calls `navigate('/', { replace: true, state: null })`, and `ProtectedRoute` redirects to `'/'` (with `state: null`) instead of `/login` while `isLoggingOut` is active. Once `/` commits, `Header.jsx` clears `isLoggingOut` so future unauthenticated visits to `/checkout` still trigger `ProtectedRoute`.
  - **Intentional Protected Route Redirect (`authRedirect.js`, `ProtectedRoute.jsx`, `Login.jsx`)**: Only `ProtectedRoute` attaches `fromProtectedRoute: true` via `buildProtectedRedirectState(location)`. `Login.jsx` resolves `resolvePostLoginRedirect(location.state)`, which returns `/` unless `fromProtectedRoute === true` on a safe non-auth route, and clears navigation state with `navigate(redirectTo, { replace: true, state: null })`.
  - **Cart Preservation**: Logout continues to leave `CartContext` untouched outside explicit order completion.
- **Verification Results**:
  - `npm test` in `frontend/` (`frontend/tests/authRedirect.test.js`): **4/4 passed** (`690.55ms`).
  - `npx eslint` on `authRedirect.js`, `AuthContext.jsx`, `ProtectedRoute.jsx`, `Header.jsx`, `Login.jsx`, and `authRedirect.test.js`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`69` modules transformed in `952ms`).

---

## 16. Shopping Bag (Cart Page) UI/UX Improvements

- **Design Alignment with H&B Fashion Theme**:
  - Reuses the exact H&B Fashion visual language from `Home.css`, `Productdetails.css`, and `Header.css`: `#f8f9fb` page surface, `#ffffff` cards with `1px solid #eeeeee` borders, `#222` primary typography/actions, and warm tan/gold (`#a88962` / `#b18a55` / `#f5efe6`) accents.
- **Component & Layout Decisions (`frontend/src/Pages/CART/Cart.jsx` & `Cart.css`)**:
  - **Context Reuse**: Consumes `cartItems`, `cartCount`, `updateQuantity`, `removeFromCart`, and `totalPrice` directly from `CartContext` without duplicating or altering cart state logic.
  - **Two-Column Responsive Grid**: Desktop displays an item list (`1.65fr`) alongside a sticky `Order Summary` card (`1fr`, `top: 100px`), collapsing smoothly to a single column below `960px` and compact item cards below `600px`.
  - **Item Cards**: Show product thumbnail (`object-fit: contain` inside a `#fafafa` frame, clickable back to `/product/:id`), uppercase category label, product title, optional `selectedSize` pill, unit price (and `<del>` `oldPrice` when discounted), accessible `-` / `+` quantity stepper (disabling `-` at quantity `1`), clearly separated `Remove` button, and per-item line total.
  - **Order Summary & Empty State**: Displays Subtotal (with `cartCount`), `Shipping: Free`, Total, prominent `Proceed to Checkout` CTA (`/checkout`), and `Continue Shopping` link. When empty, displays a polished `FiShoppingBag` empty state with `Browse Products` CTA and quick category links (`/men`, `/women`, `/shoes`, `/accessories`).
- **Verification Results**:
  - `npx eslint src/Pages/CART/Cart.jsx`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`69` modules transformed in `1.95s`).

---

## 17. City/District & State vs. PIN Code Cross-Validation

- **Problem Solved**: Previously `shippingAddress` had no `state` field, and `verifyIndianPincode` only checked whether the PIN code existed in India—allowing mismatched combinations like `Lucknow, Uttar Pradesh` with Delhi PIN code `110001`.
- **Schema & Form Updates**:
  - Added required `state` (`2–80` characters) to `Order.js` (`shippingAddressSchema`), `orderController.js` (`validateShippingAddress` + `formatOrderResponse`), `Checkout.jsx` (shipping input), and `OrderSuccess.jsx` (display).
- **Postal Directory Cross-Validation (`backend/src/services/pincodeService.js`)**:
  - Caches the raw India Post directory record (`{ exists, postOffices }`) per PIN code rather than a boolean result, so every `(city, state, pincode)` tuple is evaluated against the postal records.
  - **Normalization & Aliases**: Trims leading/trailing spaces, lowercases, strips non-alphanumeric punctuation, collapses repeated internal spaces, and supports common Indian city/state aliases (e.g., `Bengaluru`/`Bangalore`, `Mumbai`/`Bombay`, `Delhi`/`NCT of Delhi`, `Odisha`/`Orissa`).
  - **State Check**: Matches entered `state` against `office.State` across the returned `PostOffice` array (`some(...)`), avoiding `office.Circle` (which spans multiple states such as Goa -> Maharashtra Circle). Rejects mismatch with HTTP `400`.
  - **City/District Check**: Filters `PostOffice` entries to those matching the entered `state`, then checks whether entered `city` matches `District`, `Block` (excluding `'NA'`), `Division`, `Region` (ignoring `'HQ'`), or `Name` via exact normalized match, alias match, or whole-word phrase match (`>= 3` chars). Using `some(...)` across all matching-state post offices prevents false rejections on multi-post-office PIN codes (e.g., `400001` having both Mumbai and Raigarh offices). Rejects mismatch with HTTP `400` and preserves the frontend cart on failure.
- **Verification Results**:
  - `npm test` in `backend/`: **17/17 passed** (`11440.79ms`), including valid `Lucknow / Uttar Pradesh / 226001` (`201`), case/whitespace tolerance (`'  lUcKnOw  '`, `'  uttar   PRADESH  '`), multi-office `Mumbai / Maharashtra / 400001` (`201`), and HTTP `400` rejections (`0` DB writes) for missing `state`, `Lucknow / Uttar Pradesh / 110001`, `Kanpur / Uttar Pradesh / 226001`, and `Lucknow / Delhi / 226001`.
  - `npx eslint src/Pages/CHECKOUT/Checkout.jsx src/Pages/ORDER-SUCCESS/OrderSuccess.jsx`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`69` modules transformed in `1.56s`).

---

## 18. Dependent State & City Dropdowns + Simplified District/PIN Verification

- **Frontend Dependent Dropdowns (`frontend/src/data/indianLocations.js`, `Checkout.jsx`, `Checkout.css`)**:
  - Replaced free-text `state` and `city` inputs with two `<select>` dropdowns styled consistently with existing checkout fields.
  - **State Dropdown**: Lists all **36** Indian States and Union Territories (`INDIAN_STATES`).
  - **City / District Dropdown**: Starts disabled (`!formData.state`); enables upon state selection to show only `getCitiesByState(formData.state)`; automatically resets `city` to `''` whenever the user switches `state`, preventing stale cross-state selections or arbitrary city text.
- **Authoritative Backend Directory & Simplified PIN Matching (`backend/src/data/indianLocations.js`, `orderController.js`, `pincodeService.js`)**:
  - `orderController.js` validates `state` (`findCanonicalState`) and `city` (`findCanonicalCityInState`) against the backend's 36-State/UT directory before calling `verifyIndianPincode`, rejecting arbitrary or cross-state values with HTTP `400` regardless of frontend UI constraints.
  - Replaced fuzzy `Name`/`Division`/`Region` substring matching in `pincodeService.js` with exact normalized matching (+ canonical Indian city/district aliases such as `Bengaluru`/`Bangalore`, `Mumbai`/`Mumbai City`/`Mumbai Suburban`, `Raigad`/`Raigarh(MH)`) against `office.District` and `office.Block` (excluding `'NA'`) across matching-state `PostOffice` entries.
  - Rejects `Lucknow / Uttar Pradesh / 276001` (`276001` belongs to `Azamgarh`, Uttar Pradesh) with HTTP `400` while accepting `Azamgarh / Uttar Pradesh / 276001` and multi-office `Mumbai / Maharashtra / 400001` (`201`), leaving the cart intact on validation errors.
- **Verification Results**:
  - `npm test` in `backend/`: **18/18 passed** (`12331.31ms`), including parity between backend and frontend 36-State/UT directories, arbitrary state/city rejections (`400`), `Lucknow / Uttar Pradesh / 276001` rejection (`400`), `Lucknow / Uttar Pradesh / 110001` rejection (`400`), and `Azamgarh / Uttar Pradesh / 276001`, `Lucknow / Uttar Pradesh / 226001`, and `Mumbai / Maharashtra / 400001` acceptance (`201`).
  - `npm test` in `frontend/`: **6/6 passed** (`643.74ms`), including 36-State/UT and dependent city filtering tests.
  - `npx eslint src/data/indianLocations.js src/Pages/CHECKOUT/Checkout.jsx tests/indianLocations.test.js`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`70` modules transformed in `2.08s`).
- **Checkout Dropdown UI Polish (`CustomSelect.jsx`, `CustomSelect.css`, `selectHelpers.js`, `Checkout.jsx`)**:
  - Because native `<select>` popup menus are OS/browser-rendered and ignore custom panel shadows, rounded corners, and hover styling, replaced the native `<select>` elements with a lightweight, zero-dependency accessible `CustomSelect` component (`role="combobox"` trigger + `role="listbox"` / `role="option"` panel).
  - Supports full keyboard navigation (`ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter`, `Space`, `Escape`, `Tab`, and character type-ahead search), outside-click dismissal, automatic scroll-into-view, `#ffffff` rounded (`12px`) elevated panel with soft blue shadow, `#eff6ff` hover/active highlight, `#e0edff` selected highlight with `FiCheck` icon, `#10264F` navy text, and muted `#eef2f7` disabled City/District state until a State is chosen.
  - Preserves all 36 States/UTs, state-change city reset, mobile responsiveness, and backend PIN/state/city validation.
  - Verified with `npm test` in `frontend/` (**8/8 passed** in `515.77ms`), `npx eslint` (`exit code 0`), and `npm run build` (`73` modules transformed in `1.67s`).

---

## 19. My Orders Page (`GET /api/orders/my`)

- **Protected Route & Navigation (`App.jsx`, `Header.jsx`)**:
  - Added `/my-orders` wrapped in `<ProtectedRoute>` so unauthenticated users are redirected to `/login` with `fromProtectedRoute: true` and returned to `/my-orders` after signing in.
  - Added a `My Orders` entry inside `Header.jsx`'s authenticated profile dropdown.
- **API & Auth Integration (`MyOrders.jsx`, `orderApi.js`, `orderDisplay.js`)**:
  - Reuses `fetchMyOrders(token)` (`GET /api/orders/my` with `Authorization: Bearer <token>`) without duplicating backend endpoints or API helpers.
  - **Expired/Invalid JWT Handling**: When `fetchMyOrders` returns HTTP `401`, `MyOrders.jsx` calls `logout()` followed by `clearLoggingOut()` so `AuthContext` clears `sessionStorage` and `ProtectedRoute` redirects cleanly to `/login` (preserving `/my-orders` as the post-login destination, distinct from manual header logout -> `/`).
  - **Order Card & Status Mapping**: Displays each order's `orderNumber`, formatted `createdAt` date (`formatOrderDate`), total item count (`getOrderItemCount`), `paymentMethod` (`Cash on Delivery (COD)`), `paymentStatus` pill (`Pending`, `Paid`, `Failed`), `totalAmount`, color-coded `orderStatus` badge (`Placed`, `Processing`, `Shipped`, `Delivered`, `Cancelled`), and a `View Details` button (toggling a placeholder notice without implementing the full details page yet).
  - **UI States & Responsive Design (`MyOrders.css`)**: Implements H&B Fashion's clean-blue palette (`#f8f9fb` surface, `#ffffff` cards, `1.5px solid #d9e2f0`, `#10264F` text, `#2563eb` accents) with loading spinner, error retry state, and friendly empty state (`Continue Shopping` -> `/` plus quick category links), adapting from 4-column desktop cards to 2-column tablet and 1-column mobile layouts.
- **Verification Results**:
  - `npm test` in `frontend/`: **11/11 passed** (`541.00ms`), including 3 new `orderDisplay` tests (`orderStatus`, `paymentStatus`, `paymentMethod`, item count, and date formatting).
  - `npx eslint src/utils/orderDisplay.js src/Pages/MY-ORDERS/MyOrders.jsx src/App.jsx src/Components/Header.jsx tests/orderDisplay.test.js`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`76` modules transformed in `1.64s`).
- **Button Consistency Update (`MyOrders.css`)**: Aligned `View Details`, `Try Again`, `Continue Shopping`, and empty-state category links with H&B Fashion's standard website button palette (`#222` background, `#ffffff` text, `border-radius: 5px`, `#b18a55` hover background/accent, smooth `0.25s` transition) matching `Cart.css`, `Productcard.css`, and `Checkout.css`. Re-verified with `npx eslint src/Pages/MY-ORDERS/MyOrders.jsx` (`exit code 0`) and `npm run build` (`76` modules transformed in `2.20s`).

---

## 20. Order Details Page (`GET /api/orders/:id`)

- **Protected Route & Navigation (`App.jsx`, `MyOrders.jsx`)**:
  - Added `/my-orders/:id` wrapped in `<ProtectedRoute>`.
  - Updated `MyOrders.jsx`'s `View Details` button to navigate directly to `/my-orders/${order.id}` using the persisted order ID.
- **API Integration & Ownership Protection (`orderApi.js`, `orderController.js`, `OrderDetails.jsx`)**:
  - Added `fetchOrderById(token, orderId)` (backed by shared `requestOrderApi` helper) calling the existing `GET /api/orders/:id` endpoint with `Authorization: Bearer <token>`.
  - Backend `getMyOrderById` validates the `ObjectId` (`400`), checks existence (`404`), and enforces `order.user.toString() === req.user._id.toString()` (`403`)—no duplicate backend endpoints were needed.
  - **Immutable Order Snapshot**: Displays historical `unitPrice`, `lineTotal`, `selectedSize`, `subtotal`, `shippingCharge`, and `totalAmount` returned by the Order document without fetching or recalculating from current catalog prices.
- **UI Sections & Error States (`OrderDetails.jsx`, `OrderDetails.css`)**:
  - Displays **Order Information** (`orderNumber`, `createdAt`, `orderStatus` badge, `paymentMethod`, `paymentStatus`), **Ordered Products** (image, name, category, optional `selectedSize`, quantity, `unitPrice`, `lineTotal`), **Shipping Address** (`fullName`, `phone`, `address`, `city`, `state`, `pincode`), and **Order Summary** (`subtotal`, `shippingCharge`, `totalAmount`) plus a `Back to My Orders` link.
  - Handles loading spinner, `400`/`404` Order Not Found, `403` Access Denied (safe error without exposing another user's order), transient API error with `Try Again`, and `401` expired/invalid JWT via `logout()` + `clearLoggingOut()` (`ProtectedRoute` redirects to `/login` and returns to `/my-orders/:id`).
- **Verification Results**:
  - `npm test` in `frontend/`: **14/14 passed** (`951.41ms`), including 3 new `orderApi` `fetchOrderById` tests (auth/ID guards, Bearer header, `401`/`403`/`404` status preservation, and network error normalization).
  - `npx eslint src/utils/orderApi.js src/Pages/ORDER-DETAILS/OrderDetails.jsx src/Pages/MY-ORDERS/MyOrders.jsx src/App.jsx tests/orderApi.test.js`: passed (`exit code 0`).
  - `npm run build` in `frontend/`: passed (`78` modules transformed in `752ms`).

---

## 21. MongoDB Product Model, Seeding & Catalog API (`/api/products`)

- **Product Model (`backend/src/models/Product.js`)**:
  - Stores `productId` (`Number`, `unique: true` preserving the numeric IDs `1..4`, `101..112`, `201..214`, `301..316`, `401..412` used by orders, cart, and product routes), `name`, unique deterministic `slug` (`<kebab-name>-<productId>`), `category`, `collection` (`'home' | 'men' | 'women' | 'accessories' | 'shoes'`), `price`, `oldPrice`, `discount`, `image`, `description`, `sizes`, integer `stock`, `ratings` (`{ average, count }`), `isActive`, and `timestamps`.
  - Compound index `{ isActive: 1, collection: 1, category: 1, price: 1 }` supports fast storefront queries.
- **Idempotent Seed Script (`backend/src/seed/seedProducts.js`, `backend/src/seed/seedProductsData.js`, `npm run seed`)**:
  - Migrates all **58 products** across the 5 collections using `Product.bulkWrite(...)` `updateOne` upserts keyed by `productId`, guaranteeing repeated runs update in place without creating duplicates.
- **Product Catalog API (`backend/src/controllers/productController.js`, `backend/src/routes/productRoutes.js`)**:
  - **`GET /api/products`**: Always filters `{ isActive: true }`; validates and supports pagination (`page`, `limit <= 100`), `collection` filtering, case-insensitive `category` filtering, regex-escaped multi-term keyword search (`q` / `search` across `name`, `category`, `collection`), and sorting (`default`, `price_asc`/`low-to-high`, `price_desc`/`high-to-low`, `newest`), returning `{ success: true, products, pagination }`.
  - **`GET /api/products/:id`**: Safely resolves active products by numeric `productId`, MongoDB `ObjectId`, or `slug`, returning `400` on malformed identifiers and `404` when missing or inactive.
- **Backward Compatibility**:
  - Existing frontend static catalog (`frontend/src/data/products.js`), order price verification (`backend/src/data/productCatalog.js`), and cart/order flows remain intact until frontend migration and stock decrement are implemented in subsequent steps.

---

## 22. Frontend Migration to MongoDB Product Catalog API

- **Centralized API Client & Hook (`frontend/src/utils/productApi.js`, `frontend/src/utils/useProductCatalog.js`)**:
  - `fetchProducts(params, { signal })` builds query strings for `page`, `limit`, `collection`, `category`, `q`, and `sort`, normalizes `id: raw.id ?? raw.productId` via `normalizeCatalogProduct`, and preserves HTTP status codes on errors.
  - `fetchProductById(productId, { signal })` fetches single product records from `GET /api/products/:id`.
  - `useProductCatalog` manages `AbortController` cancellation, optional search debouncing (`200ms` on `/products`), loading/error/retry state, and avoids duplicate stale requests.
- **Migrated Storefront Pages & Shared Status UI (`CatalogStatus.jsx`)**:
  - `Home.jsx` (`collection: 'home'`), `Men.jsx` (`collection: 'men'`), `Women.jsx` (`collection: 'women'`), `Accessories.jsx` (`collection: 'accessories'`), and `Shoes.jsx` (`collection: 'shoes'`) now fetch directly from `GET /api/products` with server-side category filtering and price sorting.
  - `Products.jsx` (`/products`) supports URL-synced search (`?q=`), collection filter pills (`?collection=`), price sorting, and backend pagination (`?page=`, `limit=12`) across all 58 MongoDB products.
  - `Productdetails.jsx` (`/product/:id`) fetches from `GET /api/products/:id`, uses MongoDB `sizes` (with `getAvailableSizes` fallback), and distinguishes `400`/`404` Product Not Found from retryable network/server errors.
- **Zero-Regression Cart, Wishlist & Checkout Preservation**:
  - Because `normalizeCatalogProduct` preserves numeric `productId` as `id`, `CartContext` (`localStorage`), `WishlistContext` (`localStorage`), `Checkout` (`POST /api/orders`), and `Productcard` continue working identically with MongoDB-fetched products.
  - `frontend/src/data/products.js` and `backend/src/data/productCatalog.js` remain preserved for parity tests and Phase 1 order price verification until stock management is integrated.

---

## 23. Inventory & Stock Management (Step 14 — Phases 1–5)

This section documents the end-to-end **Inventory & Stock Management** system implemented across the backend and frontend, including atomic concurrency protection, compensating rollbacks, order cancellation with stock restoration, live frontend stock awareness, and Phase 5 QA verification.

### 1. Inventory Management Architecture
- **Source of Truth (`backend/src/models/Product.js`)**:
  - Each `Product` document tracks integer `stock` (`min: 0`, `default: 25`, integer-validated) and `isActive` (`Boolean`, indexed).
  - Stock is stored **per product** rather than per size (`sizes` is `[String]`). Because the cart stores `(productId, selectedSize)` as separate line items, both frontend cart helpers and backend order validation aggregate quantities by `productId` across all sizes before checking or mutating stock.
- **Catalog Validation Migration (`backend/src/controllers/orderController.js`)**:
  - `buildValidatedOrderItems` queries MongoDB `Product.find({ productId: { $in: [...requestedProductIds] } })` instead of the static `productCatalog.js` file, deriving authoritative `name`, `category`, `price`, `image`, `isActive`, and `stock`.
  - Unknown `productId` values return HTTP `400`; inactive (`isActive: false`) or under-stocked items return HTTP `409 Conflict` with structured `stockError` metadata.
- **Strict Validation Order in `createOrder`**:
  1. Database readiness (`503`) and JWT authentication (`protect` -> `401`).
  2. `paymentMethod === 'COD'` (`400`) and structural item/quantity (`1..50`) + `Product` existence validation (`400`).
  3. Shipping address and canonical state/city validation (`validateShippingAddress` -> `400`).
  4. India Post PIN cross-validation (`verifyIndianPincode` -> `400` or fail-closed `503`).
  5. **Only after all validation passes**: atomic stock deduction (`deductOrderStockAtomically` -> `409`), followed by `Order.create(...)` (`201`). A failed address or PIN check never mutates inventory.

### 2. Atomic Stock Deduction & Concurrency Protection
- **Conditional Atomic Update (`deductOrderStockAtomically`)**:
  - Aggregated targets (`{ productId, name, requestedQuantity }`) are sorted deterministically by `productId` ascending and updated sequentially using:
    ```js
    Product.findOneAndUpdate(
        { productId: target.productId, isActive: true, stock: { $gte: target.requestedQuantity } },
        { $inc: { stock: -target.requestedQuantity } },
        { new: true }
    )
    ```
  - Checking `stock: { $gte: requestedQuantity }` inside the MongoDB `findOneAndUpdate` filter ensures the check and decrement execute as a single atomic operation in WiredTiger, preventing two concurrent requests from both passing a stale `stock >= qty` read and overselling below `0`.
  - Does **not** require MongoDB replica-set multi-document transactions, so it works reliably on standalone local MongoDB instances as well as production clusters.

### 3. Compensating Rollback Strategy (`rollbackStockDeductions`)
- Applied deductions are recorded in `appliedDeductions` (`[{ productId, quantity }]`).
- **Multi-Product Partial Failure**: If item #2 fails `findOneAndUpdate` (insufficient stock or inactive) or throws an unexpected error mid-loop, `rollbackStockDeductions` iterates `appliedDeductions` in reverse order and restores each deducted quantity via `Product.updateOne({ productId }, { $inc: { stock: entry.quantity } })`.
- **`Order.create` Failure**: Wrapped in `createOrder`'s `try/catch`; if `Order.create(...)` throws a `ValidationError` (`400`) or database error (`500`), `rollbackStockDeductions` restores every deducted unit before returning a clean response without exposing internal database errors.

### 4. Order Cancellation & Stock Restoration
- **Backend Endpoint (`PATCH /api/orders/:id/cancel` -> `cancelOrder` in `orderController.js`, `orderRoutes.js`)**:
  - Protected by `protect` middleware; validates `ObjectId` (`400`).
  - Performs an atomic conditional state transition to prevent double stock restoration under repeated or concurrent cancel requests:
    ```js
    Order.findOneAndUpdate(
        { _id: id, user: req.user._id, orderStatus: { $in: ['placed', 'confirmed'] } },
        { $set: { orderStatus: 'cancelled' } },
        { new: true }
    )
    ```
  - If `findOneAndUpdate` returns `null`, inspects the order to return `404` (missing), `403` (non-owner), `409 ORDER_ALREADY_CANCELLED` (already `cancelled`), or `409 ORDER_NOT_CANCELLABLE` (`shipped` / `delivered`), without touching inventory.
  - Only the single request that wins the atomic transition aggregates quantities by `productId` (`aggregateCancellationQuantities`) across all sizes and increments `Product.stock` via `$inc`.
- **Frontend UI (`orderApi.js`, `orderDisplay.js`, `OrderDetails.jsx`, `MyOrders.jsx`)**:
  - `canCancelOrder(order)` shows **Cancel Order** exclusively for `placed` and `confirmed` orders.
  - Clicking **Cancel Order** opens an inline confirmation box (`Yes, Cancel Order` / `Keep Order`), disables actions during the `PATCH` request, refreshes order state from the backend, displays success/error feedback, and removes the cancel trigger once `cancelled`.

### 5. Frontend Stock Awareness
- **Shared Stock Metadata (`frontend/src/utils/productStock.js`)**:
  - `getNormalizedStock` normalizes numeric stock and returns `null` for legacy/test objects lacking a `stock` field.
  - `getStockStatusMeta` maps counts (`LOW_STOCK_THRESHOLD = 5`) to `Out of Stock` (`0`), `Low Stock (N left)` (`1..5`), and `In Stock` / `In Stock (N available)` (`> 5`).
- **Cart Helpers & Context (`frontend/src/utils/cartHelpers.js`, `frontend/src/Context/CartContext.jsx`)**:
  - `addCartItemWithResult` and `updateCartItemQuantityWithResult` aggregate quantities across all size variants (`getProductQuantityInCart`) and reject additions/increments that would exceed `stock` (`OUT_OF_STOCK`, `STOCK_LIMIT_REACHED`, `EXCEEDS_STOCK`) while keeping legacy items without `stock` uncapped.
  - `CartContext` maintains `cartItemsRef` so `addToCart` and `updateQuantity` return synchronous `{ ok, reason, message, ... }` objects without breaking existing callers, and exposes `syncCartStock`.
- **Storefront & Bag UI (`Productcard.jsx`, `Productdetails.jsx`, `Cart.jsx`, `Wishlist.jsx`)**:
  - `Productcard`: displays stock badge and disables `Add To Cart` when `stock === 0`.
  - `Productdetails`: displays available stock + quantity already in bag, caps the quantity stepper at remaining available stock, and disables `Add To Cart` when out of stock or at max cart stock.
  - `Cart`: refreshes live stock via `fetchProductById` on mount, syncs `CartContext` stock, disables `+` at the aggregated product stock limit, and surfaces clear alert banners/item warnings when stale `localStorage` quantities exceed live stock (without silently deleting items).
  - `Wishlist`: refreshes live stock, disables `Move to Cart` when `stock === 0`, and preserves the wishlist item with inline error feedback whenever `addToCart` fails (`ok: false`).

### 6. Checkout Validation & HTTP `409` Handling (`checkoutHelpers.js`, `orderApi.js`, `Checkout.jsx`)
- **Pre-Submit Live Validation (`validateCheckoutLiveStock` & `submitCheckoutOrder`)**:
  - Before `POST /api/orders`, Checkout fetches live product records for all unique cart product IDs, syncs `CartContext` stock, aggregates requested quantities across sizes, validates `isActive` and `requestedQuantity <= availableStock`, and prevents submission if any product fails.
- **`409 Conflict` Handling**:
  - `requestOrderApi` in `orderApi.js` preserves `error.status`, `error.code`, and `error.stockError`.
  - `Checkout.jsx` renders `.checkout-stock-conflict` showing the affected product name, `Requested` vs `Available` counts, and a **Return to Cart to Adjust Quantities** link (`/cart`).
- **Cart Preservation**: `clearCart()` executes strictly after a confirmed `201` order response; failed pre-checks, `409` conflicts, `401` redirects, and `500`/network failures leave the Cart intact.

### 7. Testing Strategy & Verified Results

#### Automated Unit & Integration Suites
- **Backend (`npm test` in `backend/`, Phase 2 completion run)**: **39/39 tests passed** across 4 suites (`auth.test.js`: 9, `contact.test.js`: 2, `products.test.js`: 6, `orders.test.js`: 22), covering MongoDB stock deduction, `409` insufficient/zero/inactive rejection, multi-size aggregation, PIN-failure non-deduction, multi-item rollback, `Order.create` failure rollback, `Promise.all` concurrent oversell protection, owner-only `PATCH /api/orders/:id/cancel`, `shipped`/`delivered`/`cancelled` `409` rejection, concurrent double-cancel prevention, and multi-size stock restoration.
- **Frontend (`npm run lint`, `npm test`, `npm run build` in `frontend/`, Phase 4 completion run)**: `eslint .` passed (`0` errors), **60/60 unit tests passed** across 17 suites (covering `productStock`, `cartHelpers`, `wishlistHelpers`, `checkoutHelpers`, `orderApi`, `orderDisplay`), and `vite build` succeeded (`105` modules).

#### Phase 5 End-to-End QA Verification Results
1. **Test 1 — Successful Order and Stock Deduction *(Verified via Browser + HTTP API + MongoDB)***:
   - **Pre-check (MongoDB)**: `58` products, `14` orders, `Product 101` (`Classic Cotton T-Shirt`) `stock = 25`.
   - **Browser Flow (`http://localhost:5173`)**: Signed in as `e2e-test-customer@hb-fashion.test`, added `Product 101` (Size `M`, Qty `2`) on `/product/101`, completed Checkout (`COD`, `Bengaluru, Karnataka, 560038`), navigated to `/order-success?orderId=6b1e791be97d6b0527f59173` (`HB-20261213-835407`, `Total ₹1598`), confirmed `/cart` cleared to `0` items, and observed `/product/101` showing `In Stock (23 available)`.
   - **Post-check (MongoDB)**: `Product 101` `stock` = `23` (`25 - 2`), `Order` count = `15`, persisted order stored `productId: 101`, `selectedSize: "M"`, `quantity: 2`.
2. **Test 2 — Order Cancellation and Stock Restoration *(Verified via Browser + HTTP API + MongoDB)***:
   - **Pre-check (MongoDB)**: Order `6b1e791be97d6b0527f59173` (`HB-20261213-835407`) had `orderStatus: "placed"`, `Product 101` `stock = 23`.
   - **Browser Flow (`http://localhost:5173/my-orders/6b1e791be97d6b0527f59173`)**: Clicked **Cancel Order** -> **Yes, Cancel Order** -> observed `Order cancelled and stock restored successfully.`, badge `Cancelled`, and `Cancel Order` button removed (`count = 0`). Reloaded page and confirmed `Cancelled` persisted with no cancel action; `/product/101` displayed `In Stock (25 available)`.
   - **Post-check (MongoDB + API)**: `orderStatus: "cancelled"`, `Product 101` `stock = 25`. A repeat `PATCH /api/orders/6b1e791be97d6b0527f59173/cancel` returned HTTP `409` (`ORDER_ALREADY_CANCELLED`) with `stock` remaining `25` (`58` products, `15` orders).
3. **Test 3 — Insufficient Stock Validation *(Verified via Browser + HTTP API + MongoDB)***:
   - **Setup**: Baseline `Product 101` `stock = 25`, `Order` count = `15`. Added `Product 101` (Size `M`, Qty `2`) to Cart while `stock = 25` (because Phase 3 caps `/product/101` at `1` when `stock = 1`), then temporarily updated MongoDB `Product 101` `stock` to `1`.
   - **Browser Flow (`http://localhost:5173/checkout` -> `/cart`)**: Clicking **Place Order** stayed on `/checkout`, rendered `.checkout-stock-conflict` (`Insufficient stock for "Classic Cotton T-Shirt". Requested 2, only 1 available.`, `Requested: 2 | Available: 1`), and kept header cart badge at `2`. Navigating back to `/cart` confirmed the 2-item bag remained intact with `Low Stock (1 left)` and `+` disabled.
   - **Direct API & Cleanup (MongoDB + `POST /api/orders`)**: Confirmed `0` orders created (`15`), `stock` remained `1`. Direct `POST /api/orders` bypass returned HTTP `409 Conflict` (`INSUFFICIENT_STOCK`, `requestedQuantity: 2`, `availableQuantity: 1`) with `stock = 1` and `15` orders. `finally` cleanup restored `Product 101` `stock` to `25` (`58` products, `15` orders).
4. **Test 4 — Concurrent Ordering and Overselling Protection *(Verified via Direct HTTP API + MongoDB ONLY — no browser testing performed)***:
   - **Setup**: Recorded `Product 101` original `stock = 25` (`58` products, `15` orders), temporarily set `stock = 3`, and ran an ephemeral `backend/src/app.js` HTTP server connected to `process.env.MONGODB_URI` with `api.postalpincode.in` stubbed via `globalThis.fetch`.
   - **Concurrent Burst (`Promise.all` of 5 independent `POST /api/orders` requests for `productId: 101, quantity: 1, selectedSize: "M"`)**:
     - **3 succeeded (`201`)**: `6b1e7d3ac869d097e4984b5a` (`HB-20261213-EF8F22`), `6b1e7d3ac869d097e4984b5c` (`HB-20261213-D7C6D6`), `6b1e7d3ac869d097e4984b5e` (`HB-20261213-C583B2`), each with `quantity: 1`.
     - **2 rejected (`409 Conflict`)**: `INSUFFICIENT_STOCK` / `OUT_OF_STOCK` (`availableQuantity: 0`); zero orders created for rejected requests.
     - **Stock after burst**: `0` (never negative).
   - **Cleanup & Final Verification**: Cancelled only the 3 concurrent test orders via `PATCH /api/orders/:id/cancel` (restoring `0` -> `3`), then restored temporary `3` -> `25`. Final MongoDB verification confirmed `Product 101` `stock = 25`, all 3 concurrent test orders marked `cancelled`, all 15 pre-existing orders unchanged, `58` products, and `18` total orders.

### 8. Known Limitations & Future Improvements
1. **Product-Level vs. Size-Level Stock**: `Product.stock` is tracked per product rather than per size (`{ S: 5, M: 10, ... }`). Supporting per-size inventory would require storing a `sizeStock` map on `Product` and running atomic conditional updates on `sizeStock.<size>`.
2. **Compensating Rollbacks vs. Transactions**: Multi-item order rollbacks use compensating `$inc` updates to remain compatible with standalone MongoDB servers. Under multi-region/high-scale production replica sets, wrapping deductions and `Order.create` in a MongoDB ACID transaction eliminates the brief intermediate window during multi-item checkout.
3. **Third-Party PIN Directory Latency/Availability**: Live `createOrder` still depends on `api.postalpincode.in` (when uncached), failing closed with `503` if upstream times out.
4. **No Admin Inventory Management UI**: Stock adjustments and restocking currently happen via MongoDB/API rather than an admin dashboard.
5. **Frontend DOM Component Tests**: Frontend tests verify pure logic (`node --test`); React component rendering/interactions were verified via ESLint, Vite build, and Phase 5 browser testing rather than a React Testing Library DOM suite.
6. **Minor `OrderSuccess` UI Observation**: During Test 1 browser verification on `/order-success`, the `Shipping Address` section heading rendered without visible address lines beneath it (unrelated to stock deduction; `shippingAddress` persisted accurately in MongoDB).

---

## 24. Backend Security Hardening (Helmet, Rate Limiting, Trust Proxy & Body Limits)

This section documents the backend HTTP and abuse-protection hardening implemented in `backend/src/middleware/securityMiddleware.js` and `backend/src/app.js`.

### 1. Helmet Security Headers (`helmet@^9.0.0`)
- **`createHelmetMiddleware` (`backend/src/middleware/securityMiddleware.js`)**:
  - Applies `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })` globally in `createApp()`.
  - Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security`, and `Cross-Origin-Opener-Policy`, and removes `X-Powered-By`.
  - Sets `Cross-Origin-Resource-Policy: cross-origin` so the JSON API backend remains compatible with cross-origin frontend requests (`CLIENT_URL`) and Google Sign-In (`POST /api/auth/google`).

### 2. Bounded `trust proxy` Configuration (`resolveTrustProxySetting`)
- **Why Not `app.set('trust proxy', true)`**:
  - Setting `trust proxy` to `true` instructs Express to trust *every* `X-Forwarded-For` header unconditionally, letting any direct caller spoof arbitrary IPs and bypass IP-based rate limits (`express-rate-limit` flags `trust proxy: true` as `ERR_ERL_PERMISSIVE_TRUST_PROXY`).
- **Environment-Aware Safe Resolution**:
  - **Development / Test default (`NODE_ENV !== 'production'`)**: `false` — uses the real TCP socket peer IP (`req.ip`) and ignores spoofed `X-Forwarded-For` headers.
  - **Production default (`NODE_ENV === 'production'`)**: `1` — trusts exactly **1** reverse-proxy hop (typical for Nginx, Render, Railway, Fly.io, or AWS ALB), so Express reads only the proxy-appended rightmost IP.
  - **`TRUST_PROXY` env override (`backend/.env.example`)**: Supports `'false'`/`'0'`, explicit hop counts `1..5`, `'loopback'`, `'linklocal'`, `'uniquelocal'`, or comma-separated proxy IPs/CIDRs. Setting `TRUST_PROXY=true` is explicitly ignored with a warning and falls back to the safe bounded default.

### 3. Route-Scoped API Rate Limiting (`express-rate-limit@^8.7.6`)
- **`createSecurityRateLimiters` (`backend/src/middleware/securityMiddleware.js`, mounted in `backend/src/app.js`)**:
  - **`/api/auth/*` (`authLimiter`)**: `60` requests per `15` minutes per IP — deters credential stuffing and brute-force attacks without locking out legitimate users behind shared NAT/CGNAT IPs.
  - **`/api/contact` (`contactLimiter`)**: `15` requests per `15` minutes per IP — prevents contact-form spam while allowing normal customer inquiries.
  - **`/api/orders` (`ordersLimiter`)**: `120` requests per `15` minutes per IP — protects checkout, stock-mutation, and India Post PIN verification routes from flooding without hindering normal order history/details browsing.
  - All limiters return standardized `RateLimit-*` (`draft-6`) headers (`standardHeaders: true`, `legacyHeaders: false`) and consistent JSON `429` error responses: `{ success: false, code: 'RATE_LIMIT_EXCEEDED', message }`.
  - `/api/health` and `/api/products` remain unthrottled by these sensitive-route limiters so health checks and catalog browsing are unaffected.

### 4. Request Payload Size Limits
- `express.json({ limit: '1mb' })` is preserved.
- `express.urlencoded({ extended: true, limit: '100kb' })` adds an explicit `100kb` upper bound for URL-encoded bodies.
- The centralized error handler in `backend/src/app.js` checks `err.statusCode || err.status` so oversized payloads (`entity.too.large`) consistently return HTTP `413` JSON rather than `500`.

### 5. Verification Results (`backend/tests/security.test.js` & Full Backend Suite)
- **`npm test` in `backend/`**: **44/44 tests passed across 5 suites** (`auth.test.js`: 9, `contact.test.js`: 2, `orders.test.js`: 22, `products.test.js`: 6, `security.test.js`: 5), verifying Helmet headers + CORS compatibility, bounded `trust proxy` resolution, independent `429` JSON responses on `/api/auth/*`, `/api/contact`, and `/api/orders`, `X-Forwarded-For` spoofing resistance, and `413` JSON payload limit enforcement.

### 6. Security Hardening Interview Questions & Answers
- **Q1. Why is `app.set('trust proxy', true)` dangerous when using `express-rate-limit`?**
  - **Answer:** With `trust proxy: true`, Express treats the leftmost client-supplied `X-Forwarded-For` entry as `req.ip`. Any attacker can rotate `X-Forwarded-For: 203.0.113.x` on each request to bypass IP rate limits entirely. Setting `trust proxy` to `false` (no proxy) or `1` (single reverse proxy) restricts Express to the real socket peer or the single trusted proxy hop.
- **Q2. Why use separate rate limiters for `/api/auth/*`, `/api/contact`, and `/api/orders` instead of a single global limiter?**
  - **Answer:** A single global limit either throttles normal storefront usage (or breaks checkout after browsing) or leaves sensitive endpoints like `/api/auth/login` and `/api/contact` overly permissive. Separate limiters give each endpoint a tailored quota and prevent exhausting `/api/contact` from blocking `/api/auth` or `/api/orders`.
- **Q3. Why set `Cross-Origin-Resource-Policy: cross-origin` in Helmet for this backend?**
  - **Answer:** H&B Fashion runs the Vite frontend (`CLIENT_URL`, e.g., `http://localhost:5173`) on a separate origin from the Express JSON API (`http://localhost:5000`). Keeping Helmet's default `same-origin` CORP header can block cross-origin resource reads in stricter browser contexts, whereas `cross-origin` works smoothly alongside our explicit `CLIENT_URL` CORS allowlist while retaining `nosniff`, `X-Frame-Options`, CSP, HSTS, and `X-Powered-By` removal.

---

## 25. Signup UX Inline Feedback & React ErrorBoundary

This section documents the non-blocking Signup feedback flow (`frontend/src/utils/authFeedback.js`, `Signup.jsx`, `Login.jsx`) and the application-level `ErrorBoundary` (`frontend/src/Components/ErrorBoundary.jsx`, `frontend/src/utils/errorBoundaryHelpers.js`, `App.jsx`).

### 1. Accessible Inline Feedback in Signup & Login
- **Problem Replaced**: `Signup.jsx` previously blocked the browser thread with `window.alert(...)` on successful registration.
- **Inline Live-Region Feedback**:
  - `submitSignupForm` (`frontend/src/utils/authFeedback.js`) validates inputs, calls `postAuth('signup', ...)`, and returns normalized `{ ok, kind, message, loginNotice }` results without browser dialogs.
  - `Signup.jsx` renders an `.auth-feedback` banner (`is-success` / `is-error`) with `role="status"` (`aria-live="polite"`) for success and `role="alert"` (`aria-live="assertive"`) for validation/API errors.
  - While the `1200ms` redirect timer is active (cleaned up on unmount via `useEffect`), inputs and submit buttons remain disabled (`isFormBusy`) alongside `submittingRef` to block duplicate submissions, and `Login.jsx` displays the handed-off `location.state.notice` banner inline.

### 2. React `ErrorBoundary` Architecture
- **Placement (`frontend/src/App.jsx`)**:
  - A single `<ErrorBoundary resetKey={location.key} onGoHome={() => navigate('/')}>` wraps `<Routes>` inside `<main id="main-content">` (within `<BrowserRouter>`, `AuthProvider`, `CartProvider`, and `WishlistProvider`).
  - Keeping `Header`, `Footer`, `MobileBottomNav`, and context providers outside the boundary preserves navigation and auth sessions when a page component throws, and updating `resetKey={location.key}` automatically recovers the boundary when the user navigates to another route.
- **Lifecycle Hooks (`frontend/src/Components/ErrorBoundary.jsx`, `errorBoundaryHelpers.js`)**:
  - `static getDerivedStateFromError()` transitions state purely to `{ hasError: true }` during React's render phase so the fallback UI renders cleanly without storing sensitive error payloads in component state.
  - `componentDidCatch(error, errorInfo)` runs in the commit phase and delegates to `logErrorBoundaryFailure()`, which logs `error` and `errorInfo.componentStack` **only** in development (`import.meta.env?.DEV`) and never leaks stack traces to production users.
- **Recovery Actions**:
  - **Try Again** (`type="button"`) resets `{ hasError: false }` to re-attempt rendering.
  - **Go to Home** (`type="button"`) resets boundary state and navigates cleanly to `/`.

### 3. ErrorBoundary vs. `try/catch` (Interview Reference)
- **`try/catch`** handles **imperative** JavaScript execution in event handlers (`onClick`, `onSubmit`), `async`/`await` API calls, and utility functions—React cannot catch errors inside async callbacks or event handlers with an ErrorBoundary.
- **`ErrorBoundary`** (`getDerivedStateFromError` + `componentDidCatch`) handles **declarative React rendering/lifecycle** errors in descendant components (during render, constructors, and lifecycle methods) that `try/catch` around JSX (`return <ErrorBoundary>...</ErrorBoundary>`) cannot catch because JSX only creates element descriptors while React invokes the child render functions later.
- In H&B Fashion, both are paired: `try/catch` (and `authFeedback.js` / `orderApi.js` / `useProductCatalog.js`) handles API/event errors inline, while `ErrorBoundary` catches unexpected render crashes.

---

## 26. Profile Edit Flow (Name & Phone — Phase 2 Task 1)

This section documents the authenticated customer profile retrieval and edit flow (`GET /api/auth/me`, `PATCH /api/auth/me`, `authApi.js`, `AuthContext.jsx`, and `Profile.jsx`).

### 1. Backend Protected Profile Endpoints (`backend/src/routes/authRoutes.js`, `authController.js`)
Both routes are protected by the existing `protect` JWT middleware (`backend/src/middleware/authMiddleware.js`), which verifies the `Authorization: Bearer <token>` header, checks MongoDB readiness, and attaches the authenticated user document to `req.user`:
1. **`GET /api/auth/me`** (`getMe`):
   - Identifies the account strictly from `req.user._id` derived from the verified JWT (never from request params or body).
   - Queries MongoDB `User.findById(req.user._id).select('name email phone authProvider')` and returns `{ success: true, user: { id, name, email, phone, authProvider } }`.
   - Never exposes `password`, `googleId`, or internal Mongoose fields.
2. **`PATCH /api/auth/me`** (`updateMe`):
   - Identifies the account strictly from `req.user._id` (rejecting any `_id`, `id`, or unexpected fields in `req.body`).
   - **Field Whitelisting (`PROFILE_EDITABLE_FIELDS = new Set(['name', 'phone'])`)**:
     - Rejects empty payloads (`400`), explicitly rejects `email` modifications (`400 Email address cannot be modified.`), and rejects any unexpected field (`password`, `authProvider`, `googleId`, `role`, `id`, `_id`, etc.) with `400` instead of silently ignoring them.
   - **Input Validation**:
     - `name`: required non-empty string, trimmed, `2–80` characters (`validateAndNormalizeName`).
     - `phone`: string validated via the project's shared phone convention (`PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/` and `7–15` digits via `validateAndNormalizePhone`, allowing empty `''` for accounts without a phone number while rejecting malformed/non-string values).
   - Updates only `req.user._id` via `User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true, runValidators: true }).select('name email phone authProvider')` and returns the sanitized user object (`200`).

### 2. Frontend API Integration (`frontend/src/utils/authApi.js`)
- Refactored `authApi.js` around a single shared `requestAuthApi` fetch wrapper (no duplicate fetch wrappers) that attaches `Authorization: Bearer <token>` and preserves HTTP error status codes:
  - **`fetchCurrentUser`**: sends `GET /api/auth/me` using the provided token (or `sessionStorage` token fallback) and normalizes the returned user via `buildSafeAuthUser`.
  - **`updateCurrentUser(payload, tokenOrOptions)`**: sends `PATCH /api/auth/me` with `name` and/or `phone` and returns the sanitized updated user.

### 3. Protected Profile Update Flow & `AuthContext` Synchronization
```text
Profile.jsx mounts (ProtectedRoute ensures valid session)
  │
  ├─▶ GET /api/auth/me (fetchCurrentUser) -> loads fresh MongoDB profile + syncs AuthContext
  │
  ▼ User clicks "Edit Profile"
Edit Form (name editable, email read-only, phone editable)
  │  Client-side validation (validateProfileFields) + duplicate-submit guard (submittingRef)
  │
  ▼ User clicks "Save Changes"
PATCH /api/auth/me (updateCurrentUser)
  ├─ 401 Unauthorized -> logout() + clearLoggingOut() -> ProtectedRoute redirects to /login
  ├─ 400 / 500 / Network error -> inline role="alert" banner; form stays open to retry
  └─ 200 OK -> updateUser(updatedUser) in AuthContext
                 ├─ Updates React `auth.user` state immediately (Header updates live)
                 ├─ Updates `sessionStorage.getItem('user')` snapshot (refresh preserves changes)
                 └─ Leaves `sessionStorage.getItem('token')` and `auth.token` untouched
```
- `Profile.jsx` preserves existing **My Orders**, **My Wishlist**, **Saved Addresses** notice, and **Logout** functionality, adds accessible `<label htmlFor>` bindings, read-only email attributes (`readOnly`, `aria-readonly="true"`), ARIA live status/alert banners, and `:focus-visible` keyboard focus styles in `Profile.css`.

### 4. Profile Edit Interview Questions & Answers
- **Q1. Why reject unexpected fields on `PATCH /api/auth/me` instead of only picking `name` and `phone`?**
  - **Answer:** Explicitly rejecting `email` and unexpected keys (`400`) prevents mass-assignment confusion, gives callers immediate feedback that email/authProvider/password cannot be changed via `/api/auth/me`, and ensures malformed or spoofed client payloads (`id`, `_id`, `role`) fail loudly instead of appearing to succeed.
- **Q2. How does `Header.jsx` display the updated name immediately after saving on `Profile.jsx` without re-logging in?**
  - **Answer:** `Profile.jsx` calls `AuthContext.updateUser(updatedUser)` after `PATCH /api/auth/me` succeeds. `updateUser` updates both React state (`setAuth`)—causing subscribed consumers like `Header.jsx` and `Profile.jsx` to re-render immediately—and `sessionStorage.setItem('user', ...)` via `updateStoredUserSnapshot` without touching the stored JWT `token`, so full-page refreshes also restore the updated profile.

---

## 27. Change Password Flow (Phase 2 Task 2)

This section documents the authenticated password change flow (`POST /api/auth/change-password`, `changeCurrentPassword`, and the **Change Password** section in `Profile.jsx`).

### 1. Backend Endpoint (`POST /api/auth/change-password` in `authRoutes.js`, `authController.js`)
- Protected by `protect` middleware (`authMiddleware.js`), which verifies the Bearer JWT and derives `req.user._id` strictly from the verified token (never from `req.body`).
- **Field Whitelisting (`CHANGE_PASSWORD_FIELDS`)**:
  - Accepts only `currentPassword`, `newPassword`, and `confirmPassword`; unexpected fields (such as `id`, `_id`, `userId`, `email`, or `authProvider`) are rejected with HTTP `400`.
- **Google-Only Account Handling**:
  - Queries `User.findById(req.user._id).select('+password')`.
  - If `!user.password` (such as accounts created via Google Sign-In with `authProvider: 'google'`), rejects the request with HTTP `400` (`code: 'PASSWORD_NOT_SET'`, `"This account uses Google Sign-In and does not currently have a password."`) without silently creating a password or altering Google login/account linking.
  - Local accounts that later linked Google (`authProvider: 'local'` with an existing `password` hash) continue to work normally.
- **Bcrypt Verification, Validation & Hashing**:
  1. Requires non-empty string inputs for `currentPassword`, `newPassword`, and `confirmPassword`.
  2. Enforces existing signup password rules (`newPassword.length >= 6`) and confirms `newPassword === confirmPassword` (`400` on mismatch).
  3. Verifies `currentPassword` against the stored hash using `bcrypt.compare(currentPassword, user.password)` before checking password reuse, returning HTTP `400` (`"Current password is incorrect."`) on mismatch (reserving `401` strictly for invalid/expired JWT tokens).
  4. Rejects reusing the existing password (`newPassword === currentPassword` or `bcrypt.compare(newPassword, user.password)`).
  5. Assigns `user.password = newPassword` and calls `await user.save()`, triggering `User.js`'s `pre('save')` `bcryptjs` hook (`bcrypt.genSalt(10)` + `bcrypt.hash`) before persisting to MongoDB.
  6. Returns `{ success: true, message: 'Password updated successfully.' }` without ever returning `password` or `user` hash fields.

### 2. Frontend Integration & Security (`authApi.js`, `profileHelpers.js`, `Profile.jsx`)
```text
Profile.jsx (Change Password card)
  │  Google-only account (`authProvider === 'google'`) -> shows informational notice
  │  Local / password-enabled account -> Current, New, Confirm Password inputs + visibility toggles
  ▼
submitChangePassword (profileHelpers.js)
  │  1. Client-side validation (`validateChangePasswordFields`) + `submittingPasswordRef` guard
  │  2. `changeCurrentPassword` (`authApi.js`) -> POST /api/auth/change-password
  ├─ 401 -> `logout()` + `clearLoggingOut()` -> ProtectedRoute redirects to `/login`
  ├─ 400 / 500 / Network error -> inline `role="alert"` feedback
  └─ 200 OK -> clears all password inputs & resets visibility toggles; keeps active JWT session
```
- Passwords are held only in React component state during form entry, cleared immediately on success, and never stored in `localStorage`, `sessionStorage`, or logs.
- Existing `AuthContext` JWT session (`token` and `user`) remains intact after a successful password change.

### 3. Security Considerations & Interview Q&A
- **Q1. Why verify `currentPassword` with `bcrypt.compare` before checking whether `newPassword` matches the stored hash?**
  - **Answer:** Checking `bcrypt.compare(newPassword, user.password)` before validating `currentPassword` would allow an attacker with a hijacked session to probe whether a guessed `newPassword` equals the user's real password. Verifying `currentPassword` first prevents that oracle.
- **Q2. Why does wrong `currentPassword` return HTTP `400` instead of `401`?**
  - **Answer:** Across H&B Fashion's protected pages (`Profile`, `MyOrders`, `OrderDetails`), HTTP `401` signals an invalid or expired JWT and triggers `logout()`. Returning `400` for an incorrect `currentPassword` keeps the user's valid JWT session active so they can correct a typo and retry.

---

## 28. Email Service Foundation (Phase 2 Task 3)

This section documents the reusable backend SMTP email foundation (`backend/src/services/emailService.js`, `backend/src/services/emailTemplates.js`, and `backend/.env.example`) prepared for upcoming features (password reset, order notifications, and contact acknowledgements).

### 1. SMTP Architecture & Environment Configuration (`backend/.env.example`)
- Configured exclusively via environment variables (no hardcoded credentials and no SMTP connection opened on app startup):
  - `SMTP_HOST`: SMTP server hostname (e.g., `smtp.example.com`)
  - `SMTP_PORT`: TCP port (`1..65535`, e.g., `587` STARTTLS or `465` implicit TLS)
  - `SMTP_SECURE`: `'true'` or `'false'` (defaults to `port === 465` when omitted)
  - `SMTP_USER` / `SMTP_PASS`: SMTP authentication credentials
  - `EMAIL_FROM`: Verified sender address (`Name <email@domain>` or `email@domain`)
- `validateEmailConfig(env)` checks presence, port bounds, boolean `SMTP_SECURE`, and sender email format before any transport is created, reporting only missing/invalid key names and never exposing credential values.

### 2. Nodemailer Transport & Email Service Abstraction (`emailService.js`)
- **`createEmailTransport({ env, createTransportImpl })`**: Lazily creates a `nodemailer` transport with bounded network timeouts (`connectionTimeout: 10s`, `greetingTimeout: 10s`, `socketTimeout: 15s`) only when sending is invoked.
- **`sendEmail({ to, subject, text, html }, options)`** and **`createEmailService(defaultOptions)`**:
  - Validates recipient email addresses (`INVALID_RECIPIENT`), subject (`INVALID_SUBJECT`), and non-empty `text`/`html` body (`INVALID_EMAIL_CONTENT`), rejecting `\r`/`\n` header-injection attempts before touching SMTP.
  - Wraps `transport.sendMail(...)` in `try/catch` so temporary SMTP outages return normalized `{ success: false, code, message }` objects instead of crashing Express request handlers.
  - Redacts `SMTP_USER` and `SMTP_PASS` via `sanitizeLogMessage` before logging delivery errors and never logs message bodies or reset tokens.

### 3. Responsive HTML & Plain-Text Templates (`emailTemplates.js`)
- Decoupled from controllers and ready for future integration:
  - `buildWelcomeEmailTemplate`
  - `buildOrderConfirmationEmailTemplate`
  - `buildOrderCancellationEmailTemplate`
  - `buildPasswordResetEmailTemplate`
  - `buildContactAcknowledgementEmailTemplate`
- Every template returns `{ subject, text, html }` with responsive max-width (`600px`) table layout, plain-text fallback, `escapeHtml` escaping for all user-controlled values, and `sanitizeEmailUrl` (`http:` / `https:` allowlist) for CTA links.

### 4. Testing Strategy (`backend/tests/email.test.js`)
- All automated tests run offline with mocked `createTransportImpl` / `transport` / `logger` dependencies (never sending real emails):
  - Missing/invalid SMTP config handling and lazy startup verification (`createApp()` without SMTP env).
  - Valid SMTP config parsing and mocked `sendMail` delivery.
  - Graceful `try/catch` handling on SMTP delivery failures with credential/token redaction verified against mock logs and return values.
  - Recipient/subject/body validation and header-injection blocking.
  - Responsive HTML markup, plain-text alternatives, and XSS/URL-scheme escaping across all five templates.

---

## 29. Forgot Password & Reset Password Flow (Phase 2 Task 4)

This section documents the secure password recovery flow (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `User.js`, `ForgotPassword.jsx`, and `ResetPassword.jsx`).

### 1. Token Generation, SHA-256 Hashing & Expiration (`User.js`, `authController.js`)
- **Model Fields (`backend/src/models/User.js`)**:
  - `resetPasswordToken` (`String`, `select: false`, `index: { sparse: true }`)
  - `resetPasswordExpires` (`Date`, `select: false`)
  - Keeping both `select: false` ensures `GET /api/auth/me`, `PATCH /api/auth/me`, `login`, `signup`, and `googleLogin` never expose reset metadata.
- **Why Store a SHA-256 Hash Instead of the Raw Token**:
  - `forgotPassword` generates 32 cryptographically random bytes via `crypto.randomBytes(32).toString('hex')` (256-bit entropy) and stores **only** `crypto.createHash('sha256').update(rawToken).digest('hex')` with a `15`-minute expiration (`resetPasswordExpires`).
  - Even if a MongoDB backup or read-only snapshot is exposed, an attacker cannot use the stored SHA-256 digest directly to reset accounts without possessing the raw token sent in the email.
  - Fast deterministic SHA-256 lookup (`User.findOne({ resetPasswordToken: hashedToken, resetPasswordExpires: { $gt: new Date() } })`) is appropriate here because the input already has 256 bits of CSPRNG entropy (unlike user-chosen passwords, which require slow salted `bcryptjs` hashing).

### 2. Anti-Enumeration, Validated `FRONTEND_URL` & Rate Limiting
- **Generic Non-Enumerating Response**:
  - `POST /api/auth/forgot-password` returns the exact same `200` response (`"If an account with that email exists, password reset instructions have been sent."`) whether the email is registered, unregistered, a Google-only account without a local password (`!user.password`), or encounters an SMTP delivery failure (in which case any pending reset token is cleared from MongoDB).
- **Server-Controlled Reset Link (`FRONTEND_URL`)**:
  - `resolveValidatedFrontendUrl()` parses `process.env.FRONTEND_URL` (falling back to `CLIENT_URL` origin), enforces `http:` / `https:` with no embedded credentials, and builds `${origin}/reset-password?token=...`. User-supplied redirect URLs or extra fields in `req.body` are rejected (`400`).
- **Stricter Rate Limiting (`securityMiddleware.js`, `app.js`)**:
  - Both `/api/auth/forgot-password` and `/api/auth/reset-password` are protected by `passwordResetLimiter` (`15` requests per `15` minutes per IP, returning `429 RATE_LIMIT_EXCEEDED`), layered ahead of `authLimiter`.

### 3. Single-Use Reset & Frontend URL Cleanup (`ResetPassword.jsx`, `ForgotPassword.jsx`)
- `POST /api/auth/reset-password` hashes the submitted `token` with SHA-256, verifies `resetPasswordExpires > new Date()`, validates `newPassword` (`>= 6` chars) and `confirmPassword` match, saves `user.password` (re-hashing via `User.js` `pre('save')` `bcryptjs` hook), and clears `resetPasswordToken` and `resetPasswordExpires` (`undefined`) so the token cannot be reused.
- On the frontend, `ForgotPassword.jsx` (`/forgot-password`) and `ResetPassword.jsx` (`/reset-password?token=...`) provide accessible `<label htmlFor>` inputs, password visibility toggles, duplicate-submit guards (`submittingRef`), inline ARIA feedback, and `navigate('/reset-password', { replace: true, state: { resetComplete: true } })` after success to strip `?token=...` from the browser URL and history.

---

## 30. Saved Addresses Management (Phase 2 Task 5)

This section documents the **Saved Addresses Management** feature across the backend (`User.js`, `addressValidation.js`, `addressController.js`, `addressRoutes.js`) and frontend (`addressApi.js`, `addressHelpers.js`, `Profile.jsx`, `Checkout.jsx`).

### 1. Saved Address Data Model (`backend/src/models/User.js`)
- Embedded subdocument array `addresses: [savedAddressSchema]` inside `User` (`select: false` so auth/profile endpoints never expose or over-fetch address arrays, and zero database migration is required for existing users).
- Each subdocument stores: `fullName`, `phone`, `addressLine`, optional `landmark`, canonical `city` and `state`, 6-digit Indian `pincode`, `addressType` (`'Home' | 'Work' | 'Other'`), `isDefault` (`Boolean`), and `timestamps` (`_id`, `createdAt`, `updatedAt`).
- Enforces `MAX_SAVED_ADDRESSES = 10` both at the schema validator level and in `createAddress`.

### 2. Address CRUD APIs & Shared Validation (`addressController.js`, `addressRoutes.js`, `addressValidation.js`)
- All `/api/addresses` routes run behind `protect` (`authMiddleware.js`):
  - `GET /api/addresses`: Returns sorted addresses for `req.user._id` (default first, then newest).
  - `POST /api/addresses`: Validates fields, checks `< 10` limit, verifies `(city, state, pincode)` via shared `addressValidation.js` + `verifyIndianPincode`, creates the address, and returns `201`.
  - `PATCH /api/addresses/:id`: Validates `ObjectId`, merges/validates fields, re-verifies PIN/location when `pincode`, `city`, or `state` changes, and updates only `req.user._id`'s matching subdocument.
  - `DELETE /api/addresses/:id`: Validates `ObjectId`, removes the owned subdocument, and reassigns default if the default address was deleted.
  - `PATCH /api/addresses/:id/default`: Validates `ObjectId` and marks only the target subdocument `isDefault: true`.
- Shared validators (`validateAddressPhone`, `validateCanonicalIndianLocation`, `validateIndianPincodeValue`) in `addressValidation.js` are reused by both `orderController.js` and `addressController.js` without duplication.

### 3. User Ownership, Mass Assignment Protection & Default Address Consistency
- Every address operation scopes queries strictly to `req.user._id` and resolves `user.addresses.id(id)` (returning `404` for unknown or other users' IDs, and `400` for malformed `ObjectId`s).
- `ALLOWED_ADDRESS_FIELDS` whitelisting rejects unexpected fields (`userId`, `_id`, `id`, `role`, etc.) with `400`.
- **Default Address Rules**:
  - Adding the first address automatically sets `isDefault: true`.
  - Only one address can have `isDefault: true` at any time (setting a new default unsets all others).
  - Deleting the default address automatically promotes a remaining address (`user.addresses[0].isDefault = true`) if any remain.

### 4. Checkout Integration & Order Address Snapshot (`Checkout.jsx`, `Order.js`)
- When authenticated, `Checkout.jsx` fetches `/api/addresses`, displays selectable saved address cards (`Home`/`Work`/`Other` + `Default` badges), pre-selects the default address via `getDefaultOrFirstAddress`, and populates shipping inputs via `mapSavedAddressToCheckoutForm`.
- Customers can switch between saved addresses or choose **Use a New Address** to enter a one-time address without automatically saving it to their profile. Guest checkout behavior remains untouched when no token is present.
- `POST /api/orders` stores an immutable `shippingAddress` snapshot inside the `Order` document, so editing or deleting a saved address later never modifies previously placed orders.

---

## 31. Razorpay Payment Gateway (TEST MODE ONLY)

This section documents the **Razorpay Test Mode** online payment integration alongside Cash on Delivery (COD). **Production/live payment mode (`rzp_live_...`) is NOT configured and is explicitly blocked on the server.**

### 1. Environment Configuration & Test Mode Guardrails
- **Backend (`backend/.env`)**: `RAZORPAY_KEY_ID` (`rzp_test_...`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- **Frontend (`frontend/.env`)**: `VITE_RAZORPAY_KEY_ID` (public Test Key ID only).
- **Graceful Degradation**: If Razorpay credentials are missing, `POST /api/payments/create-order` returns HTTP `503` (`PAYMENT_GATEWAY_NOT_CONFIGURED`) and `Checkout.jsx` informs the customer that Cash on Delivery (COD) remains available. Keys starting with `rzp_live_` are rejected with HTTP `500` (`LIVE_MODE_NOT_ALLOWED`).

### 2. End-to-End Test Payment Flow & Architecture
```text
Checkout.jsx ("Online Payment (Razorpay)")
  │  1. Live stock pre-check (`validateCheckoutLiveStock`)
  │  2. POST /api/payments/create-order  { items, shippingAddress, idempotencyKey }
  ▼
Backend `createRazorpayOrder` (paymentController.js)
  │  • Rejects client-supplied `amount` / `totalAmount` (`400`)
  │  • Computes authoritative INR paise amount from MongoDB `Product.price`
  │  • Validates shipping address + India Post PIN + stock availability (`409` if low)
  │  • Calls Razorpay SDK `orders.create({ amount: amountPaise, currency: 'INR' })`
  │  • Saves `PaymentAttempt` (`status: 'created'`, user, items, shippingAddress snapshot)
  ▼
Frontend Checkout.js (`https://checkout.razorpay.com/v1/checkout.js`)
  │  • Opens modal with `keyId`, `amount`, `order_id`, and `prefill` (`name`, `email`, `phone`)
  │  • Cancellation/failure -> preserves Cart intact with inline error banner
  │  • Authorization callback -> POST /api/payments/verify { razorpay_order_id, razorpay_payment_id, razorpay_signature }
  ▼
Backend `verifyRazorpayPayment` -> `finalizeVerifiedRazorpayPayment`
  │  1. Verifies HMAC-SHA256(`${razorpay_order_id}|${razorpay_payment_id}`, RAZORPAY_KEY_SECRET)
  │     via `crypto.timingSafeEqual`
  │  2. Verifies ownership (`attempt.user === req.user._id` -> `403` otherwise)
  │  3. Atomically claims `PaymentAttempt` (`created` -> `processing`)
  │  4. Atomically deducts MongoDB stock once (`deductOrderStockAtomically`)
  │  5. Creates `Order` (`paymentMethod: 'RAZORPAY'`, `paymentStatus: 'paid'`,
  │     `orderStatus: 'confirmed'`, `gatewayOrderId`, `gatewayPaymentId`, `paidAt`)
  ▼
Checkout.jsx clears Cart ONLY after verified `200` response -> `/order-success?orderId=...`
```

### 3. Webhook Verification & Raw-Body Middleware (`POST /api/payments/webhook`)
- In `backend/src/app.js`, `express.raw({ type: 'application/json', limit: '1mb' })` is mounted specifically on `POST /api/payments/webhook` **before** `express.json()` so `req.rawBody` preserves the exact byte buffer needed for HMAC-SHA256 verification without breaking JSON parsing for all other routes.
- `handleRazorpayWebhook` validates `x-razorpay-signature` against `RAZORPAY_WEBHOOK_SECRET` via `crypto.timingSafeEqual` (`401` if invalid/missing), tracks `x-razorpay-event-id` / event keys in `PaymentAttempt.processedWebhookEvents` for replay idempotency, handles `payment.captured` via the same atomic `finalizeVerifiedRazorpayPayment` helper (preventing duplicate order creation or double stock deduction), and handles `payment.failed` without ever downgrading a `'paid'` order.
- **Local Webhook Testing**: Start the backend (`npm run dev`), expose port `5000` via a tunnel (e.g. ngrok/Cloudflare Tunnel) to Razorpay Dashboard **Test Mode -> Webhooks**, set the webhook URL to `<tunnel-url>/api/payments/webhook`, select `payment.captured` and `payment.failed`, and copy the signing secret to `RAZORPAY_WEBHOOK_SECRET`.

### 4. Security, Cancellation & Interview Demo Guide
- **Security Safeguards**: Never exposes `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET`; never stores card numbers, CVVs, OTPs, or UPI PINs; unique sparse indexes on `Order.gatewayOrderId` and `Order.gatewayPaymentId` plus atomic `created -> processing -> paid` state transitions prevent replay and concurrent double-deduction.
- **Order Cancellation**: Cancelling a paid `RAZORPAY` order (`PATCH /api/orders/:id/cancel`) atomically restores product stock once, preserves `gatewayOrderId`, `gatewayPaymentId`, and `paidAt`, and transitions `paymentStatus` from `'paid'` to `'refund_pending'` (without falsely claiming `'refunded'`, since automatic Razorpay Refunds API calls are not enabled in Test Mode), while COD cancellations keep `'pending'`.
- **Interview Demonstration (Test Mode)**:
  1. Add Razorpay Test Mode keys (`rzp_test_...`) to `backend/.env` and `frontend/.env`.
  2. Start backend (`npm run dev`) and frontend (`npm run dev`), add items to bag, proceed to `/checkout`, and select **Online Payment (Razorpay) [Test Mode]**.
  3. Complete payment in Razorpay Checkout.js using Razorpay's official test UPI (`success@razorpay`) or test card, then show the verified `Paid` status, `Transaction ID` (`pay_...`), decremented MongoDB stock, and order details in `/my-orders/:id`.










