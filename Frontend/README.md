# BriefReady frontend

## Local development

Run `npm run dev` from this folder. Vite forwards `/api` requests to the deployed API by default. For sign-in, the API must allow the exact URL shown by Vite, including its port. If Vite moves from port 5173 to 5174, those are different origins.

To use a local backend instead, create `.env.local` in this folder with:

```dotenv
BRIEFREADY_API_PROXY_TARGET=http://127.0.0.1:8000
```

Start the backend at that address, allow the frontend's exact origin in its configuration, and restart Vite. Keep `VITE_API_URL` unset to use Vite's same-origin proxy.
