# UdyamVaani AI

UdyamVaani is a voice-first shop workspace for recording sales and checking inventory, credit, and cash flow. The read-only demo uses sample shop data.

[Open the live app](https://udyamvaani-ai.vercel.app) · [Try the demo without signing in](https://udyamvaani-ai.vercel.app/demo)

## Run the prototype

From the project root, run:

```sh
docker compose up --build
```

Open [UdyamVaani AI](http://localhost:3000) and select **Open the demo**. Choose **Check rice stock** and press Enter to see the sample shop's inventory. **Business insights** includes a purchase simulator. The homepage, sample dashboard, and typed demo commands work without an `.env` file or external credentials.

## Optional configuration

Copy `.env.example` to `.env` to configure integrations. `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` enable shop sign-in and persistent records once the Supabase migrations have been applied. `OPENAI_API_KEY` and `SARVAM_API_KEY` enable server-side voice features. Keep private keys in the backend environment.

For hosted email confirmation and password resets, set the Supabase Auth **Site URL** to the app's public origin and allow its `/workspace` URL under **Redirect URLs**.

`DEMO_MERCHANT_EMAIL` and `DEMO_MERCHANT_PASSWORD` optionally enable one-click sign-in at `/demo/accounts`. Set them to the read-only demo merchant account. Visitors can view these details on that page.

In a signed-in shop, open **Inventory → Add product**. Say the product name, opening stock with its unit, buying cost, and selling price per unit. For example, say “Add product Basmati rice, opening stock 25 kg, cost ₹45, selling price ₹60.” Answer any follow-up questions, then review and confirm. **Enter manually** opens the product form.

## Run without Docker

Use Python 3.13 and Node.js 22 or newer. Install the dependencies from the project root in PowerShell:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
```

Start the two services in separate terminals:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

```powershell
npm.cmd --prefix frontend run dev -- --hostname 127.0.0.1 --port 3000
```

For live shop sign-in outside Docker, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `frontend/.env.local` to the same project URL and publishable key as the backend. The migrations and demo account provisioning scripts use a separate private `.env.migrations` file containing `DATABASE_URL`.

## Project team

- [Ritabrata Paul](https://github.com/Ritabrata-Paul) — Lead contributor
- [Srija Biswas](https://github.com/srijabiswas-01) — Contributor
- [Payel Bag](https://github.com/payelbag23-code) — Contributor

Meet the team on the [Developers page](https://udyamvaani-ai.vercel.app/developers).
