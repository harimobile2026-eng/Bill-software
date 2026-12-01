# Mobile Repair Shop

A private website for a mobile repair shop: take in a phone, print a job card / receipt, track the repair,
record parts and payments, and hand the phone back. One shop login.

Built with React + Vite, data in Supabase. Free to run for a small shop (Supabase free tier + Vercel free tier).

## What it does

- **New Repair / Job Card** — customer (found again by phone number), phone brand & model, IMEI(s), colour,
  storage, issue type, problem description, accessories received (SIM, memory card, cover, charger …), phone
  condition at receipt (screen cracked, water damage …), lock (draw the pattern, or enter the PIN / password),
  received and expected delivery dates, estimate, advance, technician, warranty.
- **IMEI check** — link to the CEIR (Sanchar Saathi) portal and a Clear / Blocked result saved on the repair.
- **Repair Tracking** — tabs for Ongoing, Ready, Balance Due, Delivered …; search by name, phone, IMEI or repair ID.
- **Repair detail** — change status (history kept automatically), spare parts used (cost and price, so you see the
  profit), service charge, discount, payments (cash / UPI / card / bank), "Mark Ready", "Deliver",
  WhatsApp the customer.
- **Print & Share** — print preview of the **Customer Copy** (terms, no lock) and the **Shop Job Card** (with the
  lock and pattern for the technician), or both; A4, A5 or 80mm thermal; Share on WhatsApp; Download PDF;
  Email Receipt.
- **Customers** — history of every customer and their repairs.
- **Mobile Models** — the brands, models and issue types behind the dropdowns (add, hide, delete; usual price
  per issue pre-fills the estimate).
- **Shop Settings** — shop name, address, phones, GSTIN, warranty, the terms printed on receipts, and the login password.

---

## Setup

### 1. Database (Supabase)

1. In your Supabase project open **SQL Editor → New query**.
2. Paste **all** of `supabase/schema.sql` and click **Run**.
   > ⚠️ It drops the old Residency Manager tables (rooms, tenants, bills, expenses, profiles) and creates the
   > repair shop tables fresh, with sample brands, models and issue types.
3. **Project Settings → API**: copy the **Project URL** and the **anon public** key.

### 2. The one shop login

1. **Authentication → Users → Add user** → your shop email and a password, tick **Auto Confirm User**.
2. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up", so nobody else
   can create a login.

If logins from the old Residency app are still listed under Authentication → Users, delete the ones you do not need.

### 3. Run it on your computer

```
copy .env.example .env      (Windows)   — or: cp .env.example .env
```

Fill in `.env`:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

Then:

```
npm install
npm run dev
```

Open the address it prints (http://localhost:5173) and sign in.

### 4. Put it online (Vercel)

If the project is already on Vercel, pushing to GitHub redeploys it. Otherwise: vercel.com → **Add New → Project**
→ pick this repository → under **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` →
**Deploy**.

---

## First things to do in the app

1. **Shop Settings** — enter your shop name, address, phone and terms (they are printed on every receipt).
2. **Mobile Models** — add the brands / models you see most, and a usual price for common issues.

## Printing tips

- Pick the copy (Customer / Job Card / Both) and the paper (A4 / A5 / 80mm) in the print window; the app remembers
  your choice.
- **Download PDF** opens the same print window — choose **Save as PDF** as the printer.
- For an 80mm thermal printer, set the printer's paper size to 80mm and margins to none in the print dialog.

## Notes

- The customer's lock (PIN / password / pattern) is needed to test the phone. It is stored in your database and
  printed only on the shop's job card, never on the customer copy. Aadhaar is printed masked (XXXX XXXX 1234).
- `.env` holds your keys and is ignored by git — never upload it.
