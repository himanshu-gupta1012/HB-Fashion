# H&B Fashion — Full-Stack MERN E-Commerce Platform

H&B Fashion is a full-stack fashion e-commerce web application built with **React (Vite)**, **Node.js / Express**, and **MongoDB (Mongoose)**. It includes an authenticated Order Management System (OMS), real-time inventory & stock management, Google OAuth + JWT authentication, Indian state/city/PIN cross-validation, wishlist & persistent per-user cart isolation, and responsive desktop/mobile navigation.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, React Router v7, `@react-oauth/google`, `react-icons`, CSS3
- **Backend:** Node.js (ESM), Express 4, Mongoose 8, `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `cors`, `dotenv`
- **Database:** MongoDB (local or MongoDB Atlas)
- **Testing & Quality:** Node.js built-in test runner (`node --test`), ESLint 10 (`eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`)

---

## Implemented Features

- **Storefront & Product Catalog (`/api/products`):**
  - 58 seeded products across 5 collections (`home`, `men`, `women`, `accessories`, `shoes`) and 27 categories stored in MongoDB (`Product` model).
  - Server-side pagination, collection & category filtering, multi-term keyword search, price sorting (`price_asc`, `price_desc`, `newest`), and product detail lookup by `productId`, `slug`, or `ObjectId`.
- **Authentication & Account Management (`/api/auth`):**
  - Email/password signup & login (`bcryptjs` password hashing + JWT bearer tokens) and Google Identity Services (`OAuth2Client` ID token verification + safe local account linking).
  - Protected routes (`ProtectedRoute`) for Profile (`/profile`), Checkout (`/checkout`), Order Success (`/order-success`), My Orders (`/my-orders`), and Order Details (`/my-orders/:id`), with isolated login/logout redirect state.
- **Per-User Cart & Wishlist Isolation:**
  - Persistent `localStorage` cart (`hb_fashion_cart::user::<id>` / `hb_fashion_cart::guest`) scoped per authenticated user so switching accounts in the same browser never leaks cart items or distorts stock calculations.
  - Size-aware cart line items (`productId::selectedSize`), wishlist saving, and stock-checked Move-to-Cart.
- **Inventory & Stock Management:**
  - Live stock badges (`In Stock`, `Low Stock`, `Out of Stock`) on product cards, product details, cart, and wishlist.
  - Multi-size quantity aggregation per `productId` against `Product.stock`.
  - Checkout live stock pre-validation and backend `409 Conflict` (`stockError`) handling without clearing the cart on failure.
  - Atomic conditional stock deduction (`Product.findOneAndUpdate` with `stock: { $gte: qty }`) and compensating reverse-order rollback on multi-item failure or `Order.create` error.
  - Order cancellation (`PATCH /api/orders/:id/cancel`) restricted to `placed` and `confirmed` orders with atomic status transition and double-restoration protection.
- **Order Management, Saved Addresses & Payments (`/api/orders`, `/api/addresses`, `/api/payments`):**
  - Cash on Delivery (COD) and **Razorpay Test Mode** online payment checkout with authoritative server-side price/total calculation and HMAC-SHA256 verification.
  - Saved customer delivery addresses (`Home` / `Work` / `Other`, up to 10 per user, default selection) with immutable shipping address snapshots persisted on each order.
  - Dependent Indian State/UT (`36` entries) and City/District dropdowns (`CustomSelect`) cross-validated on the backend against the India Post directory (`api.postalpincode.in`, failing closed with `503` on upstream outages).
- **Contact Form (`/api/contact`):**
  - Validated contact message submission persisted to MongoDB (`ContactMessage`).
- **Responsive UI:**
  - Fixed header with global product search bar and mobile bottom navigation bar (`MobileBottomNav`) across mobile and desktop breakpoints.

---

## Architecture Overview

- **Frontend (`frontend/src/`):**
  - `Context/` holds `AuthContext` (`sessionStorage` JWT/user), `CartContext` (user-scoped `localStorage` cart), and `WishlistContext`.
  - `utils/` centralizes API clients (`authApi.js`, `productApi.js`, `orderApi.js`, `contactApi.js`) and pure business logic (`cartHelpers.js`, `checkoutHelpers.js`, `productStock.js`, `orderDisplay.js`, `authRedirect.js`, etc.) tested directly via `node --test`.
  - `Pages/` and `Components/` implement page views, reusable `Productcard`, `Header`, `Footer`, `MobileBottomNav`, and `CustomSelect`.
- **Backend (`backend/src/`):**
  - `app.js` configures CORS, JSON parsing, `/api/health`, API route mounts, and centralized error handling.
  - `models/` defines Mongoose schemas (`User`, `Product`, `Order`, `ContactMessage`).
  - `controllers/` and `routes/` implement request validation, JWT `protect` middleware (`middleware/authMiddleware.js`), atomic inventory updates, and ownership checks.
  - `services/pincodeService.js` performs cached fail-closed Indian PIN code verification.

---

## Project Folder Structure

```text
HB-Fashion/
├── INTERVIEW_GUIDE.md          # Detailed architecture, decisions, and QA documentation
├── README.md                   # Project setup and overview
├── .gitignore                  # Root Git ignore rules
├── frontend/
│   ├── public/images/          # Product and banner images
│   ├── src/
│   │   ├── Components/         # Header, Footer, MobileBottomNav, Productcard, CustomSelect, etc.
│   │   ├── Context/            # AuthContext, CartContext, WishlistContext
│   │   ├── Pages/              # Home, Men, Women, Accessories, Shoes, Products, Productdetails, Cart, Checkout, MyOrders, OrderDetails, OrderSuccess, Profile, Login, Signup, Contact
│   │   ├── data/               # Indian locations & reference catalog data
│   │   ├── styles/             # Shared animations
│   │   ├── utils/              # API clients, stock/cart/checkout helpers, navigation helpers
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── tests/                  # Frontend unit tests (node --test)
│   ├── .env.example            # Safe frontend environment variable template
│   ├── eslint.config.js
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
└── backend/
    ├── src/
    │   ├── config/db.js        # MongoDB connection setup
    │   ├── controllers/        # authController, productController, orderController, contactController
    │   ├── data/               # indianLocations, productCatalog
    │   ├── middleware/         # authMiddleware (JWT protect)
    │   ├── models/             # User, Product, Order, ContactMessage
    │   ├── routes/             # authRoutes, productRoutes, orderRoutes, contactRoutes
    │   ├── seed/               # Idempotent 58-product seed script & dataset
    │   ├── services/           # pincodeService
    │   ├── app.js
    │   └── server.js
    ├── tests/                  # Backend integration tests (node --test)
    ├── .env.example            # Safe backend environment variable template
    ├── package.json
    └── package-lock.json
```

---

## Prerequisites

- **Node.js** `v20+` (verified on Node.js `v24.18.0`) and **npm**
- **MongoDB** (local `mongod` instance or MongoDB Atlas cluster)
- *(Optional)* A **Google Cloud OAuth 2.0 Web Client ID** if testing Google Sign-In

---

## Installation & Setup

Install dependencies cleanly in both workspaces using `npm ci`:

```bash
# 1. Install backend dependencies
cd backend
npm ci

# 2. Install frontend dependencies
cd ../frontend
npm ci
```

---

## Environment Configuration

Copy each `.env.example` to `.env` and fill in your local values. **Never commit real `.env` files.**

### Backend (`backend/.env` from `backend/.env.example`)
| Variable | Purpose | Example / Notes |
|---|---|---|
| `PORT` | Express HTTP port | `5000` |
| `NODE_ENV` | Runtime environment (`development` / `production`) | `development` |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS (comma-separated) | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection URI | `mongodb://127.0.0.1:27017/hb-fashion` or Atlas SRV URI |
| `JWT_SECRET` | Secret key used to sign/verify app JWTs | Long random string |
| `GOOGLE_CLIENT_ID` | Google OAuth Web Client ID for ID token audience verification | Must match `VITE_GOOGLE_CLIENT_ID` |
| `RAZORPAY_KEY_ID` | Razorpay **Test Mode** public Key ID (`rzp_test_...`) | Optional; required only for online payments |
| `RAZORPAY_KEY_SECRET` | Razorpay **Test Mode** Key Secret (backend only) | Never expose to frontend |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook HMAC secret (backend only) | Used by `POST /api/payments/webhook` |

### Frontend (`frontend/.env` from `frontend/.env.example`)
| Variable | Purpose | Example / Notes |
|---|---|---|
| `VITE_API_URL` | Base URL of the backend API | `http://localhost:5000` |
| `VITE_GOOGLE_CLIENT_ID` | Public Google OAuth Web Client ID for `@react-oauth/google` | Must match backend `GOOGLE_CLIENT_ID` |
| `VITE_RAZORPAY_KEY_ID` | Public Razorpay **Test Mode** Key ID (`rzp_test_...`) | Must match backend `RAZORPAY_KEY_ID` |

> **Razorpay Test Mode Notice:** Only Razorpay **Test Mode** (`rzp_test_...`) is supported; **production/live payment mode (`rzp_live_...`) is NOT configured and is explicitly rejected by the backend.** If Razorpay environment variables are omitted, Cash on Delivery (COD) checkout continues working normally.

> **Security Note for Vite:** All variables prefixed with `VITE_` are bundled into public client-side JavaScript. Never place database credentials, `JWT_SECRET`, or OAuth client secrets in `frontend/.env`.

---

## MongoDB Setup & Seeding

1. Ensure MongoDB is running locally (default `mongodb://127.0.0.1:27017/hb-fashion`) or configure `MONGODB_URI` in `backend/.env`.
2. Seed the initial **58 products** (idempotent upsert keyed by `productId`):
   ```bash
   cd backend
   npm run seed
   ```
   *(Note: `npm run seed` updates product fields including `stock: 25`; avoid running it against a database where you want to preserve modified live inventory counts.)*

---

## Running the Application

Run the backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend (http://localhost:5000)
cd backend
npm run dev
# or for production: npm start

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm run dev
```

---

## API Overview

| Method & Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Server & database connectivity health check |
| `POST /api/auth/signup` | Public | Register a local customer account |
| `POST /api/auth/login` | Public | Authenticate with email/password and receive JWT |
| `POST /api/auth/google` | Public | Verify Google ID token, link/create user, issue JWT |
| `GET /api/products` | Public | Paginated, filtered, searched, sorted active products |
| `GET /api/products/:id` | Public | Single active product by `productId`, `slug`, or `ObjectId` |
| `POST /api/orders` | Bearer JWT | Validate address/PIN, atomically deduct stock, create COD order |
| `POST /api/payments/create-order` | Bearer JWT | Validate items/address/stock, compute INR paise total, create Razorpay Test order |
| `POST /api/payments/verify` | Bearer JWT | Verify HMAC-SHA256 signature, deduct stock once, create paid Razorpay order |
| `POST /api/payments/webhook` | Raw-body HMAC | Verify `x-razorpay-signature` and handle `payment.captured` / `payment.failed` idempotently |
| `GET /api/addresses` | Bearer JWT | List saved addresses for the authenticated user |
| `POST /api/addresses` | Bearer JWT | Add a validated saved address (max 10 per user) |
| `PATCH /api/addresses/:id` | Bearer JWT | Update an owned saved address |
| `DELETE /api/addresses/:id` | Bearer JWT | Delete an owned saved address |
| `PATCH /api/addresses/:id/default` | Bearer JWT | Set an owned saved address as default |
| `GET /api/orders/my` | Bearer JWT | List orders belonging to the authenticated user |
| `GET /api/orders/:id` | Bearer JWT | Fetch single order owned by the authenticated user |
| `PATCH /api/orders/:id/cancel` | Bearer JWT | Cancel a `placed`/`confirmed` order and restore product stock |
| `POST /api/contact` | Public | Submit and store a customer contact inquiry |

---

## Testing & Build Commands

### Frontend (`cd frontend`)
```bash
npm test        # Run unit tests (node --test)
npm run lint    # Run ESLint
npm run build   # Build production bundle into frontend/dist/
npm run preview # Preview built production bundle locally
```

### Backend (`cd backend`)
```bash
npm test        # Run backend integration tests (requires running MongoDB; uses isolated *-test DBs)
```

---

## Security Notes

- Keep `.env`, `.env.*`, `*.pem`, `*.key`, and `node_modules/` untracked (enforced by `.gitignore`).
- Only `.env.example` templates with placeholder values should be committed.
- Never trust client-supplied prices, totals, or order statuses—all pricing, shipping, PIN verification, ownership checks, and stock updates execute server-side.

For deeper architecture diagrams, implementation decisions, and QA records, see [INTERVIEW_GUIDE.md](file:///c:/PROJECTS/HB-Fashion/INTERVIEW_GUIDE.md) (`./INTERVIEW_GUIDE.md`).
